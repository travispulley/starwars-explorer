import type { Entity, Ref } from "@/lib/entity";

export interface ListQuery {
  type: string;
  /** 1-based page of `pageSize` records. */
  page: number;
  pageSize: number;
  /** A sort the source offers (see `SourceInfo.sorts`). Omit for the source's own order. */
  sort?: string;
}

export interface Page {
  count: number;
  items: Entity[];
}

export interface SortOption {
  value: string;
  label: string;
}

export interface SourceInfo {
  /** Resource types the source serves, in the order it lists them. */
  types: string[];
  /** Sort orders the source can apply to a type. Empty when it only has its own order. */
  sorts(type: string): SortOption[];
  /** One line about the data, for the footer. */
  description: string;
}

/**
 * Where records come from. The UI talks to this and nothing else, so adding a
 * backend (another REST dialect, GraphQL, a different file format) means
 * writing one of these and listing it in `sources/index.ts`.
 */
export interface DataSource {
  /** Identifies the source in cache keys and the address bar. */
  id: string;
  info(): Promise<SourceInfo>;
  list(query: ListQuery): Promise<Page>;
  get(ref: Ref): Promise<Entity>;
  /** Resolves many references at once, in the order given. Unknown ones are dropped. */
  getMany(refs: Ref[]): Promise<Entity[]>;
  /** Searches every type. `count` may exceed `items.length` when the source caps results. */
  search(text: string): Promise<Page>;
}
