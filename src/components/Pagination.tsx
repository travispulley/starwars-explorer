import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { focusResults } from "@/lib/announce";
import { pageNumbers, type PageGap } from "@/lib/pagination";
import { hrefFor, navigate } from "@/lib/url-state";
import { cn } from "@/lib/utils";

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  /** Names this set of links apart from the other one on the page. */
  label: string;
  /** Which side of its container the row sits on. */
  align?: "end" | "center";
  /**
   * Move focus and the view to the top of the results after a link is used.
   * For the links below the list, where the reader would otherwise be left at
   * the foot of the new page.
   */
  returnToResults?: boolean;
  className?: string;
}

/**
 * The row is as long as its container has room for. Each step is rendered and
 * the container's width picks one, so the right row is there on the first
 * paint with nothing measured in script. A slot is 2.25rem wide with a
 * 0.25rem gap, and a row has two more slots than pages: previous and next.
 */
const ROWS = [
  { slots: 5, show: "flex @[22.25rem]:hidden" },
  { slots: 7, show: "hidden @[22.25rem]:flex @[32.25rem]:hidden" },
  { slots: 11, show: "hidden @[32.25rem]:flex @[42.25rem]:hidden" },
  { slots: 15, show: "hidden @[42.25rem]:flex" },
];

const slot =
  "inline-flex h-9 min-w-9 items-center justify-center rounded-md border border-input px-2 text-sm transition-colors hover:border-hologram hover:text-hologram";

/**
 * Page links: the first page, the last, the pages around the current one, and
 * previous and next. A run of pages with no link of its own is a field that
 * takes a page number, so every page is one step away. The links are real
 * links, so a page can be opened in a new tab or copied.
 */
export function Pagination({ currentPage, totalPages, label, align = "end", returnToResults = false, className }: PaginationProps) {
  if (totalPages <= 1) return null;

  const go = (page: number, refocus = returnToResults) => {
    navigate({ page });
    if (refocus) focusResults();
  };
  const onClick = (page: number) => (event: React.MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(page);
  };

  const step = (page: number, name: string, icon: React.ReactNode) => {
    const there = page >= 1 && page <= totalPages;
    // Still a link when there is nowhere to go, so that focus stays on it at the last page instead of being dropped.
    return there ? (
      <a href={hrefFor({ page })} onClick={onClick(page)} aria-label={name} className={slot}>
        {icon}
      </a>
    ) : (
      <a role="link" aria-disabled="true" aria-label={name} tabIndex={-1} className={cn(slot, "pointer-events-none opacity-35")}>
        {icon}
      </a>
    );
  };

  return (
    <nav aria-label={label} className={cn("@container", className)}>
      {ROWS.map(row => (
        <ul key={row.slots} className={cn(row.show, "flex-wrap items-center gap-1", align === "center" ? "justify-center" : "justify-end")}>
          <li>{step(currentPage - 1, "Previous page", <ChevronLeft className="size-4" aria-hidden="true" />)}</li>
          {pageNumbers(currentPage, totalPages, row.slots).map(item =>
            typeof item === "number" ? (
              <li key={item}>
                <a
                  href={hrefFor({ page: item })}
                  onClick={onClick(item)}
                  aria-label={`Page ${item}`}
                  aria-current={item === currentPage ? "page" : undefined}
                  className={cn(slot, item === currentPage && "border-crawl bg-crawl font-semibold text-primary-foreground hover:border-crawl hover:text-primary-foreground")}
                >
                  {item}
                </a>
              </li>
            ) : (
              <li key={`gap-${item.from}`}>
                {/* Wherever the reader types a page number, they are sent to the results: the field they typed in may not survive the jump. */}
                <PageField gap={item} totalPages={totalPages} onGo={page => go(page, true)} />
              </li>
            ),
          )}
          <li>{step(currentPage + 1, "Next page", <ChevronRight className="size-4" aria-hidden="true" />)}</li>
        </ul>
      ))}
    </nav>
  );
}

/**
 * Stands where a run of pages has no links: an ellipsis until it is used, then
 * a field for the page to go to. The browser checks the number and says what
 * is wrong with it.
 */
function PageField({ gap, totalPages, onGo }: { gap: PageGap; totalPages: number; onGo: (page: number) => void }) {
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);

  return (
    <form
      onSubmit={event => {
        event.preventDefault();
        const page = Number(text);
        setText("");
        if (Number.isInteger(page) && page >= 1 && page <= totalPages) onGo(page);
      }}
    >
      <input
        type="number"
        inputMode="numeric"
        enterKeyHint="go"
        name="page"
        autoComplete="off"
        min={1}
        max={totalPages}
        step={1}
        required
        value={text}
        onChange={event => setText(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setText("");
        }}
        placeholder={focused ? `${gap.from}–${gap.to}` : "…"}
        aria-label={`Go to page, 1 to ${totalPages}`}
        title={`Pages ${gap.from} to ${gap.to}: type a page number`}
        className={cn(
          slot,
          "w-9 cursor-text bg-transparent px-0 text-center [appearance:textfield] placeholder:text-muted-foreground focus:w-18 focus:border-hologram [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
        )}
      />
    </form>
  );
}
