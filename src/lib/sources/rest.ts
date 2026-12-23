import { toEntity, type Entity, type Ref } from "@/lib/entity";
import { canonicalApiUrl } from "./address";
import type { DataSource, ListQuery, Page, SourceInfo } from "./types";
import { datasetSorts } from "./sorts";

/** Page size of SWAPI and its mirrors. It is fixed, so bigger pages are stitched together. */
const SWAPI_PAGE_SIZE = 10;
const TIMEOUT_MS = 15_000;
/** Related records fetched at once from an API that has no batch lookup. */
const CONCURRENCY = 6;
const SEARCH_LIMIT = 60;

interface ListResponse {
  count: number;
  results: Record<string, unknown>[];
}

export class HttpError extends Error {
  constructor(
    public status: number,
    url: string,
  ) {
    super(status === 404 ? `Not found: ${url}` : `The API answered ${status} for ${url}`);
  }
}

async function getJson<T>(url: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: "application/json" } });
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === "TimeoutError";
    throw new Error(timedOut ? `No answer from ${new URL(url).host} after ${TIMEOUT_MS / 1000} s.` : `Could not reach ${new URL(url).host}.`);
  }
  if (!response.ok) throw new HttpError(response.status, url);
  return (await response.json()) as T;
}

/** Runs `task` over `items`, at most `limit` at a time, keeping order. */
async function mapLimited<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * Any SWAPI-compatible REST API.
 *
 * It needs only what SWAPI itself has: an index at the root, paged lists with
 * `?page=` and `?search=`, and records that link to each other by URL. If the
 * API also answers `meta` the way this project's own server does, the source
 * uses its extras: real page sizes, sorting, batch lookups and one-call search.
 */
export function restSource(baseUrl: string): DataSource {
  // Requests are built on the canonical address, the same one an approval is given for.
  const base = canonicalApiUrl(baseUrl);
  if (base === null) throw new Error(`"${baseUrl}" is not the address of an http(s) API.`);
  let infoPromise: Promise<SourceInfo & { extended: boolean }> | undefined;

  const loadInfo = async () => {
    const [root, meta] = await Promise.all([
      getJson<Record<string, string>>(`${base}/`),
      getJson<{ extensions?: string[]; name?: string; built?: string }>(`${base}/meta`).catch(() => null),
    ]);
    const types = Object.keys(root).filter(key => typeof root[key] === "string");
    if (!types.length) throw new Error(`${base}/ does not look like a SWAPI-compatible API: its index lists no resources.`);
    const extended = Boolean(meta?.extensions?.includes("limit"));
    return {
      types,
      extended,
      sorts: (type: string) => (extended ? datasetSorts(type) : []),
      description: extended ? `${meta?.name ?? "REST API"}, built ${meta?.built ?? "?"}, served from ${base}` : `SWAPI-compatible API at ${base}`,
    };
  };
  const info = () => (infoPromise ??= loadInfo().catch(error => ((infoPromise = undefined), Promise.reject(error))));

  const entities = (type: string, records: Record<string, unknown>[], types: string[]) =>
    records.map(record => toEntity(type, record, types));

  async function list({ type, page, pageSize, sort }: ListQuery): Promise<Page> {
    const { types, extended } = await info();
    if (extended) {
      const params = new URLSearchParams({ page: String(page), limit: String(pageSize) });
      if (sort) params.set("sort", sort);
      const body = await getJson<ListResponse>(`${base}/${type}/?${params}`);
      return { count: body.count, items: entities(type, body.results, types) };
    }
    // Plain SWAPI: fetch the fixed-size pages that cover the requested window and cut it out.
    const start = (page - 1) * pageSize;
    const firstPage = Math.floor(start / SWAPI_PAGE_SIZE) + 1;
    const first = await getJson<ListResponse>(`${base}/${type}/?page=${firstPage}`);
    const lastPage = Math.min(Math.ceil((start + pageSize) / SWAPI_PAGE_SIZE), Math.ceil(first.count / SWAPI_PAGE_SIZE));
    const rest = await Promise.all(
      Array.from({ length: Math.max(0, lastPage - firstPage) }, (_, i) =>
        getJson<ListResponse>(`${base}/${type}/?page=${firstPage + 1 + i}`),
      ),
    );
    const records = [first, ...rest].flatMap(body => body.results);
    const offset = start - (firstPage - 1) * SWAPI_PAGE_SIZE;
    return { count: first.count, items: entities(type, records.slice(offset, offset + pageSize), types) };
  }

  async function get(ref: Ref): Promise<Entity> {
    const { types } = await info();
    return toEntity(ref.type, await getJson(`${base}/${ref.type}/${ref.id}/`), types);
  }

  async function getMany(refs: Ref[]): Promise<Entity[]> {
    const { types, extended } = await info();
    if (!extended) {
      const found = await mapLimited(refs, CONCURRENCY, ref => get(ref).catch(() => null));
      return found.filter((entity): entity is Entity => entity !== null);
    }
    // One request per type, then back into the order that was asked for.
    const byType = Map.groupBy(refs, ref => ref.type);
    const found = new Map<string, Entity>();
    await Promise.all(
      [...byType].map(async ([type, group]) => {
        for (let i = 0; i < group.length; i += 100) {
          const ids = group.slice(i, i + 100).map(ref => ref.id).join(",");
          const body = await getJson<ListResponse>(`${base}/${type}/?ids=${ids}&limit=100`);
          for (const entity of entities(type, body.results, types)) found.set(`${type}/${entity.ref.id}`, entity);
        }
      }),
    );
    return refs.map(ref => found.get(`${ref.type}/${ref.id}`)).filter((entity): entity is Entity => entity !== undefined);
  }

  async function search(text: string): Promise<Page> {
    const { types, extended } = await info();
    const q = encodeURIComponent(text);
    if (extended) {
      const body = await getJson<{ count: number; results: { resource: string; item: Record<string, unknown> }[] }>(
        `${base}/search?q=${q}&limit=${SEARCH_LIMIT}`,
      );
      return { count: body.count, items: body.results.map(hit => toEntity(hit.resource, hit.item, types)) };
    }
    // Plain SWAPI searches one type at a time. A type that fails must not sink the rest.
    const pages = await Promise.all(
      types.map(type =>
        getJson<ListResponse>(`${base}/${type}/?search=${q}`)
          .then(body => ({ count: body.count, items: entities(type, body.results, types) }))
          .catch(() => ({ count: 0, items: [] as Entity[] })),
      ),
    );
    return { count: pages.reduce((sum, p) => sum + p.count, 0), items: pages.flatMap(p => p.items) };
  }

  return { id: `rest:${base}`, info, list, get, getMany, search };
}
