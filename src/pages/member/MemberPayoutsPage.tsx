import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { KycGate } from '../../components/KycGate';
import { StatusBadge } from '../../components/StatusBadge';
import {
  useMemberDashboardData,
  type MemberPayoutRow,
} from '../../hooks/useMemberDashboardData';
import { formatCurrency, formatDate, useFormatSettings } from '../../lib/format';

export function MemberPayoutsPage() {
  const { t } = useTranslation(['dashboard', 'common', 'errors']);
  useFormatSettings();
  const { loading, error, refresh, payouts } = useMemberDashboardData();

  const columns: DataTableColumn<MemberPayoutRow>[] = [
    {
      key: 'groupName',
      header: t('dashboard:organizer.groups.groupName'),
      sortValue: (row) => row.groupName,
      render: (row) => (
        <Link
          to={`/member/groups/${row.groupId}`}
          className="font-medium text-slate-950 hover:text-brand-700 transition-colors"
        >
          {row.groupName}
        </Link>
      ),
    },
    {
      key: 'month',
      header: t('dashboard:nav.auctions'),
      sortValue: (row) => row.month,
      render: (row) => (
        <span className="font-mono tabular-nums text-slate-700">
          {t('common:units.monthNumber', { month: row.month })}
        </span>
      ),
    },
    {
      key: 'amount',
      header: t('dashboard:organizer.auctions.netPayout'),
      align: 'right',
      sortValue: (row) => row.amount,
      render: (row) => (
        <span className="font-mono tabular-nums font-semibold text-accent-700">
          {formatCurrency(row.amount)}
        </span>
      ),
    },
    {
      key: 'status',
      header: t('dashboard:organizer.groups.status'),
      sortValue: (row) => row.status,
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'paidAt',
      header: t('dashboard:member.myGroups.startDate'),
      sortValue: (row) => row.paidAt ?? '',
      render: (row) => (
        <span className="font-mono tabular-nums text-slate-600">
          {formatDate(row.paidAt)}
        </span>
      ),
    },
  ];

  return (
    <KycGate actionLabel={t('dashboard:nav.payouts')}>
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
          data={payouts}
          rowKey={(row) => `${row.groupId}_${row.id}`}
          isLoading={loading}
          searchable
          searchPlaceholder={t('common:table.searchPlaceholder')}
          getSearchText={(row) => `${row.groupName} month ${row.month} ${row.status}`}
          emptyTitle={t('dashboard:member.payouts.emptyTitle')}
          emptyDescription={t('dashboard:member.payouts.emptyDesc')}
          caption={t('dashboard:member.payouts.heading')}
        />
      </div>
    </KycGate>
  );
}
