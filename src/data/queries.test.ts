import { describe, expect, test } from "bun:test";
import { fixtureDatabase } from "../../test/fixture";
import { ApiError, createApi } from "./queries";

const api = createApi(fixtureDatabase(), "https://example.test/api");
const names = (list: { results: Record<string, unknown>[] }) => list.results.map(r => r.name ?? r.title);

describe("records", () => {
  test("are SWAPI-shaped: relations are URLs, the record knows its own", () => {
    const jabba = api.get("people", 2);
    expect(jabba.url).toBe("https://example.test/api/people/2/");
    expect(jabba.homeworld).toBe("https://example.test/api/planets/2/");
    expect(jabba.films).toEqual(["https://example.test/api/films/1/", "https://example.test/api/films/2/"]);
    expect(jabba.species).toEqual(["https://example.test/api/species/1/"]);
  });

  test("keep numbers as numbers and missing values as null", () => {
    const luke = api.get("people", 1);
    expect(luke.height).toBe(172);
    expect(luke.mass).toBeNull();
    expect(api.get("people", 5).homeworld).toBeNull();
  });

  test("list the rows that point at them", () => {
    const tatooine = api.get("planets", 1);
    // Best known first.
    expect(tatooine.residents).toEqual([1, 3, 4].map(id => `https://example.test/api/people/${id}/`));
    expect(api.get("planets", 2).species).toEqual(["https://example.test/api/species/1/"]);
  });

  test("a missing record is a 404", () => {
    expect(() => api.get("people", 999)).toThrow(ApiError);
    try {
      api.get("people", 999);
    } catch (error) {
      expect((error as ApiError).status).toBe(404);
    }
  });
});

describe("list", () => {
  test("pages like SWAPI, with next and previous links", () => {
    const first = api.list("people", { limit: 2 });
    expect(first.count).toBe(5);
    expect(first.results).toHaveLength(2);
    expect(first.previous).toBeNull();
    expect(first.next).toBe("https://example.test/api/people/?page=2&limit=2");

    const last = api.list("people", { limit: 2, page: 3 });
    expect(last.results).toHaveLength(1);
    expect(last.next).toBeNull();
    expect(last.previous).toBe("https://example.test/api/people/?page=2&limit=2");
  });

  test("defaults to ten per page and never returns more than a hundred", () => {
    expect(api.list("people").next).toBeNull();
    expect(() => api.list("people", { limit: 100000 })).not.toThrow();
  });

  test("orders people by how well known they are, films by release", () => {
    expect(names(api.list("people"))).toEqual(["Luke Skywalker", "Jabba the Hutt", "Anakin Skywalker", "Shmi Skywalker", "100% Droid_7"]);
    expect(names(api.list("films"))).toEqual(["A New Hope", "Return of the Jedi", "Undated Film"]);
  });

  test("sorts by a column, either way, with empty values last", () => {
    expect(names(api.list("people", { sort: "name" }))[0]).toBe("100% Droid_7");
    expect(names(api.list("people", { sort: "-height" }))).toEqual(["Anakin Skywalker", "Jabba the Hutt", "Luke Skywalker", "Shmi Skywalker", "100% Droid_7"]);
    expect(names(api.list("people", { sort: "height" })).at(-1)).toBe("100% Droid_7");
  });

  test("refuses to sort by something that is not a column", () => {
    expect(() => api.list("people", { sort: "name; DROP TABLE people" })).toThrow(ApiError);
    expect(() => api.list("people", { sort: "films" })).toThrow(ApiError);
  });

  test("fetches a set of ids in one go", () => {
    expect(names(api.list("people", { ids: [4, 2, 999] })).sort()).toEqual(["Jabba the Hutt", "Shmi Skywalker"]);
    expect(api.list("people", { ids: [] }).count).toBe(0);
  });
});

describe("search", () => {
  test("puts names that start with the query first", () => {
    expect(names(api.list("people", { search: "sky" }))).toEqual(["Luke Skywalker", "Anakin Skywalker", "Shmi Skywalker"]);
    expect(names(api.list("people", { search: "anakin" }))).toEqual(["Anakin Skywalker", "Shmi Skywalker"]);
  });

  test("needs every word to match, in any searchable column", () => {
    expect(names(api.list("people", { search: "skywalker jedi" }))).toEqual(["Luke Skywalker", "Anakin Skywalker"]);
    expect(names(api.list("people", { search: "skywalker hutt" }))).toEqual([]);
  });

  test("finds a record by another name", () => {
    expect(names(api.list("people", { search: "desilijic" }))).toEqual(["Jabba the Hutt"]);
  });

  test("treats % and _ as text, not wildcards", () => {
    expect(names(api.list("people", { search: "100%" }))).toEqual(["100% Droid_7"]);
    expect(names(api.list("people", { search: "d_7" }))).toEqual(["100% Droid_7"]);
    expect(names(api.list("people", { search: "_" }))).toEqual(["100% Droid_7"]);
  });

  test("is immune to SQL in the query", () => {
    expect(api.list("people", { search: "'; DROP TABLE people; --" }).count).toBe(0);
    expect(api.list("people").count).toBe(5);
  });

  test("across every resource, ranks names that start with the query first, then the best known", () => {
    const hits = api.search("hutt");
    expect(hits.results.map(hit => `${hit.resource}:${hit.item.name}`)).toEqual(["species:Hutt", "people:Jabba the Hutt", "planets:Nal Hutta"]);
    expect(hits.count).toBe(3);
    expect(api.search("   ").results).toEqual([]);
  });
});

describe("limits", () => {
  test("a search never returns more than a page, whatever limit is asked for", () => {
    for (const limit of [-1, 0, 0.5, Number.NaN, Number.POSITIVE_INFINITY, 1e9]) {
      const hits = api.search("a", limit);
      expect(hits.results.length).toBeGreaterThan(0);
      expect(hits.results.length).toBeLessThanOrEqual(100);
    }
    expect(api.search("a", 2).results).toHaveLength(2);
    expect(api.search("a", 2.9).results).toHaveLength(2);
  });

  test("a search hit carries no ranking bookkeeping", () => {
    expect(api.search("hutt").results[0]!.item).not.toHaveProperty("search_rank");
  });

  test("a list page is clamped the same way", () => {
    for (const limit of [-5, 0, 1e9]) {
      const page = api.list("people", { limit });
      expect(page.results.length).toBeGreaterThan(0);
      expect(page.results.length).toBeLessThanOrEqual(100);
    }
    expect(api.list("people", { page: -3, limit: 2 }).results).toHaveLength(2);
  });
});

describe("describing itself", () => {
  test("the index lists every resource", () => {
    expect(api.root().people).toBe("https://example.test/api/people/");
    expect(Object.keys(api.root())).toHaveLength(7);
  });

  test("meta reports counts and what the API can do beyond SWAPI", () => {
    const meta = api.meta();
    expect(meta.counts.people).toBe(5);
    expect(meta.extensions).toContain("limit");
  });

  test("the JSON Schema of a resource covers columns and relations", () => {
    const schema = api.schema("people");
    expect(schema.properties).toHaveProperty("homeworld");
    expect(schema.properties).toHaveProperty("films");
    expect(schema.properties).not.toHaveProperty("homeworld_id");
  });
});
