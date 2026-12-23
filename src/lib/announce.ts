import { useEffect } from "react";

let region: HTMLElement | undefined;

/**
 * Tells a screen reader about a change it would otherwise miss: new results
 * arriving while focus stays where it was. Polite, so it waits its turn.
 */
export function announce(message: string) {
  if (!region) {
    region = document.createElement("div");
    region.setAttribute("role", "status");
    region.className = "sr-only";
    document.body.append(region);
  }
  region.textContent = message;
}

/** Announces `message` when the calling component first shows it, and whenever it changes. */
export function useAnnouncement(message: string) {
  useEffect(() => announce(message), [message]);
}

/**
 * Moves keyboard focus and the view to the top of the results, or to the main
 * content when no results are showing. For a jump that would otherwise leave
 * focus behind: the skip link, and paging from the foot of a list.
 */
export function focusResults() {
  const results = document.getElementById("results");
  const target = document.getElementById("results-heading") ?? results ?? document.getElementById("main");
  target?.focus({ preventScroll: true });
  (results ?? target)?.scrollIntoView({ block: "start" });
}
