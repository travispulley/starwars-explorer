/** A run of pages with no link of its own, `from` to `to` inclusive. Always two pages or more. */
export interface PageGap {
  from: number;
  to: number;
}

export type PageItem = number | PageGap;

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/**
 * What a row of page links shows when it has room for `slots` of them (an odd
 * number, five or more): every page when they fit, otherwise the first page,
 * the last, the current one with as many neighbours as fit, and a gap for
 * each run left out.
 *
 * The row is always exactly `slots` long, so the links do not shift under the
 * pointer from one page to the next.
 */
export function pageNumbers(currentPage: number, totalPages: number, slots = 7): PageItem[] {
  if (totalPages <= slots) return range(1, totalPages);

  const current = Math.min(Math.max(1, currentPage), totalPages);
  /** Neighbours shown on each side of the current page when it is far from both ends. */
  const reach = Math.floor((slots - 5) / 2);
  /** Pages shown in an unbroken run from one end when the current page is near it. */
  const run = slots - 2;

  if (current - reach <= 3) return [...range(1, run), { from: run + 1, to: totalPages - 1 }, totalPages];
  if (current + reach >= totalPages - 2) return [1, { from: 2, to: totalPages - run }, ...range(totalPages - run + 1, totalPages)];
  return [
    1,
    { from: 2, to: current - reach - 1 },
    ...range(current - reach, current + reach),
    { from: current + reach + 1, to: totalPages - 1 },
    totalPages,
  ];
}
