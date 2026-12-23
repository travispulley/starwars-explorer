import { SOURCE_CHOICES } from "./index";

/**
 * A link can name any API in `?api=`, and whatever that API returns is shown
 * as this app's content. So an address the reader did not choose is not
 * fetched until they agree to it. Agreement lasts for the browser session.
 */
const STORAGE_KEY = "explorer:approved-apis";

const approved = new Set<string>(readStored());

function readStored(): string[] {
  try {
    const stored = JSON.parse(globalThis.sessionStorage?.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(stored) ? stored.filter(item => typeof item === "string") : [];
  } catch {
    return [];
  }
}

/** The host a data-source address points at. For showing to the reader only, never for deciding. */
export function apiHost(api: string): string {
  try {
    return new URL(api).host;
  } catch {
    return api;
  }
}

/**
 * The exact address an approval covers: scheme, host, port, path and query,
 * without trailing slashes, which is the address `restSource` fetches from.
 * Agreeing to one API on a host says nothing about another path on it, nor
 * about the same host over plain http.
 */
export function approvalKey(api: string): string | null {
  try {
    const url = new URL(api);
    return url.origin + url.pathname.replace(/\/+$/, "") + url.search;
  } catch {
    return null;
  }
}

/** Whether data may be loaded from this `?api=` value without asking. */
export function isApprovedApi(api: string | null): boolean {
  if (api === null || api === "server") return true;
  if (SOURCE_CHOICES.some(choice => choice.param === api)) return true;
  const key = approvalKey(api);
  return key !== null && approved.has(key);
}

/** Records that the reader chose this API themselves. */
export function approveApi(api: string) {
  const key = approvalKey(api);
  if (key === null) return;
  approved.add(key);
  try {
    globalThis.sessionStorage?.setItem(STORAGE_KEY, JSON.stringify([...approved]));
  } catch {
    // Storage can be unavailable (private mode, quota). The approval then lasts until reload.
  }
}
