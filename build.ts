#!/usr/bin/env bun
/**
 * Builds the static site into dist/: the app, the dataset, and the SQLite
 * engine that reads it in the browser. The result needs no server, which is
 * how the GitHub Pages demo runs.
 *
 *   bun run build
 */
import tailwind from "bun-plugin-tailwind";
import { rm } from "node:fs/promises";
import path from "node:path";

const outdir = path.join(import.meta.dir, "dist");
const database = path.join(import.meta.dir, "data/galaxy.sqlite");

if (!(await Bun.file(database).exists())) {
  console.error("data/galaxy.sqlite is missing. Build it first: bun run data:build");
  process.exit(1);
}

await rm(outdir, { recursive: true, force: true });
const started = performance.now();

const result = await Bun.build({
  entrypoints: [path.join(import.meta.dir, "src/index.html")],
  outdir,
  plugins: [tailwind],
  target: "browser",
  minify: true,
  // The SQLite engine is imported on demand, so it becomes its own file.
  splitting: true,
  sourcemap: "linked",
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    // A static site has no REST API of its own to offer as a data source.
    "process.env.BUN_PUBLIC_REST_API": JSON.stringify(""),
  },
});

// Files the app fetches by URL at run time.
await Bun.write(path.join(outdir, "data/galaxy.sqlite"), Bun.file(database));
await Bun.write(
  path.join(outdir, "sqlite3.wasm"),
  Bun.file(Bun.resolveSync("@sqlite.org/sqlite-wasm/sqlite3.wasm", import.meta.dir)),
);

const fonts = path.dirname(Bun.resolveSync("@fontsource-variable/libre-franklin/package.json", import.meta.dir));
for (const subset of ["latin", "latin-ext"]) {
  const file = `libre-franklin-${subset}-wght-normal.woff2`;
  await Bun.write(path.join(outdir, "fonts", file), Bun.file(path.join(fonts, "files", file)));
}

const kB = (bytes: number) => `${(bytes / 1024).toFixed(0)} kB`;
console.table(
  result.outputs
    .filter(output => !output.path.endsWith(".map"))
    .map(output => ({ file: path.relative(outdir, output.path), size: kB(output.size) })),
);
console.log(`Built dist/ in ${(performance.now() - started).toFixed(0)} ms`);
