import { Link } from 'react-router-dom';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { KycGate } from '../../components/KycGate';
import { StatusBadge } from '../../components/StatusBadge';
import {
  useMemberDashboardData,
  type MemberInstallmentRow,
} from '../../hooks/useMemberDashboardData';
import { formatDate, formatIndianCurrency } from '../../lib/format';

export function MemberPaymentsPage() {
  const { loading, error, refresh, installments } = useMemberDashboardData();

  const columns: DataTableColumn<MemberInstallmentRow>[] = [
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
      header: 'Month',
      sortValue: (row) => row.month,
      render: (row) => (
        <span className="font-mono tabular-nums text-slate-700">
          Month {row.month}
        </span>
      ),
    },
    {
      key: 'amountDue',
      header: 'Amount Due',
      align: 'right',
      sortValue: (row) => row.amountDue,
      render: (row) => (
        <span className="font-mono tabular-nums text-slate-700">
          {formatIndianCurrency(row.amountDue)}
        </span>
      ),
    },
    {
      key: 'amountPaid',
      header: 'Amount Paid',
      align: 'right',
      sortValue: (row) => row.amountPaid,
      render: (row) => (
        <span className="font-mono tabular-nums font-semibold text-slate-950">
          {formatIndianCurrency(row.amountPaid)}
        </span>
      ),
    },
    {
      key: 'paidAt',
      header: 'Date',
      sortValue: (row) => row.paidAt ?? '',
      render: (row) => (
        <span className="font-mono tabular-nums text-slate-600">
          {formatDate(row.paidAt)}
        </span>
      ),
    },
    {
      key: 'paymentMode',
      header: 'Mode',
      render: (row) => <span className="text-slate-600">{row.paymentMode || '—'}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (row) => row.status,
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <KycGate actionLabel="make installment payments">
      <div className="space-y-5">
        {error && (
          <ErrorState
            compact
            title="Unable to load payment history"
            message={error}
            onRetry={refresh}
          />
        )}

        <DataTable
          columns={columns}
          data={installments}
          rowKey={(row) => `${row.groupId}_${row.id}`}
          isLoading={loading}
          searchable
          searchPlaceholder="Search by group, status, or mode…"
          getSearchText={(row) =>
            `${row.groupName} month ${row.month} ${row.status} ${row.paymentMode}`
          }
          emptyTitle="No installment payments yet"
          emptyDescription="Your monthly chit fund contributions recorded by group foremen will appear here."
          caption="Member installment history"
        />
      </div>
    </KycGate>
  );
}
