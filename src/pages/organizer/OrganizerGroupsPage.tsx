import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, CheckCircle2, Edit3, Plus } from 'lucide-react';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { FormField, INPUT_CLASS, SELECT_CLASS } from '../../components/FormField';
import { KycGate } from '../../components/KycGate';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/Toast';
import { useAuth } from '../../hooks/useAuth';
import { useKycGuard } from '../../hooks/useKycGuard';
import { useOrganizerGroups } from '../../hooks/useOrganizerGroups';
import { createGroup, updateGroup } from '../../lib/dashboardApi';
import { formatDate, formatIndianCurrency, useFormatSettings } from '../../lib/format';
import type { Group, GroupStatus } from '../../types/dashboard';

interface GroupFormState {
  name: string;
  chitValue: string;
  totalMembers: string;
  durationMonths: string;
  monthlySubscription: string;
  commissionPercent: string;
  startDate: string;
  status: Exclude<GroupStatus, 'suspended'>;
}

const EMPTY_FORM: GroupFormState = {
  name: '',
  chitValue: '',
  totalMembers: '',
  durationMonths: '',
  monthlySubscription: '',
  commissionPercent: '5',
  startDate: new Date().toISOString().slice(0, 10),
  status: 'open',
};

export function OrganizerGroupsPage() {
  const { t } = useTranslation(['dashboard', 'common', 'errors']);
  useFormatSettings();
  const { user, userProfile } = useAuth();
  const { requireKyc } = useKycGuard();
  const { showToast } = useToast();
  const { groups, loading, error, refresh } = useOrganizerGroups();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<Group | null>(null);
  const [form, setForm] = useState<GroupFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [closingGroup, setClosingGroup] = useState<Group | null>(null);
  const [isClosing, setIsClosing] = useState(false);

  const openCreateModal = () => {
    if (!requireKyc('create a chit group')) return;
    setEditingGroup(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (group: Group) => {
    if (!requireKyc('manage or edit chit groups')) return;
    setEditingGroup(group);
    setForm({
      name: group.name,
      chitValue: String(group.chitValue),
      totalMembers: String(group.totalMembers),
      durationMonths: String(group.durationMonths),
      monthlySubscription: String(group.monthlySubscription),
      commissionPercent: String(group.commissionPercent),
      startDate: group.startDate || new Date().toISOString().slice(0, 10),
      status: group.status === 'suspended' ? 'draft' : group.status,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;

    const chitValue = Number(form.chitValue);
    const totalMembers = Number(form.totalMembers);
    const durationMonths = Number(form.durationMonths);
    const monthlySubscription = Number(form.monthlySubscription);
    const commissionPercent = Number(form.commissionPercent);

    if (!form.name.trim()) {
      setFormError('Group name is required.');
      return;
    }
    if (!Number.isFinite(chitValue) || chitValue <= 0) {
      setFormError('Enter a valid positive Chit Value (₹).');
      return;
    }
    if (!Number.isFinite(totalMembers) || totalMembers < 2) {
      setFormError('Total members must be at least 2.');
      return;
    }
    if (!Number.isFinite(durationMonths) || durationMonths < 1) {
      setFormError('Duration must be at least 1 month.');
      return;
    }
    if (!Number.isFinite(monthlySubscription) || monthlySubscription <= 0) {
      setFormError('Enter a valid monthly subscription amount (₹).');
      return;
    }
    if (!Number.isFinite(commissionPercent) || commissionPercent < 0 || commissionPercent > 100) {
      setFormError('Foreman commission must be between 0% and 100%.');
      return;
    }
    if (!form.startDate.trim()) {
      setFormError('Start date is required.');
      return;
    }

    setFormError(null);
    setIsSaving(true);
    try {
      const organizerName =
        userProfile?.displayName || user.displayName || user.email || 'Foreman';

      if (editingGroup) {
        await updateGroup(editingGroup.id, {
          organizerName,
          name: form.name.trim(),
          chitValue,
          totalMembers,
          durationMonths,
          monthlySubscription,
          commissionPercent,
          startDate: form.startDate.trim(),
          status: form.status,
        });
        showToast({
          variant: 'success',
          title: 'Group updated',
          description: `"${form.name.trim()}" has been updated.`,
        });
      } else {
        await createGroup({
          organizerId: user.uid,
          organizerName,
          name: form.name.trim(),
          chitValue,
          totalMembers,
          durationMonths,
          monthlySubscription,
          commissionPercent,
          startDate: form.startDate.trim(),
          status: form.status,
        });
        showToast({
          variant: 'success',
          title: 'Group created',
          description: `"${form.name.trim()}" is now saved.`,
        });
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save group.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleCloseGroup = async () => {
    if (!closingGroup) return;
    setIsClosing(true);
    try {
      await updateGroup(closingGroup.id, { status: 'completed' });
      showToast({
        variant: 'success',
        title: 'Group closed',
        description: `"${closingGroup.name}" has been marked completed.`,
      });
      setClosingGroup(null);
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not close group',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsClosing(false);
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
            className="font-semibold text-text hover:text-primary transition-colors"
          >
            {g.name}
          </Link>
          <p className="text-xs text-text-muted font-mono tabular-nums mt-0.5">
            {t('common:units.members', { count: g.totalMembers })} ·{' '}
            {t('common:units.months', { count: g.durationMonths })} ·{' '}
            {t('common:units.percent', { value: g.commissionPercent })}
          </p>
        </div>
      ),
    },
    {
      key: 'chitValue',
      header: t('dashboard:organizer.groups.chitValue'),
      align: 'right',
      sortValue: (g) => g.chitValue,
      render: (g) => (
        <span className="font-mono tabular-nums font-semibold text-text">
          {formatIndianCurrency(g.chitValue)}
        </span>
      ),
    },
    {
      key: 'monthlySubscription',
      header: t('dashboard:organizer.groups.monthlySubscription'),
      align: 'right',
      sortValue: (g) => g.monthlySubscription,
      render: (g) => (
        <span className="font-mono tabular-nums text-text">
          {formatIndianCurrency(g.monthlySubscription)}
        </span>
      ),
    },
    {
      key: 'startDate',
      header: t('dashboard:organizer.groups.startDate'),
      sortValue: (g) => g.startDate,
      render: (g) => (
        <span className="font-mono tabular-nums text-text-muted">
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
      render: (g) => (
        <div className="inline-flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => openEditModal(g)}
            aria-label={`${t('common:actions.edit')} ${g.name}`}
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('common:actions.edit')}</span>
          </Button>
          {g.status !== 'completed' && g.status !== 'suspended' && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                if (!requireKyc('close a chit group')) return;
                setClosingGroup(g);
              }}
              aria-label={`${t('common:actions.close')} ${g.name}`}
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
              <span>{t('common:actions.close')}</span>
            </Button>
          )}
          <Link
            to={`/organizer/groups/${g.id}`}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary-soft transition-colors"
          >
            <span>{t('common:actions.open')}</span>
            <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          </Link>
        </div>
      ),
    },
  ];

  return (
    <KycGate actionLabel={t('dashboard:organizer.groups.createGroup')}>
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
        data={groups}
        rowKey={(g) => g.id}
        isLoading={loading}
        searchable
        searchPlaceholder={t('common:table.searchPlaceholder')}
        getSearchText={(g) => `${g.name} ${g.status} ${g.startDate}`}
        headerActions={
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={openCreateModal}
          >
            {t('dashboard:organizer.groups.createGroup')}
          </Button>
        }
        emptyTitle={t('dashboard:organizer.groups.emptyTitle')}
        emptyDescription={t('dashboard:organizer.groups.emptyDesc')}
        emptyAction={
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={openCreateModal}
          >
            {t('dashboard:organizer.groups.createGroup')}
          </Button>
        }
        caption={t('dashboard:organizer.groups.heading')}
      />

      <Modal
        isOpen={modalOpen}
        onClose={isSaving ? () => {} : () => setModalOpen(false)}
        title={
          editingGroup
            ? t('dashboard:organizer.groups.editGroup')
            : t('dashboard:organizer.groups.createGroup')
        }
        size="lg"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-danger-border bg-danger-soft px-4 py-3 text-sm text-danger-text"
            >
              {formError}
            </div>
          )}

          <FormField id="grp-name" label="Group name" required>
            <input
              id="grp-name"
              type="text"
              required
              maxLength={120}
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              className={INPUT_CLASS}
              placeholder="e.g., 20-Month ₹2,00,000 Chit Series A"
            />
          </FormField>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="grp-chit-value" label="Chit value (₹)" required>
              <input
                id="grp-chit-value"
                type="number"
                min={1}
                step={1}
                required
                value={form.chitValue}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm((prev) => {
                    const next = { ...prev, chitValue: val };
                    const cv = Number(val);
                    const dur = Number(prev.durationMonths);
                    if (!editingGroup && cv > 0 && dur > 0) {
                      next.monthlySubscription = String(Math.round(cv / dur));
                    }
                    return next;
                  });
                }}
                className={`${INPUT_CLASS} font-mono tabular-nums`}
                placeholder="200000"
              />
            </FormField>

            <FormField id="grp-total-members" label="Total members" required>
              <input
                id="grp-total-members"
                type="number"
                min={2}
                max={1000}
                step={1}
                required
                value={form.totalMembers}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm((prev) => {
                    const next = { ...prev, totalMembers: val };
                    if (!editingGroup && !prev.durationMonths) {
                      next.durationMonths = val;
                      const cv = Number(prev.chitValue);
                      const dur = Number(val);
                      if (cv > 0 && dur > 0) {
                        next.monthlySubscription = String(Math.round(cv / dur));
                      }
                    }
                    return next;
                  });
                }}
                className={`${INPUT_CLASS} font-mono tabular-nums`}
                placeholder="20"
              />
            </FormField>

            <FormField id="grp-duration" label="Duration (months)" required>
              <input
                id="grp-duration"
                type="number"
                min={1}
                max={240}
                step={1}
                required
                value={form.durationMonths}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm((prev) => {
                    const next = { ...prev, durationMonths: val };
                    const cv = Number(prev.chitValue);
                    const dur = Number(val);
                    if (!editingGroup && cv > 0 && dur > 0) {
                      next.monthlySubscription = String(Math.round(cv / dur));
                    }
                    return next;
                  });
                }}
                className={`${INPUT_CLASS} font-mono tabular-nums`}
                placeholder="20"
              />
            </FormField>

            <FormField id="grp-monthly" label="Monthly subscription (₹)" required>
              <input
                id="grp-monthly"
                type="number"
                min={1}
                step={1}
                required
                value={form.monthlySubscription}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, monthlySubscription: e.target.value }))
                }
                className={`${INPUT_CLASS} font-mono tabular-nums`}
                placeholder="10000"
              />
            </FormField>

            <FormField
              id="grp-commission"
              label="Foreman commission (%)"
              hint="Statutory ceiling under Chit Funds Act, 1982 is typically 5% (up to 7% with amendment)."
              required
            >
              <input
                id="grp-commission"
                type="number"
                min={0}
                max={100}
                step={0.1}
                required
                value={form.commissionPercent}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, commissionPercent: e.target.value }))
                }
                className={`${INPUT_CLASS} font-mono tabular-nums`}
                placeholder="5"
              />
            </FormField>

            <FormField id="grp-start-date" label="Start date" required>
              <input
                id="grp-start-date"
                type="date"
                required
                value={form.startDate}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, startDate: e.target.value }))
                }
                className={`${INPUT_CLASS} font-mono tabular-nums`}
              />
            </FormField>
          </div>

          <FormField
            id="grp-status"
            label="Group status"
            hint='Set to "Open" to accept member join requests on Browse Groups.'
          >
            <select
              id="grp-status"
              value={form.status}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  status: e.target.value as Exclude<GroupStatus, 'suspended'>,
                }))
              }
              className={SELECT_CLASS}
            >
              <option value="draft">Draft (private)</option>
              <option value="open">Open (accepting join requests)</option>
              <option value="running">Running (cycles active)</option>
              <option value="completed">Completed (closed)</option>
            </select>
          </FormField>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setModalOpen(false)}
              disabled={isSaving}
            >
              {t('common:actions.cancel')}
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={isSaving}>
              {editingGroup ? t('common:actions.save') : t('dashboard:organizer.groups.createGroup')}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(closingGroup)}
        onClose={() => setClosingGroup(null)}
        onConfirm={() => void handleCloseGroup()}
        isLoading={isClosing}
        title="Close chit group?"
        description={
          closingGroup
            ? `Mark "${closingGroup.name}" as completed? Members will no longer be able to submit new join requests.`
            : ''
        }
        confirmLabel="Mark completed"
      />
      </div>
    </KycGate>
  );
}
