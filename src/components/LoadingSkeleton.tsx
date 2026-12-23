import { Skeleton } from "@/components/ui/skeleton";

/** Placeholder for a page of cards while it loads. */
export function LoadingSkeleton({ cards = 6 }: { cards?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading">
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className="rounded-lg border bg-card p-4">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="mt-3 h-4 w-56 max-w-full" />
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Skeleton className="h-4" />
            <Skeleton className="h-4" />
            <Skeleton className="h-4" />
            <Skeleton className="h-4" />
          </div>
        </div>
      ))}
    </div>
  );
}
