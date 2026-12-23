import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import path from "node:path";
import { JUNCTIONS, RESOURCES, RESOURCE_NAMES, isResourceName, relationsOf, toDDL } from "./schema";

describe("schema", () => {
  test("the generated DDL is valid SQLite", () => {
    const db = new Database(":memory:");
    expect(() => db.exec(toDDL())).not.toThrow();
    const tables = db.query("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(row => (row as { name: string }).name);
    expect(tables).toEqual(expect.arrayContaining([...RESOURCE_NAMES, ...JUNCTIONS.map(j => j.table), "meta"]));
  });

  test("data/schema.sql is the DDL the code generates", async () => {
    const committed = await Bun.file(path.join(import.meta.dir, "../../data/schema.sql")).text();
    expect(committed.endsWith(toDDL())).toBe(true);
  });

  test("every resource has its title column, and it is searchable", () => {
    for (const name of RESOURCE_NAMES) {
      const title = RESOURCES[name].columns.find(column => column.name === RESOURCES[name].title);
      expect(title?.searchable).toBe(true);
    }
  });

  test("a junction is visible from both of its ends", () => {
    expect(relationsOf("films").map(r => r.as)).toEqual(["characters", "planets", "species", "starships", "vehicles"]);
    const people = relationsOf("people");
    expect(people.find(r => r.as === "films")?.target).toBe("films");
    expect(people.find(r => r.as === "starships")?.target).toBe("starships");
    expect(relationsOf("starships").find(r => r.as === "pilots")?.target).toBe("people");
  });

  test("a foreign key is visible from the row it points at", () => {
    expect(relationsOf("planets").find(r => r.as === "residents")?.target).toBe("people");
  });

  test("no resource has two relations or columns with the same API name", () => {
    for (const name of RESOURCE_NAMES) {
      const names = [...RESOURCES[name].columns.map(c => c.as ?? c.name), ...relationsOf(name).map(r => r.as)];
      expect(new Set(names).size).toBe(names.length);
    }
  });

  test("isResourceName", () => {
    expect(isResourceName("people")).toBe(true);
    expect(isResourceName("meta")).toBe(false);
  });
});
