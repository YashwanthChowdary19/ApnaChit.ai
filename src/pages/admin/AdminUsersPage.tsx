import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
import { formatDate, useFormatSettings } from '../../lib/format';
import type { Role, UserProfile } from '../../types/dashboard';

type PendingAction =
  | { type: 'role'; user: UserProfile; nextRole: Role }
  | { type: 'toggle-disable'; user: UserProfile; nextDisabled: boolean };

export function AdminUsersPage() {
  const { t } = useTranslation(['dashboard', 'common', 'errors', 'assistant']);
  useFormatSettings();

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
          title: t('common:actions.update'),
          description: `${pendingAction.user.displayName} → ${t(`common:status.${pendingAction.nextRole}`)}`,
        });
      } else {
        await adminUpdateUser(pendingAction.user.uid, {
          disabled: pendingAction.nextDisabled,
        });
        showToast({
          variant: 'success',
          title: pendingAction.nextDisabled
            ? t('common:status.disabled')
            : t('common:status.active'),
          description: pendingAction.user.displayName,
        });
      }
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

  const columns: DataTableColumn<UserProfile>[] = [
    {
      key: 'user',
      header: t('dashboard:nav.users'),
      sortValue: (u) => u.displayName,
      render: (u) => (
        <div>
          <p className="font-medium text-text">
            {u.displayName}
            {u.uid === currentUser?.uid && (
              <span className="ms-1.5 text-xs font-normal text-text-muted">
                ({t('assistant:youLabel')})
              </span>
            )}
          </p>
          <p className="text-xs text-text-muted">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'phone',
      header: t('dashboard:member.profile.phoneLabel'),
      render: (u) => (
        <span className="font-mono tabular-nums text-xs text-text-muted">
          {u.phone || t('common:notAvailable')}
        </span>
      ),
    },
    {
      key: 'location',
      header: `${t('dashboard:member.profile.cityLabel')} / ${t('dashboard:member.profile.occupationLabel')}`,
      render: (u) => {
        const location = [u.city, u.state].filter(Boolean).join(', ');
        return (
          <div className="text-xs">
            <p className="text-text">{location || t('common:notAvailable')}</p>
            {u.occupation && <p className="text-text-muted">{u.occupation}</p>}
          </div>
        );
      },
    },
    {
      key: 'role',
      header: t('dashboard:member.profile.roleLabel'),
      sortValue: (u) => u.role,
      render: (u) => {
        const isSelf = u.uid === currentUser?.uid;
        return (
          <select
            aria-label={`${t('dashboard:member.profile.roleLabel')}: ${u.displayName}`}
            disabled={isSelf}
            value={u.role}
            onChange={(e) => {
              const nextRole = e.target.value as Role;
              if (nextRole !== u.role) {
                setPendingAction({ type: 'role', user: u, nextRole });
              }
            }}
            className="rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25 disabled:bg-surface-muted disabled:text-text-muted"
          >
            <option value="member">{t('common:status.member')}</option>
            <option value="organizer">{t('common:status.organizer')}</option>
            <option value="admin">{t('common:status.admin')}</option>
          </select>
        );
      },
    },
    {
      key: 'status',
      header: t('common:nav.account'),
      sortValue: (u) => (u.disabled ? 'disabled' : 'active'),
      render: (u) => (
        <StatusBadge status={u.disabled ? 'disabled' : 'active'} />
      ),
    },
    {
      key: 'createdAt',
      header: t('dashboard:organizer.groups.startDate'),
      sortValue: (u) => u.createdAt,
      render: (u) => (
        <span className="font-mono tabular-nums text-xs text-text-muted">
          {formatDate(u.createdAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (u) => {
        const isSelf = u.uid === currentUser?.uid;
        return (
          <div className="inline-flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Eye className="h-3.5 w-3.5" />}
              onClick={() => setInspectUser(u)}
            >
              {t('dashboard:nav.details')}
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
              {u.disabled ? t('common:status.active') : t('common:status.disabled')}
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-lg font-semibold text-text">
          {t('dashboard:admin.users.heading')}
        </h2>
        <p className="mt-1 text-sm text-text-muted">
          {t('dashboard:admin.users.subtitle')}
        </p>
      </div>

      {error && (
        <ErrorState compact title={t('errors:genericTitle')} message={error} />
      )}

      <DataTable
        columns={columns}
        data={filteredUsers}
        rowKey={(u) => u.uid}
        isLoading={loading}
        searchable
        searchPlaceholder={t('common:table.searchPlaceholder')}
        getSearchText={(u) =>
          `${u.displayName} ${u.email} ${u.phone} ${u.city} ${u.state} ${u.occupation} ${u.nomineeName} ${u.role}`
        }
        headerActions={
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2">
              <label htmlFor="admin-role-filter" className="text-xs font-medium text-text-muted">
                {t('dashboard:member.profile.roleLabel')}:
              </label>
              <select
                id="admin-role-filter"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as 'all' | Role)}
                className={`${SELECT_CLASS} min-w-[8.5rem] w-auto py-1.5 text-xs`}
              >
                <option value="all">{t('common:actions.all')}</option>
                <option value="admin">{t('common:status.admin')}</option>
                <option value="organizer">{t('common:status.organizer')}</option>
                <option value="member">{t('common:status.member')}</option>
              </select>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<FileSpreadsheet className="h-4 w-4 text-success-text" />}
              onClick={() => setIsSheetsModalOpen(true)}
            >
              {t('dashboard:sheets.syncNow')}
            </Button>
          </div>
        }
        emptyTitle={t('common:table.noRecords')}
        emptyDescription={t('common:table.noMatchingRecords')}
        caption={t('dashboard:admin.users.heading')}
      />

      <Modal
        isOpen={Boolean(inspectUser)}
        onClose={() => setInspectUser(null)}
        title={
          inspectUser
            ? `${inspectUser.displayName} — ${t('dashboard:member.profile.heading')}`
            : t('dashboard:member.profile.heading')
        }
        size="lg"
      >
        {inspectUser && (
          <div className="space-y-5 text-sm">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-text-muted">
                  {t('dashboard:member.profile.emailLabel')}
                </p>
                <p className="mt-0.5 text-text">
                  {inspectUser.email || t('common:notAvailable')}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-text-muted">
                  {t('dashboard:member.profile.phoneLabel')}
                </p>
                <p className="mt-0.5 font-mono text-text">
                  {inspectUser.phone || t('common:notAvailable')}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-text-muted">
                  {t('dashboard:member.profile.dobLabel')}
                </p>
                <p className="mt-0.5 text-text">
                  {inspectUser.dateOfBirth || t('common:notAvailable')}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-text-muted">
                  {t('dashboard:member.profile.occupationLabel')}
                </p>
                <p className="mt-0.5 text-text">
                  {inspectUser.occupation || t('common:notAvailable')}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-text-muted">
                  {t('dashboard:member.profile.roleLabel')}
                </p>
                <div className="mt-1">
                  <StatusBadge status={inspectUser.role} />
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-text-muted">
                  {t('dashboard:nav.kycVerification')}
                </p>
                <div className="mt-1">
                  <StatusBadge status={inspectUser.kycStatus} />
                </div>
              </div>
            </div>

            <div className="border-t border-border pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                {t('dashboard:member.profile.addressSection')}
              </p>
              <p className="mt-1 text-text">
                {[
                  inspectUser.address,
                  inspectUser.city,
                  inspectUser.state,
                  inspectUser.pincode,
                ]
                  .filter(Boolean)
                  .join(', ') || t('common:notAvailable')}
              </p>
            </div>

            <div className="border-t border-border pt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <p className="text-xs font-medium text-text-muted">
                  {t('dashboard:member.profile.nomineeNameLabel')}
                </p>
                <p className="mt-0.5 text-text">
                  {inspectUser.nomineeName || t('common:notAvailable')}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-text-muted">
                  {t('dashboard:member.profile.nomineeRelLabel')}
                </p>
                <p className="mt-0.5 text-text">
                  {inspectUser.nomineeRelationship || t('common:notAvailable')}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-text-muted">
                  {t('dashboard:member.profile.nomineePhoneLabel')}
                </p>
                <p className="mt-0.5 font-mono text-text">
                  {inspectUser.nomineePhone || t('common:notAvailable')}
                </p>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={isSheetsModalOpen}
        onClose={() => setIsSheetsModalOpen(false)}
        title={t('dashboard:sheets.adminTitle')}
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
            ? `${t('common:actions.update')}: ${t(`common:status.${pendingAction.nextRole}`)}`
            : pendingAction?.nextDisabled
              ? t('common:status.disabled')
              : t('common:status.active')
        }
        description={
          pendingAction
            ? `${pendingAction.user.displayName} (${pendingAction.user.email})`
            : ''
        }
        confirmLabel={t('common:actions.confirm')}
      />
    </div>
  );
}
