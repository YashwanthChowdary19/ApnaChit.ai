import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Receipt } from 'lucide-react';
import { formatCurrency, formatDate, useFormatSettings } from '../lib/format';
import type {
  MemberInstallmentRow,
  MemberPayoutRow,
} from '../hooks/useMemberDashboardData';
import { Card } from './Card';
import { EmptyState } from './EmptyState';
import { Skeleton } from './Skeleton';

export interface RecentActivityListProps {
  loading: boolean;
  installments: MemberInstallmentRow[];
  payouts: MemberPayoutRow[];
  seeAllTo?: string;
  maxItems?: number;
}

interface ActivityEntry {
  id: string;
  type: 'credit' | 'debit';
  title: string;
  subtitle: string;
  date: string | null;
  sortTime: number;
  amount: number;
  groupId: string;
}

/**
 * Reference-style "Recent activity" card showing real Firestore payouts (green +)
 * and installment payments (red -), with a clean empty state and "See all" link.
 */
export function RecentActivityList({
  loading,
  installments,
  payouts,
  seeAllTo = '/member/payments',
  maxItems = 5,
}: RecentActivityListProps) {
  const { t } = useTranslation(['common', 'dashboard']);
  useFormatSettings();

  const activities = useMemo<ActivityEntry[]>(() => {
    const entries: ActivityEntry[] = [];

    for (const payout of payouts) {
      if (payout.status !== 'paid' && payout.amount <= 0) continue;
      const dateStr = payout.paidAt;
      entries.push({
        id: `payout-${payout.groupId}-${payout.id}`,
        type: 'credit',
        title: payout.groupName,
        subtitle: t('common:activity.payoutMonth', { month: payout.month }),
        date: dateStr,
        sortTime: dateStr ? new Date(dateStr).getTime() : payout.month,
        amount: payout.amount,
        groupId: payout.groupId,
      });
    }

    for (const inst of installments) {
      if (inst.amountPaid <= 0) continue;
      const dateStr = inst.paidAt;
      entries.push({
        id: `inst-${inst.groupId}-${inst.id}`,
        type: 'debit',
        title: inst.groupName,
        subtitle: t('common:activity.installmentMonth', { month: inst.month }),
        date: dateStr,
        sortTime: dateStr ? new Date(dateStr).getTime() : inst.month,
        amount: inst.amountPaid,
        groupId: inst.groupId,
      });
    }

    return entries
      .sort((a, b) => b.sortTime - a.sortTime)
      .slice(0, maxItems);
  }, [installments, payouts, maxItems, t]);

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
        <h2 className="font-display text-base font-semibold text-text">
          {t('common:activity.heading')}
        </h2>
        <Link
          to={seeAllTo}
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring rounded"
        >
          <span>{t('common:activity.seeAll')}</span>
          <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
        </Link>
      </div>

      {loading ? (
        <div className="p-5 space-y-3">
          <Skeleton variant="block" className="h-14" />
          <Skeleton variant="block" className="h-14" />
          <Skeleton variant="block" className="h-14" />
        </div>
      ) : activities.length === 0 ? (
        <EmptyState
          icon={<Receipt className="h-5 w-5" />}
          title={t('common:activity.emptyTitle')}
          description={t('common:activity.emptyDesc')}
          className="py-10"
        />
      ) : (
        <ul className="divide-y divide-border">
          {activities.map((item) => {
            const isCredit = item.type === 'credit';
            return (
              <li key={item.id}>
                <Link
                  to={`/member/groups/${item.groupId}`}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-surface-muted/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className={[
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-full border',
                        isCredit
                          ? 'bg-success-soft text-success-text border-success-border'
                          : 'bg-danger-soft text-danger-text border-danger-border',
                      ].join(' ')}
                    >
                      {isCredit ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </span>

                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-text truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-text-muted truncate mt-0.5">
                        {item.subtitle}
                        {item.date ? ` · ${formatDate(item.date)}` : ''}
                      </p>
                    </div>
                  </div>

                  <span
                    className={[
                      'shrink-0 font-mono tabular-nums text-sm font-semibold text-end',
                      isCredit ? 'text-success-text' : 'text-danger-text',
                    ].join(' ')}
                  >
                    {isCredit ? '+' : '−'}
                    {formatCurrency(item.amount)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
