# The dataset

`galaxy.sqlite` is one SQLite file with 1,759 records about Star Wars: films,
series, characters, planets, species, starships and vehicles, and how they are
connected. The app queries it in the browser, and the Bun server serves it as a
REST API. Nothing else in this project is needed to use it: open it with any
SQLite client. [`schema.sql`](schema.sql) is its schema.

    sqlite3 data/galaxy.sqlite "SELECT name, gender FROM people WHERE name LIKE 'Jabba%'"

The file is built, not committed. `bun run data:build` makes it in about a
second from the snapshots in `sources/`.

## Where the data comes from

| Source | What it contributes | Licence |
| --- | --- | --- |
| [Wikidata](https://www.wikidata.org/) | Which things exist, their names, descriptions and other names; gender, species, home world; who made and appeared in what; links to Wikipedia, Wookieepedia and StarWars.com | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) (public domain dedication) |
| [SWAPI](https://github.com/Juriy/swapi) fixtures | Technical stats for the records it has: a starship's hyperdrive class, a planet's climate, a species' lifespan | [BSD 3-Clause](sources/swapi/LICENCE), © 2015 Paul Hallett |
| [`curation.json`](curation.json) | Matches between the two where the names differ, and corrections | MIT, like the rest of this repository |

Every row says which of these it was compiled from, in its `sources` column.

SWAPI alone has 82 people and 6 films and stopped being updated around 2015.
Wikidata is edited continuously and covers the sequels, the anthology films and
the series, which is why it is the backbone here.

## How the sources are combined

1. `fetch.ts` asks Wikidata which items belong to the Star Wars franchise or its
   fictional universe and are a character, planet, moon, species, film, series
   or craft, then downloads those items and keeps the statements listed in
   `KEPT_PROPERTIES`. It also downloads the SWAPI fixtures.
2. `build.ts` matches each SWAPI record to its Wikidata item by name or other
   name, or by a hand-checked entry in `curation.json` where the names differ
   ("Jek Tono Porkins" and "Jek Porkins").
3. Where both sources state a fact, **Wikidata wins**. On the 22 values where
   they disagreed at the last build, Wikidata had the current figure and SWAPI
   an older one or a typo (Padmé Amidala's height, 185 cm in SWAPI, is 165 cm).
   Where only SWAPI has the fact, SWAPI's value is used.
4. `curation.json` has the last word. `bun run data:build --report` lists what
   was not matched and where the sources disagree, which is how to find the
   next thing worth curating.

A film needs a release date and articles in at least 10 Wikipedias to be
included, a series a start date and 5. That keeps out fan films, unreleased
projects and stubs. Characters, planets and species are all included, however
obscure, and `notability` (the number of Wikipedia editions with an article)
puts the well-known ones first.

### Known limits

- Wikidata does not record whether something is current canon or "Legends", so
  the dataset mixes both.
- Coverage is uneven. A third of the characters have little more than a name
  and a description.
- Starships and vehicles are mostly SWAPI's: Wikidata describes few craft.

## Ids are stable

A record that SWAPI has keeps its SWAPI id, so `people/1` is Luke Skywalker
here as it is there. Every other record gets the next free id above 1000 the
first time it is built, and [`ids.json`](ids.json) remembers it. Commit
`ids.json` with every data change; without it, links into the app would point
at different records after a refresh.

## Refreshing

    bun run data:fetch    # re-download the snapshots (about ten minutes)
    bun run data:build --report
    bun test

`fetch.ts` is deliberately slow. Wikimedia rate-limits anonymous clients, so it
pauses between requests, waits out every 429, and caches each reply for the day
in `data/.cache/` so an interrupted run resumes where it stopped.

## What is deliberately left out, and why

This is a fan project about someone else's fiction. The dataset is put together
to stay on the cautious side of that:

- **Facts, in our own structure.** Names, dates, measurements and
  who-appears-in-what, arranged in a schema written for this project. No prose
  is copied from any wiki: the one-line descriptions are Wikidata's own, which
  are CC0.
- **No film text.** SWAPI ships every film's opening crawl. That is the films'
  own text, not a fact about them, so `fetch.ts` drops it and no table has a
  column for it.
- **No images, logos or typefaces** from the films or their marketing.
- **Links instead of copies.** Each record links to its Wikipedia, Wookieepedia
  and StarWars.com page for anything beyond the basics.

The CC0 and BSD licences above cover what their contributors made: the
structuring and the wording. They cannot grant rights in Star Wars itself,
which belongs to Lucasfilm. This project claims none, is not affiliated with or
endorsed by Lucasfilm or Disney, and is not legal advice.
