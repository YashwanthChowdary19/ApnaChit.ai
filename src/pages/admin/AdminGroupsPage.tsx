import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PauseCircle, PlayCircle } from 'lucide-react';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { SELECT_CLASS } from '../../components/FormField';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/Toast';
import { subscribeAllGroups, updateGroup } from '../../lib/dashboardApi';
import { formatDate, formatIndianCurrency } from '../../lib/format';
import type { Group, GroupStatus } from '../../types/dashboard';

export function AdminGroupsPage() {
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
        title:
          pendingAction.nextStatus === 'suspended'
            ? 'Group suspended'
            : 'Group reopened',
        description: `"${pendingAction.group.name}" status updated to ${pendingAction.nextStatus}.`,
      });
      setPendingAction(null);
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Update failed',
        description:
          err instanceof Error ? err.message : 'Unable to update group status.',
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const columns: DataTableColumn<Group>[] = [
    {
      key: 'name',
      header: 'Group',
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
            Foreman: {g.organizerName}
          </p>
        </div>
      ),
    },
    {
      key: 'chitValue',
      header: 'Chit Value',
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
      header: 'Terms',
      render: (g) => (
        <span className="font-mono tabular-nums text-xs text-slate-600">
          {g.totalMembers} seats · {g.durationMonths} mo ·{' '}
          {formatIndianCurrency(g.monthlySubscription)}/mo
        </span>
      ),
    },
    {
      key: 'startDate',
      header: 'Start Date',
      sortValue: (g) => g.startDate,
      render: (g) => (
        <span className="font-mono tabular-nums text-xs text-slate-600">
          {formatDate(g.startDate)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (g) => g.status,
      render: (g) => <StatusBadge status={g.status} />,
    },
    {
      key: 'actions',
      header: 'Moderation',
      align: 'right',
      render: (g) =>
        g.status === 'suspended' ? (
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<PlayCircle className="h-3.5 w-3.5 text-accent-700" />}
            onClick={() => setPendingAction({ group: g, nextStatus: 'open' })}
          >
            Reopen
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
            Suspend
          </Button>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      {error && (
        <ErrorState compact title="Unable to load groups" message={error} />
      )}

      <DataTable
        columns={columns}
        data={filteredGroups}
        rowKey={(g) => g.id}
        isLoading={loading}
        searchable
        searchPlaceholder="Search groups by name or foreman…"
        getSearchText={(g) => `${g.name} ${g.organizerName} ${g.status}`}
        headerActions={
          <div className="flex items-center gap-2">
            <label htmlFor="admin-group-filter" className="text-xs font-medium text-slate-600">
              Status:
            </label>
            <select
              id="admin-group-filter"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | GroupStatus)
              }
              className={`${SELECT_CLASS} w-36 py-1.5 text-xs`}
            >
              <option value="all">All statuses</option>
              <option value="draft">Draft</option>
              <option value="open">Open</option>
              <option value="running">Running</option>
              <option value="completed">Completed</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
        }
        emptyTitle="No chit groups found"
        emptyDescription="Groups created by organizers will appear here for moderation."
        caption="All platform chit groups"
      />

      <ConfirmDialog
        isOpen={Boolean(pendingAction)}
        onClose={() => setPendingAction(null)}
        onConfirm={() => void handleConfirm()}
        isLoading={isUpdating}
        destructive={pendingAction?.nextStatus === 'suspended'}
        title={
          pendingAction?.nextStatus === 'suspended'
            ? 'Suspend chit group?'
            : 'Reopen chit group?'
        }
        description={
          pendingAction?.nextStatus === 'suspended'
            ? `Suspend "${pendingAction.group.name}"? It will be hidden from member browsing until reopened by an administrator.`
            : pendingAction
              ? `Reopen "${pendingAction.group.name}" and set its status to "open"?`
              : ''
        }
        confirmLabel={
          pendingAction?.nextStatus === 'suspended'
            ? 'Suspend group'
            : 'Reopen group'
        }
      />
    </div>
  );
}
