import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

export interface PaginationResult<T> {
  pageItems: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startIdx: number; // 0-based inclusive
  endIdx: number; // 0-based exclusive
  setPage: (p: number) => void;
  setPageSize: (size: number) => void;
}

/**
 * High-speed client-side pagination hook.
 * Keeps ALL KPIs, Totals, Filters, Sorts & Select-All computed on the full array,
 * while rendering only `pageSize` rows into the DOM so 1,000+ members run at 60fps!
 */
export function usePagination<T>(
  items: T[],
  defaultPageSize = 50,
  resetKey?: string | number
): PaginationResult<T> {
  const [page, setPageState] = useState(1);
  const [pageSize, setPageSizeState] = useState(defaultPageSize);

  const totalItems = items.length;
  const effectiveSize = pageSize <= 0 ? Math.max(1, totalItems) : pageSize;
  const totalPages = Math.max(1, Math.ceil(totalItems / effectiveSize));

  // Reset to page 1 when filters/scope/sort change
  useEffect(() => {
    setPageState(1);
  }, [resetKey]);

  // Clamp page if list shrinks
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = pageSize <= 0 ? 0 : (safePage - 1) * pageSize;
  const endIdx = pageSize <= 0 ? totalItems : Math.min(totalItems, startIdx + pageSize);

  const pageItems = useMemo(
    () => (pageSize <= 0 ? items : items.slice(startIdx, endIdx)),
    [items, pageSize, startIdx, endIdx]
  );

  const setPage = (p: number) => {
    setPageState(Math.min(Math.max(1, p), totalPages));
  };

  const setPageSize = (size: number) => {
    setPageSizeState(size);
    setPageState(1);
  };

  return {
    pageItems,
    page: safePage,
    pageSize,
    totalItems,
    totalPages,
    startIdx,
    endIdx,
    setPage,
    setPageSize,
  };
}

interface PaginationBarProps {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startIdx: number;
  endIdx: number;
  onPageChange: (p: number) => void;
  onPageSizeChange: (size: number) => void;
  sizeOptions?: number[];
  className?: string;
}

export const PaginationBar: React.FC<PaginationBarProps> = React.memo(
  ({
    page,
    pageSize,
    totalItems,
    totalPages,
    startIdx,
    endIdx,
    onPageChange,
    onPageSizeChange,
    sizeOptions = [25, 50, 100],
    className = '',
  }) => {
    if (totalItems === 0) return null;

    const btnCls =
      'p-1.5 rounded-xl bg-white border border-amber-300/70 text-indigo-950 hover:bg-amber-50 hover:border-amber-500 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors';

    return (
      <div
        className={`care-card rounded-2xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-extrabold ${className}`}
      >
        <div className="flex items-center gap-2 text-indigo-950">
          <span className="tabular-nums">
            Showing{' '}
            <span className="text-violet-700">
              {startIdx + 1}–{endIdx}
            </span>{' '}
            of <span className="text-pink-600">{totalItems}</span>
          </span>
          {pageSize > 0 && endIdx < totalItems && (
            <button
              type="button"
              onClick={() => onPageSizeChange(pageSize + 50)}
              className="px-2.5 py-1 rounded-lg bg-emerald-100 border border-emerald-400 text-emerald-900 hover:bg-emerald-200 cursor-pointer transition-colors"
            >
              +50 more
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Page Size Pills */}
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-amber-50/80 border border-amber-300/60">
            {sizeOptions.map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => onPageSizeChange(sz)}
                className={`px-2 py-1 rounded-lg text-[10px] font-extrabold cursor-pointer transition-colors ${
                  pageSize === sz
                    ? 'bg-gradient-to-r from-indigo-950 to-purple-900 text-amber-50 shadow-xs'
                    : 'text-slate-700 hover:bg-white/80'
                }`}
              >
                {sz}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onPageSizeChange(0)}
              className={`px-2 py-1 rounded-lg text-[10px] font-extrabold cursor-pointer transition-colors ${
                pageSize === 0
                  ? 'bg-gradient-to-r from-indigo-950 to-purple-900 text-amber-50 shadow-xs'
                  : 'text-slate-700 hover:bg-white/80'
              }`}
              title="Show all rows (may be slower for 500+ members)"
            >
              All
            </button>
          </div>

          {/* Prev / Next Controls */}
          {pageSize > 0 && totalPages > 1 && (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => onPageChange(1)}
                className={btnCls}
                title="First page"
              >
                <ChevronsLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => onPageChange(page - 1)}
                className={btnCls}
                title="Previous page"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 py-1 rounded-lg bg-purple-50 border border-purple-200 text-indigo-950 tabular-nums">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => onPageChange(page + 1)}
                className={btnCls}
                title="Next page"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => onPageChange(totalPages)}
                className={btnCls}
                title="Last page"
              >
                <ChevronsRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }
);
