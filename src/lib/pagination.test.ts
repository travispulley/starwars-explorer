import { describe, expect, test } from "bun:test";
import { pageNumbers, type PageItem } from "./pagination";

const gap = (from: number, to: number) => ({ from, to });

/** Every page an item stands for, so a row can be checked for covering 1..total exactly once, in order. */
const covered = (items: PageItem[]) =>
  items.flatMap(item => (typeof item === "number" ? [item] : Array.from({ length: item.to - item.from + 1 }, (_, i) => item.from + i)));

describe("pageNumbers", () => {
  test("shows every page when they fit", () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(2, 3)).toEqual([1, 2, 3]);
    expect(pageNumbers(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(pageNumbers(1, 0)).toEqual([]);
  });

  test("near the start, runs from page 1 and leaves one gap", () => {
    expect(pageNumbers(1, 31)).toEqual([1, 2, 3, 4, 5, gap(6, 30), 31]);
    expect(pageNumbers(4, 31)).toEqual([1, 2, 3, 4, 5, gap(6, 30), 31]);
  });

  test("in the middle, keeps the current page's neighbours", () => {
    expect(pageNumbers(5, 31)).toEqual([1, gap(2, 3), 4, 5, 6, gap(7, 30), 31]);
    expect(pageNumbers(16, 31)).toEqual([1, gap(2, 14), 15, 16, 17, gap(18, 30), 31]);
  });

  test("near the end, runs up to the last page", () => {
    expect(pageNumbers(27, 31)).toEqual([1, gap(2, 25), 26, 27, 28, gap(29, 30), 31]);
    expect(pageNumbers(28, 31)).toEqual([1, gap(2, 26), 27, 28, 29, 30, 31]);
    expect(pageNumbers(31, 31)).toEqual([1, gap(2, 26), 27, 28, 29, 30, 31]);
  });

  test("uses the room it is given", () => {
    expect(pageNumbers(1, 31, 5)).toEqual([1, 2, 3, gap(4, 30), 31]);
    expect(pageNumbers(9, 31, 5)).toEqual([1, gap(2, 8), 9, gap(10, 30), 31]);
    expect(pageNumbers(1, 31, 11)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, gap(10, 30), 31]);
    expect(pageNumbers(16, 31, 11)).toEqual([1, gap(2, 12), 13, 14, 15, 16, 17, 18, 19, gap(20, 30), 31]);
  });

  test("treats a page outside the range as the nearest end", () => {
    expect(pageNumbers(99, 31)).toEqual(pageNumbers(31, 31));
    expect(pageNumbers(0, 31)).toEqual(pageNumbers(1, 31));
  });

  for (const slots of [5, 7, 11, 15]) {
    test(`with ${slots} slots: same length on every page, every page reachable, no one-page gap`, () => {
      for (const total of [slots + 1, slots + 2, 31, 67, 250]) {
        for (let page = 1; page <= total; page++) {
          const items = pageNumbers(page, total, slots);
          expect(items).toHaveLength(slots);
          expect(items).toContain(page);
          expect(covered(items)).toEqual(Array.from({ length: total }, (_, i) => i + 1));
          for (const item of items) {
            if (typeof item !== "number") expect(item.to).toBeGreaterThan(item.from);
          }
        }
      }
    });
  }
});
