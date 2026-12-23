import type { Entity } from "@/lib/entity";
import { description, leadFacts, typeIcon, typeSingular } from "@/lib/presentation";
import type { DataSource } from "@/lib/sources";
import { EntityLink } from "./EntityLink";
import { RelationToggle } from "./Relation";

interface EntityCardProps {
  source: DataSource;
  entity: Entity;
  /** Say what kind of record this is. For lists that mix types, such as search results. */
  showType?: boolean;
}

/** One record in a list: its name, what it is, a few facts, and what it is connected to. */
export function EntityCard({ source, entity, showType = false }: EntityCardProps) {
  const Icon = typeIcon(entity.ref.type);
  const summary = description(entity);
  const facts = leadFacts(entity);
  const relations = Object.entries(entity.relations).filter(([, refs]) => refs.length > 0);

  return (
    <article className="flex flex-col rounded-lg border bg-card/90 p-4 transition-colors hover:border-hologram/50">
      <h2 className="flex items-start gap-2 text-lg leading-snug font-semibold">
        <Icon className="mt-1 size-4 shrink-0 text-hologram" aria-hidden="true" />
        <EntityLink to={entity.ref} className="underline-offset-4 hover:text-crawl hover:underline">
          {entity.title}
        </EntityLink>
      </h2>
      {(summary || showType) && (
        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
          {showType && <span className="text-foreground/80">{capitalize(typeSingular(entity.ref.type))}. </span>}
          {summary}
        </p>
      )}
      {facts.length > 0 && (
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          {facts.map(fact => (
            <div key={fact.key} className="col-span-2 grid grid-cols-subgrid">
              <dt className="text-muted-foreground">{fact.label}</dt>
              <dd className="truncate" title={fact.text}>
                {fact.text}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {relations.length > 0 && (
        <div className="mt-auto flex flex-wrap gap-2 pt-4">
          {relations.map(([name, refs]) => (
            <RelationToggle key={name} source={source} owner={entity.ref} name={name} refs={refs} />
          ))}
        </div>
      )}
    </article>
  );
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
