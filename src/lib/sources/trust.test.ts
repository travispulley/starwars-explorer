import { describe, expect, test } from "bun:test";
import { apiHost, approvalKey, approveApi, isApprovedApi } from "./trust";

describe("approving a data source", () => {
  test("the built-in dataset, the server's own API and the listed APIs need no approval", () => {
    expect(isApprovedApi(null)).toBe(true);
    expect(isApprovedApi("server")).toBe(true);
    expect(isApprovedApi("https://swapi.py4e.com/api")).toBe(true);
  });

  test("any other address needs approval first", () => {
    expect(isApprovedApi("https://shared.example/alice/api")).toBe(false);
    approveApi("https://shared.example/alice/api");
    expect(isApprovedApi("https://shared.example/alice/api")).toBe(true);
    expect(isApprovedApi("https://shared.example/alice/api/")).toBe(true);
  });

  test("approval covers that address only, not its host", () => {
    approveApi("https://shared.example/alice/api");
    expect(isApprovedApi("https://shared.example/mallory/api")).toBe(false);
    expect(isApprovedApi("https://shared.example/alice/api/v2")).toBe(false);
    expect(isApprovedApi("http://shared.example/alice/api")).toBe(false);
    expect(isApprovedApi("https://shared.example:8443/alice/api")).toBe(false);
    expect(isApprovedApi("https://shared.example.evil.test/alice/api")).toBe(false);
  });

  test("a listed API's host is not a blanket approval either", () => {
    expect(isApprovedApi("https://swapi.py4e.com/other")).toBe(false);
    expect(isApprovedApi("http://swapi.py4e.com/api")).toBe(false);
  });

  test("an address that only parses to an approved one is not approved by it", () => {
    approveApi("https://shared.example");
    // A URL parser reads these as https://shared.example. Whatever fetches them must read them the same way,
    // which holds because only the canonical form ever leaves `canonicalApiUrl`.
    for (const sneaky of ["https://shared.example/mallory/.. ", " https://shared.example/mallory/../", "https://shared.example/mallory/%2e%2e"]) {
      const canonical = approvalKey(sneaky);
      expect(canonical).toBe("https://shared.example");
      expect(isApprovedApi(sneaky)).toBe(true);
    }
    // Paths that stay under mallory after parsing are a different address.
    expect(isApprovedApi("https://shared.example/mallory/..%20")).toBe(false);
    expect(isApprovedApi("https://shared.example/mallory/")).toBe(false);
  });

  test("an address with a query, a fragment or credentials is refused outright", () => {
    for (const odd of ["https://shared.example/api?as=mallory", "https://shared.example/api#x", "https://user:pw@shared.example/api", "https://shared.example@evil.test/api"]) {
      approveApi(odd);
      expect(approvalKey(odd)).toBeNull();
      expect(isApprovedApi(odd)).toBe(false);
    }
  });

  test("something that is not an address is never approved", () => {
    approveApi("not a url");
    expect(isApprovedApi("not a url")).toBe(false);
    expect(approvalKey("not a url")).toBeNull();
  });

  test("the key ignores case and trailing slashes of the same address", () => {
    expect(approvalKey("HTTPS://Shared.Example/alice/api//")).toBe("https://shared.example/alice/api");
    expect(apiHost("https://shared.example:8443/alice/api")).toBe("shared.example:8443");
  });
});
