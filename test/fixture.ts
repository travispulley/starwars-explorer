import { Database } from "bun:sqlite";
import type { SqlExecutor, SqlValue } from "@/data/queries";
import { toDDL } from "@/data/schema";

/** A tiny in-memory dataset with the real schema, for tests that need known rows. */
export function fixtureDatabase(): SqlExecutor {
  const db = new Database(":memory:");
  db.exec(toDDL());
  db.exec(`
    INSERT INTO meta VALUES ('name', 'Fixture'), ('schema_version', '1'), ('built', '2026-01-01'), ('sources', '[]');
    INSERT INTO planets (id, name, body_type, notability, sources) VALUES
      (1, 'Tatooine', 'planet', 37, 'wikidata,swapi'),
      (2, 'Nal Hutta', 'planet', 3, 'wikidata');
    INSERT INTO people (id, name, description, gender, height, homeworld_id, aliases, notability, sources) VALUES
      (1, 'Luke Skywalker', 'farm boy turned Jedi', 'male', 172, 1, NULL, 65, 'wikidata,swapi'),
      (2, 'Jabba the Hutt', 'crime lord', 'male', 175, 2, 'Jabba Desilijic Tiure', 34, 'wikidata,swapi,curated'),
      (3, 'Anakin Skywalker', 'Jedi Knight', 'male', 188, 1, 'Ani', 31, 'wikidata,swapi'),
      (4, 'Shmi Skywalker', 'mother of Anakin', 'female', 163, 1, NULL, 9, 'wikidata,swapi'),
      (5, '100% Droid_7', 'a name with LIKE wildcards in it', NULL, NULL, NULL, NULL, 0, 'wikidata');
    INSERT INTO films (id, title, episode_id, release_date, notability, sources) VALUES
      (1, 'A New Hope', 4, '1977-05-25', 97, 'wikidata,swapi'),
      (2, 'Return of the Jedi', 6, '1983-05-25', 83, 'wikidata,swapi'),
      (3, 'Undated Film', NULL, NULL, 1, 'wikidata');
    INSERT INTO species (id, name, homeworld_id, notability, sources) VALUES (1, 'Hutt', 2, 12, 'wikidata,swapi');
    INSERT INTO film_characters VALUES (1, 1), (1, 2), (2, 1), (2, 2), (2, 3);
    INSERT INTO film_planets VALUES (1, 1), (2, 1);
    INSERT INTO person_species VALUES (2, 1);
  `);
  return { all: (sql, params = []) => db.query(sql).all(...params) as Record<string, SqlValue>[] };
}
