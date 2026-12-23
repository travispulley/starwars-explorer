/**
 * How records are shown: labels, units and number formats per field name, and
 * which fields lead on a card per resource type.
 *
 * All of it is optional. A field or type this file has never heard of still
 * renders, with a label made from its name and its value as sent.
 */
import { CarFront, Clapperboard, Database, Dna, Globe, Rocket, Tv, Users, type LucideIcon } from "lucide-react";
import type { Entity, Scalar } from "@/lib/entity";

type Format = "number" | "compact" | "money" | "date" | "roman" | "era";

interface FieldStyle {
  label?: string;
  unit?: string;
  format?: Format;
}

const FIELDS: Record<string, FieldStyle> = {
  // people
  birth_year: { label: "Born", format: "era" },
  height: { unit: "cm", format: "number" },
  mass: { unit: "kg", format: "number" },
  hair_color: { label: "Hair" },
  skin_color: { label: "Skin" },
  eye_color: { label: "Eyes" },
  performer: { label: "Played by" },
  // planets
  body_type: { label: "Type" },
  grid_square: { label: "Galaxy map" },
  surface_water: { label: "Surface water", unit: "%", format: "number" },
  rotation_period: { label: "Day", unit: "hours", format: "number" },
  orbital_period: { label: "Year", unit: "days", format: "number" },
  diameter: { unit: "km", format: "number" },
  population: { format: "compact" },
  // species
  average_height: { label: "Average height", unit: "cm", format: "number" },
  average_lifespan: { label: "Lifespan", unit: "years", format: "number" },
  skin_colors: { label: "Skin" },
  hair_colors: { label: "Hair" },
  eye_colors: { label: "Eyes" },
  // films and series
  episode_id: { label: "Episode", format: "roman" },
  release_date: { label: "Released", format: "date" },
  runtime: { unit: "min", format: "number" },
  box_office: { label: "Box office", format: "money" },
  first_aired: { label: "First aired", format: "date" },
  last_aired: { label: "Last aired", format: "date" },
  // starships and vehicles
  starship_class: { label: "Class" },
  vehicle_class: { label: "Class" },
  cost_in_credits: { label: "Cost", unit: "credits", format: "compact" },
  length: { unit: "m", format: "number" },
  max_atmosphering_speed: { label: "Top speed", unit: "km/h", format: "number" },
  cargo_capacity: { label: "Cargo", unit: "kg", format: "compact" },
  hyperdrive_rating: { label: "Hyperdrive class" },
  MGLT: { label: "Sublight speed", unit: "MGLT", format: "number" },
};

/** Fields shown in their own place (or not at all) instead of the facts grid. */
const SPECIAL = new Set(["description", "aliases", "notability", "sources", "wikidata_id", "swapi_id", "opening_crawl"]);

interface TypeStyle {
  icon: LucideIcon;
  /** Singular label. */
  one: string;
  /** Fields that lead on a card, most telling first. */
  lead: string[];
}

const TYPES: Record<string, TypeStyle> = {
  films: { icon: Clapperboard, one: "film", lead: ["episode_id", "release_date", "director", "runtime", "box_office", "producer"] },
  series: { icon: Tv, one: "series", lead: ["first_aired", "network", "seasons", "episodes", "format", "creator"] },
  people: { icon: Users, one: "person", lead: ["gender", "birth_year", "height", "mass", "occupation", "performer", "eye_color"] },
  planets: { icon: Globe, one: "planet", lead: ["climate", "terrain", "population", "diameter", "grid_square", "gravity"] },
  species: { icon: Dna, one: "species", lead: ["classification", "designation", "language", "average_height", "average_lifespan"] },
  starships: { icon: Rocket, one: "starship", lead: ["starship_class", "model", "hyperdrive_rating", "length", "crew", "manufacturer"] },
  vehicles: { icon: CarFront, one: "vehicle", lead: ["vehicle_class", "model", "length", "crew", "max_atmosphering_speed", "manufacturer"] },
};

export const typeIcon = (type: string): LucideIcon => TYPES[type]?.icon ?? Database;
export const typeSingular = (type: string): string => TYPES[type]?.one ?? type.replace(/s$/, "");

/** `hair_color` -> "Hair color". */
export function humanize(key: string): string {
  const words = key.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const fieldLabel = (key: string): string => FIELDS[key]?.label ?? humanize(key);

/** A relation's name as words: `first_appearances` -> "first appearances". */
export const relationLabel = (key: string): string => key.replace(/_/g, " ");

/** Plurals that do not lose an "s" in the singular. */
const SINGULAR: Record<string, string> = { people: "person", species: "species", series: "series" };

/** A relation with its count, as it reads on a card: "5 films", "1 planet", "homeworld". */
export function relationCount(key: string, count: number): string {
  const label = relationLabel(key);
  if (count !== 1) return `${count} ${label}`;
  if (SINGULAR[label]) return `1 ${SINGULAR[label]}`;
  // A relation named in the singular ("homeworld") holds one thing by nature, so the count would be noise.
  return label.endsWith("s") ? `1 ${label.slice(0, -1)}` : label;
}

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A plain number, or null if the value is not one ("30-165", "1 standard"). */
function toNumber(value: Scalar): number | null {
  if (typeof value === "number") return value;
  if (typeof value !== "string" || !/^-?[\d,]+(\.\d+)?$/.test(value.trim())) return null;
  return Number(value.replace(/,/g, ""));
}

/** "1977-05-25" -> "25 May 1977". Partial dates stay partial. Read as text, so no time zone can shift the day. */
function formatDate(value: string): string {
  const match = value.match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
  if (!match) return value;
  const [, year, month, day] = match;
  const monthName = month ? MONTHS[Number(month) - 1] : undefined;
  if (day && monthName) return `${Number(day)} ${monthName} ${year}`;
  return monthName ? `${monthName} ${year}` : year!;
}

/** A field's value as text for a reader, with its unit. */
export function formatField(key: string, value: Scalar): string {
  if (value === null) return "";
  const style = FIELDS[key] ?? {};
  const number = toNumber(value);

  if (style.format === "date") return formatDate(String(value));
  // "19BBY" -> "19 BBY": years before or after the Battle of Yavin.
  if (style.format === "era") return String(value).replace(/^([\d.]+)\s*(BBY|ABY)$/i, "$1 $2");
  if (style.format === "roman" && number !== null) return ROMAN[number] ?? String(number);
  if (number === null) return String(value);

  let text: string;
  if (style.format === "money") {
    text = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(number);
  } else if (style.format === "compact" && Math.abs(number) >= 1e6) {
    text = new Intl.NumberFormat("en-US", { notation: "compact", compactDisplay: "long", maximumFractionDigits: 1 }).format(number);
  } else if (style.format) {
    text = number.toLocaleString("en-US", { maximumFractionDigits: 2 });
  } else {
    text = String(value);
  }
  return style.unit ? `${text} ${style.unit}` : text;
}

export interface Fact {
  key: string;
  label: string;
  text: string;
}

const isLink = (key: string) => key.endsWith("_url");

/** Every field with a value, in the API's order, ready to print. */
export function facts(entity: Entity): Fact[] {
  return Object.entries(entity.fields)
    .filter(([key, value]) => value !== null && !SPECIAL.has(key) && !isLink(key))
    .map(([key, value]) => ({ key, label: fieldLabel(key), text: formatField(key, value) }));
}

/** The few facts a card leads with: the type's most telling fields that have a value, then whatever else there is. */
export function leadFacts(entity: Entity, max = 4): Fact[] {
  const all = facts(entity);
  const lead = TYPES[entity.ref.type]?.lead ?? [];
  const ranked = [...all].sort((a, b) => rank(lead, a.key) - rank(lead, b.key));
  return ranked.slice(0, max);
}
const rank = (lead: string[], key: string) => (lead.includes(key) ? lead.indexOf(key) : lead.length);

/** Sites a record may link to by name. A link is only called "Wikipedia" if it goes to Wikipedia. */
const LINK_SITES: Record<string, { label: string; domain: string }> = {
  wikipedia_url: { label: "Wikipedia", domain: "wikipedia.org" },
  wookieepedia_url: { label: "Wookieepedia", domain: "fandom.com" },
  databank_url: { label: "StarWars.com Databank", domain: "starwars.com" },
  imdb_url: { label: "IMDb", domain: "imdb.com" },
};

export interface OutLink {
  label: string;
  href: string;
}

/**
 * Links to read more elsewhere. The values come from whichever API is in use,
 * so only http(s) addresses are offered, and a link that does not go where
 * its field name says is labelled with the host it really goes to.
 */
export function outLinks(entity: Entity): OutLink[] {
  const links: OutLink[] = [];
  for (const [key, value] of Object.entries(entity.fields)) {
    if (!isLink(key) || typeof value !== "string") continue;
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") continue;
    const site = LINK_SITES[key];
    const onSite = site && (url.hostname === site.domain || url.hostname.endsWith(`.${site.domain}`));
    links.push({ label: onSite ? site.label : url.hostname, href: url.href });
  }
  const wikidata = entity.fields.wikidata_id;
  if (typeof wikidata === "string" && /^Q\d+$/.test(wikidata)) {
    links.push({ label: "Wikidata", href: `https://www.wikidata.org/wiki/${wikidata}` });
  }
  return links;
}

const text = (entity: Entity, key: string) => (typeof entity.fields[key] === "string" ? (entity.fields[key] as string) : null);

export const description = (entity: Entity) => text(entity, "description");
export const aliases = (entity: Entity) => text(entity, "aliases");

const SOURCE_NAMES: Record<string, string> = { wikidata: "Wikidata", swapi: "SWAPI", curated: "hand-checked corrections" };

/** "Wikidata, SWAPI and hand-checked corrections", from the record's `sources` field. */
export function provenance(entity: Entity): string | null {
  const names = (text(entity, "sources") ?? "")
    .split(",")
    .map(s => SOURCE_NAMES[s.trim()])
    .filter((name): name is string => Boolean(name));
  if (!names.length) return null;
  return names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
