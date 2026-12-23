import { useEffect } from "react";

const SITE = "Star Wars Explorer";

/** The parts of the tab title, most specific first: the open record, then the list or search behind it. */
const parts: Record<"record" | "view", string> = { record: "", view: "" };

export function composeTitle(record: string, view: string): string {
  return [record, view, SITE].filter(Boolean).join(" – ");
}

/**
 * Names one part of what is on screen in the tab title, for as long as the
 * calling component is mounted. The title is how a tab, a history entry and a
 * bookmark are told apart, and the first thing a screen reader says after a
 * navigation.
 */
export function useTitlePart(slot: keyof typeof parts, text: string) {
  useEffect(() => {
    parts[slot] = text;
    document.title = composeTitle(parts.record, parts.view);
    return () => {
      parts[slot] = "";
      document.title = composeTitle(parts.record, parts.view);
    };
  }, [slot, text]);
}
