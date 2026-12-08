import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Search,
} from 'lucide-react';
import { formatNumber, useFormatSettings } from '../lib/format';
import { Button } from './Button';
import { Skeleton } from './Skeleton';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: T[];
  rowKey: (row: T) => string;
  isLoading?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  getSearchText?: (row: T) => string;
  pageSize?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  headerActions?: ReactNode;
  caption?: string;
}

/**
 * Reusable typed fintech data table with search, client-side column sorting,
 * locale-aware pagination, RTL logical alignment, loading skeletons, and empty states.
 */
export function DataTable<T>({
  columns,
  data,
  rowKey,
  isLoading = false,
  searchable = false,
  searchPlaceholder,
  getSearchText,
  pageSize = 10,
  emptyTitle,
  emptyDescription,
  emptyAction,
  headerActions,
  caption,
}: DataTableProps<T>) {
  const { t, i18n } = useTranslation('common');
  useFormatSettings();
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const resolvedSearchPlaceholder = searchPlaceholder ?? t('table.searchPlaceholder');
  const resolvedEmptyTitle = emptyTitle ?? t('table.noRecords');
  const resolvedEmptyDesc = emptyDescription ?? t('table.noMatchingRecords');

  const filteredData = useMemo(() => {
    const trimmed = searchQuery.trim().toLowerCase();
    if (!searchable || !trimmed) return data;

    return data.filter((row) => {
      const haystack = getSearchText
        ? getSearchText(row).toLowerCase()
        : JSON.stringify(row).toLowerCase();
      return haystack.includes(trimmed);
    });
  }, [data, searchQuery, searchable, getSearchText]);

  const sortedData = useMemo(() => {
    if (!sortKey) return filteredData;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return filteredData;

    const extract = col.sortValue;
    return [...filteredData].sort((a, b) => {
      const av = extract(a);
      const bv = extract(b);
      let cmp = 0;
      if (typeof av === 'number' && typeof bv === 'number') {
        cmp = av - bv;
      } else {
        cmp = String(av).localeCompare(String(bv), i18n.language || 'en-IN', {
          numeric: true,
        });
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });
  }, [filteredData, sortKey, sortDirection, columns, i18n.language]);

  const totalPages = Math.max(1, Math.ceil(sortedData.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedData = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sortedData.slice(start, start + pageSize);
  }, [sortedData, safePage, pageSize]);

  const handleSort = (key: string) => {
    setPage(1);
    if (sortKey !== key) {
      setSortKey(key);
      setSortDirection('asc');
    } else if (sortDirection === 'asc') {
      setSortDirection('desc');
    } else {
      setSortKey(null);
      setSortDirection('asc');
    }
  };

  const showToolbar = searchable || Boolean(headerActions);
  const rangeStart = (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, sortedData.length);

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-card overflow-hidden">
      {showToolbar && (
        <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          {searchable ? (
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={resolvedSearchPlaceholder}
                aria-label={resolvedSearchPlaceholder}
                className="w-full rounded-xl border border-slate-300 bg-white py-2 ps-9 pe-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
              />
            </div>
          ) : (
            <div />
          )}

          {headerActions && (
            <div className="flex flex-wrap items-center gap-2">{headerActions}</div>
          )}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-start text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr className="border-b border-slate-200 bg-surface-subtle text-xs font-semibold uppercase tracking-wide text-slate-500">
              {columns.map((column) => {
                const isSorted = sortKey === column.key;
                const alignClass =
                  column.align === 'right'
                    ? 'text-end'
                    : column.align === 'center'
                      ? 'text-center'
                      : 'text-start';

                return (
                  <th
                    key={column.key}
                    scope="col"
                    className={`px-4 py-3 align-bottom sm:px-5 leading-snug ${alignClass} ${column.className ?? ''}`}
                  >
                    {column.sortValue ? (
                      <button
                        type="button"
                        onClick={() => handleSort(column.key)}
                        className={[
                          'inline-flex items-center gap-1.5 font-semibold uppercase tracking-wide text-slate-600 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 rounded-xs cursor-pointer text-start',
                          column.align === 'right' ? 'flex-row-reverse' : '',
                        ].join(' ')}
                      >
                        <span>{column.header}</span>
                        {isSorted ? (
                          sortDirection === 'asc' ? (
                            <ArrowUp className="h-3.5 w-3.5 shrink-0 text-brand-700" aria-hidden="true" />
                          ) : (
                            <ArrowDown className="h-3.5 w-3.5 shrink-0 text-brand-700" aria-hidden="true" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      column.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200">
            {isLoading ? (
              Array.from({ length: Math.min(pageSize, 5) }).map((_, rowIdx) => (
                <tr key={`skeleton-${rowIdx}`}>
                  {columns.map((column) => (
                    <td key={column.key} className="px-4 py-3.5 sm:px-5">
                      <Skeleton variant="text" className="h-4 w-24" />
                    </td>
                  ))}
                </tr>
              ))
            ) : paginatedData.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-6 py-12 text-center">
                  <p className="font-display text-base font-semibold text-slate-900">
                    {searchQuery.trim() ? t('table.noRecords') : resolvedEmptyTitle}
                  </p>
                  <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
                    {searchQuery.trim()
                      ? t('table.noMatchingRecords')
                      : resolvedEmptyDesc}
                  </p>
                  {!searchQuery.trim() && emptyAction && (
                    <div className="mt-4 flex justify-center">{emptyAction}</div>
                  )}
                </td>
              </tr>
            ) : (
              paginatedData.map((row) => (
                <tr
                  key={rowKey(row)}
                  className="hover:bg-slate-50/70 transition-colors"
                >
                  {columns.map((column) => {
                    const alignClass =
                      column.align === 'right'
                        ? 'text-end'
                        : column.align === 'center'
                          ? 'text-center'
                          : 'text-start';
                    return (
                      <td
                        key={column.key}
                        className={`px-4 py-3.5 text-slate-800 sm:px-5 ${alignClass} ${column.className ?? ''}`}
                      >
                        {column.render(row)}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {!isLoading && sortedData.length > pageSize && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-surface-subtle px-4 py-3 text-xs text-slate-600 sm:px-5">
          <p className="font-mono tabular-nums">
            {t('table.showingRange', {
              start: formatNumber(rangeStart),
              end: formatNumber(rangeEnd),
              total: formatNumber(sortedData.length),
            })}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              leftIcon={<ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" />}
            >
              {t('actions.previous')}
            </Button>
            <span className="font-mono tabular-nums text-xs font-medium text-slate-700 px-1">
              {t('table.pageOf', {
                page: formatNumber(safePage),
                totalPages: formatNumber(totalPages),
              })}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              rightIcon={<ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />}
            >
              {t('actions.next')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
