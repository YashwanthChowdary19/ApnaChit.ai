import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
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
import { formatCurrency, formatDate, useFormatSettings } from '../../lib/format';
import type { Group } from '../../types/dashboard';

export function MemberBrowseGroupsPage() {
  const { t } = useTranslation(['dashboard', 'common', 'errors']);
  useFormatSettings();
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
    if (!requireKyc(t('dashboard:member.browse.kycAction'))) return;
    setRequestingGroupId(group.id);
    try {
      await requestToJoinGroup(
        group.id,
        user.uid,
        userProfile?.displayName || user.displayName || user.email || t('common:status.member')
      );
      showToast({
        variant: 'success',
        title: t('dashboard:member.browse.requestSuccessTitle'),
        description: t('dashboard:member.browse.requestSuccessDesc', { name: group.name }),
      });
      refresh();
    } catch (err) {
      showToast({
        variant: 'error',
        title: t('errors:genericTitle'),
        description: err instanceof Error ? err.message : t('errors:genericTitle'),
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
          title={t('errors:genericTitle')}
          message={error}
          onRetry={refresh}
        />
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-text-muted">{t('dashboard:member.browse.subtitle')}</p>
        <div className="relative w-full sm:w-72 shrink-0">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('dashboard:member.browse.searchPlaceholder')}
            aria-label={t('common:actions.search')}
            className="w-full rounded-xl border border-border-strong bg-surface py-2 ps-9 pe-3 text-sm text-text placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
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
            title={
              search.trim()
                ? t('common:table.noMatchingRecords')
                : t('dashboard:member.browse.emptyTitle')
            }
            description={t('dashboard:member.browse.emptyDesc')}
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
                    <h2 className="font-display text-lg font-semibold text-text leading-snug">
                      {group.name}
                    </h2>
                    <StatusBadge status={group.status} />
                  </div>
                  <p className="mt-1 text-xs text-text-muted">
                    {t('dashboard:member.myGroups.foremanLabel', { name: group.organizerName })}
                  </p>

                  <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 text-xs">
                    <div>
                      <dt className="text-text-muted">{t('dashboard:member.myGroups.chitValue')}</dt>
                      <dd className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-primary">
                        {formatCurrency(group.chitValue)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-text-muted">
                        {t('dashboard:member.myGroups.monthlySubscription')}
                      </dt>
                      <dd className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-text">
                        {formatCurrency(group.monthlySubscription)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-text-muted">{t('dashboard:member.myGroups.duration')}</dt>
                      <dd className="mt-0.5 font-mono tabular-nums text-text">
                        {t('common:units.months', { count: group.durationMonths })} ·{' '}
                        {t('common:units.members', { count: group.totalMembers })}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-text-muted">{t('dashboard:member.myGroups.startDate')}</dt>
                      <dd className="mt-0.5 font-mono tabular-nums text-text">
                        {formatDate(group.startDate)}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-5 pt-4 border-t border-border flex flex-wrap items-center justify-between gap-2">
                  {existing ? (
                    <>
                      <StatusBadge
                        status={existing.status}
                        label={
                          existing.status === 'pending'
                            ? t('dashboard:member.browse.requestSent')
                            : existing.status === 'active'
                              ? t('dashboard:member.browse.alreadyMember')
                              : undefined
                        }
                      />
                      {(existing.status === 'active' || existing.status === 'pending') && (
                        <Link
                          to={`/member/groups/${group.id}`}
                          className="text-xs font-medium text-primary hover:text-primary"
                        >
                          {t('common:actions.viewDetails')}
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
                      {t('dashboard:member.browse.requestToJoin')}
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
