import { ChevronLeft, ChevronRight } from "lucide-react";
import { pageNumbers } from "@/lib/pagination";
import { hrefFor, navigate } from "@/lib/url-state";
import { cn } from "@/lib/utils";

interface PaginationProps {
  currentPage: number;
  totalPages: number;
}

const link =
  "inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-md border px-2 text-sm transition-colors hover:border-hologram hover:text-hologram";

/** Page links. They are real links, so a page can be opened in a new tab or copied. */
export function Pagination({ currentPage, totalPages }: PaginationProps) {
  if (totalPages <= 1) return null;

  const go = (page: number) => (event: React.MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate({ page });
    window.scrollTo({ top: 0 });
  };

  const step = (page: number, label: string, icon: React.ReactNode) =>
    page < 1 || page > totalPages ? (
      <span className={cn(link, "pointer-events-none opacity-35")} aria-hidden="true">
        {icon}
      </span>
    ) : (
      <a href={hrefFor({ page })} onClick={go(page)} aria-label={label} className={link}>
        {icon}
      </a>
    );

  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center gap-1.5">
      {step(currentPage - 1, "Previous page", <ChevronLeft className="size-4" />)}
      {pageNumbers(currentPage, totalPages).map((page, index) =>
        page === "ellipsis" ? (
          <span key={`gap-${index}`} className="px-1 text-muted-foreground" aria-hidden="true">
            …
          </span>
        ) : (
          <a
            key={page}
            href={hrefFor({ page })}
            onClick={go(page)}
            aria-label={`Page ${page}`}
            aria-current={page === currentPage ? "page" : undefined}
            className={cn(link, page === currentPage && "border-crawl bg-crawl font-semibold text-primary-foreground hover:text-primary-foreground")}
          >
            {page}
          </a>
        ),
      )}
      {step(currentPage + 1, "Next page", <ChevronRight className="size-4" />)}
    </nav>
  );
}
