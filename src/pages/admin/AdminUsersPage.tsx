import { useEffect, useMemo, useState } from 'react';
import { Eye, FileSpreadsheet } from 'lucide-react';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { SELECT_CLASS } from '../../components/FormField';
import { GoogleSheetsSyncPanel } from '../../components/GoogleSheetsSyncPanel';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/Toast';
import { useAuth } from '../../hooks/useAuth';
import { adminUpdateUser, subscribeAllUsers } from '../../lib/dashboardApi';
import { formatDate } from '../../lib/format';
import type { Role, UserProfile } from '../../types/dashboard';

type PendingAction =
  | { type: 'role'; user: UserProfile; nextRole: Role }
  | { type: 'toggle-disable'; user: UserProfile; nextDisabled: boolean };

export function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  const { showToast } = useToast();

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<'all' | Role>('all');
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [inspectUser, setInspectUser] = useState<UserProfile | null>(null);
  const [isSheetsModalOpen, setIsSheetsModalOpen] = useState(false);

  useEffect(() => {
    setLoading(true);
    const unsubscribe = subscribeAllUsers(
      (list) => {
        setUsers(list);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );
    return unsubscribe;
  }, []);

  const filteredUsers = useMemo(() => {
    if (roleFilter === 'all') return users;
    return users.filter((u) => u.role === roleFilter);
  }, [users, roleFilter]);

  const handleConfirmAction = async () => {
    if (!pendingAction) return;
    setIsUpdating(true);
    try {
      if (pendingAction.type === 'role') {
        await adminUpdateUser(pendingAction.user.uid, {
          role: pendingAction.nextRole,
        });
        showToast({
          variant: 'success',
          title: 'Role updated',
          description: `${pendingAction.user.displayName} is now ${pendingAction.nextRole}.`,
        });
      } else {
        await adminUpdateUser(pendingAction.user.uid, {
          disabled: pendingAction.nextDisabled,
        });
        showToast({
          variant: 'success',
          title: pendingAction.nextDisabled ? 'Account disabled' : 'Account re-enabled',
          description: `${pendingAction.user.displayName}'s account access has been updated.`,
        });
      }
      setPendingAction(null);
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Unable to update user.',
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const columns: DataTableColumn<UserProfile>[] = [
    {
      key: 'user',
      header: 'User',
      sortValue: (u) => u.displayName,
      render: (u) => (
        <div>
          <p className="font-medium text-slate-950">
            {u.displayName}
            {u.uid === currentUser?.uid && (
              <span className="ml-1.5 text-xs font-normal text-slate-500">(You)</span>
            )}
          </p>
          <p className="text-xs text-slate-500">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'phone',
      header: 'Phone',
      render: (u) => (
        <span className="font-mono tabular-nums text-xs text-slate-600">
          {u.phone || '—'}
        </span>
      ),
    },
    {
      key: 'location',
      header: 'Location & Occupation',
      render: (u) => {
        const location = [u.city, u.state].filter(Boolean).join(', ');
        return (
          <div className="text-xs">
            <p className="text-slate-800">{location || '—'}</p>
            {u.occupation && <p className="text-slate-500">{u.occupation}</p>}
          </div>
        );
      },
    },
    {
      key: 'role',
      header: 'Role',
      sortValue: (u) => u.role,
      render: (u) => {
        const isSelf = u.uid === currentUser?.uid;
        return (
          <select
            aria-label={`Change role for ${u.displayName}`}
            disabled={isSelf}
            value={u.role}
            onChange={(e) => {
              const nextRole = e.target.value as Role;
              if (nextRole !== u.role) {
                setPendingAction({ type: 'role', user: u, nextRole });
              }
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20 disabled:bg-slate-50 disabled:text-slate-500"
          >
            <option value="member">Member</option>
            <option value="organizer">Organizer</option>
            <option value="admin">Admin</option>
          </select>
        );
      },
    },
    {
      key: 'status',
      header: 'Account',
      sortValue: (u) => (u.disabled ? 'disabled' : 'active'),
      render: (u) => (
        <StatusBadge status={u.disabled ? 'disabled' : 'active'} />
      ),
    },
    {
      key: 'createdAt',
      header: 'Joined',
      sortValue: (u) => u.createdAt,
      render: (u) => (
        <span className="font-mono tabular-nums text-xs text-slate-600">
          {formatDate(u.createdAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (u) => {
        const isSelf = u.uid === currentUser?.uid;
        return (
          <div className="inline-flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Eye className="h-3.5 w-3.5" />}
              onClick={() => setInspectUser(u)}
            >
              Details
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={isSelf}
              onClick={() =>
                setPendingAction({
                  type: 'toggle-disable',
                  user: u,
                  nextDisabled: !u.disabled,
                })
              }
            >
              {u.disabled ? 'Enable' : 'Disable'}
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-5">
      {error && (
        <ErrorState compact title="Unable to load users" message={error} />
      )}

      <DataTable
        columns={columns}
        data={filteredUsers}
        rowKey={(u) => u.uid}
        isLoading={loading}
        searchable
        searchPlaceholder="Search users by name, email, phone, city, or occupation…"
        getSearchText={(u) =>
          `${u.displayName} ${u.email} ${u.phone} ${u.city} ${u.state} ${u.occupation} ${u.nomineeName} ${u.role}`
        }
        headerActions={
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2">
              <label htmlFor="admin-role-filter" className="text-xs font-medium text-slate-600">
                Role:
              </label>
              <select
                id="admin-role-filter"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as 'all' | Role)}
                className={`${SELECT_CLASS} w-36 py-1.5 text-xs`}
              >
                <option value="all">All roles</option>
                <option value="admin">Admin</option>
                <option value="organizer">Organizer</option>
                <option value="member">Member</option>
              </select>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<FileSpreadsheet className="h-4 w-4 text-emerald-700" />}
              onClick={() => setIsSheetsModalOpen(true)}
            >
              Sync to Google Sheets
            </Button>
          </div>
        }
        emptyTitle="No users found"
        emptyDescription="No accounts match the selected filter."
        caption="Platform users"
      />

      <Modal
        isOpen={Boolean(inspectUser)}
        onClose={() => setInspectUser(null)}
        title={inspectUser ? `${inspectUser.displayName} — Profile Details` : 'Profile Details'}
        size="lg"
      >
        {inspectUser && (
          <div className="space-y-5 text-sm">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-slate-500">Email</p>
                <p className="mt-0.5 text-slate-900">{inspectUser.email || '—'}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Phone</p>
                <p className="mt-0.5 font-mono text-slate-900">{inspectUser.phone || '—'}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Date of Birth</p>
                <p className="mt-0.5 text-slate-900">{inspectUser.dateOfBirth || '—'}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Occupation</p>
                <p className="mt-0.5 text-slate-900">{inspectUser.occupation || '—'}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Role</p>
                <div className="mt-1">
                  <StatusBadge status={inspectUser.role} />
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">KYC Status</p>
                <div className="mt-1">
                  <StatusBadge status={inspectUser.kycStatus} />
                </div>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Residential Address
              </p>
              <p className="mt-1 text-slate-900">
                {[
                  inspectUser.address,
                  inspectUser.city,
                  inspectUser.state,
                  inspectUser.pincode,
                ]
                  .filter(Boolean)
                  .join(', ') || 'Not provided yet'}
              </p>
            </div>

            <div className="border-t border-slate-200 pt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <p className="text-xs font-medium text-slate-500">Nominee Name</p>
                <p className="mt-0.5 text-slate-900">{inspectUser.nomineeName || '—'}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Relationship</p>
                <p className="mt-0.5 text-slate-900">
                  {inspectUser.nomineeRelationship || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Nominee Phone</p>
                <p className="mt-0.5 font-mono text-slate-900">
                  {inspectUser.nomineePhone || '—'}
                </p>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={isSheetsModalOpen}
        onClose={() => setIsSheetsModalOpen(false)}
        title="Sync Member Directory to Google Sheets"
        size="lg"
      >
        <GoogleSheetsSyncPanel mode="admin" profiles={filteredUsers} embedded />
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(pendingAction)}
        onClose={() => setPendingAction(null)}
        onConfirm={() => void handleConfirmAction()}
        isLoading={isUpdating}
        destructive={
          pendingAction?.type === 'toggle-disable' && pendingAction.nextDisabled
        }
        title={
          pendingAction?.type === 'role'
            ? `Change role to ${pendingAction.nextRole}?`
            : pendingAction?.nextDisabled
              ? 'Disable user account?'
              : 'Re-enable user account?'
        }
        description={
          pendingAction?.type === 'role'
            ? `Update ${pendingAction.user.displayName} (${pendingAction.user.email}) from "${pendingAction.user.role}" to "${pendingAction.nextRole}"? Permissions take effect immediately.`
            : pendingAction?.nextDisabled
              ? `Disable ${pendingAction.user.displayName} (${pendingAction.user.email})? They will be blocked from accessing all dashboards.`
              : pendingAction
                ? `Re-enable ${pendingAction.user.displayName} (${pendingAction.user.email}) so they can access ApnaChit again?`
                : ''
        }
        confirmLabel={
          pendingAction?.type === 'role'
            ? 'Update role'
            : pendingAction?.nextDisabled
              ? 'Disable account'
              : 'Enable account'
        }
      />
    </div>
  );
}
