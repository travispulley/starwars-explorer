/**
 * The app's view of a record, whatever API it came from.
 *
 * A SWAPI-shaped record is a flat JSON object in which some strings happen to
 * be URLs of other records. `toEntity` sorts that out once, at the edge, so the
 * UI never has to guess: it gets a title, plain fields, and named relations.
 * Nothing here is specific to a resource type, which is what lets the app
 * browse any SWAPI-compatible endpoint, including types it has never seen.
 */

/** Points at one record of a source: `{ type: "people", id: "1" }`. */
export interface Ref {
  type: string;
  id: string;
}

export type Scalar = string | number | null;

export interface Entity {
  ref: Ref;
  title: string;
  /** Scalar fields in the order the API sent them. Missing values are null. */
  fields: Record<string, Scalar>;
  /** Related records by relation name. A single reference (`homeworld`) is a list of one. */
  relations: Record<string, Ref[]>;
}

export const refKey = (ref: Ref) => `${ref.type}/${ref.id}`;

/** Parses `people/1`, the form used in the address bar. */
export function parseRefKey(key: string): Ref | null {
  const match = key.match(/^([a-z_]+)\/(\d+)$/i);
  return match ? { type: match[1]!, id: match[2]! } : null;
}

/** Reads the record a URL points at: `https://swapi.dev/api/people/1/` -> people/1. */
export function parseRefUrl(url: unknown, types: readonly string[]): Ref | null {
  if (typeof url !== "string") return null;
  const match = url.match(/(?:^|\/)([a-z_]+)\/(\d+)\/?(?:[?#].*)?$/i);
  if (!match || !types.includes(match[1]!)) return null;
  return { type: match[1]!, id: match[2]! };
}

/** Bookkeeping fields no reader wants to see. */
const IGNORED = new Set(["url", "id", "created", "edited"]);

/** The ways SWAPI spells "we don't know". */
const MISSING = new Set(["", "unknown", "n/a", "none", "undefined"]);

function toScalar(value: unknown): Scalar {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") return MISSING.has(value.trim().toLowerCase()) ? null : value;
  if (typeof value === "boolean") return value ? "yes" : "no";
  return JSON.stringify(value);
}

/**
 * Turns a raw API record into an Entity.
 * `types` are the resource types the source serves; only URLs into those count as relations.
 */
export function toEntity(type: string, record: Record<string, unknown>, types: readonly string[]): Entity {
  const self = parseRefUrl(record.url, types);
  const ref: Ref = { type: self?.type ?? type, id: self?.id ?? String(record.id ?? "") };
  const titleKey = "name" in record ? "name" : "title" in record ? "title" : null;
  const entity: Entity = {
    ref,
    title: titleKey ? String(record[titleKey]) : `${type} ${ref.id}`,
    fields: {},
    relations: {},
  };

  for (const [key, value] of Object.entries(record)) {
    if (IGNORED.has(key) || key === titleKey) continue;
    if (Array.isArray(value)) {
      const refs = value.map(item => parseRefUrl(item, types));
      if (refs.every(Boolean)) entity.relations[key] = refs as Ref[];
      else entity.fields[key] = value.map(String).join(", ") || null;
      continue;
    }
    // A link out (`wikipedia_url`) is a field. A URL of another record is a relation.
    const related = key.endsWith("_url") ? null : parseRefUrl(value, types);
    if (related) entity.relations[key] = [related];
    else entity.fields[key] = toScalar(value);
  }
  return entity;
}
