#!/usr/bin/env bun
/**
 * Builds data/galaxy.sqlite from the committed snapshots under data/sources/.
 *
 *   bun run data:build            # writes data/galaxy.sqlite and data/schema.sql
 *   bun run data:build --report   # also prints what could not be matched
 *
 * Offline and deterministic: the same snapshots give the same database.
 *
 * How the two sources are combined
 *   - Wikidata decides which things exist, what they are called, and facts of
 *     identity (gender, species, home world, who made a film).
 *   - SWAPI fills in the technical stats Wikidata rarely carries (a starship's
 *     hyperdrive rating, a planet's climate) for the records it knows.
 *   - data/curation.json has the last word: hand-checked matches and corrections.
 *
 * Ids are stable. A record that exists in SWAPI keeps its SWAPI id, and every
 * other record gets the next free id once, remembered in data/ids.json.
 */
import { Database } from "bun:sqlite";
import { rm } from "node:fs/promises";
import path from "node:path";
import {
  JUNCTIONS,
  RESOURCES,
  RESOURCE_NAMES,
  SCHEMA_VERSION,
  toDDL,
  type ResourceName,
} from "../src/data/schema";

type Value = string | number | null;
type Json = Record<string, any>;

interface WikidataEntity {
  id: string;
  label: string | null;
  description: string | null;
  aliases: string[];
  wikipedia: string | null;
  claims: Record<string, unknown[]>;
}

interface Draft {
  /** `swapi:<pk>` for records SWAPI knows, otherwise the Wikidata id. */
  key: string;
  values: Record<string, Value>;
  aliases: Set<string>;
  sources: Set<string>;
  entity?: WikidataEntity;
}

interface Curation {
  /** Minimum number of Wikipedia editions for a film or series to be included. */
  thresholds: { films: number; series: number };
  /** SWAPI record -> Wikidata item, where the names do not line up on their own. */
  matches: Partial<Record<ResourceName, Record<string, string>>>;
  /** Wikidata items that must not be matched to any SWAPI record by name. */
  never_match: string[];
  /** Saga episode numbers of films SWAPI does not have. */
  episode_ids: Record<string, number>;
  /** Wikidata items left out, with the reason. */
  exclude: Record<string, string>;
  /** Corrections applied last. */
  overrides: { resource: ResourceName; wikidata_id?: string; swapi_id?: number; set: Record<string, Value>; reason: string }[];
}

const DIR = import.meta.dir;
const SOURCES = path.join(DIR, "sources");
const DB_PATH = path.join(DIR, "galaxy.sqlite");
const REPORT = process.argv.includes("--report");

const readJson = <T = any>(file: string) => Bun.file(path.join(DIR, file)).json() as Promise<T>;

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------

const manifest = await readJson<Json>("sources/manifest.json");
const curation = await readJson<Curation>("curation.json");
const membership = await readJson<Record<string, Record<string, number>>>("sources/wikidata/membership.json");
const partOfSeries = await readJson<Record<string, string>>("sources/wikidata/part-of-series.json");
const refLabels = await readJson<Record<string, { label: string | null; P31?: string[] }>>("sources/wikidata/labels.json");
const entities = new Map(
  (await readJson<WikidataEntity[]>("sources/wikidata/entities.json")).map(e => [e.id, e] as const),
);

const labelOf = (id: string): string | null => entities.get(id)?.label ?? refLabels[id]?.label ?? null;
const notabilityOf = (id: string): number =>
  Math.max(0, ...Object.values(membership).map(items => items[id] ?? 0));

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const normalize = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** SWAPI spells a missing value several ways. */
const MISSING = new Set(["", "unknown", "n/a", "none", "indefinite", "undefined"]);
const swapiText = (value: unknown): string | null => {
  const text = String(value ?? "").trim();
  return MISSING.has(text.toLowerCase()) ? null : text;
};
const swapiNumber = (value: unknown): number | null => {
  const match = swapiText(value)?.replace(/,/g, "").match(/^-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : null;
};

const entityIds = (entity: WikidataEntity | undefined, property: string): string[] =>
  (entity?.claims[property] ?? []).filter((v): v is string => typeof v === "string" && /^Q\d+$/.test(v));

/** Labels of the items a property points at, in statement order, without duplicates. */
function labelsOf(entity: WikidataEntity | undefined, properties: string[], max = 8): string | null {
  const labels: string[] = [];
  for (const property of properties) {
    for (const id of entityIds(entity, property)) {
      const label = labelOf(id);
      if (label && !labels.includes(label)) labels.push(label);
    }
  }
  return labels.length ? labels.slice(0, max).join(", ") : null;
}

const strings = (entity: WikidataEntity | undefined, property: string): string[] =>
  (entity?.claims[property] ?? []).filter((v): v is string => typeof v === "string");

/** Factor that converts a Wikidata unit into the base unit of its kind. */
const UNIT_FACTORS: Record<string, number> = {
  metre: 1,
  centimetre: 0.01,
  kilometre: 1000,
  kilogram: 1,
  minute: 1,
  "United States dollar": 1,
};

/** A quantity in base units (metres, kilograms, minutes, dollars). The largest wins when several are given. */
function quantity(entity: WikidataEntity | undefined, property: string, unitless = false): number | null {
  const amounts: number[] = [];
  for (const value of entity?.claims[property] ?? []) {
    const q = value as { amount?: number; unit?: string | null };
    if (typeof q?.amount !== "number") continue;
    if (q.unit === null || q.unit === undefined) {
      if (unitless) amounts.push(q.amount);
      continue;
    }
    const factor = UNIT_FACTORS[labelOf(q.unit) ?? ""];
    if (factor !== undefined) amounts.push(q.amount * factor);
  }
  return amounts.length ? Math.max(...amounts) : null;
}

/** Earliest date of a property as ISO text, as precise as Wikidata has it. */
function earliestDate(entity: WikidataEntity | undefined, property: string): string | null {
  const dates: string[] = [];
  for (const value of entity?.claims[property] ?? []) {
    const t = value as { time?: string; precision?: number };
    if (typeof t?.time !== "string" || (t.precision ?? 0) < 9) continue;
    const iso = t.time.replace(/^\+/, "").slice(0, 10);
    dates.push(t.precision === 9 ? iso.slice(0, 4) : t.precision === 10 ? iso.slice(0, 7) : iso);
  }
  // A full date beats a bare year; among equals, the earliest.
  dates.sort((a, b) => b.length - a.length || a.localeCompare(b));
  return dates[0] ?? null;
}

const round = (n: number | null, digits = 2) => (n === null ? null : Number(n.toFixed(digits)));

// ---------------------------------------------------------------------------
// 1. Decide which Wikidata item goes into which resource
// ---------------------------------------------------------------------------

const excluded = new Set(Object.keys(curation.exclude));
const wikidataResource = new Map<string, ResourceName>();

function assign(resource: ResourceName, ids: Iterable<string>, accept: (id: string) => boolean = () => true) {
  for (const id of ids) {
    if (excluded.has(id) || wikidataResource.has(id) || !entities.get(id)?.label) continue;
    if (accept(id)) wikidataResource.set(id, resource);
  }
}

// A film or series needs a release date and enough Wikipedia coverage to be more than a stub or a fan film.
assign("films", Object.keys(membership.films!), id =>
  membership.films![id]! >= curation.thresholds.films && earliestDate(entities.get(id), "P577") !== null,
);
assign("series", Object.keys(membership.series!), id => {
  const entity = entities.get(id);
  return membership.series![id]! >= curation.thresholds.series && (earliestDate(entity, "P580") ?? earliestDate(entity, "P577")) !== null;
});
// Characters first: Wikidata files a few characters under their species as well.
assign("people", Object.keys(membership.people!));
assign("species", Object.keys(membership.species!));
assign("starships", [...Object.keys(membership.starships!), ...Object.keys(membership.starship_classes!)]);
assign("vehicles", Object.keys(membership.vehicles!));
assign("planets", Object.keys(membership.planets!));

// ---------------------------------------------------------------------------
// 2. SWAPI records
// ---------------------------------------------------------------------------

const drafts = Object.fromEntries(RESOURCE_NAMES.map(name => [name, new Map<string, Draft>()])) as Record<
  ResourceName,
  Map<string, Draft>
>;
/** Junction table -> set of "leftKey rightKey". */
const links = Object.fromEntries(JUNCTIONS.map(j => [j.table, new Set<string>()])) as Record<string, Set<string>>;
const link = (table: string, left: string | undefined, right: string | undefined) => {
  if (left && right) links[table]!.add(`${left} ${right}`);
};

const swapiKey = (pk: number | string) => `swapi:${pk}`;
const swapi = async (file: string) => readJson<{ pk: number; fields: Json }[]>(`sources/swapi/${file}.json`);

function addSwapi(resource: ResourceName, pk: number, name: string, values: Record<string, Value>) {
  drafts[resource].set(swapiKey(pk), {
    key: swapiKey(pk),
    values: { [RESOURCES[resource].title]: name, swapi_id: pk, ...values },
    aliases: new Set(),
    sources: new Set(["swapi"]),
  });
}

for (const { pk, fields: f } of await swapi("planets")) {
  addSwapi("planets", pk, f.name, {
    body_type: "planet",
    climate: swapiText(f.climate),
    terrain: swapiText(f.terrain),
    gravity: swapiText(f.gravity),
    surface_water: swapiNumber(f.surface_water),
    rotation_period: swapiNumber(f.rotation_period),
    orbital_period: swapiNumber(f.orbital_period),
    diameter: swapiNumber(f.diameter),
    population: swapiNumber(f.population),
  });
}
// SWAPI's planet 28 is a placeholder called "unknown" that stands for "no home world".
drafts.planets.delete(swapiKey(28));
const swapiPlanet = (pk: unknown) => (drafts.planets.has(swapiKey(pk as number)) ? swapiKey(pk as number) : null);

/** Home worlds are resolved to ids at the end, so they are kept as draft keys until then. */
const homeworldKey = new Map<Draft, string>();

for (const { pk, fields: f } of await swapi("people")) {
  addSwapi("people", pk, f.name, {
    gender: swapiText(f.gender),
    birth_year: swapiText(f.birth_year),
    height: swapiNumber(f.height),
    mass: swapiNumber(f.mass),
    hair_color: swapiText(f.hair_color),
    skin_color: swapiText(f.skin_color),
    eye_color: swapiText(f.eye_color),
  });
  const planet = swapiPlanet(f.homeworld);
  if (planet) homeworldKey.set(drafts.people.get(swapiKey(pk))!, planet);
}

for (const { pk, fields: f } of await swapi("species")) {
  addSwapi("species", pk, f.name, {
    classification: swapiText(f.classification),
    designation: swapiText(f.designation),
    average_height: swapiNumber(f.average_height),
    average_lifespan: swapiNumber(f.average_lifespan),
    skin_colors: swapiText(f.skin_colors),
    hair_colors: swapiText(f.hair_colors),
    eye_colors: swapiText(f.eye_colors),
    language: swapiText(f.language),
  });
  const planet = swapiPlanet(f.homeworld);
  if (planet) homeworldKey.set(drafts.species.get(swapiKey(pk))!, planet);
  for (const person of f.people ?? []) link("person_species", swapiKey(person), swapiKey(pk));
}

const transport = new Map((await swapi("transport")).map(row => [row.pk, row.fields] as const));
for (const [resource, classColumn, table] of [
  ["starships", "starship_class", "starship_pilots"],
  ["vehicles", "vehicle_class", "vehicle_pilots"],
] as const) {
  for (const { pk, fields: f } of await swapi(resource)) {
    const t = transport.get(pk) ?? {};
    addSwapi(resource, pk, t.name, {
      model: swapiText(t.model),
      [classColumn]: swapiText(f[classColumn])?.toLowerCase() ?? null,
      manufacturer: swapiText(t.manufacturer),
      cost_in_credits: swapiNumber(t.cost_in_credits),
      length: swapiNumber(t.length),
      max_atmosphering_speed: swapiNumber(t.max_atmosphering_speed),
      crew: swapiText(t.crew),
      passengers: swapiText(t.passengers),
      cargo_capacity: swapiNumber(t.cargo_capacity),
      consumables: swapiText(t.consumables),
      ...(resource === "starships"
        ? { hyperdrive_rating: swapiNumber(f.hyperdrive_rating), MGLT: swapiNumber(f.MGLT) }
        : {}),
    });
    for (const pilot of f.pilots ?? []) link(table, swapiKey(pk), swapiKey(pilot));
  }
}

for (const { pk, fields: f } of await swapi("films")) {
  addSwapi("films", pk, f.title, {
    format: "live action",
    episode_id: f.episode_id,
    release_date: swapiText(f.release_date),
    director: swapiText(f.director),
    producer: swapiText(f.producer),
  });
  for (const id of f.characters ?? []) link("film_characters", swapiKey(pk), swapiKey(id));
  for (const id of f.planets ?? []) link("film_planets", swapiKey(pk), swapiPlanet(id) ?? undefined);
  for (const id of f.species ?? []) link("film_species", swapiKey(pk), swapiKey(id));
  for (const id of f.starships ?? []) link("film_starships", swapiKey(pk), swapiKey(id));
  for (const id of f.vehicles ?? []) link("film_vehicles", swapiKey(pk), swapiKey(id));
}

// ---------------------------------------------------------------------------
// 3. Match Wikidata items to SWAPI records, and add the rest as new records
// ---------------------------------------------------------------------------

/** Wikidata id -> key of the draft it ended up in. */
const keyOfItem = new Map<string, string>();
const unmatchedSwapi: Record<string, string[]> = {};
const neverMatch = new Set(curation.never_match);

/** Species names differ in number between the sources ("Ithorian" / "Ithorians"). */
const matchName = (resource: ResourceName, name: string) =>
  resource === "species" ? normalize(name).replace(/s$/, "") : normalize(name);

/** Starships and vehicles are matched as one pool: the sources do not always agree on which is which. */
const poolOf = (resource: ResourceName): ResourceName[] =>
  resource === "starships" || resource === "vehicles" ? ["starships", "vehicles"] : [resource];

// First every SWAPI record looks for its Wikidata item...
for (const resource of RESOURCE_NAMES) {
  const items = [...wikidataResource].filter(([, r]) => poolOf(resource).includes(r)).map(([id]) => entities.get(id)!);
  // Best known first, so an ambiguous name goes to the item most people mean.
  items.sort((a, b) => notabilityOf(b.id) - notabilityOf(a.id) || a.id.localeCompare(b.id));

  const byLabel = new Map<string, WikidataEntity>();
  const byAlias = new Map<string, WikidataEntity>();
  for (const item of items) {
    if (neverMatch.has(item.id)) continue;
    const label = matchName(resource, item.label!);
    if (!byLabel.has(label)) byLabel.set(label, item);
    for (const alias of item.aliases) {
      const key = matchName(resource, alias);
      if (!byAlias.has(key)) byAlias.set(key, item);
    }
  }

  const curated = curation.matches[resource] ?? {};
  const reserved = new Set<string>(Object.values(curated));
  for (const draft of drafts[resource].values()) {
    const pk = String(draft.values.swapi_id);
    const name = matchName(resource, String(draft.values[RESOURCES[resource].title]));
    let item = curated[pk] ? entities.get(curated[pk]) : undefined;
    if (curated[pk] && !item) throw new Error(`Curated match ${resource}/${pk} -> ${curated[pk]} is not in the snapshot.`);
    if (!item) {
      const candidate = byLabel.get(name) ?? byAlias.get(name);
      if (candidate && !reserved.has(candidate.id)) item = candidate;
    }
    if (!item || keyOfItem.has(item.id)) {
      (unmatchedSwapi[resource] ??= []).push(String(draft.values[RESOURCES[resource].title]));
      continue;
    }
    draft.entity = item;
    keyOfItem.set(item.id, draft.key);
    wikidataResource.set(item.id, resource);
  }
}

// ...then every Wikidata item nobody claimed becomes a record of its own.
for (const [id, resource] of wikidataResource) {
  if (keyOfItem.has(id)) continue;
  drafts[resource].set(id, { key: id, values: {}, aliases: new Set(), sources: new Set(), entity: entities.get(id)! });
  keyOfItem.set(id, id);
}

/** The draft key of a Wikidata item, if the item is in the given resource. */
const keyIn = (resource: ResourceName, id: string): string | undefined =>
  wikidataResource.get(id) === resource ? keyOfItem.get(id) : undefined;

// ---------------------------------------------------------------------------
// 4. Merge Wikidata facts into the drafts
// ---------------------------------------------------------------------------

/** Sets a value only if the draft has none: for facts where SWAPI is the better source. */
const fill = (draft: Draft, column: string, value: Value) => {
  if (value !== null && (draft.values[column] ?? null) === null) draft.values[column] = value;
};
/** Sets a value whenever Wikidata has one: for facts where Wikidata is the better source. */
const prefer = (draft: Draft, column: string, value: Value) => {
  if (value !== null) draft.values[column] = value;
};

const conflicts: string[] = [];
const noteConflict = (draft: Draft, column: string, wikidata: Value) => {
  const current = draft.values[column] ?? null;
  if (current !== null && wikidata !== null && String(current).toLowerCase() !== String(wikidata).toLowerCase()) {
    conflicts.push(`${draft.entity?.label} ${column}: swapi=${current} wikidata=${wikidata}`);
  }
};

function wookieepediaUrl(entity: WikidataEntity): string | null {
  const titles = strings(entity, "P6262")
    .filter(id => id.startsWith("starwars:"))
    .map(id => id.slice("starwars:".length));
  // An article with a "/Legends" twin has its current-canon version at the plain title.
  const title = titles.find(t => !t.endsWith("/Legends")) ?? titles[0];
  return title ? `https://starwars.fandom.com/wiki/${encodeURI(title)}` : null;
}

const GENDERS: Record<string, string> = { "male organism": "male", "female organism": "female" };
function gender(entity: WikidataEntity): string | null {
  const values = [...new Set(entityIds(entity, "P21").map(id => labelOf(id)).filter(Boolean).map(l => GENDERS[l!] ?? l!))];
  // Where Wikidata lists a plain "male" or "female" next to something else, the plain one is the statement about the character.
  return values.find(v => v === "male" || v === "female") ?? values[0] ?? null;
}

const colour = (entity: WikidataEntity, property: string) =>
  labelsOf(entity, [property], 3)?.replace(/ hair/g, "").replace(/gray/g, "grey") ?? null;

/** Wikidata classes that stand for a species SWAPI already has. */
const SPECIES_CLASSES: Record<string, string> = {
  Q15632617: swapiKey(1), // fictional human -> Human
  Q52383: swapiKey(2), // droid -> Droid
  Q52377: swapiKey(2), // battle droid
  Q8770760: swapiKey(2), // astromech droid
};

/** Credits a character, planet or ship to the films and series a "present in work" statement names. */
function linkAppearances(draft: Draft, workIds: string[], filmTable: string | null, seriesTable: string | null) {
  for (const work of workIds) {
    const film = keyIn("films", work);
    const series = keyIn("series", work) ?? keyIn("series", partOfSeries[work] ?? "");
    if (film && filmTable) link(filmTable, film, draft.key);
    if (series && seriesTable) link(seriesTable, series, draft.key);
  }
}

for (const resource of RESOURCE_NAMES) {
  const title = RESOURCES[resource].title;
  for (const draft of drafts[resource].values()) {
    const entity = draft.entity;
    if (!entity) continue;
    draft.sources.add("wikidata");

    // Wikidata's label is the name, except for the six films SWAPI has, which keep their short titles.
    // Whichever name loses stays findable as an alias.
    const swapiName = draft.values[title] as string | undefined;
    const name = resource === "films" && swapiName ? swapiName : entity.label!;
    draft.values[title] = name;
    for (const alias of [swapiName, entity.label!, ...entity.aliases]) {
      if (alias && normalize(alias) !== normalize(name)) draft.aliases.add(alias);
    }

    const databank = strings(entity, "P3798")[0];
    Object.assign(draft.values, {
      description: entity.description,
      wikidata_id: entity.id,
      wikipedia_url: entity.wikipedia ? `https://en.wikipedia.org/wiki/${encodeURI(entity.wikipedia.replace(/ /g, "_"))}` : null,
      wookieepedia_url: wookieepediaUrl(entity),
      databank_url: databank ? `https://www.starwars.com/databank/${databank}` : null,
      notability: notabilityOf(entity.id),
    });
    const appearances = [...entityIds(entity, "P1441"), ...entityIds(entity, "P4584")];

    switch (resource) {
      case "films": {
        const types = entityIds(entity, "P31");
        prefer(draft, "format", types.includes("Q202866") ? "animated" : types.includes("Q506240") ? "television film" : "live action");
        fill(draft, "episode_id", curation.episode_ids[entity.id] ?? null);
        const released = earliestDate(entity, "P577");
        // SWAPI has exact release dates; Wikidata sometimes only the year.
        if (released && released.length >= String(draft.values.release_date ?? "").length) prefer(draft, "release_date", released);
        prefer(draft, "director", labelsOf(entity, ["P57"], 4));
        prefer(draft, "producer", labelsOf(entity, ["P162"], 6));
        prefer(draft, "writer", labelsOf(entity, ["P58"], 6));
        prefer(draft, "composer", labelsOf(entity, ["P86"], 3));
        prefer(draft, "runtime", quantity(entity, "P2047"));
        prefer(draft, "box_office", quantity(entity, "P2142"));
        const imdb = strings(entity, "P345")[0];
        prefer(draft, "imdb_url", imdb ? `https://www.imdb.com/title/${imdb}/` : null);
        for (const id of entityIds(entity, "P674")) link("film_characters", draft.key, keyIn("people", id));
        for (const id of entityIds(entity, "P840")) {
          link("film_planets", draft.key, keyIn("planets", id));
          link("film_starships", draft.key, keyIn("starships", id));
        }
        break;
      }
      case "series": {
        prefer(draft, "format", entityIds(entity, "P31").some(t => t === "Q117467246" || t === "Q113671041") ? "animated" : "live action");
        prefer(draft, "creator", labelsOf(entity, ["P170"], 4));
        prefer(draft, "network", labelsOf(entity, ["P449"], 3));
        prefer(draft, "first_aired", earliestDate(entity, "P580") ?? earliestDate(entity, "P577"));
        prefer(draft, "last_aired", earliestDate(entity, "P582"));
        prefer(draft, "seasons", quantity(entity, "P2437", true));
        prefer(draft, "episodes", quantity(entity, "P1113", true));
        const imdb = strings(entity, "P345")[0];
        prefer(draft, "imdb_url", imdb ? `https://www.imdb.com/title/${imdb}/` : null);
        for (const id of entityIds(entity, "P674")) link("series_characters", draft.key, keyIn("people", id));
        for (const id of entityIds(entity, "P840")) link("series_planets", draft.key, keyIn("planets", id));
        break;
      }
      case "people": {
        const wikidataGender = gender(entity);
        noteConflict(draft, "gender", wikidataGender);
        prefer(draft, "gender", wikidataGender);
        const height = round((quantity(entity, "P2048") ?? NaN) * 100 || null, 1);
        noteConflict(draft, "height", height);
        prefer(draft, "height", height);
        const mass = round(quantity(entity, "P2067"), 1);
        noteConflict(draft, "mass", mass);
        prefer(draft, "mass", mass);
        fill(draft, "hair_color", colour(entity, "P1884"));
        fill(draft, "eye_color", colour(entity, "P1340"));
        prefer(draft, "occupation", labelsOf(entity, ["P106"], 5));
        prefer(draft, "affiliation", labelsOf(entity, ["P463"], 6));
        prefer(draft, "performer", labelsOf(entity, ["P175", "P725"], 6));
        const home = entityIds(entity, "P1165").map(id => keyIn("planets", id)).find(Boolean);
        if (home) homeworldKey.set(draft, home);
        for (const type of entityIds(entity, "P31")) {
          link("person_species", draft.key, SPECIES_CLASSES[type] ?? keyIn("species", type));
        }
        linkAppearances(draft, appearances, "film_characters", "series_characters");
        break;
      }
      case "planets": {
        prefer(draft, "body_type", entityIds(entity, "P31").includes("Q17480853") ? "moon" : "planet");
        const grid = entityIds(entity, "P276").map(id => labelOf(id)).find(l => l && /^[A-Z]-\d+$/.test(l));
        prefer(draft, "grid_square", grid ?? null);
        const diameter = round((quantity(entity, "P2386") ?? NaN) / 1000 || null, 0);
        noteConflict(draft, "diameter", diameter);
        prefer(draft, "diameter", diameter);
        fill(draft, "population", quantity(entity, "P1082", true));
        linkAppearances(draft, appearances, "film_planets", "series_planets");
        break;
      }
      case "species": {
        fill(draft, "average_height", round((quantity(entity, "P2048") ?? NaN) * 100 || null, 0));
        const home = entityIds(entity, "P1165").map(id => keyIn("planets", id)).find(Boolean);
        if (home && !homeworldKey.has(draft)) homeworldKey.set(draft, home);
        linkAppearances(draft, appearances, "film_species", null);
        break;
      }
      case "starships":
      case "vehicles": {
        fill(draft, "manufacturer", labelsOf(entity, ["P176"], 3));
        fill(draft, "length", round(quantity(entity, "P2043"), 1));
        linkAppearances(draft, appearances, resource === "starships" ? "film_starships" : "film_vehicles", null);
        break;
      }
    }
  }
}

// Saga films are known by their short titles: "The Empire Strikes Back", not the full marquee.
for (const draft of drafts.films.values()) {
  if (draft.values.episode_id == null) continue;
  const full = String(draft.values.title);
  const short = full.replace(/^Star Wars:?\s*(Episode [IVX]+\s*[–:-]\s*)?/, "").trim();
  if (short && short !== full) {
    draft.values.title = short;
    draft.aliases.add(full);
  }
}
// A name is not its own alias.
for (const resource of RESOURCE_NAMES) {
  for (const draft of drafts[resource].values()) {
    const name = normalize(String(draft.values[RESOURCES[resource].title]));
    for (const alias of draft.aliases) if (normalize(alias) === name) draft.aliases.delete(alias);
  }
}
// ---------------------------------------------------------------------------
// 5. Curated corrections
// ---------------------------------------------------------------------------

for (const override of curation.overrides) {
  const draft = [...drafts[override.resource].values()].find(
    d =>
      (override.wikidata_id !== undefined && d.values.wikidata_id === override.wikidata_id) ||
      (override.swapi_id !== undefined && d.values.swapi_id === override.swapi_id),
  );
  if (!draft) throw new Error(`Override matches nothing: ${JSON.stringify(override)}`);
  Object.assign(draft.values, override.set);
  draft.sources.add("curated");
}

// ---------------------------------------------------------------------------
// 6. Assign ids and write the database
// ---------------------------------------------------------------------------

const idsFile = Bun.file(path.join(DIR, "ids.json"));
const idLock: Record<string, Record<string, number>> = (await idsFile.exists()) ? await idsFile.json() : {};
const idOf = Object.fromEntries(RESOURCE_NAMES.map(name => [name, new Map<string, number>()])) as Record<
  ResourceName,
  Map<string, number>
>;

for (const resource of RESOURCE_NAMES) {
  const lock = (idLock[resource] ??= {});
  const all = [...drafts[resource].values()];
  // A record SWAPI knows keeps its SWAPI id, so links to /people/1/ mean the same thing everywhere.
  for (const draft of all) {
    if (draft.key.startsWith("swapi:")) idOf[resource].set(draft.key, Number(draft.key.slice(6)));
  }
  // New records start above SWAPI's range. Their ids are remembered by Wikidata id.
  let next = Math.max(1000, ...Object.values(lock)) + 1;
  const fresh = all.filter(d => !d.key.startsWith("swapi:")).sort((a, b) => Number(a.key.slice(1)) - Number(b.key.slice(1)));
  for (const draft of fresh) {
    lock[draft.key] ??= next++;
    idOf[resource].set(draft.key, lock[draft.key]!);
  }
  idLock[resource] = Object.fromEntries(Object.entries(lock).sort(([a], [b]) => Number(a.slice(1)) - Number(b.slice(1))));
}
await Bun.write(idsFile, JSON.stringify(idLock, null, 1) + "\n");

await rm(DB_PATH, { force: true });
const db = new Database(DB_PATH);
db.exec("PRAGMA journal_mode = OFF; PRAGMA page_size = 4096;");
db.exec(toDDL());

const insertAll = db.transaction(() => {
  for (const resource of RESOURCE_NAMES) {
    const columns = RESOURCES[resource].columns.map(c => c.name);
    const insert = db.prepare(
      `INSERT INTO ${resource} (id, ${columns.join(", ")}) VALUES (?, ${columns.map(() => "?").join(", ")})`,
    );
    const rows = [...drafts[resource].values()].sort((a, b) => idOf[resource].get(a.key)! - idOf[resource].get(b.key)!);
    for (const draft of rows) {
      const home = homeworldKey.get(draft);
      const values: Record<string, Value> = {
        ...draft.values,
        aliases: [...draft.aliases].sort().join(", ") || null,
        homeworld_id: home ? (idOf.planets.get(home) ?? null) : null,
        notability: draft.values.notability ?? 0,
        sources: ["wikidata", "swapi", "curated"].filter(s => draft.sources.has(s)).join(","),
      };
      insert.run(idOf[resource].get(draft.key)!, ...columns.map(c => values[c] ?? null));
    }
  }
  for (const j of JUNCTIONS) {
    const insert = db.prepare(`INSERT OR IGNORE INTO ${j.table} (${j.left.column}, ${j.right.column}) VALUES (?, ?)`);
    const pairs = [...links[j.table]!]
      .map(pair => {
        const [left, right] = pair.split(" ") as [string, string];
        return [idOf[j.left.resource].get(left), idOf[j.right.resource].get(right)] as const;
      })
      .filter((p): p is readonly [number, number] => p[0] !== undefined && p[1] !== undefined)
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const pair of pairs) insert.run(pair[0], pair[1]);
  }
  const meta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
  meta.run("name", "Star Wars Explorer dataset");
  meta.run("schema_version", String(SCHEMA_VERSION));
  meta.run("built", manifest.fetched);
  meta.run(
    "sources",
    JSON.stringify([
      { name: "Wikidata", url: manifest.wikidata.url, license: manifest.wikidata.license, snapshot: manifest.fetched },
      { name: "SWAPI", url: manifest.swapi.url, license: manifest.swapi.license, note: manifest.swapi.note },
    ]),
  );
});
insertAll();
db.exec("VACUUM;");

const counts = Object.fromEntries(
  RESOURCE_NAMES.map(name => [name, (db.query(`SELECT COUNT(*) AS n FROM ${name}`).get() as { n: number }).n]),
);
const linkCounts = Object.fromEntries(
  JUNCTIONS.map(j => [j.table, (db.query(`SELECT COUNT(*) AS n FROM ${j.table}`).get() as { n: number }).n]),
);
db.close();

await Bun.write(
  path.join(DIR, "schema.sql"),
  `-- Schema of galaxy.sqlite, version ${SCHEMA_VERSION}.\n-- Generated from src/data/schema.ts by \`bun run data:build\`. Do not edit by hand.\n\n${toDDL()}`,
);

console.log(`data/galaxy.sqlite  ${(Bun.file(DB_PATH).size / 1024).toFixed(0)} kB`);
console.table(counts);
console.table(linkCounts);
if (REPORT) {
  console.log("\nSWAPI records with no Wikidata match:");
  for (const [resource, names] of Object.entries(unmatchedSwapi)) console.log(`  ${resource} (${names.length}): ${names.join(" | ")}`);
  console.log(`\nValues where the sources disagree (${conflicts.length}):`);
  for (const line of conflicts) console.log(`  ${line}`);
}
