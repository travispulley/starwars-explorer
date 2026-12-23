import { afterEach, describe, expect, test } from "bun:test";
import { fixtureDatabase } from "../../../test/fixture";
import { createApiHandler } from "@/server/api";
import { restSource } from "./rest";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Routes fetch to a handler and records what was asked for. */
function serve(handler: (request: Request) => Response | Promise<Response>) {
  const requests: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const request = new Request(String(input));
    requests.push(new URL(request.url).pathname + new URL(request.url).search);
    return handler(request);
  }) as typeof fetch;
  return requests;
}

/** A plain SWAPI: ten per page, no extras, 25 people named P1..P25. */
function classicSwapi(request: Request): Response {
  const url = new URL(request.url);
  const people = Array.from({ length: 25 }, (_, i) => ({
    name: `P${i + 1}`,
    height: "unknown",
    homeworld: "https://classic.test/api/planets/1/",
    url: `https://classic.test/api/people/${i + 1}/`,
  }));
  const path = url.pathname.replace(/\/$/, "");
  if (path === "/api") return Response.json({ people: "https://classic.test/api/people/", planets: "https://classic.test/api/planets/" });
  if (path === "/api/people") {
    const search = url.searchParams.get("search");
    const rows = search ? people.filter(p => p.name.includes(search)) : people;
    const page = Number(url.searchParams.get("page") ?? 1);
    return Response.json({ count: rows.length, next: null, previous: null, results: rows.slice((page - 1) * 10, page * 10) });
  }
  const one = path.match(/^\/api\/people\/(\d+)$/);
  if (one && people[Number(one[1]) - 1]) return Response.json(people[Number(one[1]) - 1]);
  return Response.json({ detail: "Not found" }, { status: 404 });
}

describe("a plain SWAPI", () => {
  test("is recognised by its index alone", async () => {
    serve(classicSwapi);
    const info = await restSource("https://classic.test/api/").info();
    expect(info.types).toEqual(["people", "planets"]);
    expect(info.sorts("people")).toEqual([]);
  });

  test("gets pages of any size, stitched from its pages of ten", async () => {
    const requests = serve(classicSwapi);
    const source = restSource("https://classic.test/api");
    const page = await source.list({ type: "people", page: 2, pageSize: 12 });
    expect(page.count).toBe(25);
    expect(page.items.map(e => e.title)).toEqual(Array.from({ length: 12 }, (_, i) => `P${i + 13}`));
    expect(requests.filter(r => r.startsWith("/api/people/?page="))).toEqual(["/api/people/?page=2", "/api/people/?page=3"]);
  });

  test("does not ask for pages past the end", async () => {
    const requests = serve(classicSwapi);
    const page = await restSource("https://classic.test/api").list({ type: "people", page: 1, pageSize: 48 });
    expect(page.items).toHaveLength(25);
    expect(requests.filter(r => r.includes("page=")).length).toBe(3);
  });

  test("resolves related records one by one, skipping any that fail", async () => {
    serve(classicSwapi);
    const found = await restSource("https://classic.test/api").getMany([
      { type: "people", id: "3" },
      { type: "people", id: "999" },
      { type: "people", id: "1" },
    ]);
    expect(found.map(e => e.title)).toEqual(["P3", "P1"]);
  });

  test("searches each type and survives one of them failing", async () => {
    serve(classicSwapi);
    const result = await restSource("https://classic.test/api").search("P2");
    // planets answers 404 in this fake; people still come back.
    expect(result.items.map(e => e.title)).toEqual(["P2", "P20", "P21", "P22", "P23", "P24", "P25"]);
  });

  test("normalises records: unknown is missing, URLs are relations", async () => {
    serve(classicSwapi);
    const entity = await restSource("https://classic.test/api").get({ type: "people", id: "1" });
    expect(entity.fields.height).toBeNull();
    expect(entity.relations.homeworld).toEqual([{ type: "planets", id: "1" }]);
  });
});

describe("this project's own API", () => {
  const own = () => serve(createApiHandler(fixtureDatabase()));

  test("is recognised by its meta document and offers sorting", async () => {
    own();
    const info = await restSource("https://own.test/api").info();
    expect(info.types).toContain("series");
    expect(info.sorts("people").map(s => s.value)).toEqual(["", "name"]);
  });

  test("lists with one request, at the size and order asked for", async () => {
    const requests = own();
    const page = await restSource("https://own.test/api").list({ type: "people", page: 1, pageSize: 24, sort: "name" });
    expect(page.items.map(e => e.title)).toEqual(["100% Droid_7", "Anakin Skywalker", "Jabba the Hutt", "Luke Skywalker", "Shmi Skywalker"]);
    expect(requests.filter(r => r.startsWith("/api/people/"))).toEqual(["/api/people/?page=1&limit=24&sort=name"]);
  });

  test("resolves related records in one request per type, in the order asked", async () => {
    const requests = own();
    const found = await restSource("https://own.test/api").getMany([
      { type: "people", id: "4" },
      { type: "planets", id: "1" },
      { type: "people", id: "1" },
    ]);
    expect(found.map(e => e.title)).toEqual(["Shmi Skywalker", "Tatooine", "Luke Skywalker"]);
    expect(requests.filter(r => r.includes("ids=")).length).toBe(2);
  });

  test("searches everything with one request", async () => {
    const requests = own();
    const result = await restSource("https://own.test/api").search("hutt");
    expect(result.items.map(e => `${e.ref.type}:${e.title}`)).toEqual(["species:Hutt", "people:Jabba the Hutt", "planets:Nal Hutta"]);
    expect(requests.filter(r => r.startsWith("/api/search")).length).toBe(1);
  });
});

describe("the address it fetches from", () => {
  test("is the canonical one, however the address was written", async () => {
    const requests = serve(classicSwapi);
    await restSource(" https://classic.test/api/nested/../ ").list({ type: "people", page: 1, pageSize: 10 });
    expect(requests.every(r => r.startsWith("/api/") || r === "/api")).toBe(true);
    expect(requests).toContain("/api/people/?page=1");
  });

  test("refuses anything that is not a plain http(s) base", () => {
    expect(() => restSource("https://classic.test/api?x=1")).toThrow("not the address");
    expect(() => restSource("ftp://classic.test/api")).toThrow("not the address");
    expect(() => restSource("https://user:pw@classic.test/api")).toThrow("not the address");
  });
});

describe("failures", () => {
  test("say what went wrong", async () => {
    serve(() => Response.json({}, { status: 503 }));
    await expect(restSource("https://down.test/api").info()).rejects.toThrow("503");

    serve(() => Response.json({ hello: 1 }));
    await expect(restSource("https://odd.test/api").info()).rejects.toThrow("does not look like a SWAPI-compatible API");

    globalThis.fetch = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(restSource("https://gone.test/api").info()).rejects.toThrow("Could not reach gone.test");
  });
});
