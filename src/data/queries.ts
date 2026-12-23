/**
 * The API, as plain functions over a SQLite database.
 *
 * Nothing here knows about HTTP or the browser. The Bun server wraps these in
 * routes (`src/server/api.ts`), and the static demo calls them directly against
 * the same database file running in WebAssembly (`src/lib/sources/sqlite.ts`).
 * Both therefore return byte-identical records.
 *
 * Records are SWAPI-shaped: a related row is its URL, a list of related rows is
 * a list of URLs. Unlike SWAPI, numbers are numbers and a missing value is null.
 */
import {
  RESOURCES,
  RESOURCE_NAMES,
  SCHEMA_VERSION,
  relationsOf,
  type Column,
  type ResourceName,
} from "./schema";

export type SqlValue = string | number | null;

/** The one thing a database has to do. `bun:sqlite` and SQLite Wasm both fit. */
export interface SqlExecutor {
  all(sql: string, params?: SqlValue[]): Record<string, SqlValue>[];
}

export type ApiRecord = Record<string, SqlValue | string[]> & { id: number; url: string };

export interface ApiList {
  count: number;
  next: string | null;
  previous: string | null;
  results: ApiRecord[];
}

export interface ListOptions {
  page?: number;
  /** Rows per page. SWAPI's fixed 10 by default, at most `MAX_PAGE_SIZE`. */
  limit?: number;
  /** Every word must appear in one of the resource's searchable columns. */
  search?: string;
  /** A column name, with a leading `-` for descending. Defaults to the resource's natural order. */
  sort?: string;
  /** Only these ids. For resolving a list of related rows in one request. */
  ids?: number[];
}

export interface SearchHit {
  resource: ResourceName;
  item: ApiRecord;
}

export const DEFAULT_PAGE_SIZE = 10;
export const MAX_PAGE_SIZE = 100;
export const DEFAULT_SEARCH_SIZE = 60;

/** Best-known first; films and series in release order. */
const NATURAL_ORDER: Record<ResourceName, string> = {
  films: "release_date IS NULL, release_date, id",
  series: "first_aired IS NULL, first_aired, id",
  people: "notability DESC, name",
  planets: "notability DESC, name",
  species: "notability DESC, name",
  starships: "notability DESC, name",
  vehicles: "notability DESC, name",
};

const likePattern = (word: string) => `%${word.replace(/[\\%_]/g, "\\$&")}%`;

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function createApi(db: SqlExecutor, baseUrl = "") {
  const base = baseUrl.replace(/\/$/, "");
  const urlOf = (resource: ResourceName, id: number) => `${base}/${resource}/${id}/`;

  // Related rows come back in their target's natural order, so a film's cast leads with its stars.
  const relations = Object.fromEntries(
    RESOURCE_NAMES.map(name => [
      name,
      relationsOf(name).map(view => ({
        ...view,
        sql: `SELECT id FROM ${view.target} WHERE id IN (${view.sql}) ORDER BY ${NATURAL_ORDER[view.target]}`,
      })),
    ]),
  ) as Record<ResourceName, ReturnType<typeof relationsOf>>;

  function toRecord(resource: ResourceName, row: Record<string, SqlValue>): ApiRecord {
    const id = row.id as number;
    const record: Record<string, SqlValue | string[]> = { id };
    for (const column of RESOURCES[resource].columns) {
      const value = row[column.name] ?? null;
      if (column.references) {
        record[column.as ?? column.name] = value === null ? null : urlOf(column.references, value as number);
      } else {
        record[column.name] = value;
      }
    }
    for (const relation of relations[resource]) {
      record[relation.as] = db.all(relation.sql, [id]).map(r => urlOf(relation.target, r.id as number));
    }
    record.url = urlOf(resource, id);
    return record as ApiRecord;
  }

  function orderBy(resource: ResourceName, sort: string | undefined): string {
    if (!sort) return NATURAL_ORDER[resource];
    const descending = sort.startsWith("-");
    const name = descending ? sort.slice(1) : sort;
    const column = name === "id" ? "id" : RESOURCES[resource].columns.find(c => (c.as ?? c.name) === name)?.name;
    if (!column) throw new ApiError(400, `Cannot sort ${resource} by "${name}".`);
    // Rows without a value sort last in either direction.
    return `${column} IS NULL, ${column}${column === "id" || isNumeric(resource, column) ? "" : " COLLATE NOCASE"}${descending ? " DESC" : ""}, id`;
  }

  function isNumeric(resource: ResourceName, column: string): boolean {
    return RESOURCES[resource].columns.find(c => c.name === column)?.type !== "text";
  }

  /** WHERE clause and its parameters for a search string: every word must match somewhere. */
  function searchFilter(resource: ResourceName, search: string) {
    const searchable = RESOURCES[resource].columns.filter(c => c.searchable).map(c => c.name);
    const words = search.trim().split(/\s+/).filter(Boolean).slice(0, 8);
    const clauses: string[] = [];
    const params: SqlValue[] = [];
    for (const word of words) {
      clauses.push(`(${searchable.map(c => `${c} LIKE ? ESCAPE '\\'`).join(" OR ")})`);
      for (const _ of searchable) params.push(likePattern(word));
    }
    return { where: clauses.join(" AND "), params };
  }

  /** Orders search results: title starts with the query, then title contains it, then anything else. */
  function searchRank(resource: ResourceName, search: string) {
    const title = RESOURCES[resource].title;
    const escaped = search.trim().replace(/[\\%_]/g, "\\$&");
    return {
      sql: `CASE WHEN ${title} LIKE ? ESCAPE '\\' THEN 0 WHEN ${title} LIKE ? ESCAPE '\\' THEN 1 ELSE 2 END`,
      params: [`${escaped}%`, `%${escaped}%`] as SqlValue[],
    };
  }

  function list(resource: ResourceName, options: ListOptions = {}): ApiList {
    const page = Math.max(1, Math.floor(options.page ?? 1));
    const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(options.limit ?? DEFAULT_PAGE_SIZE)));
    const where: string[] = [];
    const params: SqlValue[] = [];
    const search = options.search?.trim();

    if (search) {
      const filter = searchFilter(resource, search);
      where.push(filter.where);
      params.push(...filter.params);
    }
    if (options.ids) {
      const ids = options.ids.filter(Number.isInteger).slice(0, 500);
      where.push(`id IN (${ids.map(() => "?").join(",") || "NULL"})`);
      params.push(...ids);
    }

    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const count = db.all(`SELECT COUNT(*) AS n FROM ${resource} ${whereSql}`, params)[0]!.n as number;

    let order = orderBy(resource, options.sort);
    const orderParams: SqlValue[] = [];
    if (search && !options.sort) {
      const rank = searchRank(resource, search);
      order = `${rank.sql}, ${order}`;
      orderParams.push(...rank.params);
    }

    const rows = db.all(`SELECT * FROM ${resource} ${whereSql} ORDER BY ${order} LIMIT ? OFFSET ?`, [
      ...params,
      ...orderParams,
      limit,
      (page - 1) * limit,
    ]);

    const pageUrl = (n: number) => {
      const query = new URLSearchParams({ page: String(n) });
      if (limit !== DEFAULT_PAGE_SIZE) query.set("limit", String(limit));
      if (search) query.set("search", search);
      if (options.sort) query.set("sort", options.sort);
      return `${base}/${resource}/?${query}`;
    };

    return {
      count,
      next: page * limit < count ? pageUrl(page + 1) : null,
      previous: page > 1 ? pageUrl(page - 1) : null,
      results: rows.map(row => toRecord(resource, row)),
    };
  }

  function get(resource: ResourceName, id: number): ApiRecord {
    const row = db.all(`SELECT * FROM ${resource} WHERE id = ?`, [id])[0];
    if (!row) throw new ApiError(404, `No ${RESOURCES[resource].singular} with id ${id}.`);
    return toRecord(resource, row);
  }

  /** Searches every resource at once. Best title matches first, then the best known. */
  function search(query: string, limit = DEFAULT_SEARCH_SIZE): { count: number; results: SearchHit[] } {
    const trimmed = query.trim();
    if (!trimmed) return { count: 0, results: [] };
    // Clamped like a list page. A negative LIMIT would mean "no limit" to SQLite.
    const max = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(Number.isFinite(limit) ? limit : DEFAULT_SEARCH_SIZE)));

    const candidates: { rank: number; notability: number; resource: ResourceName; row: Record<string, SqlValue> }[] = [];
    let count = 0;
    for (const resource of RESOURCE_NAMES) {
      const filter = searchFilter(resource, trimmed);
      const rank = searchRank(resource, trimmed);
      count += db.all(`SELECT COUNT(*) AS n FROM ${resource} WHERE ${filter.where}`, filter.params)[0]!.n as number;
      const rows = db.all(
        `SELECT *, ${rank.sql} AS search_rank FROM ${resource} WHERE ${filter.where}
         ORDER BY search_rank, notability DESC, id LIMIT ?`,
        [...rank.params, ...filter.params, max],
      );
      for (const row of rows) {
        candidates.push({ rank: row.search_rank as number, notability: row.notability as number, resource, row });
      }
    }
    candidates.sort((a, b) => a.rank - b.rank || b.notability - a.notability);
    // Only the hits that are returned get their relations looked up.
    const results = candidates.slice(0, max).map(c => ({ resource: c.resource, item: toRecord(c.resource, c.row) }));
    return { count, results };
  }

  function root(): Record<ResourceName, string> {
    return Object.fromEntries(RESOURCE_NAMES.map(name => [name, `${base}/${name}/`])) as Record<ResourceName, string>;
  }

  /** What this dataset is: version, build date, sources, licences, row counts. */
  function meta() {
    const values = Object.fromEntries(db.all("SELECT key, value FROM meta").map(r => [r.key, r.value]));
    const counts = Object.fromEntries(
      RESOURCE_NAMES.map(name => [name, db.all(`SELECT COUNT(*) AS n FROM ${name}`)[0]!.n as number]),
    );
    return {
      name: values.name ?? "Star Wars Explorer dataset",
      schema_version: Number(values.schema_version ?? SCHEMA_VERSION),
      built: values.built ?? null,
      sources: JSON.parse((values.sources as string) ?? "[]") as unknown[],
      counts,
      extensions: ["limit", "sort", "ids", "search-all", "schema"],
    };
  }

  /** JSON Schema of one resource's records, generated from the schema description. */
  function schema(resource: ResourceName) {
    const definition = RESOURCES[resource];
    const property = (column: Column) => {
      if (column.references) {
        return { type: ["string", "null"], format: "uri", description: `${column.description} URL of a ${RESOURCES[column.references].singular}.` };
      }
      return {
        type: [column.type === "text" ? "string" : column.type === "integer" ? "integer" : "number", "null"],
        description: column.unit ? `${column.description} Unit: ${column.unit}.` : column.description,
      };
    };
    const properties: Record<string, unknown> = { id: { type: "integer", description: "Stable id within this resource." } };
    for (const column of definition.columns) properties[column.as ?? column.name] = property(column);
    for (const relation of relationsOf(resource)) {
      properties[relation.as] = {
        type: "array",
        items: { type: "string", format: "uri" },
        description: `URLs of related ${relation.target}.`,
      };
    }
    properties.url = { type: "string", format: "uri", description: "URL of this record." };
    return {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      title: definition.singular,
      description: definition.description,
      type: "object",
      required: ["id", definition.title, "url"],
      properties,
    };
  }

  return { root, list, get, search, meta, schema };
}

export type Api = ReturnType<typeof createApi>;
