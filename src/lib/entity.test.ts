import { describe, expect, test } from "bun:test";
import { parseRefKey, parseRefUrl, refKey, toEntity } from "./entity";

const TYPES = ["people", "planets", "films", "species", "vehicles", "starships"];

describe("parseRefUrl", () => {
  test("reads absolute, relative and slashless record URLs", () => {
    expect(parseRefUrl("https://swapi.py4e.com/api/people/1/", TYPES)).toEqual({ type: "people", id: "1" });
    expect(parseRefUrl("/planets/12/", TYPES)).toEqual({ type: "planets", id: "12" });
    expect(parseRefUrl("films/3", TYPES)).toEqual({ type: "films", id: "3" });
  });

  test("ignores anything that is not a record of this source", () => {
    expect(parseRefUrl("https://www.imdb.com/title/tt0076759/", TYPES)).toBeNull();
    expect(parseRefUrl("https://example.com/wiki/1977/", TYPES)).toBeNull();
    expect(parseRefUrl("https://swapi.py4e.com/api/people/", TYPES)).toBeNull();
    expect(parseRefUrl("Tatooine", TYPES)).toBeNull();
    expect(parseRefUrl(42, TYPES)).toBeNull();
  });
});

describe("refKey", () => {
  test("round-trips through the address bar form", () => {
    expect(parseRefKey(refKey({ type: "people", id: "1" }))).toEqual({ type: "people", id: "1" });
    expect(parseRefKey("people")).toBeNull();
    expect(parseRefKey("people/1/extra")).toBeNull();
    expect(parseRefKey("../etc/1")).toBeNull();
  });
});

describe("toEntity", () => {
  const classic = {
    name: "Jabba Desilijic Tiure",
    height: "175",
    mass: "1,358",
    hair_color: "n/a",
    birth_year: "600BBY",
    gender: "hermaphrodite",
    homeworld: "https://swapi.py4e.com/api/planets/24/",
    films: ["https://swapi.py4e.com/api/films/1/", "https://swapi.py4e.com/api/films/3/"],
    vehicles: [],
    created: "2014-12-10T17:11:31.638000Z",
    edited: "2014-12-20T21:17:50.338000Z",
    url: "https://swapi.py4e.com/api/people/16/",
  };

  test("sorts a classic SWAPI record into title, fields and relations", () => {
    const entity = toEntity("people", classic, TYPES);
    expect(entity.ref).toEqual({ type: "people", id: "16" });
    expect(entity.title).toBe("Jabba Desilijic Tiure");
    expect(entity.fields).toEqual({ height: "175", mass: "1,358", hair_color: null, birth_year: "600BBY", gender: "hermaphrodite" });
    expect(entity.relations).toEqual({
      homeworld: [{ type: "planets", id: "24" }],
      films: [
        { type: "films", id: "1" },
        { type: "films", id: "3" },
      ],
      vehicles: [],
    });
  });

  test("treats SWAPI's spellings of unknown as missing", () => {
    const entity = toEntity("people", { name: "X", a: "unknown", b: "N/A", c: "none", d: "", e: null, url: "/people/9/" }, TYPES);
    expect(Object.values(entity.fields)).toEqual([null, null, null, null, null]);
  });

  test("keeps links out as fields, even when they look like record URLs", () => {
    const entity = toEntity("films", { title: "A New Hope", wikipedia_url: "https://en.wikipedia.org/wiki/films/1/", id: 1, url: "/films/1/" }, TYPES);
    expect(entity.title).toBe("A New Hope");
    expect(entity.fields.wikipedia_url).toBe("https://en.wikipedia.org/wiki/films/1/");
    expect(entity.relations).toEqual({});
  });

  test("copes with a type and fields it has never heard of", () => {
    const entity = toEntity("droids", { designation: "R2", tags: ["astromech", "blue"], active: true, id: 7 }, ["droids"]);
    expect(entity.ref).toEqual({ type: "droids", id: "7" });
    expect(entity.title).toBe("droids 7");
    expect(entity.fields).toEqual({ designation: "R2", tags: "astromech, blue", active: "yes" });
  });
});
