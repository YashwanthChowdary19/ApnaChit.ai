import { Link } from 'react-router-dom';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { KycGate } from '../../components/KycGate';
import { StatusBadge } from '../../components/StatusBadge';
import {
  useMemberDashboardData,
  type MemberPayoutRow,
} from '../../hooks/useMemberDashboardData';
import { formatDate, formatIndianCurrency } from '../../lib/format';

export function MemberPayoutsPage() {
  const { loading, error, refresh, payouts } = useMemberDashboardData();

  const columns: DataTableColumn<MemberPayoutRow>[] = [
    {
      key: 'groupName',
      header: 'Group',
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
      header: 'Auction Month',
      sortValue: (row) => row.month,
      render: (row) => (
        <span className="font-mono tabular-nums text-slate-700">
          Month {row.month}
        </span>
      ),
    },
    {
      key: 'amount',
      header: 'Payout Amount',
      align: 'right',
      sortValue: (row) => row.amount,
      render: (row) => (
        <span className="font-mono tabular-nums font-semibold text-accent-700">
          {formatIndianCurrency(row.amount)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (row) => row.status,
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'paidAt',
      header: 'Disbursed Date',
      sortValue: (row) => row.paidAt ?? '',
      render: (row) => (
        <span className="font-mono tabular-nums text-slate-600">
          {formatDate(row.paidAt)}
        </span>
      ),
    },
  ];

  return (
    <KycGate actionLabel="receive chit fund payouts">
      <div className="space-y-5">
        {error && (
          <ErrorState
            compact
            title="Unable to load payouts"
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
          searchPlaceholder="Search payouts by group or status…"
          getSearchText={(row) => `${row.groupName} month ${row.month} ${row.status}`}
          emptyTitle="No payouts received yet"
          emptyDescription="When you win a monthly chit auction and your payout is recorded by the foreman, it will appear here."
          caption="Member payouts received"
        />
      </div>
    </KycGate>
  );
}
