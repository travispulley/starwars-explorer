/**
 * The REST API: HTTP in front of `src/data/queries.ts`.
 *
 *   GET /api/                      resource index
 *   GET /api/meta                  dataset version, sources, licences, counts
 *   GET /api/search?q=             search every resource at once
 *   GET /api/:resource/            list     ?page= &search= &limit= &sort= &ids=
 *   GET /api/:resource/schema      JSON Schema of the resource
 *   GET /api/:resource/:id/        one record
 *
 * The first, fourth and last are SWAPI's routes with SWAPI's response shape.
 * Everything is read-only, public data, so every response allows any origin.
 */
import { Database } from "bun:sqlite";
import { ApiError, createApi, type SqlExecutor, type SqlValue } from "../data/queries";
import { isResourceName } from "../data/schema";

const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "public, max-age=3600",
};

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS });

export function openDatabase(file: string): SqlExecutor {
  const db = new Database(file, { readonly: true });
  return { all: (sql, params = []) => db.query(sql).all(...params) as Record<string, SqlValue>[] };
}

/** Returns a fetch handler for everything under `prefix` (default `/api`). */
export function createApiHandler(db: SqlExecutor, prefix = "/api") {
  return function handle(request: Request): Response {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return json({ detail: "This API is read-only." }, 405);
    }

    const api = createApi(db, `${url.origin}${prefix}`);
    const [first, second, ...rest] = url.pathname.slice(prefix.length).split("/").filter(Boolean);
    const query = url.searchParams;

    try {
      if (rest.length) throw new ApiError(404, "Not found.");
      if (!first) return json(api.root());
      if (!second && first === "meta") return json(api.meta());
      if (!second && first === "search") return json(api.search(query.get("q") ?? "", Number(query.get("limit")) || undefined));
      if (!isResourceName(first)) throw new ApiError(404, `Unknown resource "${first}".`);
      if (!second) {
        return json(
          api.list(first, {
            page: Number(query.get("page")) || undefined,
            limit: Number(query.get("limit")) || undefined,
            search: query.get("search") ?? undefined,
            sort: query.get("sort") ?? undefined,
            ids: query.has("ids") ? query.get("ids")!.split(",").map(Number) : undefined,
          }),
        );
      }
      if (second === "schema") return json(api.schema(first));
      if (!/^\d+$/.test(second)) throw new ApiError(404, "Not found.");
      return json(api.get(first, Number(second)));
    } catch (error) {
      if (error instanceof ApiError) return json({ detail: error.message }, error.status);
      throw error;
    }
  };
}
