import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { formatCurrency, formatNumber, useFormatSettings } from '../lib/format';
import type { UpcomingDueItem } from '../hooks/useMemberDashboardData';

export interface MemberHeroCardProps {
  loading: boolean;
  groupsJoined: number;
  totalContributed: number;
  totalPayoutsReceived: number;
  nextDue: UpcomingDueItem | null;
  ctaTo?: string;
  ctaLabel?: string;
}

/**
 * Reference "Savings Account" balance-style hero card displaying real Firestore member summary
 * (total contributed, groups joined, next due) with a subtle SVG bank-building watermark.
 * Shows "—" when values are missing and skeletons while loading—never invents numbers.
 */
export function MemberHeroCard({
  loading,
  groupsJoined,
  totalContributed,
  totalPayoutsReceived,
  nextDue,
  ctaTo = '/member/groups',
  ctaLabel,
}: MemberHeroCardProps) {
  const { t } = useTranslation(['common', 'dashboard']);
  useFormatSettings();

  const hasSavingsActivity = groupsJoined > 0 || totalContributed > 0;
  const notAvailable = t('common:notAvailable');

  return (
    <section
      aria-label={t('common:heroCard.sectionAria')}
      className="theme-hero-card relative overflow-hidden rounded-2xl p-6 sm:p-7"
    >
      {/* Subtle architectural bank-building SVG watermark (drawn in currentColor) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 180 140"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="pointer-events-none absolute -end-4 -bottom-3 h-40 w-48 opacity-[0.11] rtl:-scale-x-100"
      >
        <path
          d="M16 46L90 12L164 46H16Z"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
        <rect
          x="24"
          y="46"
          width="132"
          height="10"
          rx="2"
          stroke="currentColor"
          strokeWidth="2.5"
        />
        <line x1="42" y1="56" x2="42" y2="112" stroke="currentColor" strokeWidth="6" />
        <line x1="74" y1="56" x2="74" y2="112" stroke="currentColor" strokeWidth="6" />
        <line x1="106" y1="56" x2="106" y2="112" stroke="currentColor" strokeWidth="6" />
        <line x1="138" y1="56" x2="138" y2="112" stroke="currentColor" strokeWidth="6" />
        <rect
          x="18"
          y="112"
          width="144"
          height="10"
          rx="2"
          stroke="currentColor"
          strokeWidth="2.5"
        />
        <line
          x1="10"
          y1="128"
          x2="170"
          y2="128"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="90" cy="31" r="5" fill="currentColor" />
      </svg>

      <div className="relative z-10 flex flex-col gap-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-medium opacity-85">
              {t('common:heroCard.title')}
            </p>
            {loading ? (
              <div
                aria-hidden="true"
                className="mt-2 h-9 w-44 rounded-lg bg-current/15 animate-pulse"
              />
            ) : (
              <p className="mt-1.5 font-display text-3xl sm:text-4xl font-bold tracking-tight font-mono tabular-nums">
                {hasSavingsActivity ? formatCurrency(totalContributed) : notAvailable}
              </p>
            )}
            <p className="mt-1 text-xs opacity-80">
              {t('dashboard:member.overview.totalContributed')}
            </p>
          </div>

          <Link
            to={ctaTo}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-current/25 bg-surface/10 px-3.5 py-2 text-xs font-semibold hover:bg-surface/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current"
          >
            <span>{ctaLabel ?? t('dashboard:nav.myGroups')}</span>
            <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          </Link>
        </div>

        {/* Real Firestore summary row */}
        <div className="grid grid-cols-3 gap-4 border-t border-current/15 pt-4">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs opacity-80 truncate">
              {t('common:heroCard.groupsJoined')}
            </p>
            {loading ? (
              <div
                aria-hidden="true"
                className="mt-1.5 h-5 w-12 rounded bg-current/15 animate-pulse"
              />
            ) : (
              <p className="mt-1 text-base sm:text-lg font-bold font-mono tabular-nums">
                {groupsJoined > 0 ? formatNumber(groupsJoined) : notAvailable}
              </p>
            )}
          </div>

          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs opacity-80 truncate">
              {t('common:heroCard.nextDue')}
            </p>
            {loading ? (
              <div
                aria-hidden="true"
                className="mt-1.5 h-5 w-20 rounded bg-current/15 animate-pulse"
              />
            ) : (
              <p className="mt-1 text-base sm:text-lg font-bold font-mono tabular-nums truncate">
                {nextDue ? formatCurrency(nextDue.amount) : notAvailable}
              </p>
            )}
            {!loading && nextDue && (
              <p className="text-[11px] opacity-75 font-mono tabular-nums truncate">
                {nextDue.dueDate}
              </p>
            )}
          </div>

          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs opacity-80 truncate">
              {t('dashboard:member.overview.payoutsReceived')}
            </p>
            {loading ? (
              <div
                aria-hidden="true"
                className="mt-1.5 h-5 w-20 rounded bg-current/15 animate-pulse"
              />
            ) : (
              <p className="mt-1 text-base sm:text-lg font-bold font-mono tabular-nums truncate">
                {totalPayoutsReceived > 0
                  ? formatCurrency(totalPayoutsReceived)
                  : notAvailable}
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
