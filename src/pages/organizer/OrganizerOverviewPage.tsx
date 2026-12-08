import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Gavel, IndianRupee, Plus, UserPlus, Users } from 'lucide-react';
import { getButtonClassName } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { StatCard } from '../../components/StatCard';
import { StatusBadge } from '../../components/StatusBadge';
import { useOrganizerPortfolioSummary } from '../../hooks/useOrganizerGroups';
import { formatCurrency, formatDate, formatNumber, useFormatSettings } from '../../lib/format';

export function OrganizerOverviewPage() {
  const { t } = useTranslation(['dashboard', 'common', 'errors']);
  useFormatSettings();
  const { groups, metrics, loading, error, refresh } =
    useOrganizerPortfolioSummary();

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

      {/* 5 Organizer KPI Cards */}
      <section aria-label={t('dashboard:workspaces.organizerOverview')}>
        <div className="rounded-xl border border-slate-200 bg-white shadow-card overflow-hidden">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse divide-slate-200">
            <StatCard
              label={t('dashboard:organizer.overview.totalGroups')}
              value={loading ? null : metrics.totalGroups}
              isLoading={loading}
              helperText={t('dashboard:nav.myGroups')}
            />
            <StatCard
              label={t('dashboard:organizer.overview.activeMembers')}
              value={loading ? null : metrics.totalMembers}
              isLoading={loading}
              helperText={t('common:status.active')}
            />
            <StatCard
              label={t('dashboard:organizer.overview.totalCollected')}
              value={loading ? null : metrics.collectionsThisMonth}
              isCurrency
              isLoading={loading}
              helperText={t('dashboard:nav.collections')}
            />
            <StatCard
              label={t('dashboard:member.payments.pendingAmount')}
              value={loading ? null : metrics.pendingDues}
              isCurrency
              isLoading={loading}
              helperText={t('common:status.pending')}
            />
            <StatCard
              label={t('dashboard:nav.auctions')}
              value={loading ? null : metrics.upcomingAuctions}
              isLoading={loading}
              helperText={t('common:status.pending')}
            />
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Recent Groups */}
        <section aria-labelledby="organizer-groups-heading" className="lg:col-span-8">
          <Card padding="none" className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div>
                <h2
                  id="organizer-groups-heading"
                  className="font-display text-base font-semibold text-slate-950"
                >
                  {t('dashboard:organizer.groups.heading')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t('dashboard:nav.manageGroup')}
                </p>
              </div>
              <Link
                to="/organizer/groups"
                className={getButtonClassName({ variant: 'primary', size: 'sm' })}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{t('dashboard:organizer.overview.createGroup')}</span>
              </Link>
            </div>

            {loading ? (
              <div className="p-5 space-y-3">
                <Skeleton variant="block" className="h-14" />
                <Skeleton variant="block" className="h-14" />
              </div>
            ) : groups.length === 0 ? (
              <EmptyState
                icon={<Users className="h-5 w-5" />}
                title={t('dashboard:organizer.groups.emptyTitle')}
                description={t('dashboard:organizer.groups.emptyDesc')}
                className="py-10"
              >
                <div className="flex justify-center">
                  <Link
                    to="/organizer/groups"
                    className={getButtonClassName({ variant: 'primary', size: 'sm' })}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>{t('dashboard:organizer.groups.createGroup')}</span>
                  </Link>
                </div>
              </EmptyState>
            ) : (
              <ul className="divide-y divide-slate-200">
                {groups.slice(0, 6).map((group) => (
                  <li
                    key={group.id}
                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0">
                      <Link
                        to={`/organizer/groups/${group.id}`}
                        className="font-semibold text-slate-950 hover:text-brand-700 transition-colors"
                      >
                        {group.name}
                      </Link>
                      <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
                        {formatCurrency(group.chitValue)} ·{' '}
                        {formatCurrency(group.monthlySubscription)} {t('common:units.perMonth')} ·{' '}
                        {formatDate(group.startDate)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusBadge status={group.status} />
                      <Link
                        to={`/organizer/groups/${group.id}`}
                        className="text-xs font-medium text-brand-700 hover:text-brand-800 inline-flex items-center gap-1"
                      >
                        <span>{t('common:actions.open')}</span>
                        <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>

        {/* Action Panel & Pending Join Requests */}
        <aside className="lg:col-span-4 space-y-6">
          <Card padding="md">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-slate-950">
                {t('dashboard:organizer.overview.pendingRequests')}
              </h2>
              <span className="font-mono tabular-nums text-xs font-semibold rounded-md bg-brand-50 text-brand-800 px-2 py-0.5">
                {loading ? '—' : formatNumber(metrics.pendingRequests.length)}
              </span>
            </div>

            {loading ? (
              <div className="mt-4 space-y-2">
                <Skeleton variant="block" className="h-10" />
              </div>
            ) : metrics.pendingRequests.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 leading-relaxed">
                {t('dashboard:organizer.requests.emptyTitle')}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {metrics.pendingRequests.slice(0, 4).map((req) => (
                  <li key={`${req.group.id}_${req.membership.userId}`} className="py-2.5">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {req.membership.name}
                    </p>
                    <p className="text-xs text-slate-500 truncate">{req.group.name}</p>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4">
              <Link
                to="/organizer/requests"
                className={getButtonClassName({
                  variant: 'secondary',
                  size: 'sm',
                  fullWidth: true,
                })}
              >
                <UserPlus className="h-4 w-4 text-brand-700" aria-hidden="true" />
                <span>{t('dashboard:nav.joinRequests')}</span>
              </Link>
            </div>
          </Card>

          <Card padding="md">
            <h2 className="font-display text-base font-semibold text-slate-950">
              {t('dashboard:nav.collections')}
            </h2>
            <div className="mt-3 flex flex-col gap-2">
              <Link
                to="/organizer/collections"
                className={getButtonClassName({
                  variant: 'secondary',
                  size: 'sm',
                  fullWidth: true,
                  className: 'justify-between',
                })}
              >
                <span className="inline-flex items-center gap-2">
                  <IndianRupee className="h-4 w-4 text-accent-700" aria-hidden="true" />
                  <span>{t('dashboard:organizer.collections.recordInstallment')}</span>
                </span>
                <ArrowRight className="h-4 w-4 text-slate-400 rtl:rotate-180" aria-hidden="true" />
              </Link>
              <Link
                to="/organizer/auctions"
                className={getButtonClassName({
                  variant: 'secondary',
                  size: 'sm',
                  fullWidth: true,
                  className: 'justify-between',
                })}
              >
                <span className="inline-flex items-center gap-2">
                  <Gavel className="h-4 w-4 text-brand-700" aria-hidden="true" />
                  <span>{t('dashboard:organizer.auctions.recordAuction')}</span>
                </span>
                <ArrowRight className="h-4 w-4 text-slate-400 rtl:rotate-180" aria-hidden="true" />
              </Link>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
