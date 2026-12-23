import { canonicalApiUrl } from "./address";
import { restSource } from "./rest";
import { sqliteSource } from "./sqlite";
import type { DataSource } from "./types";

export { canonicalApiUrl } from "./address";
export type { DataSource, ListQuery, Page, SortOption, SourceInfo } from "./types";

export interface SourceChoice {
  /** Value of `?api=` in the address bar. The built-in source is the default and has none. */
  param: string | null;
  label: string;
  hint: string;
}

/**
 * Whether the page is served by the Bun server (`src/index.ts`), which also serves the dataset at `/api`.
 * The `dev` and `start` scripts say so through `BUN_PUBLIC_REST_API`, which the bundler inlines.
 * Where it was not inlined there is no `process` in the browser, hence the try.
 */
const HAS_SERVER_API = (() => {
  try {
    return process.env.BUN_PUBLIC_REST_API === "1";
  } catch {
    return false;
  }
})();

export const SOURCE_CHOICES: SourceChoice[] = [
  { param: null, label: "Built-in dataset", hint: "SQLite file, queried in your browser" },
  ...(HAS_SERVER_API ? [{ param: "server", label: "This server's REST API", hint: "the same dataset over /api" }] : []),
  { param: "https://swapi.py4e.com/api", label: "swapi.py4e.com", hint: "the classic SWAPI: six films, 87 people" },
];

const fromPage = (path: string) => new URL(path, document.baseURI).href;
const cache = new Map<string, DataSource>();

/** The data source for a `?api=` value. Sources are created once and keep their own connection or cache. */
export function resolveSource(param: string | null): DataSource {
  const key = param ?? "";
  let source = cache.get(key);
  if (!source) {
    source =
      param === null
        ? sqliteSource(fromPage("data/galaxy.sqlite"), fromPage("sqlite3.wasm"))
        : restSource(param === "server" ? fromPage("api") : param);
    cache.set(key, source);
  }
  return source;
}

/** Whether a string is acceptable as a custom API address. */
export const isApiUrl = (value: string): boolean => canonicalApiUrl(value) !== null;
