import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PauseCircle, PlayCircle } from 'lucide-react';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { SELECT_CLASS } from '../../components/FormField';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/Toast';
import { subscribeAllGroups, updateGroup } from '../../lib/dashboardApi';
import {
  formatDate,
  formatIndianCurrency,
  useFormatSettings,
} from '../../lib/format';
import type { Group, GroupStatus } from '../../types/dashboard';

export function AdminGroupsPage() {
  const { t } = useTranslation(['dashboard', 'common', 'errors']);
  useFormatSettings();

  const { showToast } = useToast();
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | GroupStatus>('all');
  const [pendingAction, setPendingAction] = useState<{
    group: Group;
    nextStatus: 'suspended' | 'open';
  } | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    setLoading(true);
    const unsubscribe = subscribeAllGroups(
      (list) => {
        setGroups(list);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );
    return unsubscribe;
  }, []);

  const filteredGroups = useMemo(() => {
    if (statusFilter === 'all') return groups;
    return groups.filter((g) => g.status === statusFilter);
  }, [groups, statusFilter]);

  const handleConfirm = async () => {
    if (!pendingAction) return;
    setIsUpdating(true);
    try {
      await updateGroup(pendingAction.group.id, {
        status: pendingAction.nextStatus,
      });
      showToast({
        variant: 'success',
        title: t(`common:status.${pendingAction.nextStatus}`),
        description: pendingAction.group.name,
      });
      setPendingAction(null);
    } catch (err) {
      showToast({
        variant: 'error',
        title: t('dashboard:member.profile.updateFailed'),
        description: err instanceof Error ? err.message : t('errors:genericTitle'),
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const columns: DataTableColumn<Group>[] = [
    {
      key: 'name',
      header: t('dashboard:organizer.groups.groupName'),
      sortValue: (g) => g.name,
      render: (g) => (
        <div>
          <Link
            to={`/organizer/groups/${g.id}`}
            className="font-semibold text-slate-950 hover:text-brand-700 transition-colors"
          >
            {g.name}
          </Link>
          <p className="text-xs text-slate-500 mt-0.5">
            {t('dashboard:member.myGroups.foremanLabel', {
              name: g.organizerName || t('common:foremanFallback'),
            })}
          </p>
        </div>
      ),
    },
    {
      key: 'chitValue',
      header: t('dashboard:member.myGroups.chitValue'),
      align: 'right',
      sortValue: (g) => g.chitValue,
      render: (g) => (
        <span className="font-mono tabular-nums font-semibold text-slate-950">
          {formatIndianCurrency(g.chitValue)}
        </span>
      ),
    },
    {
      key: 'terms',
      header: t('dashboard:member.myGroups.monthlySubscription'),
      render: (g) => (
        <span className="font-mono tabular-nums text-xs text-slate-600">
          {t('common:units.members', { count: g.totalMembers })} ·{' '}
          {t('common:units.months', { count: g.durationMonths })} ·{' '}
          {formatIndianCurrency(g.monthlySubscription)} {t('common:units.perMonth')}
        </span>
      ),
    },
    {
      key: 'startDate',
      header: t('dashboard:member.myGroups.startDate'),
      sortValue: (g) => g.startDate,
      render: (g) => (
        <span className="font-mono tabular-nums text-xs text-slate-600">
          {formatDate(g.startDate)}
        </span>
      ),
    },
    {
      key: 'status',
      header: t('dashboard:organizer.groups.status'),
      sortValue: (g) => g.status,
      render: (g) => <StatusBadge status={g.status} />,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (g) =>
        g.status === 'suspended' ? (
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<PlayCircle className="h-3.5 w-3.5 text-accent-700" />}
            onClick={() => setPendingAction({ group: g, nextStatus: 'open' })}
          >
            {t('common:status.open')}
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<PauseCircle className="h-3.5 w-3.5 text-red-700" />}
            onClick={() =>
              setPendingAction({ group: g, nextStatus: 'suspended' })
            }
          >
            {t('common:status.suspended')}
          </Button>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-950">
          {t('dashboard:admin.groups.heading')}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {t('dashboard:admin.groups.subtitle')}
        </p>
      </div>

      {error && (
        <ErrorState compact title={t('errors:genericTitle')} message={error} />
      )}

      <DataTable
        columns={columns}
        data={filteredGroups}
        rowKey={(g) => g.id}
        isLoading={loading}
        searchable
        searchPlaceholder={t('dashboard:member.browse.searchPlaceholder')}
        getSearchText={(g) => `${g.name} ${g.organizerName} ${g.status}`}
        headerActions={
          <div className="flex items-center gap-2">
            <label htmlFor="admin-group-filter" className="text-xs font-medium text-slate-600">
              {t('dashboard:organizer.groups.status')}:
            </label>
            <select
              id="admin-group-filter"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | GroupStatus)
              }
              className={`${SELECT_CLASS} min-w-[8.5rem] w-auto py-1.5 text-xs`}
            >
              <option value="all">{t('common:actions.all')}</option>
              <option value="draft">{t('common:status.draft')}</option>
              <option value="open">{t('common:status.open')}</option>
              <option value="running">{t('common:status.running')}</option>
              <option value="completed">{t('common:status.completed')}</option>
              <option value="suspended">{t('common:status.suspended')}</option>
            </select>
          </div>
        }
        emptyTitle={t('common:table.noRecords')}
        emptyDescription={t('dashboard:admin.groups.subtitle')}
        caption={t('dashboard:admin.groups.heading')}
      />

      <ConfirmDialog
        isOpen={Boolean(pendingAction)}
        onClose={() => setPendingAction(null)}
        onConfirm={() => void handleConfirm()}
        isLoading={isUpdating}
        destructive={pendingAction?.nextStatus === 'suspended'}
        title={
          pendingAction?.nextStatus === 'suspended'
            ? t('common:status.suspended')
            : t('common:status.open')
        }
        description={pendingAction ? pendingAction.group.name : ''}
        confirmLabel={t('common:actions.confirm')}
      />
    </div>
  );
}
