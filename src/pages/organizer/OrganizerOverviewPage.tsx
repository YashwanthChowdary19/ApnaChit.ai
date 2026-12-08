import { Link } from 'react-router-dom';
import { ArrowRight, Gavel, IndianRupee, Plus, UserPlus, Users } from 'lucide-react';
import { getButtonClassName } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { StatCard } from '../../components/StatCard';
import { StatusBadge } from '../../components/StatusBadge';
import { useOrganizerPortfolioSummary } from '../../hooks/useOrganizerGroups';
import { formatDate, formatIndianCurrency } from '../../lib/format';

export function OrganizerOverviewPage() {
  const { groups, metrics, loading, error, refresh } =
    useOrganizerPortfolioSummary();

  return (
    <div className="space-y-6">
      {error && (
        <ErrorState
          compact
          title="Unable to load organizer metrics"
          message={error}
          onRetry={refresh}
        />
      )}

      {/* 5 Organizer KPI Cards */}
      <section aria-label="Organizer summary metrics">
        <div className="rounded-xl border border-slate-200 bg-white shadow-card overflow-hidden">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <StatCard
              label="My Groups"
              value={loading ? null : metrics.totalGroups}
              isLoading={loading}
              helperText="Total created"
            />
            <StatCard
              label="Total Members"
              value={loading ? null : metrics.totalMembers}
              isLoading={loading}
              helperText="Active subscribers"
            />
            <StatCard
              label="Collections This Month"
              value={loading ? null : metrics.collectionsThisMonth}
              isCurrency
              isLoading={loading}
              helperText="Recorded paid this month"
            />
            <StatCard
              label="Pending Dues"
              value={loading ? null : metrics.pendingDues}
              isCurrency
              isLoading={loading}
              helperText="Unpaid & partial balance"
            />
            <StatCard
              label="Upcoming Auctions"
              value={loading ? null : metrics.upcomingAuctions}
              isLoading={loading}
              helperText="Current cycle pending"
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
                  Your chit groups
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Click any group to manage members, collections, auctions, and payouts
                </p>
              </div>
              <Link
                to="/organizer/groups"
                className={getButtonClassName({ variant: 'primary', size: 'sm' })}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Manage groups</span>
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
                title="No chit groups created yet"
                description="Create your first chit group to start enrolling members and tracking monthly cycles."
                className="py-10"
              >
                <div className="flex justify-center">
                  <Link
                    to="/organizer/groups"
                    className={getButtonClassName({ variant: 'primary', size: 'sm' })}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Create first group</span>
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
                        Chit {formatIndianCurrency(group.chitValue)} ·{' '}
                        {formatIndianCurrency(group.monthlySubscription)}/mo · Starts{' '}
                        {formatDate(group.startDate)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusBadge status={group.status} />
                      <Link
                        to={`/organizer/groups/${group.id}`}
                        className="text-xs font-medium text-brand-700 hover:text-brand-800 inline-flex items-center gap-1"
                      >
                        <span>Open</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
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
                Pending join requests
              </h2>
              <span className="font-mono tabular-nums text-xs font-semibold rounded-md bg-brand-50 text-brand-800 px-2 py-0.5">
                {loading ? '—' : metrics.pendingRequests.length}
              </span>
            </div>

            {loading ? (
              <div className="mt-4 space-y-2">
                <Skeleton variant="block" className="h-10" />
              </div>
            ) : metrics.pendingRequests.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 leading-relaxed">
                No pending member requests across your groups right now.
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
                <span>Review join requests</span>
              </Link>
            </div>
          </Card>

          <Card padding="md">
            <h2 className="font-display text-base font-semibold text-slate-950">
              Monthly operations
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
                  <span>Record collections</span>
                </span>
                <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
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
                  <span>Log monthly auction</span>
                </span>
                <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
              </Link>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
