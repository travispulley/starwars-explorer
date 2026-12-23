import { use } from "react";
import { ExternalLink } from "lucide-react";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { refKey, type Ref } from "@/lib/entity";
import { load } from "@/lib/load";
import { aliases, description, facts, outLinks, provenance, typeIcon, typeSingular } from "@/lib/presentation";
import { useTitlePart } from "@/lib/title";
import type { DataSource } from "@/lib/sources";
import { GalaxyGrid } from "./GalaxyGrid";
import { OutLink } from "./OutLink";
import { RelationSection } from "./Relation";

/** The names shown before the list of other names is cut short. */
const MAX_ALIASES = 6;

/** Everything about one record: all its facts, everything it is connected to, and where to read more. */
export function EntityDetail({ source, entityRef }: { source: DataSource; entityRef: Ref }) {
  const entity = use(load(`${source.id}|get|${refKey(entityRef)}`, () => source.get(entityRef)));
  const Icon = typeIcon(entity.ref.type);
  const summary = description(entity);
  const otherNames = aliases(entity)?.split(", ").slice(0, MAX_ALIASES).join(", ");
  const links = outLinks(entity);
  const origin = provenance(entity);
  const relations = Object.entries(entity.relations).filter(([, refs]) => refs.length > 0);
  const gridSquare = entity.fields.grid_square;
  useTitlePart("record", entity.title);

  return (
    <div className="flex flex-col gap-6">
      <header className="pr-8">
        <p className="mb-1 flex items-center gap-2 text-sm text-hologram">
          <Icon className="size-4" aria-hidden="true" />
          {typeSingular(entity.ref.type).replace(/^./, c => c.toUpperCase())}
        </p>
        <DialogTitle className="text-3xl leading-tight font-extrabold tracking-tight text-crawl">{entity.title}</DialogTitle>
        <DialogDescription className="mt-2 text-base text-foreground/85">
          {summary ?? `A ${typeSingular(entity.ref.type)} from this data source.`}
        </DialogDescription>
        {otherNames && <p className="mt-1 text-sm text-muted-foreground">Also known as {otherNames}</p>}
      </header>

      <div className="flex flex-wrap items-start gap-6">
        <dl className="grid min-w-0 flex-1 basis-72 grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {facts(entity).map(fact => (
            <div key={fact.key} className="col-span-2 grid grid-cols-subgrid">
              <dt className="text-muted-foreground">{fact.label}</dt>
              <dd>{fact.text}</dd>
            </div>
          ))}
        </dl>
        {typeof gridSquare === "string" && <GalaxyGrid square={gridSquare} name={entity.title} />}
      </div>

      {relations.map(([name, refs]) => (
        <RelationSection key={name} source={source} owner={entity.ref} name={name} refs={refs} />
      ))}

      {(links.length > 0 || origin) && (
        <footer className="border-t pt-4 text-sm text-muted-foreground">
          {links.length > 0 && (
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
              Read more on
              {links.map(link => (
                <OutLink key={link.href} href={link.href} className="inline-flex items-center gap-1 text-hologram underline-offset-4 hover:underline">
                  {link.label}
                  <ExternalLink className="size-3" aria-hidden="true" />
                </OutLink>
              ))}
            </p>
          )}
          {origin && <p className="mt-2">This record was compiled from {origin}.</p>}
        </footer>
      )}
    </div>
  );
}
