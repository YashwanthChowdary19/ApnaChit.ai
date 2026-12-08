import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Compass } from 'lucide-react';
import { getButtonClassName } from '../../components/Button';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { StatusBadge } from '../../components/StatusBadge';
import {
  useMemberDashboardData,
  type MemberGroupEntry,
} from '../../hooks/useMemberDashboardData';
import { formatCurrency, formatNumber, useFormatSettings } from '../../lib/format';

export function MemberMyGroupsPage() {
  const { t } = useTranslation(['dashboard', 'common', 'errors']);
  useFormatSettings();
  const { loading, error, refresh, myGroups } = useMemberDashboardData();

  const columns: DataTableColumn<MemberGroupEntry>[] = [
    {
      key: 'name',
      header: t('dashboard:organizer.groups.groupName'),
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
            {t('dashboard:member.myGroups.chitValue')}: {formatCurrency(row.group.chitValue)}
          </p>
        </div>
      ),
    },
    {
      key: 'membershipStatus',
      header: t('common:status.member'),
      sortValue: (row) => row.membership.status,
      render: (row) => <StatusBadge status={row.membership.status} />,
    },
    {
      key: 'groupStatus',
      header: t('dashboard:organizer.groups.status'),
      sortValue: (row) => row.group.status,
      render: (row) => <StatusBadge status={row.group.status} />,
    },
    {
      key: 'monthlySubscription',
      header: t('dashboard:member.myGroups.monthlySubscription'),
      align: 'right',
      sortValue: (row) => row.group.monthlySubscription,
      render: (row) => (
        <span className="font-mono tabular-nums font-medium text-slate-900">
          {formatCurrency(row.group.monthlySubscription)}
        </span>
      ),
    },
    {
      key: 'currentMonth',
      header: t('dashboard:member.myGroups.duration'),
      align: 'center',
      sortValue: (row) => row.currentMonth,
      render: (row) => (
        <span className="font-mono tabular-nums text-slate-700">
          {formatNumber(row.currentMonth)} / {formatNumber(row.group.durationMonths)}
        </span>
      ),
    },
    {
      key: 'foreman',
      header: t('common:foremanFallback'),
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
          <span>{t('common:actions.view')}</span>
          <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
        </Link>
      ),
    },
  ];

  return (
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
        data={myGroups}
        rowKey={(row) => row.group.id}
        isLoading={loading}
        searchable
        searchPlaceholder={t('dashboard:member.browse.searchPlaceholder')}
        getSearchText={(row) =>
          `${row.group.name} ${row.group.organizerName} ${row.group.status} ${row.membership.status}`
        }
        emptyTitle={t('dashboard:member.myGroups.emptyTitle')}
        emptyDescription={t('dashboard:member.myGroups.emptyDesc')}
        emptyAction={
          <Link
            to="/member/browse"
            className={getButtonClassName({ variant: 'primary', size: 'sm' })}
          >
            <Compass className="h-4 w-4" aria-hidden="true" />
            <span>{t('dashboard:member.overview.browseGroupsCta')}</span>
          </Link>
        }
        caption={t('dashboard:member.myGroups.heading')}
      />
    </div>
  );
}
