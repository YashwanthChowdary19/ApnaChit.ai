import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Download, Edit3, Plus } from 'lucide-react';
import { Button, getButtonClassName } from '../../components/Button';
import { Card } from '../../components/Card';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import {
  FormField,
  INPUT_CLASS,
  SELECT_CLASS,
  TEXTAREA_CLASS,
} from '../../components/FormField';
import { KycGate } from '../../components/KycGate';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/Toast';
import { useKycGuard } from '../../hooks/useKycGuard';
import { useOrganizerGroups } from '../../hooks/useOrganizerGroups';
import { downloadCsv } from '../../lib/csv';
import {
  computeCurrentMonth,
  recordInstallment,
  subscribeGroupAuctions,
  subscribeGroupInstallments,
  subscribeGroupMembers,
} from '../../lib/dashboardApi';
import { formatDate, formatIndianCurrency, useFormatSettings } from '../../lib/format';
import type {
  Auction,
  Installment,
  InstallmentStatus,
  Membership,
} from '../../types/dashboard';

interface MemberCollectionRow {
  member: Membership;
  installment: Installment | null;
  monthAmountDue: number;
  monthAmountPaid: number;
  monthStatus: InstallmentStatus;
  outstandingTotal: number;
}

export function OrganizerCollectionsPage() {
  const { t } = useTranslation(['dashboard', 'common', 'errors']);
  useFormatSettings();
  const { requireKyc } = useKycGuard();
  const { showToast } = useToast();
  const { groups, loading: groupsLoading, error: groupsError } = useOrganizerGroups();

  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [selectedMonth, setSelectedMonth] = useState<number>(1);
  const [members, setMembers] = useState<Membership[]>([]);
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [auctions, setAuctions] = useState<Auction[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  // Record installment modal state
  const [editingRow, setEditingRow] = useState<MemberCollectionRow | null>(null);
  const [status, setStatus] = useState<InstallmentStatus>('paid');
  const [amountDue, setAmountDue] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [note, setNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? groups[0] ?? null,
    [groups, selectedGroupId]
  );

  useEffect(() => {
    if (selectedGroup && selectedGroup.id !== selectedGroupId) {
      setSelectedGroupId(selectedGroup.id);
      setSelectedMonth(computeCurrentMonth(selectedGroup));
    }
  }, [selectedGroup, selectedGroupId]);

  useEffect(() => {
    if (!selectedGroup) return;
    setDataLoading(true);
    setDataError(null);
    let mReady = false;
    let iReady = false;
    const checkDone = () => {
      if (mReady && iReady) setDataLoading(false);
    };

    const unsubMembers = subscribeGroupMembers(
      selectedGroup.id,
      (list) => {
        setMembers(list);
        mReady = true;
        checkDone();
      },
      (err) => {
        setDataError(err.message);
        setDataLoading(false);
      }
    );

    const unsubInst = subscribeGroupInstallments(
      selectedGroup.id,
      (list) => {
        setInstallments(list);
        iReady = true;
        checkDone();
      },
      (err) => {
        setDataError(err.message);
        setDataLoading(false);
      }
    );

    const unsubAuctions = subscribeGroupAuctions(
      selectedGroup.id,
      setAuctions,
      () => {}
    );

    return () => {
      unsubMembers();
      unsubInst();
      unsubAuctions();
    };
  }, [selectedGroup]);

  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'active'),
    [members]
  );

  const monthDividend = useMemo(() => {
    const auction = auctions.find((a) => a.month === selectedMonth);
    return auction ? auction.dividendPerMember : 0;
  }, [auctions, selectedMonth]);

  const rows = useMemo<MemberCollectionRow[]>(() => {
    if (!selectedGroup) return [];
    const defaultDue = Math.max(0, selectedGroup.monthlySubscription - monthDividend);

    return activeMembers.map((member) => {
      const memberInsts = installments.filter((i) => i.userId === member.userId);
      const currentMonthInst =
        memberInsts.find((i) => i.month === selectedMonth) ?? null;

      const outstandingTotal = memberInsts.reduce((sum, inst) => {
        if (inst.status === 'paid') return sum;
        return sum + Math.max(0, inst.amountDue - inst.amountPaid);
      }, 0);

      const monthDue = currentMonthInst?.amountDue ?? defaultDue;
      const monthPaid = currentMonthInst?.amountPaid ?? 0;
      const monthStatus: InstallmentStatus = currentMonthInst?.status ?? 'pending';

      const effectiveOutstanding = currentMonthInst
        ? outstandingTotal
        : outstandingTotal + defaultDue;

      return {
        member,
        installment: currentMonthInst,
        monthAmountDue: monthDue,
        monthAmountPaid: monthPaid,
        monthStatus,
        outstandingTotal: effectiveOutstanding,
      };
    });
  }, [activeMembers, installments, selectedGroup, selectedMonth, monthDividend]);

  const openModalForRow = (row: MemberCollectionRow) => {
    if (!requireKyc('collect member installments')) return;
    setEditingRow(row);
    setStatus(row.installment?.status ?? 'paid');
    setAmountDue(String(row.monthAmountDue));
    setAmountPaid(
      row.installment
        ? String(row.installment.amountPaid)
        : String(row.monthAmountDue)
    );
    setPaymentMode(row.installment?.paymentMode || 'UPI');
    setNote(row.installment?.note || '');
  };

  const handleStatusChange = (nextStatus: InstallmentStatus) => {
    setStatus(nextStatus);
    const dueNum = Number(amountDue) || 0;
    if (nextStatus === 'paid') {
      setAmountPaid(String(dueNum));
    } else if (nextStatus === 'overdue' || nextStatus === 'pending') {
      setAmountPaid('0');
    }
  };

  const handleSaveInstallment = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedGroup || !editingRow) return;
    setIsSaving(true);
    try {
      await recordInstallment(selectedGroup.id, {
        userId: editingRow.member.userId,
        month: selectedMonth,
        amountDue: Math.max(0, Number(amountDue) || 0),
        amountPaid: Math.max(0, Number(amountPaid) || 0),
        status,
        paymentMode: paymentMode.trim(),
        note: note.trim(),
      });
      showToast({
        variant: 'success',
        title: 'Collection recorded',
        description: `Updated Month ${selectedMonth} for ${editingRow.member.name}.`,
      });
      setEditingRow(null);
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Save failed',
        description:
          err instanceof Error ? err.message : 'Unable to save installment record.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportCsv = () => {
    if (!selectedGroup) return;
    downloadCsv(
      `${selectedGroup.name.toLowerCase().replace(/\s+/g, '-')}-month-${selectedMonth}-collections.csv`,
      [
        'Group',
        'Month',
        'Member',
        'Amount Due (INR)',
        'Amount Paid (INR)',
        'Status',
        'Payment Mode',
        'Paid Date',
        'Outstanding Total (INR)',
        'Note',
      ],
      rows.map((r) => [
        selectedGroup.name,
        selectedMonth,
        r.member.name,
        r.monthAmountDue,
        r.monthAmountPaid,
        r.monthStatus,
        r.installment?.paymentMode || '',
        r.installment?.paidAt ? formatDate(r.installment.paidAt) : '',
        r.outstandingTotal,
        r.installment?.note || '',
      ])
    );
  };

  if (!groupsLoading && groups.length === 0) {
    return (
      <Card padding="lg">
        <EmptyState
          title="No groups available for collections"
          description="Create a chit group and approve members to start recording monthly installment collections."
        >
          <div className="flex justify-center">
            <Link
              to="/organizer/groups"
              className={getButtonClassName({ variant: 'primary', size: 'sm' })}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create a group</span>
            </Link>
          </div>
        </EmptyState>
      </Card>
    );
  }

  const columns: DataTableColumn<MemberCollectionRow>[] = [
    {
      key: 'member',
      header: 'Member',
      sortValue: (r) => r.member.name,
      render: (r) => (
        <div>
          <p className="font-medium text-slate-950">{r.member.name}</p>
          {r.installment?.note && (
            <p className="text-xs text-slate-500 truncate max-w-52">
              {r.installment.note}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'amountDue',
      header: `Month ${selectedMonth} Due`,
      align: 'right',
      sortValue: (r) => r.monthAmountDue,
      render: (r) => (
        <span className="font-mono tabular-nums text-slate-700">
          {formatIndianCurrency(r.monthAmountDue)}
        </span>
      ),
    },
    {
      key: 'amountPaid',
      header: 'Paid',
      align: 'right',
      sortValue: (r) => r.monthAmountPaid,
      render: (r) => (
        <span className="font-mono tabular-nums font-semibold text-slate-950">
          {formatIndianCurrency(r.monthAmountPaid)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (r) => r.monthStatus,
      render: (r) => <StatusBadge status={r.monthStatus} />,
    },
    {
      key: 'mode',
      header: 'Mode & Date',
      render: (r) => (
        <div className="text-xs text-slate-600">
          <p>{r.installment?.paymentMode || '—'}</p>
          <p className="font-mono tabular-nums text-slate-500">
            {formatDate(r.installment?.paidAt)}
          </p>
        </div>
      ),
    },
    {
      key: 'outstanding',
      header: 'Outstanding Total',
      align: 'right',
      sortValue: (r) => r.outstandingTotal,
      render: (r) => (
        <span
          className={[
            'font-mono tabular-nums font-semibold',
            r.outstandingTotal > 0 ? 'text-red-700' : 'text-accent-700',
          ].join(' ')}
        >
          {formatIndianCurrency(r.outstandingTotal)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) => (
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<Edit3 className="h-3.5 w-3.5" />}
          onClick={() => openModalForRow(r)}
        >
          {t('dashboard:organizer.collections.recordInstallment')}
        </Button>
      ),
    },
  ];

  return (
    <KycGate actionLabel="collect member installments">
      <div className="space-y-5">
        {(groupsError || dataError) && (
          <ErrorState
            compact
            title="Unable to load collections"
            message={groupsError || dataError || ''}
          />
        )}

      {/* Group & Month Selector */}
      <Card padding="md">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-end">
          <FormField id="col-group" label="Chit group">
            <select
              id="col-group"
              value={selectedGroup?.id ?? ''}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedGroupId(nextId);
                const nextGroup = groups.find((g) => g.id === nextId);
                if (nextGroup) setSelectedMonth(computeCurrentMonth(nextGroup));
              }}
              className={SELECT_CLASS}
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </FormField>

          <FormField id="col-month" label="Installment month">
            <select
              id="col-month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              className={`${SELECT_CLASS} font-mono tabular-nums`}
            >
              {Array.from(
                { length: selectedGroup?.durationMonths || 1 },
                (_, idx) => idx + 1
              ).map((m) => (
                <option key={m} value={m}>
                  Month {m}
                </option>
              ))}
            </select>
          </FormField>

          <div className="rounded-xl bg-surface-subtle border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600">
            <p className="font-medium text-slate-800">Net subscription for Month {selectedMonth}</p>
            <p className="mt-0.5 font-mono tabular-nums">
              {selectedGroup
                ? `${formatIndianCurrency(selectedGroup.monthlySubscription)} − ${formatIndianCurrency(monthDividend)} div = ${formatIndianCurrency(Math.max(0, selectedGroup.monthlySubscription - monthDividend))}`
                : '—'}
            </p>
          </div>
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={rows}
        rowKey={(r) => r.member.userId}
        isLoading={groupsLoading || dataLoading}
        searchable
        searchPlaceholder="Search active members…"
        getSearchText={(r) =>
          `${r.member.name} ${r.monthStatus} ${r.installment?.paymentMode || ''}`
        }
        headerActions={
          <Button
            variant="secondary"
            size="sm"
            disabled={rows.length === 0}
            leftIcon={<Download className="h-4 w-4" />}
            onClick={handleExportCsv}
          >
            {t('common:actions.exportCsv')}
          </Button>
        }
        emptyTitle={t('common:table.noRecords')}
        emptyDescription={t('dashboard:organizer.collections.subtitle')}
        caption={t('dashboard:organizer.collections.heading')}
      />

      <Modal
        isOpen={Boolean(editingRow)}
        onClose={isSaving ? () => {} : () => setEditingRow(null)}
        title={
          editingRow
            ? `Record Month ${selectedMonth} · ${editingRow.member.name}`
            : 'Record installment'
        }
        size="md"
      >
        <form onSubmit={(e) => void handleSaveInstallment(e)} className="space-y-4">
          <FormField id="inst-status" label="Payment status" required>
            <select
              id="inst-status"
              value={status}
              onChange={(e) => handleStatusChange(e.target.value as InstallmentStatus)}
              className={SELECT_CLASS}
            >
              <option value="paid">Paid</option>
              <option value="partial">Partial</option>
              <option value="overdue">Overdue</option>
              <option value="pending">Pending</option>
            </select>
          </FormField>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="inst-due" label="Amount due (₹)" required>
              <input
                id="inst-due"
                type="number"
                min={0}
                step={1}
                required
                value={amountDue}
                onChange={(e) => setAmountDue(e.target.value)}
                className={`${INPUT_CLASS} font-mono tabular-nums`}
              />
            </FormField>

            <FormField id="inst-paid" label="Amount paid (₹)" required>
              <input
                id="inst-paid"
                type="number"
                min={0}
                step={1}
                required
                value={amountPaid}
                onChange={(e) => setAmountPaid(e.target.value)}
                className={`${INPUT_CLASS} font-mono tabular-nums`}
              />
            </FormField>
          </div>

          <FormField id="inst-mode" label="Payment mode">
            <select
              id="inst-mode"
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value)}
              className={SELECT_CLASS}
            >
              <option value="UPI">UPI</option>
              <option value="Bank Transfer (NEFT/IMPS)">Bank Transfer (NEFT/IMPS)</option>
              <option value="Cash">Cash</option>
              <option value="Cheque">Cheque</option>
              <option value="">Not specified</option>
            </select>
          </FormField>

          <FormField id="inst-note" label="Note / Reference ID">
            <textarea
              id="inst-note"
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={TEXTAREA_CLASS}
              placeholder="UTR reference, receipt number, or partial payment note"
            />
          </FormField>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setEditingRow(null)}
              disabled={isSaving}
            >
              {t('common:actions.cancel')}
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={isSaving}>
              {t('common:actions.save')}
            </Button>
          </div>
        </form>
      </Modal>
      </div>
    </KycGate>
  );
}
