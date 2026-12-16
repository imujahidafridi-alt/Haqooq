"use client";

import { Button } from '@/components/ui/Button';

interface CursorPaginationProps {
  page: number;
  hasPrevious: boolean;
  hasNext: boolean;
  isLoading?: boolean;
  resultCount?: number;
  resultLabel?: string;
  onPrevious: () => void;
  onNext: () => void;
}

export const CursorPagination = ({
  page, hasPrevious, hasNext, isLoading = false, resultCount, resultLabel = 'records', onPrevious, onNext
}: CursorPaginationProps) => (
  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3 text-sm text-slate-400">
    <span>Page {page}{resultCount !== undefined ? ` · ${resultCount} ${resultLabel} shown` : ''}</span>
    <div className="flex gap-2">
      <Button variant="outline" size="sm" disabled={!hasPrevious || isLoading} onClick={onPrevious}>Previous</Button>
      <Button variant="outline" size="sm" disabled={!hasNext || isLoading} onClick={onNext}>Next</Button>
    </div>
  </div>
);
