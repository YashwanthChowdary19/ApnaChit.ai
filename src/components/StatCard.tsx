import { useCountUp } from '../hooks/useCountUp';
import { formatIndianCurrency, formatIndianNumber } from '../lib/format';
import { Skeleton } from './Skeleton';

export interface StatCardProps {
  /** Metric display label. */
  label: string;
  /** Numeric value from GET /api/stats, or null when unavailable. */
  value: number | null;
  /** Format value with Indian Rupee symbol and Indian grouping. */
  isCurrency?: boolean;
  /** Shows loading skeleton while fetching. */
  isLoading: boolean;
  /** Optional subtle caption beneath the value. */
  helperText?: string;
}

/**
 * Displays a single platform statistic with Indian number grouping,
 * loading skeleton, em-dash fallback when unavailable, and count-up animation
 * triggered strictly when real numeric data arrives.
 */
export function StatCard({
  label,
  value,
  isCurrency = false,
  isLoading,
  helperText,
}: StatCardProps) {
  const animatedValue = useCountUp(isLoading ? null : value);

  const formattedValue =
    animatedValue !== null
      ? isCurrency
        ? formatIndianCurrency(animatedValue)
        : formatIndianNumber(animatedValue)
      : '—';

  return (
    <div className="px-6 py-5 sm:py-6 flex flex-col justify-between">
      <p className="text-sm font-medium text-slate-600">{label}</p>
      <div className="mt-2 min-h-[2.25rem] flex items-center">
        {isLoading ? (
          <Skeleton variant="metric" aria-label={`Loading ${label}`} />
        ) : (
          <p
            className={[
              'font-mono tabular-nums text-2xl sm:text-3xl font-semibold tracking-tight',
              animatedValue !== null ? 'text-brand-900' : 'text-slate-400',
            ].join(' ')}
            aria-label={
              animatedValue !== null
                ? `${label}: ${formattedValue}`
                : `${label}: unavailable`
            }
          >
            {formattedValue}
          </p>
        )}
      </div>
      {helperText && (
        <p className="mt-1.5 text-xs text-slate-500">{helperText}</p>
      )}
    </div>
  );
}
