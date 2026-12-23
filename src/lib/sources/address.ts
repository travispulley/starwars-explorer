/**
 * The one form an API address takes inside the app.
 *
 * An address arrives as free text, from the address bar or the "Another API"
 * field. It is parsed here once, and everything after that (what is shown,
 * what is approved, what is fetched) uses the result and never the original
 * text. Otherwise two readers of the same text could disagree about where it
 * points: a URL parser trims whitespace and resolves "..", string
 * concatenation does neither.
 *
 * The canonical form is scheme, host, port and path, with no trailing slash.
 * An address with a query, a fragment or credentials is refused: none can be
 * part of a base that record paths are appended to.
 */
export function canonicalApiUrl(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.search || url.hash || url.username || url.password) return null;
  return url.origin + url.pathname.replace(/\/+$/, "");
}
