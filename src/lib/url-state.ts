import { useCallback, useSyncExternalStore } from "react";
import { parseRefKey, refKey, type Ref } from "@/lib/entity";
import { canonicalApiUrl } from "@/lib/sources/address";

/**
 * Everything about what is on screen that is worth sharing lives in the
 * address bar, and only there. Components read it with `useUrlState` and
 * change it with `navigate`; nothing copies it into other state, so the back
 * button, a reload and a pasted link all show the same thing.
 *
 *   ?api=      data source, when not the built-in one
 *   ?type=     resource type, when not the source's first
 *   ?page=     page of the list
 *   ?sort=     sort order
 *   ?q=        search text
 *   ?detail=   open record, as type/id
 */
export interface UrlState {
  api: string | null;
  type: string | null;
  page: number;
  sort: string;
  q: string;
  detail: Ref | null;
}

export function parseUrlState(search: string): UrlState {
  const params = new URLSearchParams(search);
  const page = Number.parseInt(params.get("page") ?? "", 10);
  const api = params.get("api");
  return {
    // From here on the address exists only in its canonical form. See `sources/address.ts`.
    api: api === "server" ? api : api ? canonicalApiUrl(api) : null,
    type: params.get("type")?.match(/^[a-z_]+$/i) ? params.get("type") : null,
    page: Number.isFinite(page) && page > 0 ? page : 1,
    sort: params.get("sort") ?? "",
    q: params.get("q") ?? "",
    detail: parseRefKey(params.get("detail") ?? ""),
  };
}

/** The query string for a state, without the defaults, so the plain URL is the plain view. */
export function serializeUrlState(state: UrlState): string {
  const params = new URLSearchParams();
  if (state.api) params.set("api", state.api);
  if (state.type) params.set("type", state.type);
  if (state.page > 1) params.set("page", String(state.page));
  if (state.sort) params.set("sort", state.sort);
  if (state.q) params.set("q", state.q);
  if (state.detail) params.set("detail", refKey(state.detail));
  // A slash is legal in a query string; leaving it readable keeps `detail=people/1` as it has always been.
  const query = params.toString().replace(/%2F/g, "/");
  return query ? `?${query}` : "";
}

const CHANGE = "urlstatechange";

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(CHANGE, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(CHANGE, onChange);
  };
}

let cached: { search: string; state: UrlState } | undefined;
function snapshot(): UrlState {
  const search = window.location.search;
  if (cached?.search !== search) cached = { search, state: parseUrlState(search) };
  return cached.state;
}

export interface NavigateOptions {
  /** Replace the current history entry instead of adding one. For changes made by typing. */
  replace?: boolean;
}

export function navigate(patch: Partial<UrlState>, { replace = false }: NavigateOptions = {}) {
  const next = serializeUrlState({ ...snapshot(), ...patch });
  if (next === window.location.search) return;
  const url = window.location.pathname + next + window.location.hash;
  if (replace) window.history.replaceState(null, "", url);
  else window.history.pushState(null, "", url);
  window.dispatchEvent(new Event(CHANGE));
}

/** The href that `navigate(patch)` would go to, for real links that can be opened in a new tab. */
export function hrefFor(patch: Partial<UrlState>): string {
  return window.location.pathname + serializeUrlState({ ...snapshot(), ...patch });
}

export function useUrlState(): UrlState {
  return useSyncExternalStore(subscribe, snapshot);
}

/** Click handler for an in-app link: plain clicks navigate in place, modified clicks are left to the browser. */
export function useLinkHandler(patch: Partial<UrlState>, options?: NavigateOptions) {
  const key = JSON.stringify(patch);
  return useCallback(
    (event: React.MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(JSON.parse(key) as Partial<UrlState>, options);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, options?.replace],
  );
}
