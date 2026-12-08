import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Compass, Search, UserPlus } from 'lucide-react';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/Toast';
import { useAuth } from '../../hooks/useAuth';
import { useKycGuard } from '../../hooks/useKycGuard';
import { useMemberDashboardData } from '../../hooks/useMemberDashboardData';
import { requestToJoinGroup } from '../../lib/dashboardApi';
import { formatDate, formatIndianCurrency } from '../../lib/format';
import type { Group } from '../../types/dashboard';

export function MemberBrowseGroupsPage() {
  const { user, userProfile } = useAuth();
  const { requireKyc } = useKycGuard();
  const { showToast } = useToast();
  const { loading, error, refresh, openGroups, memberships } =
    useMemberDashboardData();

  const [search, setSearch] = useState('');
  const [requestingGroupId, setRequestingGroupId] = useState<string | null>(null);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return openGroups;
    return openGroups.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        g.organizerName.toLowerCase().includes(q)
    );
  }, [openGroups, search]);

  const handleRequestJoin = async (group: Group) => {
    if (!user) return;
    if (!requireKyc('request to join a chit group')) return;
    setRequestingGroupId(group.id);
    try {
      await requestToJoinGroup(
        group.id,
        user.uid,
        userProfile?.displayName || user.displayName || user.email || 'Member'
      );
      showToast({
        variant: 'success',
        title: 'Join request sent',
        description: `Your request to join "${group.name}" is awaiting foreman approval.`,
      });
      refresh();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not request to join',
        description:
          err instanceof Error
            ? err.message
            : 'Please try again in a moment.',
      });
    } finally {
      setRequestingGroupId(null);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <ErrorState
          compact
          title="Unable to load open groups"
          message={error}
          onRetry={refresh}
        />
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-600">
          Explore open chit groups accepting new subscribers. Submitting a request sends
          it to the group foreman for approval.
        </p>
        <div className="relative w-full sm:w-72 shrink-0">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search groups or foremen…"
            aria-label="Search open groups"
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
          />
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          <Skeleton variant="block" className="h-56" />
          <Skeleton variant="block" className="h-56" />
          <Skeleton variant="block" className="h-56" />
        </div>
      ) : filteredGroups.length === 0 ? (
        <Card padding="lg">
          <EmptyState
            icon={<Compass className="h-5 w-5" />}
            title={search.trim() ? 'No matching open groups' : 'No open groups right now'}
            description={
              search.trim()
                ? `No open groups matched "${search.trim()}".`
                : 'When organizers open new chit groups for enrollment, they will appear here.'
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filteredGroups.map((group) => {
            const existing = memberships[group.id];
            const isBusy = requestingGroupId === group.id;

            return (
              <Card
                key={group.id}
                padding="md"
                className="flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-display text-lg font-semibold text-slate-950 leading-snug">
                      {group.name}
                    </h2>
                    <StatusBadge status={group.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Foreman: <span className="font-medium text-slate-700">{group.organizerName}</span>
                  </p>

                  <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-xs">
                    <div>
                      <dt className="text-slate-500">Chit Value</dt>
                      <dd className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-brand-900">
                        {formatIndianCurrency(group.chitValue)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Monthly Subscription</dt>
                      <dd className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-slate-900">
                        {formatIndianCurrency(group.monthlySubscription)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Duration &amp; Seats</dt>
                      <dd className="mt-0.5 font-mono tabular-nums text-slate-700">
                        {group.durationMonths} mo · {group.totalMembers} seats
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Starts</dt>
                      <dd className="mt-0.5 font-mono tabular-nums text-slate-700">
                        {formatDate(group.startDate)}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                  {existing ? (
                    <>
                      <StatusBadge
                        status={existing.status}
                        label={
                          existing.status === 'pending'
                            ? 'Request pending'
                            : existing.status === 'active'
                              ? 'Joined'
                              : existing.status
                        }
                      />
                      {(existing.status === 'active' || existing.status === 'pending') && (
                        <Link
                          to={`/member/groups/${group.id}`}
                          className="text-xs font-medium text-brand-700 hover:text-brand-800"
                        >
                          View details
                        </Link>
                      )}
                    </>
                  ) : (
                    <Button
                      variant="primary"
                      size="sm"
                      fullWidth
                      isLoading={isBusy}
                      leftIcon={<UserPlus className="h-4 w-4" />}
                      onClick={() => void handleRequestJoin(group)}
                    >
                      Request to join
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
