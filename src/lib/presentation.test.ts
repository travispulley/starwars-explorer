import { describe, expect, test } from "bun:test";
import type { Entity } from "./entity";
import { facts, fieldLabel, formatField, leadFacts, outLinks, provenance, relationCount } from "./presentation";

const entity = (type: string, fields: Entity["fields"]): Entity => ({ ref: { type, id: "1" }, title: "T", fields, relations: {} });

describe("formatField", () => {
  test("adds units to numbers, from either API dialect", () => {
    expect(formatField("height", 172)).toBe("172 cm");
    expect(formatField("height", "172")).toBe("172 cm");
    expect(formatField("mass", "1,358")).toBe("1,358 kg");
    expect(formatField("diameter", 10465)).toBe("10,465 km");
  });

  test("leaves text that is not a number alone", () => {
    expect(formatField("crew", "30-165")).toBe("30-165");
    expect(formatField("gravity", "1 standard")).toBe("1 standard");
    expect(formatField("made_up_field", "anything")).toBe("anything");
  });

  test("shortens very large numbers", () => {
    expect(formatField("population", 1_000_000_000_000)).toBe("1 trillion");
    expect(formatField("population", 200_000)).toBe("200,000");
    expect(formatField("box_office", 775_398_007)).toBe("$775.4M");
  });

  test("writes dates out, however much of the date there is", () => {
    expect(formatField("release_date", "1977-05-25")).toBe("25 May 1977");
    expect(formatField("first_aired", "2018-03")).toBe("March 2018");
    expect(formatField("last_aired", "2018")).toBe("2018");
  });

  test("numbers episodes the way the films do", () => {
    expect(formatField("episode_id", 4)).toBe("IV");
    expect(formatField("episode_id", 9)).toBe("IX");
  });

  test("spaces out birth years", () => {
    expect(formatField("birth_year", "19BBY")).toBe("19 BBY");
    expect(formatField("birth_year", "41.9BBY")).toBe("41.9 BBY");
  });

  test("does not put a unit on an identifier-like number", () => {
    expect(formatField("seasons", 3)).toBe("3");
  });
});

describe("labels", () => {
  test("known fields have short labels, unknown ones are made readable", () => {
    expect(fieldLabel("eye_color")).toBe("Eyes");
    expect(fieldLabel("shield_generator_class")).toBe("Shield generator class");
  });

  test("relation counts read naturally", () => {
    expect(relationCount("films", 5)).toBe("5 films");
    expect(relationCount("planets", 1)).toBe("1 planet");
    expect(relationCount("species", 1)).toBe("1 species");
    expect(relationCount("people", 1)).toBe("1 person");
    expect(relationCount("homeworld", 1)).toBe("homeworld");
  });
});

describe("facts", () => {
  const luke = entity("people", {
    description: "farm boy",
    gender: "male",
    height: 172,
    mass: null,
    eye_color: "blue",
    performer: "Mark Hamill",
    birth_year: "19BBY",
    wikipedia_url: "https://en.wikipedia.org/wiki/Luke_Skywalker",
    notability: 65,
    sources: "wikidata,swapi",
  });

  test("leave out empty values, links and bookkeeping", () => {
    expect(facts(luke).map(f => f.key)).toEqual(["gender", "height", "eye_color", "performer", "birth_year"]);
  });

  test("a card leads with the most telling ones for its type", () => {
    expect(leadFacts(luke).map(f => f.key)).toEqual(["gender", "birth_year", "height", "performer"]);
  });

  test("a type nobody described still gets its first few facts", () => {
    expect(leadFacts(entity("droids", { a: 1, b: 2, c: 3, d: 4, e: 5 }), 3).map(f => f.key)).toEqual(["a", "b", "c"]);
  });
});

describe("links and provenance", () => {
  test("only http links are offered", () => {
    const links = outLinks(
      entity("people", {
        wikipedia_url: "https://en.wikipedia.org/wiki/Yoda",
        evil_url: "javascript:alert(1)",
        broken_url: "not a url",
        fan_site_url: "http://example.com/yoda",
        wikidata_id: "Q51730",
      }),
    );
    expect(links).toEqual([
      { label: "Wikipedia", href: "https://en.wikipedia.org/wiki/Yoda" },
      { label: "example.com", href: "http://example.com/yoda" },
      { label: "Wikidata", href: "https://www.wikidata.org/wiki/Q51730" },
    ]);
  });

  test("a link is named after a site only if it goes there", () => {
    const links = outLinks(
      entity("people", {
        wikipedia_url: "https://wikipedia.org.evil.example/wiki/Yoda",
        imdb_url: "https://evil.example/?imdb.com",
        wookieepedia_url: "https://starwars.fandom.com/wiki/Yoda",
      }),
    );
    expect(links.map(link => link.label)).toEqual(["wikipedia.org.evil.example", "evil.example", "Wookieepedia"]);
  });

  test("provenance reads as a sentence fragment", () => {
    expect(provenance(entity("people", { sources: "wikidata,swapi,curated" }))).toBe("Wikidata, SWAPI and hand-checked corrections");
    expect(provenance(entity("people", { sources: "wikidata" }))).toBe("Wikidata");
    expect(provenance(entity("people", {}))).toBeNull();
  });
});
