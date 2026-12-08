import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Download, Plus, Wallet } from 'lucide-react';
import { Button, getButtonClassName } from '../../components/Button';
import { Card } from '../../components/Card';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { FormField, INPUT_CLASS, SELECT_CLASS } from '../../components/FormField';
import { KycGate } from '../../components/KycGate';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/Toast';
import { useKycGuard } from '../../hooks/useKycGuard';
import { useOrganizerGroups } from '../../hooks/useOrganizerGroups';
import { downloadCsv } from '../../lib/csv';
import {
  computeCurrentMonth,
  recordPayout,
  subscribeGroupAuctions,
  subscribeGroupMembers,
  subscribeGroupPayouts,
} from '../../lib/dashboardApi';
import { formatDate, formatIndianCurrency, useFormatSettings } from '../../lib/format';
import type { Auction, Membership, Payout, PayoutStatus } from '../../types/dashboard';

export function OrganizerPayoutsPage() {
  const { t } = useTranslation(['dashboard', 'common', 'errors']);
  useFormatSettings();
  const { requireKyc } = useKycGuard();
  const { showToast } = useToast();
  const { groups, loading: groupsLoading, error: groupsError } = useOrganizerGroups();

  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [members, setMembers] = useState<Membership[]>([]);
  const [auctions, setAuctions] = useState<Auction[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [month, setMonth] = useState(1);
  const [userId, setUserId] = useState('');
  const [amount, setAmount] = useState('');
  const [status, setStatus] = useState<PayoutStatus>('paid');
  const [paidDate, setPaidDate] = useState(new Date().toISOString().slice(0, 10));
  const [isSaving, setIsSaving] = useState(false);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? groups[0] ?? null,
    [groups, selectedGroupId]
  );

  useEffect(() => {
    if (selectedGroup && selectedGroup.id !== selectedGroupId) {
      setSelectedGroupId(selectedGroup.id);
      setMonth(computeCurrentMonth(selectedGroup));
      setUserId('');
      setAmount('');
    }
  }, [selectedGroup, selectedGroupId]);

  useEffect(() => {
    if (!selectedGroup) return;
    setDataLoading(true);
    setDataError(null);

    const unsubMembers = subscribeGroupMembers(
      selectedGroup.id,
      setMembers,
      (err) => setDataError(err.message)
    );
    const unsubAuctions = subscribeGroupAuctions(
      selectedGroup.id,
      setAuctions,
      () => {}
    );
    const unsubPayouts = subscribeGroupPayouts(
      selectedGroup.id,
      (list) => {
        setPayouts(list);
        setDataLoading(false);
      },
      (err) => {
        setDataError(err.message);
        setDataLoading(false);
      }
    );

    return () => {
      unsubMembers();
      unsubAuctions();
      unsubPayouts();
    };
  }, [selectedGroup]);

  // Auto-fill winner & net payout when an auction exists for the selected month
  useEffect(() => {
    const auction = auctions.find((a) => a.month === month);
    if (auction) {
      setUserId(auction.winnerId);
      setAmount(String(auction.netPayout));
    }
  }, [month, auctions]);

  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'active'),
    [members]
  );

  const memberNameById = useMemo(
    () => new Map(members.map((m) => [m.userId, m.name])),
    [members]
  );

  const handleSavePayout = async (event: FormEvent) => {
    event.preventDefault();
    if (!requireKyc('record prize payouts')) return;
    if (!selectedGroup) return;
    if (!userId) {
      showToast({
        variant: 'error',
        title: 'Recipient required',
        description: 'Select the prized subscriber receiving this payout.',
      });
      return;
    }

    setIsSaving(true);
    try {
      await recordPayout(selectedGroup.id, {
        userId,
        month,
        amount: Math.max(0, Number(amount) || 0),
        status,
        paidDate: status === 'paid' ? paidDate : undefined,
      });
      showToast({
        variant: 'success',
        title: 'Payout saved',
        description: `Recorded Month ${month} payout (${status}).`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Unable to save payout',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportCsv = () => {
    if (!selectedGroup) return;
    downloadCsv(
      `${selectedGroup.name.toLowerCase().replace(/\s+/g, '-')}-payouts.csv`,
      ['Group', 'Month', 'Recipient', 'Amount (INR)', 'Status', 'Paid Date'],
      payouts.map((p) => [
        selectedGroup.name,
        p.month,
        memberNameById.get(p.userId) || p.userId,
        p.amount,
        p.status,
        p.paidAt ? formatDate(p.paidAt) : '',
      ])
    );
  };

  if (!groupsLoading && groups.length === 0) {
    return (
      <Card padding="lg">
        <EmptyState
          icon={<Wallet className="h-5 w-5" />}
          title="No groups available for payouts"
          description="Create a chit group and record auctions to track prize disbursements."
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

  const columns: DataTableColumn<Payout>[] = [
    {
      key: 'month',
      header: 'Month',
      sortValue: (p) => p.month,
      render: (p) => <span className="font-mono tabular-nums font-medium">Month {p.month}</span>,
    },
    {
      key: 'recipient',
      header: 'Prized Subscriber',
      sortValue: (p) => memberNameById.get(p.userId) || p.userId,
      render: (p) => (
        <span className="font-medium text-slate-950">
          {memberNameById.get(p.userId) || p.userId}
        </span>
      ),
    },
    {
      key: 'amount',
      header: 'Payout Amount',
      align: 'right',
      sortValue: (p) => p.amount,
      render: (p) => (
        <span className="font-mono tabular-nums font-semibold text-accent-700">
          {formatIndianCurrency(p.amount)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (p) => p.status,
      render: (p) => <StatusBadge status={p.status} />,
    },
    {
      key: 'paidAt',
      header: 'Paid Date',
      sortValue: (p) => p.paidAt ?? '',
      render: (p) => (
        <span className="font-mono tabular-nums text-slate-600">
          {formatDate(p.paidAt)}
        </span>
      ),
    },
  ];

  return (
    <KycGate actionLabel="record prize payouts">
      <div className="space-y-6">
        {(groupsError || dataError) && (
          <ErrorState
            compact
            title="Unable to load payouts"
            message={groupsError || dataError || ''}
          />
        )}

      <Card padding="lg">
        <h2 className="font-display text-base font-semibold text-slate-950">
          {t('dashboard:organizer.payouts.heading')}
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          {t('dashboard:organizer.payouts.subtitle')}
        </p>

        <form onSubmit={(e) => void handleSavePayout(e)} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6 items-end">
          <FormField id="pay-group" label="Chit group" className="lg:col-span-2">
            <select
              id="pay-group"
              value={selectedGroup?.id ?? ''}
              onChange={(e) => {
                const id = e.target.value;
                setSelectedGroupId(id);
                const g = groups.find((item) => item.id === id);
                if (g) setMonth(computeCurrentMonth(g));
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

          <FormField id="pay-month" label="Month">
            <select
              id="pay-month"
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className={`${SELECT_CLASS} font-mono tabular-nums`}
            >
              {Array.from(
                { length: selectedGroup?.durationMonths || 1 },
                (_, i) => i + 1
              ).map((m) => (
                <option key={m} value={m}>
                  Month {m}
                </option>
              ))}
            </select>
          </FormField>

          <FormField id="pay-user" label="Winner" className="lg:col-span-2">
            <select
              id="pay-user"
              required
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              className={SELECT_CLASS}
            >
              <option value="">Select member…</option>
              {activeMembers.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                </option>
              ))}
            </select>
          </FormField>

          <FormField id="pay-amount" label="Amount (₹)">
            <input
              id="pay-amount"
              type="number"
              min={0}
              step={1}
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
              placeholder="170000"
            />
          </FormField>

          <FormField id="pay-status" label="Status" className="lg:col-span-2">
            <select
              id="pay-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as PayoutStatus)}
              className={SELECT_CLASS}
            >
              <option value="pending">Pending</option>
              <option value="processing">Processing</option>
              <option value="paid">Paid</option>
            </select>
          </FormField>

          <FormField id="pay-date" label="Paid date" className="lg:col-span-2">
            <input
              id="pay-date"
              type="date"
              disabled={status !== 'paid'}
              value={paidDate}
              onChange={(e) => setPaidDate(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </FormField>

          <div className="lg:col-span-2 flex justify-end">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              fullWidth
              isLoading={isSaving}
              disabled={activeMembers.length === 0}
              leftIcon={<Wallet className="h-4 w-4" />}
            >
              {t('dashboard:organizer.payouts.recordPayout')}
            </Button>
          </div>
        </form>
      </Card>

      <DataTable
        columns={columns}
        data={payouts}
        rowKey={(p) => p.id}
        isLoading={groupsLoading || dataLoading}
        searchable
        searchPlaceholder={t('common:table.searchPlaceholder')}
        getSearchText={(p) =>
          `${memberNameById.get(p.userId) || p.userId} month ${p.month} ${p.status}`
        }
        headerActions={
          <Button
            variant="secondary"
            size="sm"
            disabled={payouts.length === 0}
            leftIcon={<Download className="h-4 w-4" />}
            onClick={handleExportCsv}
          >
            {t('common:actions.exportCsv')}
          </Button>
        }
        emptyTitle={t('dashboard:member.payouts.emptyTitle')}
        emptyDescription={t('dashboard:organizer.payouts.subtitle')}
        caption={t('dashboard:organizer.payouts.heading')}
      />
      </div>
    </KycGate>
  );
}
