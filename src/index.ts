import { serve } from "bun";
import path from "node:path";
import index from "./index.html";
import { createApiHandler, openDatabase } from "./server/api";

const DATABASE = path.join(import.meta.dir, "../data/galaxy.sqlite");
const SQLITE_WASM = Bun.resolveSync("@sqlite.org/sqlite-wasm/sqlite3.wasm", import.meta.dir);
const FONTS = path.join(path.dirname(Bun.resolveSync("@fontsource-variable/libre-franklin/package.json", import.meta.dir)), "files");

if (!(await Bun.file(DATABASE).exists())) {
  console.error("data/galaxy.sqlite is missing. Build it first: bun run data:build");
  process.exit(1);
}

const api = createApiHandler(openDatabase(DATABASE));

const server = serve({
  routes: {
    // The app. It reads its state from the query string, so one page serves every URL.
    "/*": index,

    // The dataset as a REST API...
    "/api": api,
    "/api/*": api,

    // ...and as a file, which the app queries in the browser with SQLite compiled to WebAssembly.
    "/data/galaxy.sqlite": () => new Response(Bun.file(DATABASE)),
    "/sqlite3.wasm": () => new Response(Bun.file(SQLITE_WASM)),
    "/fonts/:file": request =>
      /^[\w-]+\.woff2$/.test(request.params.file)
        ? new Response(Bun.file(path.join(FONTS, request.params.file)))
        : new Response("Not found", { status: 404 }),
  },

  development: process.env.NODE_ENV !== "production" && {
    hmr: true,
    console: true,
  },
});

console.log(`Star Wars Explorer running at ${server.url}`);
console.log(`REST API at ${server.url}api/`);
