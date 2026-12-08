import { Link } from 'react-router-dom';
import { ArrowRight, Compass } from 'lucide-react';
import { getButtonClassName } from '../../components/Button';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { StatusBadge } from '../../components/StatusBadge';
import {
  useMemberDashboardData,
  type MemberGroupEntry,
} from '../../hooks/useMemberDashboardData';
import { formatIndianCurrency } from '../../lib/format';

export function MemberMyGroupsPage() {
  const { loading, error, refresh, myGroups } = useMemberDashboardData();

  const columns: DataTableColumn<MemberGroupEntry>[] = [
    {
      key: 'name',
      header: 'Group',
      sortValue: (row) => row.group.name,
      render: (row) => (
        <div>
          <Link
            to={`/member/groups/${row.group.id}`}
            className="font-semibold text-slate-950 hover:text-brand-700 transition-colors"
          >
            {row.group.name}
          </Link>
          <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
            Chit value: {formatIndianCurrency(row.group.chitValue)}
          </p>
        </div>
      ),
    },
    {
      key: 'membershipStatus',
      header: 'Membership',
      sortValue: (row) => row.membership.status,
      render: (row) => <StatusBadge status={row.membership.status} />,
    },
    {
      key: 'groupStatus',
      header: 'Group Status',
      sortValue: (row) => row.group.status,
      render: (row) => <StatusBadge status={row.group.status} />,
    },
    {
      key: 'monthlySubscription',
      header: 'Monthly Subscription',
      align: 'right',
      sortValue: (row) => row.group.monthlySubscription,
      render: (row) => (
        <span className="font-mono tabular-nums font-medium text-slate-900">
          {formatIndianCurrency(row.group.monthlySubscription)}
        </span>
      ),
    },
    {
      key: 'currentMonth',
      header: 'Current Month',
      align: 'center',
      sortValue: (row) => row.currentMonth,
      render: (row) => (
        <span className="font-mono tabular-nums text-slate-700">
          {row.currentMonth} / {row.group.durationMonths}
        </span>
      ),
    },
    {
      key: 'foreman',
      header: 'Foreman',
      sortValue: (row) => row.group.organizerName,
      render: (row) => <span className="text-slate-700">{row.group.organizerName}</span>,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (row) => (
        <Link
          to={`/member/groups/${row.group.id}`}
          className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-800 whitespace-nowrap"
        >
          <span>View</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {error && (
        <ErrorState
          compact
          title="Unable to load your groups"
          message={error}
          onRetry={refresh}
        />
      )}

      <DataTable
        columns={columns}
        data={myGroups}
        rowKey={(row) => row.group.id}
        isLoading={loading}
        searchable
        searchPlaceholder="Search my groups or foreman…"
        getSearchText={(row) =>
          `${row.group.name} ${row.group.organizerName} ${row.group.status} ${row.membership.status}`
        }
        emptyTitle="You have not joined any groups yet"
        emptyDescription="Browse open chit groups and submit a join request to get started."
        emptyAction={
          <Link
            to="/member/browse"
            className={getButtonClassName({ variant: 'primary', size: 'sm' })}
          >
            <Compass className="h-4 w-4" aria-hidden="true" />
            <span>Browse open groups</span>
          </Link>
        }
        caption="Joined chit groups"
      />
    </div>
  );
}
