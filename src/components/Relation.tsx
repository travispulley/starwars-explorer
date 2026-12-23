import { Suspense, use, useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { refKey, type Ref } from "@/lib/entity";
import { load } from "@/lib/load";
import { relationCount, relationLabel } from "@/lib/presentation";
import type { DataSource } from "@/lib/sources";
import { cn } from "@/lib/utils";
import { EntityLink } from "./EntityLink";
import { ErrorBoundary } from "./ErrorBoundary";

/** Loads the records behind a list of references, once per distinct list. */
function useRelated(source: DataSource, refs: Ref[]) {
  const key = `${source.id}|many|${refs.map(refKey).join(",")}`;
  return use(load(key, () => source.getMany(refs)));
}

interface NamesProps {
  source: DataSource;
  refs: Ref[];
  className?: string;
}

/** The related records, by name, each a link to its own page. */
export function RelatedNames({ source, refs, className }: NamesProps) {
  const entities = useRelated(source, refs);
  if (!entities.length) return <p className="text-sm text-muted-foreground">These records are not available from this source.</p>;
  return (
    <ul className={className}>
      {entities.map(entity => (
        <li key={refKey(entity.ref)}>
          <EntityLink to={entity.ref} className="text-hologram underline-offset-4 hover:underline">
            {entity.title}
          </EntityLink>
        </li>
      ))}
    </ul>
  );
}

const loadFailed = () => <p className="text-sm text-destructive">Couldn’t load these.</p>;

/** Names shown before a card asks the reader to open the record for the rest. */
const PREVIEW = 10;

interface RelationToggleProps {
  source: DataSource;
  /** The record the relation belongs to, for the "all of them" link. */
  owner: Ref;
  name: string;
  refs: Ref[];
}

/**
 * A relation on a card: a count that opens into the related names.
 * Nothing is fetched until it is opened.
 */
export function RelationToggle({ source, owner, name, refs }: RelationToggleProps) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const label = relationLabel(name);
  const preview = refs.slice(0, PREVIEW);

  return (
    <div className={cn(open && "basis-full")}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen(!open)}
        className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs text-muted-foreground transition-colors hover:border-hologram hover:text-hologram aria-expanded:border-hologram aria-expanded:text-hologram"
      >
        {relationCount(name, refs.length)}
        <ChevronDown className={cn("size-3 transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      <div id={listId} hidden={!open} className="mt-2 border-l pl-3 text-sm">
        {open && (
          <ErrorBoundary resetKey={refKey(owner)} fallback={loadFailed}>
            <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
              <RelatedNames source={source} refs={preview} className="flex flex-col gap-1" />
              {refs.length > PREVIEW && (
                <EntityLink to={owner} className="mt-1 inline-block text-muted-foreground underline underline-offset-4 hover:text-foreground">
                  All {refs.length} {label}
                </EntityLink>
              )}
            </Suspense>
          </ErrorBoundary>
        )}
      </div>
    </div>
  );
}

interface RelationSectionProps {
  source: DataSource;
  owner: Ref;
  name: string;
  refs: Ref[];
}

/** A relation on a record's own page: a heading and every related name. */
export function RelationSection({ source, owner, name, refs }: RelationSectionProps) {
  const label = relationLabel(name);
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold">
        {label.charAt(0).toUpperCase() + label.slice(1)}
        {refs.length > 1 && <span className="ml-2 font-normal text-muted-foreground">{refs.length}</span>}
      </h3>
      <ErrorBoundary resetKey={refKey(owner)} fallback={loadFailed}>
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
          <RelatedNames source={source} refs={refs} className="flex flex-wrap gap-x-4 gap-y-1 text-sm" />
        </Suspense>
      </ErrorBoundary>
    </section>
  );
}
