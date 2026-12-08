import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { KycGate } from '../../components/KycGate';
import { StatusBadge } from '../../components/StatusBadge';
import {
  useMemberDashboardData,
  type MemberInstallmentRow,
} from '../../hooks/useMemberDashboardData';
import { formatCurrency, formatDate, useFormatSettings } from '../../lib/format';

export function MemberPaymentsPage() {
  const { t } = useTranslation(['dashboard', 'common', 'errors']);
  useFormatSettings();
  const { loading, error, refresh, installments } = useMemberDashboardData();

  const columns: DataTableColumn<MemberInstallmentRow>[] = [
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
      header: t('dashboard:member.myGroups.duration'),
      sortValue: (row) => row.month,
      render: (row) => (
        <span className="font-mono tabular-nums text-slate-700">
          {t('common:units.monthNumber', { month: row.month })}
        </span>
      ),
    },
    {
      key: 'amountDue',
      header: t('dashboard:member.payments.pendingAmount'),
      align: 'right',
      sortValue: (row) => row.amountDue,
      render: (row) => (
        <span className="font-mono tabular-nums text-slate-700">
          {formatCurrency(row.amountDue)}
        </span>
      ),
    },
    {
      key: 'amountPaid',
      header: t('dashboard:member.payments.totalPaid'),
      align: 'right',
      sortValue: (row) => row.amountPaid,
      render: (row) => (
        <span className="font-mono tabular-nums font-semibold text-slate-950">
          {formatCurrency(row.amountPaid)}
        </span>
      ),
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
    {
      key: 'paymentMode',
      header: 'UPI / Mode',
      render: (row) => <span className="text-slate-600">{row.paymentMode || '—'}</span>,
    },
    {
      key: 'status',
      header: t('dashboard:organizer.groups.status'),
      sortValue: (row) => row.status,
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <KycGate actionLabel={t('dashboard:nav.payments')}>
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
          data={installments}
          rowKey={(row) => `${row.groupId}_${row.id}`}
          isLoading={loading}
          searchable
          searchPlaceholder={t('common:table.searchPlaceholder')}
          getSearchText={(row) =>
            `${row.groupName} month ${row.month} ${row.status} ${row.paymentMode}`
          }
          emptyTitle={t('dashboard:member.payments.emptyTitle')}
          emptyDescription={t('dashboard:member.payments.emptyDesc')}
          caption={t('dashboard:member.payments.heading')}
        />
      </div>
    </KycGate>
  );
}
