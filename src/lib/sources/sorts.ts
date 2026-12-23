import type { SortOption } from "./types";

/** Sort orders this project's own dataset offers. Films and series have a title and a timeline; the rest have a name. */
export function datasetSorts(type: string): SortOption[] {
  const timeline = type === "films" || type === "series";
  return [
    { value: "", label: timeline ? "Release order" : "Best known first" },
    { value: timeline ? "title" : "name", label: "A to Z" },
  ];
}
