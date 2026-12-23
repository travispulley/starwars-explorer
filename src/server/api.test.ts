import { describe, expect, test } from "bun:test";
import { fixtureDatabase } from "../../test/fixture";
import { createApiHandler } from "./api";

const handle = createApiHandler(fixtureDatabase());
const get = (path: string, init?: RequestInit) => handle(new Request(`https://example.test${path}`, init));

describe("REST API", () => {
  test("serves SWAPI's routes", async () => {
    expect(Object.keys(await get("/api/").json())).toContain("people");
    expect((await get("/api").json()).films).toBe("https://example.test/api/films/");
    expect((await get("/api/people/?search=jabba").json()).results[0].name).toBe("Jabba the Hutt");
    expect((await get("/api/people/2/").json()).gender).toBe("male");
    expect((await get("/api/people/2").json()).name).toBe("Jabba the Hutt");
  });

  test("serves its extensions", async () => {
    expect((await get("/api/meta").json()).counts.films).toBe(3);
    expect((await get("/api/search?q=tatooine").json()).results[0].resource).toBe("planets");
    expect((await get("/api/people/schema").json()).title).toBe("person");
    expect((await get("/api/people/?ids=1,3&limit=50").json()).count).toBe(2);
    expect((await get("/api/people/?sort=name&limit=1").json()).results[0].name).toBe("100% Droid_7");
  });

  test("answers mistakes with a status and a reason", async () => {
    for (const [path, status] of [
      ["/api/wookiees/", 404],
      ["/api/people/999/", 404],
      ["/api/people/abc/", 404],
      ["/api/people/1/films/", 404],
      ["/api/people/?sort=nope", 400],
    ] as const) {
      const response = get(path);
      expect(response.status).toBe(status);
      expect((await response.json()).detail).toBeString();
    }
  });

  test("is read-only and open to any origin", () => {
    expect(get("/api/people/", { method: "POST" }).status).toBe(405);
    expect(get("/api/people/").headers.get("Access-Control-Allow-Origin")).toBe("*");
  });
});
