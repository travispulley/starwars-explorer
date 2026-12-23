/**
 * Checks on the built dataset itself. They need data/galaxy.sqlite, so run
 * `bun run data:build` first (`bun run check` does).
 */
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import path from "node:path";
import { createApi, type SqlValue } from "../src/data/queries";
import { JUNCTIONS, RESOURCE_NAMES } from "../src/data/schema";

const file = path.join(import.meta.dir, "galaxy.sqlite");
const exists = await Bun.file(file).exists();
const db = exists ? new Database(file, { readonly: true }) : null;
const api = db ? createApi({ all: (sql, params = []) => db.query(sql).all(...params) as Record<string, SqlValue>[] }) : null;
const one = <T = Record<string, SqlValue>>(sql: string, ...params: SqlValue[]) => db!.query(sql).get(...params) as T;

describe.skipIf(!exists)("the built dataset", () => {
  test("has every resource, well beyond SWAPI's 82 people and 6 films", () => {
    const counts = api!.meta().counts;
    for (const name of RESOURCE_NAMES) expect(counts[name]).toBeGreaterThan(10);
    expect(counts.people).toBeGreaterThan(500);
    expect(counts.films).toBeGreaterThan(10);
  });

  test("Jabba the Hutt is male", () => {
    const jabba = one("SELECT * FROM people WHERE wikidata_id = 'Q51794'");
    expect(jabba.name).toBe("Jabba the Hutt");
    expect(jabba.gender).toBe("male");
    // He is the same record SWAPI calls people/16, not a duplicate next to it.
    expect(jabba.id).toBe(16);
    expect(one<{ n: number }>("SELECT COUNT(*) AS n FROM people WHERE name LIKE 'Jabba%'").n).toBe(1);
  });

  test("records SWAPI knows keep their SWAPI ids", () => {
    expect(api!.get("people", 1).name).toBe("Luke Skywalker");
    expect(api!.get("planets", 1).name).toBe("Tatooine");
    expect(api!.get("films", 1).title).toBe("A New Hope");
    expect(api!.get("starships", 10).name).toBe("Millennium Falcon");
  });

  test("covers what SWAPI never had", () => {
    const films = api!.list("films", { limit: 100 }).results;
    expect(films.find(f => f.title === "The Force Awakens")?.episode_id).toBe(7);
    expect(films.map(f => f.title)).toEqual(expect.arrayContaining(["Rogue One", "The Last Jedi", "The Rise of Skywalker"]));
    const series = api!.list("series", { limit: 100 }).results.map(s => s.title);
    expect(series).toEqual(expect.arrayContaining(["The Mandalorian", "Andor", "Ahsoka"]));
    expect(api!.list("people", { search: "Grogu" }).results[0]?.name).toBe("Grogu");
  });

  test("the nine saga films are numbered once each", () => {
    const episodes = db!.query("SELECT episode_id FROM films WHERE episode_id IS NOT NULL ORDER BY episode_id").all().map(r => (r as { episode_id: number }).episode_id);
    expect(episodes).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  test("connects records across the two sources", () => {
    const luke = api!.get("people", 1);
    expect(luke.homeworld).toBe("/planets/1/");
    expect((luke.films as string[]).length).toBeGreaterThanOrEqual(5);
    expect((luke.series as string[]).length).toBeGreaterThan(0);
    expect(luke.sources).toBe("wikidata,swapi");
  });

  test("carries no film text: the opening crawls are not redistributed", () => {
    const columns = db!.query("PRAGMA table_info(films)").all().map(c => (c as { name: string }).name);
    expect(columns).not.toContain("opening_crawl");
  });

  test("has no dangling references", () => {
    expect(db!.query("PRAGMA foreign_key_check").all()).toEqual([]);
    for (const j of JUNCTIONS) {
      const orphans = one<{ n: number }>(
        `SELECT COUNT(*) AS n FROM ${j.table} t
         WHERE NOT EXISTS (SELECT 1 FROM ${j.left.resource} WHERE id = t.${j.left.column})
            OR NOT EXISTS (SELECT 1 FROM ${j.right.resource} WHERE id = t.${j.right.column})`,
      );
      expect(orphans.n).toBe(0);
    }
  });

  test("every record has a name, a source, and an id that data/ids.json remembers", async () => {
    const lock = (await Bun.file(path.join(import.meta.dir, "ids.json")).json()) as Record<string, Record<string, number>>;
    for (const name of RESOURCE_NAMES) {
      const title = name === "films" || name === "series" ? "title" : "name";
      expect(one<{ n: number }>(`SELECT COUNT(*) AS n FROM ${name} WHERE ${title} IS NULL OR ${title} = '' OR sources = ''`).n).toBe(0);
      const rows = db!.query(`SELECT id, wikidata_id, swapi_id FROM ${name}`).all() as { id: number; wikidata_id: string | null; swapi_id: number | null }[];
      for (const row of rows) {
        if (row.swapi_id !== null) expect(row.id).toBe(row.swapi_id);
        else expect(lock[name]![row.wikidata_id!]).toBe(row.id);
      }
    }
  });

  test("says where it came from and under which licences", () => {
    const sources = api!.meta().sources as { name: string; license: string }[];
    expect(sources.map(s => `${s.name} ${s.license}`)).toEqual(["Wikidata CC0-1.0", "SWAPI BSD-3-Clause"]);
  });
});
