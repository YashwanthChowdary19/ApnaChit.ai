import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Check, X } from 'lucide-react';
import { Button } from '../../components/Button';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { KycGate } from '../../components/KycGate';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/Toast';
import { useKycGuard } from '../../hooks/useKycGuard';
import {
  useOrganizerPortfolioSummary,
  type PendingJoinRequestRow,
} from '../../hooks/useOrganizerGroups';
import { updateMembershipStatus } from '../../lib/dashboardApi';
import { formatDate, useFormatSettings } from '../../lib/format';

export function OrganizerJoinRequestsPage() {
  const { t } = useTranslation(['dashboard', 'common', 'errors']);
  useFormatSettings();
  const { requireKyc } = useKycGuard();
  const { showToast } = useToast();
  const { metrics, loading, error, refresh } = useOrganizerPortfolioSummary();
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const handleDecision = async (
    row: PendingJoinRequestRow,
    status: 'active' | 'rejected'
  ) => {
    if (!requireKyc(t('dashboard:nav.joinRequests'))) return;
    const key = `${row.group.id}_${row.membership.userId}`;
    setBusyKey(key);
    try {
      await updateMembershipStatus(row.group.id, row.membership.userId, status);
      showToast({
        variant: 'success',
        title: status === 'active' ? t('common:status.approved') : t('common:status.rejected'),
        description: `${row.membership.name} — ${row.group.name}`,
      });
      refresh();
    } catch (err) {
      showToast({
        variant: 'error',
        title: t('errors:genericTitle'),
        description: err instanceof Error ? err.message : t('errors:genericTitle'),
      });
    } finally {
      setBusyKey(null);
    }
  };

  const columns: DataTableColumn<PendingJoinRequestRow>[] = [
    {
      key: 'member',
      header: t('common:status.member'),
      sortValue: (r) => r.membership.name,
      render: (r) => (
        <div>
          <p className="font-medium text-slate-950">{r.membership.name}</p>
          <p className="text-xs text-slate-500 font-mono">{r.membership.userId.slice(0, 10)}…</p>
        </div>
      ),
    },
    {
      key: 'group',
      header: t('dashboard:organizer.groups.groupName'),
      sortValue: (r) => r.group.name,
      render: (r) => (
        <Link
          to={`/organizer/groups/${r.group.id}`}
          className="font-medium text-brand-700 hover:text-brand-800"
        >
          {r.group.name}
        </Link>
      ),
    },
    {
      key: 'requestedAt',
      header: t('dashboard:organizer.groups.startDate'),
      sortValue: (r) => r.membership.joinedAt,
      render: (r) => (
        <span className="font-mono tabular-nums text-slate-600">
          {formatDate(r.membership.joinedAt)}
        </span>
      ),
    },
    {
      key: 'status',
      header: t('dashboard:organizer.groups.status'),
      render: (r) => <StatusBadge status={r.membership.status} />,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) => {
        const key = `${r.group.id}_${r.membership.userId}`;
        const busy = busyKey === key;
        return (
          <div className="inline-flex items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              isLoading={busy}
              leftIcon={<Check className="h-3.5 w-3.5" />}
              onClick={() => void handleDecision(r, 'active')}
            >
              {t('common:actions.approve')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              leftIcon={<X className="h-3.5 w-3.5 text-red-600" />}
              onClick={() => void handleDecision(r, 'rejected')}
            >
              {t('common:actions.reject')}
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <KycGate actionLabel={t('dashboard:nav.joinRequests')}>
      <div className="space-y-5">
        {error && (
          <ErrorState
            compact
            title={t('errors:genericTitle')}
            message={error}
            onRetry={refresh}
          />
        )}

        <DataTable
          columns={columns}
          data={metrics.pendingRequests}
          rowKey={(r) => `${r.group.id}_${r.membership.userId}`}
          isLoading={loading}
          searchable
          searchPlaceholder={t('common:table.searchPlaceholder')}
          getSearchText={(r) => `${r.membership.name} ${r.group.name}`}
          emptyTitle={t('dashboard:organizer.requests.emptyTitle')}
          emptyDescription={t('dashboard:organizer.requests.emptyDesc')}
          caption={t('dashboard:organizer.requests.heading')}
        />
      </div>
    </KycGate>
  );
}
