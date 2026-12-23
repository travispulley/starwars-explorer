import { Suspense, use, useDeferredValue, useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { refKey } from "@/lib/entity";
import { forget, load } from "@/lib/load";
import { typeIcon } from "@/lib/presentation";
import type { DataSource, SourceInfo } from "@/lib/sources";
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

  return (
    <>
      <nav aria-label="Record types" className="-mx-1 flex gap-1 overflow-x-auto border-b">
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
              <Icon className="size-4" aria-hidden="true" />
              {name.replace(/_/g, " ")}
            </a>
          );
        })}
      </nav>

      <div className="my-5 flex flex-wrap gap-2">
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

      <main aria-busy={shownView !== view} className={cn("transition-opacity", shownView !== view && "opacity-50")}>
        <ErrorBoundary
          resetKey={shownView}
          fallback={(error, retry) => <LoadError source={source} what={"q" in shown ? "search results" : shown.type} error={error} retry={retry} usingBuiltIn={url.api === null} />}
        >
          <Suspense fallback={<LoadingSkeleton />}>
            {"q" in shown ? <SearchResults source={source} q={shown.q} /> : <ResourceList source={source} {...shown} />}
          </Suspense>
        </ErrorBoundary>
      </main>

      <Dialog open={url.detail !== null} onOpenChange={open => !open && closeDetail()}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto bg-popover p-6 sm:max-w-3xl sm:p-8" aria-describedby={undefined}>
          {url.detail && (
            <ErrorBoundary
              key={refKey(url.detail)}
              resetKey={refKey(url.detail)}
              fallback={(error, retry) => (
                <div role="alert">
                  <DialogTitle>This record didn't load</DialogTitle>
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
          className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1 text-muted-foreground hover:text-foreground"
        >
          <X className="size-4" />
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
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {count.toLocaleString("en-US")} {label}
          {totalPages > 1 && `, page ${page} of ${totalPages}`}
        </p>
        <Pagination currentPage={page} totalPages={totalPages} />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {items.map(entity => (
          <EntityCard key={refKey(entity.ref)} source={source} entity={entity} />
        ))}
      </div>
      {totalPages > 1 && (
        <div className="mt-6 flex justify-center">
          <Pagination currentPage={page} totalPages={totalPages} />
        </div>
      )}
    </>
  );
}

function SearchResults({ source, q }: { source: DataSource; q: string }) {
  const { count, items } = use(load(`${source.id}|search|${q}`, () => source.search(q)));

  if (items.length === 0) {
    return <Notice>Nothing matches “{q}”. Search looks at names, other names and descriptions, so try fewer words or another spelling.</Notice>;
  }
  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground">
        {count.toLocaleString("en-US")} {count === 1 ? "record matches" : "records match"} “{q}”
        {count > items.length && `. These are the ${items.length} best matches`}
      </p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {items.map(entity => (
          <EntityCard key={refKey(entity.ref)} source={source} entity={entity} showType />
        ))}
      </div>
    </>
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
      <h2 className="text-lg font-semibold">Couldn't load {what.replace(/_/g, " ")}</h2>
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
