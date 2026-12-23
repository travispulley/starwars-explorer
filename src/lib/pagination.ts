export type PageItem = number | "ellipsis";

/**
 * The page links to show: all of them when there are few, otherwise the first,
 * the last, and the current page with one neighbour on each side.
 */
export function pageNumbers(currentPage: number, totalPages: number): PageItem[] {
  if (totalPages <= 7) return Array.from({ length: Math.max(0, totalPages) }, (_, i) => i + 1);

  const pages: PageItem[] = [1];
  if (currentPage > 3) pages.push("ellipsis");
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);
  for (let page = start; page <= end; page++) pages.push(page);
  if (currentPage < totalPages - 2) pages.push("ellipsis");
  pages.push(totalPages);
  return pages;
}
