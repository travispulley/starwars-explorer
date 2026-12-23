import { Suspense, use, useDeferredValue, useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAnnouncement } from "@/lib/announce";
import { refKey } from "@/lib/entity";
import { forget, load } from "@/lib/load";
import { typeIcon } from "@/lib/presentation";
import type { DataSource, SourceInfo } from "@/lib/sources";
import { useTitlePart } from "@/lib/title";
import { closeDetail, hrefFor, navigate, type UrlState } from "@/lib/url-state";
import { cn } from "@/lib/utils";
import { EntityCard } from "./EntityCard";
import { EntityDetail } from "./EntityDetail";
import { ErrorBoundary } from "./ErrorBoundary";
import { LoadingSkeleton } from "./LoadingSkeleton";
import { Pagination } from "./Pagination";
import { switchSource } from "./SourcePicker";

const PAGE_SIZES = [12, 24, 48];
const PAGE_SIZE_KEY = "explorer:page-size";
const SEARCH_DELAY_MS = 250;
/** Radix Select cannot have an item with an empty value, so the default sort gets a name. */
const DEFAULT_SORT = "default";

function usePageSize() {
  const [size, setSize] = useState(() => {
    const stored = Number(globalThis.localStorage?.getItem(PAGE_SIZE_KEY));
    return PAGE_SIZES.includes(stored) ? stored : 24;
  });
  const update = (next: number) => {
    setSize(next);
    globalThis.localStorage?.setItem(PAGE_SIZE_KEY, String(next));
  };
  return [size, update] as const;
}

/** What the results area shows. A string, so "did it change" is a plain comparison. */
type View = { q: string } | { type: string; page: number; sort: string; pageSize: number };

export function loadSourceInfo(source: DataSource): Promise<SourceInfo> {
  return load(`${source.id}|info`, () => source.info());
}

/** The app below the masthead: type navigation, search and sort, results, and the open record. */
export function Explorer({ source, url }: { source: DataSource; url: UrlState }) {
  const info = use(loadSourceInfo(source));
  const type = url.type && info.types.includes(url.type) ? url.type : info.types[0]!;
  const sorts = info.sorts(type);
  const sort = sorts.some(option => option.value === url.sort) ? url.sort : "";
  const [pageSize, setPageSize] = usePageSize();

  // The results lag behind the address bar while the next page loads, so the old page stays up, dimmed.
  const view = JSON.stringify((url.q ? { q: url.q } : { type, page: url.page, sort, pageSize }) satisfies View);
  const shownView = useDeferredValue(view);
  const shown = JSON.parse(shownView) as View;

  const typeLabel = type.replace(/_/g, " ").replace(/^./, c => c.toUpperCase());
  useTitlePart("view", url.q ? `Search: ${url.q}` : `${typeLabel}${url.page > 1 ? `, page ${url.page}` : ""}`);

  // A record followed from another record starts at its top, not where the last one was scrolled to.
  const dialog = useRef<HTMLDivElement>(null);
  /** What had focus when the record was opened, to hand focus back to when it closes. */
  const opener = useRef<Element | null>(null);
  const detailKey = url.detail && refKey(url.detail);
  useEffect(() => {
    // In braces on purpose: newer browsers return a promise from `scrollTo`, and React would take it for a cleanup function.
    dialog.current?.scrollTo({ top: 0 });
  }, [detailKey]);

  return (
    <>
      {/* The types wrap onto more lines when they do not fit. Nothing here scrolls, so nothing is hidden off the edge. */}
      <nav aria-label="Record types" className="-mx-1 flex flex-wrap gap-x-1 border-b">
        {info.types.map(name => {
          const Icon = typeIcon(name);
          const current = !url.q && name === type;
          const target = { type: name, page: 1, sort: "", q: "", detail: null };
          return (
            <a
              key={name}
              href={hrefFor(target)}
              onClick={event => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                navigate(target);
              }}
              aria-current={current ? "page" : undefined}
              className={cn(
                "-mb-px flex shrink-0 items-center gap-2 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground capitalize transition-colors hover:text-foreground",
                current && "border-crawl text-crawl hover:text-crawl",
              )}
            >
              {/* On a phone the names alone fit in two lines; with icons they take three. */}
              <Icon className="hidden size-4 sm:block" aria-hidden="true" />
              {name.replace(/_/g, " ")}
            </a>
          );
        })}
      </nav>

      <div role="search" className="my-5 flex flex-wrap gap-2">
        <SearchBox value={url.q} />
        {sorts.length > 1 && !url.q && (
          <Select value={sort || DEFAULT_SORT} onValueChange={next => navigate({ sort: next === DEFAULT_SORT ? "" : next, page: 1 })}>
            <SelectTrigger className="w-44" aria-label="Sort order">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sorts.map(option => (
                <SelectItem key={option.value || DEFAULT_SORT} value={option.value || DEFAULT_SORT}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {!url.q && (
          <Select
            value={String(pageSize)}
            onValueChange={next => {
              setPageSize(Number(next));
              navigate({ page: 1 }, { replace: true });
            }}
          >
            <SelectTrigger className="w-32" aria-label="Records per page">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZES.map(size => (
                <SelectItem key={size} value={String(size)}>
                  {size} per page
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      <div id="results" tabIndex={-1} aria-busy={shownView !== view} className={cn("scroll-mt-6 outline-none transition-opacity", shownView !== view && "opacity-50")}>
        <ErrorBoundary
          resetKey={shownView}
          fallback={(error, retry) => <LoadError source={source} what={"q" in shown ? "search results" : shown.type} error={error} retry={retry} usingBuiltIn={url.api === null} />}
        >
          <Suspense fallback={<LoadingSkeleton />}>
            {"q" in shown ? <SearchResults source={source} q={shown.q} /> : <ResourceList source={source} {...shown} />}
          </Suspense>
        </ErrorBoundary>
      </div>

      <Dialog open={url.detail !== null} onOpenChange={open => !open && closeDetail()}>
        <DialogContent
          ref={dialog}
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain bg-popover p-6 sm:max-w-[min(48rem,calc(100%-2rem))] sm:p-8"
          // Focus goes to the record as a whole, so it is read from its name down, not from the first link inside it.
          onOpenAutoFocus={event => {
            event.preventDefault();
            opener.current = document.activeElement;
            dialog.current?.focus();
          }}
          // Back to the link that opened it. The dialog has no trigger button of its own to return to, so this is done by hand;
          // a record opened by its address has no opener, and focus goes to the top of the results.
          onCloseAutoFocus={event => {
            event.preventDefault();
            const from = opener.current;
            if (from instanceof HTMLElement && from.isConnected && from !== document.body) from.focus();
            else (document.getElementById("results-heading") ?? document.getElementById("results"))?.focus({ preventScroll: true });
          }}
        >
          {url.detail && (
            <ErrorBoundary
              key={refKey(url.detail)}
              resetKey={refKey(url.detail)}
              fallback={(error, retry) => (
                <div role="alert">
                  <DialogTitle>This record didn’t load</DialogTitle>
                  <DialogDescription className="mt-2">{error.message}</DialogDescription>
                  <Button className="mt-4" onClick={() => (forget(`${source.id}|get|`), retry())}>
                    Try again
                  </Button>
                </div>
              )}
            >
              <Suspense
                fallback={
                  <div role="status">
                    <DialogTitle className="sr-only">Loading record</DialogTitle>
                    <DialogDescription className="sr-only">One moment.</DialogDescription>
                    <LoadingSkeleton cards={1} />
                  </div>
                }
              >
                <EntityDetail source={source} entityRef={url.detail} />
              </Suspense>
            </ErrorBoundary>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The search field. It owns the text being typed; the address bar gets it after a pause. */
function SearchBox({ value }: { value: string }) {
  const [text, setText] = useState(value);
  const [committed, setCommitted] = useState(value);
  // The address changed without typing (back button, a type link): show what it says.
  if (value !== committed) {
    setCommitted(value);
    setText(value);
  }

  useEffect(() => {
    if (text.trim() === value) return;
    const timer = setTimeout(() => {
      // The first keystrokes add a history entry, so Back returns to the list. Refining the search does not.
      navigate({ q: text.trim(), page: 1, detail: null }, { replace: value !== "" && text.trim() !== "" });
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text, value]);

  return (
    <div className="relative min-w-56 flex-1">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input
        type="search"
        value={text}
        onChange={event => setText(event.target.value)}
        placeholder="Search every record"
        aria-label="Search every record"
        className="px-9 [&::-webkit-search-cancel-button]:hidden"
      />
      {text && (
        <button
          type="button"
          onClick={() => {
            setText("");
            navigate({ q: "" });
          }}
          aria-label="Clear search"
          className="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer rounded p-1.5 text-muted-foreground hover:text-foreground"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function ResourceList({ source, type, page, sort, pageSize }: { source: DataSource; type: string; page: number; sort: string; pageSize: number }) {
  const key = `${source.id}|list|${type}|${page}|${pageSize}|${sort}`;
  const { count, items } = use(load(key, () => source.list({ type, page, pageSize, sort })));
  const totalPages = Math.ceil(count / pageSize);
  const label = type.replace(/_/g, " ");
  const summary = `${count.toLocaleString("en-US")} ${label}${totalPages > 1 ? `, page ${page} of ${totalPages}` : ""}`;
  useAnnouncement(count === 0 ? `This source has no ${label}.` : items.length === 0 ? `There is no page ${page}.` : summary);

  if (count === 0) return <Notice>This source has no {label}.</Notice>;
  if (items.length === 0) {
    return (
      <Notice>
        There is no page {page}. The last page of {label} is{" "}
        <a href={hrefFor({ page: totalPages })} onClick={event => (event.preventDefault(), navigate({ page: totalPages }))} className="text-hologram underline underline-offset-4">
          page {totalPages}
        </a>
        .
      </Notice>
    );
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3">
        <ResultsHeading>{summary}</ResultsHeading>
        <Pagination currentPage={page} totalPages={totalPages} label="Pages" className="min-w-0 flex-1 basis-72" />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {items.map(entity => (
          <EntityCard key={refKey(entity.ref)} source={source} entity={entity} />
        ))}
      </div>
      {totalPages > 1 && (
        <Pagination currentPage={page} totalPages={totalPages} label="Pages, below the list" align="center" returnToResults className="mt-6" />
      )}
    </>
  );
}

function SearchResults({ source, q }: { source: DataSource; q: string }) {
  const { count, items } = use(load(`${source.id}|search|${q}`, () => source.search(q)));
  const summary =
    `${count.toLocaleString("en-US")} ${count === 1 ? "record matches" : "records match"} “${q}”` + (count > items.length ? `. These are the ${items.length} best matches` : "");
  useAnnouncement(items.length === 0 ? `Nothing matches “${q}”.` : summary);

  if (items.length === 0) {
    return <Notice>Nothing matches “{q}”. Search looks at names, other names and descriptions, so try fewer words or another spelling.</Notice>;
  }
  return (
    <>
      <div className="mb-4">
        <ResultsHeading>{summary}</ResultsHeading>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {items.map(entity => (
          <EntityCard key={refKey(entity.ref)} source={source} entity={entity} showType />
        ))}
      </div>
    </>
  );
}

/**
 * Says what the cards below it are. It is the heading of the results, and
 * where focus lands after a jump to them.
 */
function ResultsHeading({ children }: { children: string }) {
  return (
    <h2 id="results-heading" tabIndex={-1} className="rounded-sm text-sm font-normal text-muted-foreground">
      {children}
    </h2>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border bg-card/90 p-6 text-muted-foreground">{children}</p>;
}

interface LoadErrorProps {
  source: DataSource;
  what: string;
  error: Error;
  retry: () => void;
  usingBuiltIn: boolean;
}

/** Says what failed and offers the two ways out: try again, or fall back to the data that ships with the app. */
export function LoadError({ source, what, error, retry, usingBuiltIn }: LoadErrorProps) {
  return (
    <div role="alert" className="rounded-lg border border-destructive/50 bg-card/90 p-6">
      <h2 className="text-lg font-semibold">Couldn’t load {what.replace(/_/g, " ")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{error.message}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => (forget(source.id), retry())}>Try again</Button>
        {!usingBuiltIn && (
          <Button variant="outline" onClick={() => switchSource(null)}>
            Use the built-in dataset
          </Button>
        )}
      </div>
    </div>
  );
}
