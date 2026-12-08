import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Briefcase,
  CalendarClock,
  Clock,
  Compass,
  MessageSquareText,
} from 'lucide-react';
import { getButtonClassName } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { StatCard } from '../../components/StatCard';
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
    totalContributed,
    totalPayoutsReceived,
    upcomingDues,
    pendingOrganizerRequest,
  } = useMemberDashboardData();

  const nextDue = upcomingDues[0] ?? null;

  return (
    <div className="space-y-6">
      {error && (
        <ErrorState
          compact
          title={t('errors:genericTitle')}
          message={error}
          onRetry={refresh}
        />
      )}

      {/* KPI Metric Strip */}
      <section aria-label={t('dashboard:workspaces.memberOverview')}>
        <div className="rounded-xl border border-slate-200 bg-white shadow-card overflow-hidden">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse divide-slate-200">
            <StatCard
              label={t('dashboard:member.overview.activeGroups')}
              value={loading ? null : activeGroups.length}
              isLoading={loading}
              helperText={t('common:status.active')}
            />
            <StatCard
              label={t('dashboard:member.overview.totalContributed')}
              value={loading ? null : totalContributed}
              isCurrency
              isLoading={loading}
              helperText={t('common:status.paid')}
            />
            <StatCard
              label={t('dashboard:member.overview.upcomingDue')}
              value={loading ? null : nextDue ? nextDue.amount : null}
              isCurrency
              isLoading={loading}
              helperText={
                loading
                  ? undefined
                  : nextDue
                    ? `${nextDue.dueDate} · ${nextDue.groupName}`
                    : t('common:notAvailable')
              }
            />
            <StatCard
              label={t('dashboard:member.overview.payoutsReceived')}
              value={loading ? null : totalPayoutsReceived}
              isCurrency
              isLoading={loading}
              helperText={t('common:status.completed')}
            />
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Upcoming Dues */}
        <section aria-labelledby="upcoming-dues-heading" className="lg:col-span-8">
          <Card padding="none" className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
              <div>
                <h2
                  id="upcoming-dues-heading"
                  className="font-display text-base font-semibold text-slate-950"
                >
                  {t('dashboard:member.overview.upcomingDue')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t('dashboard:member.overview.recentPaymentsHeading')}
                </p>
              </div>
              <Link
                to="/member/payments"
                className="text-xs font-medium text-brand-700 hover:text-brand-800 inline-flex items-center gap-1"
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
              <ul className="divide-y divide-slate-200">
                {upcomingDues.map((due) => (
                  <li
                    key={`${due.groupId}-${due.month}`}
                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0">
                      <Link
                        to={`/member/groups/${due.groupId}`}
                        className="font-medium text-slate-950 hover:text-brand-700 transition-colors"
                      >
                        {due.groupName}
                      </Link>
                      <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
                        {t('common:units.monthNumber', { month: due.month })} ·{' '}
                        {t('dashboard:member.overview.nextDue', { date: due.dueDate })}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono tabular-nums text-sm font-semibold text-slate-950">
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

        {/* Quick Actions & Organizer Application */}
        <aside className="lg:col-span-4 space-y-6">
          <Card padding="md">
            <h2 className="font-display text-base font-semibold text-slate-950">
              {t('dashboard:nav.myGroups')}
            </h2>
            <div className="mt-4 flex flex-col gap-2.5">
              <Link
                to="/member/browse"
                className={getButtonClassName({
                  variant: 'secondary',
                  size: 'sm',
                  fullWidth: true,
                  className: 'justify-between',
                })}
              >
                <span className="inline-flex items-center gap-2">
                  <Compass className="h-4 w-4 text-brand-700" aria-hidden="true" />
                  <span>{t('dashboard:member.overview.browseGroupsCta')}</span>
                </span>
                <ArrowRight className="h-4 w-4 text-slate-400 rtl:rotate-180" aria-hidden="true" />
              </Link>
              <Link
                to="/assistant"
                className={getButtonClassName({
                  variant: 'secondary',
                  size: 'sm',
                  fullWidth: true,
                  className: 'justify-between',
                })}
              >
                <span className="inline-flex items-center gap-2">
                  <MessageSquareText className="h-4 w-4 text-accent-700" aria-hidden="true" />
                  <span>{t('common:nav.chitFundAssistant')}</span>
                </span>
                <ArrowRight className="h-4 w-4 text-slate-400 rtl:rotate-180" aria-hidden="true" />
              </Link>
            </div>
          </Card>

          {role === 'member' && (
            <Card padding="md">
              <div className="flex items-start gap-3">
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 border border-brand-100"
                  aria-hidden="true"
                >
                  <Briefcase className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-base font-semibold text-slate-950">
                    {t('dashboard:member.profile.becomeOrganizerHeading')}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    {t('dashboard:member.profile.becomeOrganizerDesc')}
                  </p>
                </div>
              </div>

              {pendingOrganizerRequest?.status === 'pending' ? (
                <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  <Clock className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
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
