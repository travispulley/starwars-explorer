#!/usr/bin/env bun
/**
 * Refreshes the raw source snapshots under data/sources/.
 *
 *   bun run data:fetch
 *
 * This is the only step that touches the network. `data/build.ts` then turns
 * the committed snapshots into the SQLite file, offline and deterministically.
 *
 * Sources
 *   - Wikidata (CC0): entity statements, fetched through the public SPARQL
 *     endpoint and the wbgetentities API.
 *   - SWAPI fixtures (BSD-3-Clause): the classic six-resource dataset, used as
 *     a gap filler for technical stats Wikidata does not carry.
 */
import { mkdir } from "node:fs/promises";
import path from "node:path";

const OUT = path.join(import.meta.dir, "sources");
const USER_AGENT = "galaxy-dataset-builder/1.0 (bun)";
const SPARQL = "https://query.wikidata.org/sparql";
const WD_API = "https://www.wikidata.org/w/api.php";
/** Pause after every live request. Wikimedia asks anonymous clients to go slowly. */
const REQUEST_GAP_MS = 1500;
const SWAPI_FIXTURES = "https://raw.githubusercontent.com/Juriy/swapi/master/resources/fixtures";

/** Items that belong to the Star Wars franchise (Q462) or its narrative universe (Q19786052). */
const IN_SCOPE = `{ ?i wdt:P8345 wd:Q462 } UNION { ?i wdt:P1080 wd:Q19786052 } UNION { ?i wdt:P1434 wd:Q19786052 }`;

/** Membership queries: which Wikidata items go in which resource. */
export const MEMBERSHIP: Record<string, string> = {
  // Anything that is (a subclass of) a fictional character.
  people: `${IN_SCOPE} ?i wdt:P31/wdt:P279* wd:Q95074 .`,
  // Star Wars planet, fictional planet, fictional moon.
  planets: `${IN_SCOPE} ?i wdt:P31 ?t . VALUES ?t { wd:Q108059870 wd:Q2775969 wd:Q17480853 }`,
  // Fictional species and its subclasses (humanoid species, species of animal, ...).
  species: `${IN_SCOPE} ?i wdt:P31/wdt:P279* wd:Q21192438 .`,
  // Film, animated film, television film.
  films: `{ ?i wdt:P8345 wd:Q462 } UNION { ?i wdt:P179 wd:Q22092344 } ?i wdt:P31 ?t . VALUES ?t { wd:Q11424 wd:Q202866 wd:Q506240 }`,
  // Television series, animated series, miniseries.
  series: `?i wdt:P8345 wd:Q462 ; wdt:P31 ?t . VALUES ?t { wd:Q5398426 wd:Q117467246 wd:Q1259759 wd:Q113671041 }`,
  // Fictional spacecraft and spacecraft classes.
  starships: `${IN_SCOPE} ?i wdt:P31 ?t . ?t wdt:P279* wd:Q14637321 .`,
  starship_classes: `${IN_SCOPE} ?i wdt:P31 wd:Q18039177 .`,
  // Fictional vehicles that are not spacecraft are sorted out in the build step.
  vehicles: `${IN_SCOPE} ?i wdt:P31 ?t . ?t wdt:P279* wd:Q20871196 .`,
};

/** Statements kept in the snapshot. Everything else on an entity is dropped. */
export const KEPT_PROPERTIES = [
  "P31", "P279", // instance of, subclass of
  "P21", "P2048", "P2067", "P1340", "P1884", // gender, height, mass, eye colour, hair colour
  "P1165", "P19", "P20", "P106", "P463", // home world, birthplace, deathplace, occupation, member of
  "P175", "P725", "P170", // performer, voice actor, creator
  "P1441", "P4584", // present in work, first appearance
  "P22", "P25", "P26", "P40", "P3373", "P1066", // father, mother, spouse, child, sibling, student of
  "P397", "P276", "P131", "P2386", "P1082", "P36", // parent body, location, located in, diameter, population, capital
  "P57", "P162", "P58", "P86", "P577", "P2047", "P2142", // director, producer, writer, composer, date, duration, box office
  "P674", "P840", "P179", "P155", "P156", // characters, narrative location, series, follows, followed by
  "P580", "P582", "P1113", "P2437", "P449", // start, end, episodes, seasons, broadcaster
  "P176", "P2043", "P137", // manufacturer, length, operator
  "P345", "P3798", "P6262", // IMDb ID, StarWars.com Databank ID, Fandom article ID
];

type Json = Record<string, any>;

const CACHE = path.join(import.meta.dir, ".cache");

/**
 * POSTs a form and returns the JSON reply. Replies are cached on disk for the
 * day, so an interrupted run resumes without asking for the same thing twice.
 * A 429 or 5xx waits for the server's Retry-After (at least 30 s) and retries.
 */
async function getJson(url: string, params: Record<string, string>): Promise<Json> {
  const body = new URLSearchParams(params);
  const day = new Date().toISOString().slice(0, 10);
  const key = new Bun.CryptoHasher("sha1").update(`${day} ${url} ${body}`).digest("hex");
  const cached = Bun.file(path.join(CACHE, `${key}.json`));
  if (await cached.exists()) return (await cached.json()) as Json;

  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      body,
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    });
    if (res.ok) {
      const json = (await res.json()) as Json;
      if (json.error?.code === "maxlag") {
        await Bun.sleep(10_000);
        continue;
      }
      await mkdir(CACHE, { recursive: true });
      await Bun.write(cached, JSON.stringify(json));
      await Bun.sleep(REQUEST_GAP_MS);
      return json;
    }
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= 8) throw new Error(`${url} -> ${res.status} ${await res.text()}`);
    const wait = Math.max(Number(res.headers.get("retry-after")) || 0, 30) * attempt;
    console.log(`\n  ${res.status} from ${new URL(url).host}, waiting ${wait}s`);
    await Bun.sleep(wait * 1000);
  }
}

async function sparql(query: string): Promise<Record<string, string>[]> {
  const json = await getJson(SPARQL, { query, format: "json" });
  return json.results.bindings.map((row: Json) =>
    Object.fromEntries(Object.entries(row).map(([key, cell]: [string, any]) => [key, cell.value])),
  );
}

const qid = (uri: string) => uri.slice(uri.lastIndexOf("/") + 1);

/** Reduces a Wikidata statement value to something small and stable. */
function simplifyValue(snak: Json): unknown {
  if (snak.snaktype !== "value") return undefined;
  const { type, value } = snak.datavalue;
  switch (type) {
    case "wikibase-entityid":
      return value.id;
    case "quantity":
      return { amount: Number(value.amount), unit: value.unit === "1" ? null : qid(value.unit) };
    case "time":
      return { time: value.time, precision: value.precision };
    case "monolingualtext":
      return value.text;
    case "string":
      return value;
    default:
      return undefined;
  }
}

/** Best-ranked values per property: preferred statements if any, else normal ones. */
function simplifyClaims(claims: Json, keep: Set<string>): Json {
  const out: Json = {};
  for (const property of Object.keys(claims).sort()) {
    if (!keep.has(property)) continue;
    const statements = claims[property].filter((s: Json) => s.rank !== "deprecated");
    const preferred = statements.filter((s: Json) => s.rank === "preferred");
    const values = (preferred.length ? preferred : statements)
      .map((s: Json) => simplifyValue(s.mainsnak))
      .filter((v: unknown) => v !== undefined);
    if (values.length) out[property] = values;
  }
  return out;
}

async function getEntities(ids: string[], props: string, keep: Set<string>): Promise<Json[]> {
  const entities: Json[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    const json = await getJson(WD_API, {
      action: "wbgetentities",
      ids: batch.join("|"),
      props,
      // Wikidata keeps a name that is the same in every language under "mul", not "en".
      languages: "en|mul",
      sitefilter: "enwiki",
      format: "json",
      maxlag: "5",
    });
    for (const id of batch) {
      const entity = json.entities?.[id];
      if (!entity || entity.missing !== undefined) continue;
      entities.push({
        id: entity.id, // a redirect resolves to its target id
        label: entity.labels?.en?.value ?? entity.labels?.mul?.value ?? null,
        description: entity.descriptions?.en?.value ?? null,
        aliases: [...(entity.aliases?.en ?? []), ...(entity.aliases?.mul ?? [])].map((a: Json) => a.value),
        wikipedia: entity.sitelinks?.enwiki?.title ?? null,
        claims: simplifyClaims(entity.claims ?? {}, keep),
      });
    }
    process.stdout.write(`\r  ${Math.min(i + 50, ids.length)}/${ids.length}`);
  }
  process.stdout.write("\n");
  return entities;
}

async function write(file: string, data: unknown) {
  const target = path.join(OUT, file);
  await mkdir(path.dirname(target), { recursive: true });
  await Bun.write(target, JSON.stringify(data, null, 1) + "\n");
}

async function fetchWikidata() {
  const keep = new Set(KEPT_PROPERTIES);
  const membership: Record<string, Record<string, number>> = {};
  const all = new Set<string>();

  for (const [resource, where] of Object.entries(MEMBERSHIP)) {
    const rows = await sparql(
      `SELECT DISTINCT ?i ?links WHERE { ${where} ?i wikibase:sitelinks ?links . }`,
    );
    membership[resource] = Object.fromEntries(
      rows.map(r => [qid(r.i!), Number(r.links)] as const).sort(([a], [b]) => a.localeCompare(b)),
    );
    for (const id of Object.keys(membership[resource])) all.add(id);
    console.log(`${resource}: ${rows.length} items`);
  }

  // Episodes and seasons, so "present in work: <episode>" can be credited to its series.
  const episodeRows = await sparql(
    `SELECT DISTINCT ?ep ?series WHERE {
       ?series wdt:P8345 wd:Q462 ; wdt:P31 ?t . VALUES ?t { wd:Q5398426 wd:Q117467246 wd:Q1259759 wd:Q113671041 }
       { ?ep wdt:P179 ?series } UNION { ?ep wdt:P4908/wdt:P179 ?series } UNION { ?ep wdt:P361 ?series }
     }`,
  );
  const partOf = Object.fromEntries(
    episodeRows.map(r => [qid(r.ep!), qid(r.series!)] as const).sort(([a], [b]) => a.localeCompare(b)),
  );
  console.log(`episodes/seasons mapped to a series: ${episodeRows.length}`);

  console.log("fetching entities");
  const entities = await getEntities([...all].sort(), "labels|descriptions|aliases|claims|sitelinks", keep);

  // Labels for everything the entities point at (colours, actors, studios, ...).
  const known = new Set(entities.map(e => e.id));
  const referenced = new Set<string>();
  for (const entity of entities) {
    for (const values of Object.values(entity.claims) as unknown[][]) {
      for (const value of values) {
        if (typeof value === "string" && /^Q\d+$/.test(value) && !known.has(value)) referenced.add(value);
        const unit = (value as Json)?.unit;
        if (typeof unit === "string") referenced.add(unit);
      }
    }
  }
  console.log("fetching labels of referenced items");
  const refs = await getEntities([...referenced].sort(), "labels|claims", new Set(["P31", "P279"]));
  const labels = Object.fromEntries(refs.map(r => [r.id, { label: r.label, ...r.claims }]));

  await write("wikidata/membership.json", membership);
  await write("wikidata/part-of-series.json", partOf);
  await write("wikidata/entities.json", entities.sort((a, b) => a.id.localeCompare(b.id)));
  await write("wikidata/labels.json", labels);
  return { entities: entities.length, labels: refs.length };
}

async function fetchSwapi() {
  const files = ["films", "people", "planets", "species", "starships", "vehicles", "transport"];
  for (const file of files) {
    const res = await fetch(`${SWAPI_FIXTURES}/${file}.json`, { headers: { "User-Agent": USER_AGENT } });
    if (!res.ok) throw new Error(`SWAPI fixture ${file}: ${res.status}`);
    const rows = (await res.json()) as Json[];
    // The opening crawls are verbatim film text, not facts. They are not redistributed.
    for (const row of rows) delete row.fields.opening_crawl;
    for (const row of rows) {
      delete row.fields.created;
      delete row.fields.edited;
    }
    await write(`swapi/${file}.json`, rows);
    console.log(`swapi/${file}: ${rows.length} rows`);
  }
}

const wikidata = await fetchWikidata();
await fetchSwapi();
await write("manifest.json", {
  fetched: new Date().toISOString().slice(0, 10),
  wikidata: {
    license: "CC0-1.0",
    url: "https://www.wikidata.org/",
    ...wikidata,
  },
  swapi: {
    license: "BSD-3-Clause",
    url: "https://github.com/Juriy/swapi",
    note: "Fixtures of the original SWAPI project. Opening crawls removed.",
  },
});
console.log("done");
