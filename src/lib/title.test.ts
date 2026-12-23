import { expect, test } from "bun:test";
import { composeTitle } from "./title";

test("the tab title goes from the most specific thing on screen to the site", () => {
  expect(composeTitle("", "")).toBe("Star Wars Explorer");
  expect(composeTitle("", "People, page 2")).toBe("People, page 2 – Star Wars Explorer");
  expect(composeTitle("Jabba the Hutt", "People")).toBe("Jabba the Hutt – People – Star Wars Explorer");
});
