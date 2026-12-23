# CLAUDE.md

Star Wars Explorer: a dataset compiled from Wikidata and SWAPI, a REST API over it, and a React UI that reads it in the browser. `README.md` has the architecture diagram and the API; `data/README.md` has the data pipeline and its rules.

## Loop

`bun run check` (typecheck, then tests) after every change. It needs `data/galaxy.sqlite`: run `bun run data:build` once after cloning, and again after touching `data/` or `src/data/schema.ts`.

For anything visible, run `bun dev` and look at it in a browser. `bun run build` then serving `dist/` from a sub-path is the check that matters for the GitHub Pages deploy, which happens on every push to `master`.

## Single sources of truth

- **Schema: `src/data/schema.ts`.** The DDL, the dataset build, the queries, the REST responses and the published JSON Schema are all derived from it. Add a column there, fill it in `data/build.ts`, and the API and UI pick it up. `data/schema.sql` is generated; a test fails if it is stale.
- **Queries: `src/data/queries.ts`.** The Bun server and the browser both run these functions, against `bun:sqlite` and SQLite Wasm, so the two modes return identical records. Keep the file free of anything that only one of the two runtimes has.
- **Navigation state: the address bar**, through `src/lib/url-state.ts`. Components read `useUrlState()` and call `navigate()`. Add state worth sharing there; keep only transient UI state (typed text, an open menu) in components.
- **Display rules: `src/lib/presentation.ts`.** Labels, units and formats are keyed by field name; a field or type it has not heard of still renders. Keep components free of per-resource branches, so any SWAPI-compatible endpoint keeps working.

## Data rules

- `data/ids.json` keeps ids stable across rebuilds. Commit it with every data change.
- `bun run data:fetch` calls Wikimedia, which rate-limits. It takes about ten minutes by design; leave its pacing alone and run it only to refresh the snapshots.
- A correction to a record goes in `data/curation.json` with its reason, never as a special case in `build.ts`.
- The dataset holds facts and links only: no film text (opening crawls), images or logos. `data/README.md` explains why.

## Conventions

- Bun for everything: `Bun.serve()`, `Bun.file`, `bun:sqlite`, `bun test`.
- A new backend is a `DataSource` (`src/lib/sources/types.ts`) listed in `src/lib/sources/index.ts`.
- Data loads through `use(load(key, fn))` under a `Suspense` and an `ErrorBoundary`; `load` is the cache.
- In-app links are real `<a href>` elements (`EntityLink`, `hrefFor`) so they open in new tabs.
- Close a record with `closeDetail()`, never `navigate({ detail: null })`: that adds a history entry, and Back then reopens the record.
- Accessibility target is WCAG 2.2 AA. Results that change while focus stays put are announced with `useAnnouncement`; a jump that would strand focus calls `focusResults()` (both in `src/lib/announce.ts`). Anything typed in or picked from gets `border-input`, which is 3:1 against every surface; the fainter `border` is for panels. Nothing animates on its own.
- An effect whose body is a single DOM call takes braces: `scrollTo` and its relatives return a promise in current browsers, and React calls whatever an effect returns.
- Tests cover logic, not markup. `test/fixture.ts` is a small in-memory database with the real schema.
