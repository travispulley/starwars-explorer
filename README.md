# Star Wars Explorer

Browse and search the films, series, characters, planets, species and ships of
Star Wars: 1,759 records and the connections between them.

**Live demo: https://travispulley.github.io/starwars-explorer**

The demo is a static site with no backend. It downloads one 500 kB SQLite file
and queries it in your browser.

## What is in here

- **An open dataset** compiled from Wikidata and the original SWAPI data, with a
  documented schema, stable ids and per-record provenance. See
  [`data/README.md`](data/README.md).
- **A REST API** over that dataset: SWAPI's routes and response shape, plus
  sorting, page sizes, batch lookups, cross-type search and a JSON Schema per
  resource.
- **An explorer UI** that works against the built-in dataset, the REST API, or
  any other SWAPI-compatible endpoint, including resource types it has never
  seen.

## Run it

```bash
bun install
bun run data:build   # builds data/galaxy.sqlite from the committed snapshots
bun dev              # http://localhost:3000, with hot reloading
```

| Command | What it does |
| --- | --- |
| `bun dev` | App and REST API with hot reloading |
| `bun start` | The same, in production mode |
| `bun run build` | Static site in `dist/`, as deployed to GitHub Pages |
| `bun run data:build` | Rebuild the SQLite file (`--report` lists unmatched records and disagreements) |
| `bun run data:fetch` | Re-download the source snapshots from Wikidata and SWAPI |
| `bun run check` | Typecheck and run the tests |

`PORT` in `.env` changes the port (see `.env.sample`).

## Three ways to get the data

```
                     data/sources/  (Wikidata + SWAPI snapshots, curation.json)
                           │  bun run data:build
                           ▼
                    data/galaxy.sqlite ◄──── src/data/schema.ts  (the schema, as data)
                     │              │
       bun:sqlite    │              │   SQLite compiled to WebAssembly
                     ▼              ▼
              src/data/queries.ts (one set of query functions)
                     │              │
          REST API  /api      in the browser, no server
                     │              │
                     └──────┬───────┘
                            ▼
                  DataSource interface  ◄──── any SWAPI-compatible REST API
                            ▼
                         React UI
```

1. **In the browser.** The default. The SQLite file is fetched once and queried
   locally, so pagination, sorting and search are instant and work on a static
   host.
2. **Over REST.** `bun dev` serves the same file at `/api`, through the same
   query functions, so both paths return identical records.
3. **From another API.** Pick "Another API…" in the data-source menu, or add
   `?api=https://swapi.py4e.com/api` to the address. The app reads the API's
   index to learn its resource types and works out fields and relations from
   the records themselves.

## The REST API

```
GET /api/                      index of resources
GET /api/people/               list:  ?page=  ?search=  ?limit=  ?sort=  ?ids=
GET /api/people/16/            one record
GET /api/people/schema         JSON Schema of the resource
GET /api/search?q=skywalker    search every resource
GET /api/meta                  version, sources, licences, counts
GET /data/galaxy.sqlite        the whole dataset
```

Resources: `films`, `series`, `people`, `planets`, `species`, `starships`,
`vehicles`. A record links to related records by URL, as in SWAPI:

```json
{
  "id": 16,
  "name": "Jabba the Hutt",
  "gender": "male",
  "mass": 1358,
  "homeworld": "http://localhost:3000/api/planets/24/",
  "films": ["http://localhost:3000/api/films/1/", "http://localhost:3000/api/films/3/"],
  "wikidata_id": "Q51794",
  "sources": "wikidata,swapi,curated",
  "url": "http://localhost:3000/api/people/16/"
}
```

It differs from SWAPI in two ways: numbers are numbers (`1358`, not `"1,358"`),
and a missing value is `null` (not `"unknown"` or `"n/a"`).

## Address bar

The address is the app's state, so every view can be linked to.

| Parameter | Meaning | Example |
| --- | --- | --- |
| `type` | Resource type | `?type=planets` |
| `page` | Page of the list | `?type=people&page=3` |
| `sort` | Sort order | `?type=people&sort=name` |
| `q` | Search text | `?q=skywalker` |
| `detail` | Open record | `?detail=people/16` |
| `api` | Data source, when not the built-in one | `?api=https://swapi.py4e.com/api` |

Back and Forward step through the views in the order they were visited. Each
type, page, sort order and search is one step, and so is each record: a record
followed from another record is a step of its own, so Back returns to the one
before. Closing a record goes back to the list it was opened from in one move
and leaves nothing behind for Back to reopen.

## Accessibility

The target is WCAG 2.2 level AA.

- Everything works from the keyboard, with a visible focus ring and a skip link
  past the masthead. Focus is put somewhere sensible after each jump: on the
  results after paging from the foot of a list, on the record when one opens,
  and back on the link that opened it when it closes.
- New results are announced to a screen reader, and the tab title names the
  view, so history entries and bookmarks can be told apart.
- Text meets 4.5:1 contrast and the edges of fields and menus meet 3:1. Nothing
  moves on its own, and nothing scrolls sideways down to a 320 px wide window
  (400% zoom).
- Page links fill the room they have. A run of pages with no links of its own
  is a field: type a page number and press Enter.

Checked with [axe-core](https://github.com/dequelabs/axe-core) on every view,
by keyboard, and at phone widths and high zoom. It has not been tested by
people who use a screen reader every day; reports are welcome.

## Stack

[Bun](https://bun.sh) (runtime, bundler, test runner, SQLite),
[React 19](https://react.dev), [Tailwind CSS 4](https://tailwindcss.com),
[Radix](https://www.radix-ui.com) primitives in the [shadcn/ui](https://ui.shadcn.com) style,
and [SQLite Wasm](https://sqlite.org/wasm). State lives in the address bar and
in React itself (`use`, Suspense, `useDeferredValue`); there is no state or
fetching library.

## Licences

The code is [MIT](LICENSE). The dataset is compiled from Wikidata (CC0) and the
SWAPI fixtures (BSD 3-Clause); [`data/README.md`](data/README.md) has the
details and says what is deliberately left out.

This is an unofficial fan project, not affiliated with or endorsed by Lucasfilm
or Disney. Star Wars and its names are trademarks of Lucasfilm Ltd.
