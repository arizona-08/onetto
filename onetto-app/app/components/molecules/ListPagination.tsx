import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Pagination } from "@/lib/paginated-list";

function visiblePages(page: number, totalPages: number): Array<number | "ellipsis"> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }
  if (page <= 4) return [1, 2, 3, 4, "ellipsis", totalPages];
  if (page >= totalPages - 3) {
    return [1, "ellipsis", totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
  }
  return [1, "ellipsis", page - 1, page, page + 1, "ellipsis", totalPages];
}

export default function ListPagination({
  label,
  pagination,
  onPageChange,
  disabled,
}: {
  label: string;
  pagination: Pagination;
  onPageChange: (page: number) => void;
  disabled?: boolean;
}) {
  if (pagination.totalPages <= 1) return null;

  return (
    <nav aria-label={`Pagination ${label}`} className="mt-6 flex max-w-full justify-center overflow-x-auto">
      <span className="sr-only" aria-live="polite">
        {pagination.total} résultat{pagination.total > 1 ? "s" : ""} · page {pagination.page} sur {pagination.totalPages}
      </span>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => onPageChange(pagination.page - 1)}
          disabled={disabled || pagination.page <= 1}
          aria-label="Page précédente"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ui-secondary hover:bg-ui-subtle focus-visible:outline-2 focus-visible:outline-ui-primary disabled:cursor-not-allowed disabled:opacity-30"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        {visiblePages(pagination.page, pagination.totalPages).map((page, index) =>
          page === "ellipsis" ? (
            <span key={`ellipsis-${index}`} className="inline-flex h-9 w-8 items-center justify-center text-sm text-ui-secondary" aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={page}
              type="button"
              onClick={() => onPageChange(page)}
              disabled={disabled}
              aria-label={`Page ${page}`}
              aria-current={page === pagination.page ? "page" : undefined}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-full text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ui-primary disabled:cursor-not-allowed ${page === pagination.page ? "bg-ui-primary-soft text-ui-primary" : "text-ui-secondary hover:bg-ui-subtle"}`}
            >
              {page}
            </button>
          ),
        )}
        <button
          type="button"
          onClick={() => onPageChange(pagination.page + 1)}
          disabled={disabled || pagination.page >= pagination.totalPages}
          aria-label="Page suivante"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ui-secondary hover:bg-ui-subtle focus-visible:outline-2 focus-visible:outline-ui-primary disabled:cursor-not-allowed disabled:opacity-30"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
