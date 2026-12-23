import { createApi, type Api, type SqlExecutor, type SqlValue } from "@/data/queries";
import { isResourceName, type ResourceName } from "@/data/schema";
import { toEntity, type Entity, type Ref } from "@/lib/entity";
import type { DataSource, ListQuery, Page, SourceInfo } from "./types";
import { datasetSorts } from "./sorts";

const SEARCH_LIMIT = 60;

/**
 * Downloads the database file and opens it in SQLite compiled to WebAssembly.
 * The engine is a separate chunk, fetched only when this source is used.
 */
async function openInBrowser(databaseUrl: string, wasmUrl: string): Promise<SqlExecutor> {
  const [{ default: initSqlite }, file] = await Promise.all([
    import("@sqlite.org/sqlite-wasm"),
    fetch(databaseUrl).then(response => {
      if (!response.ok) throw new Error(`Could not download the dataset (${response.status} for ${databaseUrl}).`);
      return response.arrayBuffer();
    }),
  ]);
  // `locateFile` is Emscripten's hook for where the .wasm lives; the package's types leave it out.
  const init = initSqlite as unknown as (options: { locateFile: () => string }) => ReturnType<typeof initSqlite>;
  const sqlite3 = await init({ locateFile: () => wasmUrl });

  const bytes = new Uint8Array(file);
  const db = new sqlite3.oo1.DB();
  const pointer = sqlite3.wasm.allocFromTypedArray(bytes);
  db.checkRc(
    sqlite3.capi.sqlite3_deserialize(
      db.pointer!,
      "main",
      pointer,
      bytes.byteLength,
      bytes.byteLength,
      sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite3.capi.SQLITE_DESERIALIZE_READONLY,
    ),
  );

  return {
    all: (sql, params = []) =>
      db.exec({ sql, bind: params.length ? params : undefined, rowMode: "object", returnValue: "resultRows" }) as Record<
        string,
        SqlValue
      >[],
  };
}

const asResource = (type: string): ResourceName => {
  if (!isResourceName(type)) throw new Error(`The dataset has no "${type}".`);
  return type;
};

/**
 * The project's own dataset, queried in the browser.
 *
 * It runs the very functions the REST server runs (`src/data/queries.ts`), on
 * the same file, so a static host with no backend still gets real pagination,
 * sorting and search.
 */
export function sqliteSource(databaseUrl: string, wasmUrl: string): DataSource {
  let apiPromise: Promise<Api> | undefined;
  const api = () =>
    (apiPromise ??= openInBrowser(databaseUrl, wasmUrl)
      .then(db => createApi(db))
      .catch(error => ((apiPromise = undefined), Promise.reject(error))));

  const types = async () => Object.keys((await api()).root());

  return {
    id: "built-in",

    async info(): Promise<SourceInfo> {
      const meta = (await api()).meta();
      const total = Object.values(meta.counts).reduce((sum, n) => sum + n, 0);
      return {
        types: await types(),
        sorts: datasetSorts,
        description: `${total.toLocaleString("en-US")} records, built ${meta.built}, queried in your browser with SQLite`,
      };
    },

    async list({ type, page, pageSize, sort }: ListQuery): Promise<Page> {
      const body = (await api()).list(asResource(type), { page, limit: pageSize, sort: sort || undefined });
      const known = await types();
      return { count: body.count, items: body.results.map(record => toEntity(type, record, known)) };
    },

    async get(ref: Ref): Promise<Entity> {
      return toEntity(ref.type, (await api()).get(asResource(ref.type), Number(ref.id)), await types());
    },

    async getMany(refs: Ref[]): Promise<Entity[]> {
      const db = await api();
      const known = await types();
      const found = new Map<string, Entity>();
      for (const [type, group] of Map.groupBy(refs, ref => ref.type)) {
        if (!isResourceName(type)) continue;
        for (let i = 0; i < group.length; i += 100) {
          const ids = group.slice(i, i + 100).map(ref => Number(ref.id));
          for (const record of db.list(type, { ids, limit: 100 }).results) {
            found.set(`${type}/${record.id}`, toEntity(type, record, known));
          }
        }
      }
      return refs.map(ref => found.get(`${ref.type}/${ref.id}`)).filter((entity): entity is Entity => entity !== undefined);
    },

    async search(text: string): Promise<Page> {
      const body = (await api()).search(text, SEARCH_LIMIT);
      const known = await types();
      return { count: body.count, items: body.results.map(hit => toEntity(hit.resource, hit.item, known)) };
    },
  };
}
