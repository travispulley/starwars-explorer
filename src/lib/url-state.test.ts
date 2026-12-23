import { describe, expect, test } from "bun:test";
import { parseUrlState, serializeUrlState, type UrlState } from "./url-state";

const DEFAULTS: UrlState = { api: null, type: null, page: 1, sort: "", q: "", detail: null };

describe("URL state", () => {
  test("the plain URL is the plain view", () => {
    expect(parseUrlState("")).toEqual(DEFAULTS);
    expect(serializeUrlState(DEFAULTS)).toBe("");
  });

  test("round-trips everything worth sharing", () => {
    const state: UrlState = { api: "https://swapi.py4e.com/api", type: "planets", page: 3, sort: "name", q: "luke sky", detail: { type: "people", id: "1" } };
    expect(parseUrlState(serializeUrlState(state))).toEqual(state);
  });

  test("keeps the links the first version of the app produced working", () => {
    expect(parseUrlState("?type=planets&page=2")).toMatchObject({ type: "planets", page: 2 });
    expect(parseUrlState("?q=luke")).toMatchObject({ q: "luke" });
    expect(parseUrlState("?detail=people/1")).toMatchObject({ detail: { type: "people", id: "1" } });
  });

  test("falls back to defaults on nonsense", () => {
    expect(parseUrlState("?page=-2").page).toBe(1);
    expect(parseUrlState("?page=abc").page).toBe(1);
    expect(parseUrlState("?type=../../etc").type).toBeNull();
    expect(parseUrlState("?detail=people").detail).toBeNull();
  });

  test("only accepts an http address, or the server's own API, as a data source", () => {
    expect(parseUrlState("?api=server").api).toBe("server");
    expect(parseUrlState("?api=https://swapi.py4e.com/api").api).toBe("https://swapi.py4e.com/api");
    expect(parseUrlState("?api=javascript:alert(1)").api).toBeNull();
    expect(parseUrlState("?api=file:///etc/passwd").api).toBeNull();
    expect(parseUrlState("?api=people").api).toBeNull();
  });

  test("keeps a data source address only in its canonical form", () => {
    expect(parseUrlState("?api=" + encodeURIComponent(" HTTPS://Shared.Example/mallory/../api// ")).api).toBe("https://shared.example/api");
    expect(parseUrlState("?api=" + encodeURIComponent("https://shared.example/api?x=1")).api).toBeNull();
    expect(parseUrlState("?api=" + encodeURIComponent("https://user:pw@shared.example/api")).api).toBeNull();
  });
});
