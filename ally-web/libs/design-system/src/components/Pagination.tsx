import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "./Button";

export interface PaginationProps {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
}

/** Previous / next with "Page x of y". Pages are 1-based. */
export function Pagination({ page, pageCount, onPageChange }: PaginationProps) {
  return (
    <nav aria-label="Pagination" className="flex items-center justify-end gap-ds-3">
      <span className="ds-type-body-compact text-ds-muted" aria-live="polite">
        Page {page} of {pageCount}
      </span>
      <Button
        variant="secondary"
        size="sm"
        iconOnly
        aria-label="Previous page"
        icon={<ChevronLeft aria-hidden className="h-4 w-4" />}
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      />
      <Button
        variant="secondary"
        size="sm"
        iconOnly
        aria-label="Next page"
        icon={<ChevronRight aria-hidden className="h-4 w-4" />}
        disabled={page >= pageCount}
        onClick={() => onPageChange(page + 1)}
      />
    </nav>
  );
}
