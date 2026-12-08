import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Briefcase,
  CalendarClock,
  Clock,
  Compass,
} from 'lucide-react';
import { getButtonClassName } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { GreetingHeader } from '../../components/GreetingHeader';
import { MemberHeroCard } from '../../components/MemberHeroCard';
import { QuickActionTiles } from '../../components/QuickActionTiles';
import { RecentActivityList } from '../../components/RecentActivityList';
import { Skeleton } from '../../components/Skeleton';
import { StatusBadge } from '../../components/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { useMemberDashboardData } from '../../hooks/useMemberDashboardData';
import { formatCurrency, useFormatSettings } from '../../lib/format';

export function MemberOverviewPage() {
  const { t } = useTranslation(['dashboard', 'common', 'errors']);
  useFormatSettings();
  const { role } = useAuth();
  const {
    loading,
    error,
    refresh,
    activeGroups,
    installments,
    payouts,
    totalContributed,
    totalPayoutsReceived,
    upcomingDues,
    pendingOrganizerRequest,
  } = useMemberDashboardData();

  const nextDue = upcomingDues[0] ?? null;

  return (
    <div className="space-y-6">
      {/* 1. Reference Greeting Header with Avatar & Notification Bell */}
      <GreetingHeader upcomingDues={upcomingDues} />

      {error && (
        <ErrorState
          compact
          title={t('errors:genericTitle')}
          message={error}
          onRetry={refresh}
        />
      )}

      {/* 2. Reference Balance-Style Hero Card (real Firestore values only) */}
      <MemberHeroCard
        loading={loading}
        groupsJoined={activeGroups.length}
        totalContributed={totalContributed}
        totalPayoutsReceived={totalPayoutsReceived}
        nextDue={nextDue}
      />

      {/* 3. Four Quick-Action Icon Tiles */}
      <QuickActionTiles />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* 4. Recent Activity List + Upcoming Dues */}
        <div className="lg:col-span-7 space-y-6">
          <RecentActivityList
            loading={loading}
            installments={installments}
            payouts={payouts}
            seeAllTo="/member/payments"
            maxItems={6}
          />
        </div>

        {/* Upcoming Dues & Organizer Application */}
        <aside className="lg:col-span-5 space-y-6">
          <section aria-labelledby="upcoming-dues-heading">
            <Card padding="none" className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border px-5 py-4">
                <div>
                  <h2
                    id="upcoming-dues-heading"
                    className="font-display text-base font-semibold text-text"
                  >
                    {t('dashboard:member.overview.upcomingDue')}
                  </h2>
                  <p className="text-xs text-text-muted mt-0.5">
                    {t('dashboard:member.overview.recentPaymentsHeading')}
                  </p>
                </div>
                <Link
                  to="/member/payments"
                  className="text-xs font-semibold text-primary hover:text-primary-hover inline-flex items-center gap-1"
                >
                  <span>{t('dashboard:nav.payments')}</span>
                  <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
                </Link>
              </div>

              {loading ? (
                <div className="p-5 space-y-3">
                  <Skeleton variant="block" className="h-14" />
                  <Skeleton variant="block" className="h-14" />
                </div>
              ) : upcomingDues.length === 0 ? (
                <EmptyState
                  icon={<CalendarClock className="h-5 w-5" />}
                  title={t('dashboard:member.overview.noGroupsTitle')}
                  description={t('dashboard:member.overview.noGroupsDesc')}
                  className="py-10"
                >
                  <div className="flex justify-center">
                    <Link
                      to="/member/browse"
                      className={getButtonClassName({ variant: 'primary', size: 'sm' })}
                    >
                      <Compass className="h-4 w-4" aria-hidden="true" />
                      <span>{t('dashboard:member.overview.browseGroupsCta')}</span>
                    </Link>
                  </div>
                </EmptyState>
              ) : (
                <ul className="divide-y divide-border">
                  {upcomingDues.map((due) => (
                    <li
                      key={`${due.groupId}-${due.month}`}
                      className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 hover:bg-surface-muted/60 transition-colors"
                    >
                      <div className="min-w-0">
                        <Link
                          to={`/member/groups/${due.groupId}`}
                          className="font-medium text-text hover:text-primary transition-colors"
                        >
                          {due.groupName}
                        </Link>
                        <p className="mt-0.5 text-xs text-text-muted font-mono tabular-nums">
                          {t('common:units.monthNumber', { month: due.month })} ·{' '}
                          {t('dashboard:member.overview.nextDue', { date: due.dueDate })}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono tabular-nums text-sm font-semibold text-text">
                          {formatCurrency(due.amount)}
                        </span>
                        <StatusBadge status={due.status} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>

          {role === 'member' && (
            <Card padding="md">
              <div className="flex items-start gap-3">
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary border border-primary-soft-border"
                  aria-hidden="true"
                >
                  <Briefcase className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-base font-semibold text-text">
                    {t('dashboard:member.profile.becomeOrganizerHeading')}
                  </h2>
                  <p className="mt-1 text-xs text-text-muted leading-relaxed">
                    {t('dashboard:member.profile.becomeOrganizerDesc')}
                  </p>
                </div>
              </div>

              {pendingOrganizerRequest?.status === 'pending' ? (
                <div className="mt-4 flex items-center gap-2 rounded-xl border border-warning-border bg-warning-soft px-3.5 py-2.5 text-xs text-warning-text">
                  <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {t('dashboard:member.profile.pendingReviewTitle')} —{' '}
                    <strong>{pendingOrganizerRequest.businessName}</strong>
                  </span>
                </div>
              ) : (
                <div className="mt-4">
                  <Link
                    to="/become-organizer"
                    className={getButtonClassName({
                      variant: 'primary',
                      size: 'sm',
                      fullWidth: true,
                    })}
                  >
                    {t('dashboard:nav.becomeOrganizer')}
                  </Link>
                </div>
              )}
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}
