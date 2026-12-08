import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Calculator, Gavel, Plus } from 'lucide-react';
import { Button, getButtonClassName } from '../../components/Button';
import { Card } from '../../components/Card';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { FormField, INPUT_CLASS, SELECT_CLASS } from '../../components/FormField';
import { KycGate } from '../../components/KycGate';
import { useToast } from '../../components/Toast';
import { useKycGuard } from '../../hooks/useKycGuard';
import { useOrganizerGroups } from '../../hooks/useOrganizerGroups';
import {
  calculateAuctionNumbers,
  computeCurrentMonth,
  recordAuction,
  subscribeGroupAuctions,
  subscribeGroupMembers,
} from '../../lib/dashboardApi';
import { formatDate, formatIndianCurrency, useFormatSettings } from '../../lib/format';
import type { Auction, Membership } from '../../types/dashboard';

export function OrganizerAuctionsPage() {
  const { t } = useTranslation(['dashboard', 'common', 'errors']);
  useFormatSettings();
  const { requireKyc } = useKycGuard();
  const { showToast } = useToast();
  const { groups, loading: groupsLoading, error: groupsError } = useOrganizerGroups();

  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [members, setMembers] = useState<Membership[]>([]);
  const [auctions, setAuctions] = useState<Auction[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [month, setMonth] = useState(1);
  const [winnerId, setWinnerId] = useState('');
  const [bidAmount, setBidAmount] = useState('');
  const [discount, setDiscount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [isSaving, setIsSaving] = useState(false);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? groups[0] ?? null,
    [groups, selectedGroupId]
  );

  useEffect(() => {
    if (selectedGroup && selectedGroup.id !== selectedGroupId) {
      setSelectedGroupId(selectedGroup.id);
      setMonth(computeCurrentMonth(selectedGroup));
      setWinnerId('');
      setBidAmount('');
      setDiscount('');
    }
  }, [selectedGroup, selectedGroupId]);

  useEffect(() => {
    if (!selectedGroup) return;
    setDataLoading(true);
    setDataError(null);

    const unsubMembers = subscribeGroupMembers(
      selectedGroup.id,
      (list) => setMembers(list),
      (err) => setDataError(err.message)
    );
    const unsubAuctions = subscribeGroupAuctions(
      selectedGroup.id,
      (list) => {
        setAuctions(list);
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
    };
  }, [selectedGroup]);

  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'active'),
    [members]
  );

  const numericDiscount = Number(discount) || 0;
  const calc = useMemo(() => {
    if (!selectedGroup) return null;
    return calculateAuctionNumbers(
      selectedGroup.chitValue,
      selectedGroup.totalMembers,
      selectedGroup.commissionPercent,
      numericDiscount
    );
  }, [selectedGroup, numericDiscount]);

  const handleDiscountChange = (val: string) => {
    setDiscount(val);
    if (selectedGroup) {
      const disc = Math.max(0, Number(val) || 0);
      setBidAmount(String(Math.max(0, selectedGroup.chitValue - disc)));
    }
  };

  const handleBidAmountChange = (val: string) => {
    setBidAmount(val);
    if (selectedGroup) {
      const bid = Math.max(0, Number(val) || 0);
      setDiscount(String(Math.max(0, selectedGroup.chitValue - bid)));
    }
  };

  const handleRecordAuction = async (event: FormEvent) => {
    event.preventDefault();
    if (!requireKyc('record monthly auctions')) return;
    if (!selectedGroup || !calc) return;
    if (!winnerId) {
      showToast({
        variant: 'error',
        title: 'Winner required',
        description: 'Select an active group member as the auction winner.',
      });
      return;
    }

    const winner = activeMembers.find((m) => m.userId === winnerId);
    if (!winner) return;

    setIsSaving(true);
    try {
      await recordAuction(selectedGroup.id, {
        month,
        winnerId: winner.userId,
        winnerName: winner.name,
        bidAmount: Math.max(0, Number(bidAmount) || calc.netPayout),
        discount: Math.max(0, numericDiscount),
        dividendPerMember: calc.dividendPerMember,
        netPayout: calc.netPayout,
        date,
      });
      showToast({
        variant: 'success',
        title: `Month ${month} auction recorded`,
        description: `Winner: ${winner.name} · Net payout ${formatIndianCurrency(calc.netPayout)}`,
      });
      setWinnerId('');
      setBidAmount('');
      setDiscount('');
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Unable to record auction',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (!groupsLoading && groups.length === 0) {
    return (
      <Card padding="lg">
        <EmptyState
          icon={<Gavel className="h-5 w-5" />}
          title="No groups available for auctions"
          description="Create a chit group and approve members to record monthly reverse auctions."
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

  const columns: DataTableColumn<Auction>[] = [
    {
      key: 'month',
      header: 'Month',
      sortValue: (a) => a.month,
      render: (a) => <span className="font-mono tabular-nums font-medium">Month {a.month}</span>,
    },
    {
      key: 'date',
      header: 'Auction Date',
      sortValue: (a) => a.date,
      render: (a) => <span className="font-mono tabular-nums text-slate-600">{formatDate(a.date)}</span>,
    },
    {
      key: 'winner',
      header: 'Winner',
      sortValue: (a) => a.winnerName,
      render: (a) => <span className="font-medium text-slate-950">{a.winnerName}</span>,
    },
    {
      key: 'bidAmount',
      header: 'Bid Amount',
      align: 'right',
      sortValue: (a) => a.bidAmount,
      render: (a) => <span className="font-mono tabular-nums">{formatIndianCurrency(a.bidAmount)}</span>,
    },
    {
      key: 'discount',
      header: 'Discount',
      align: 'right',
      sortValue: (a) => a.discount,
      render: (a) => <span className="font-mono tabular-nums">{formatIndianCurrency(a.discount)}</span>,
    },
    {
      key: 'dividend',
      header: 'Dividend / Member',
      align: 'right',
      sortValue: (a) => a.dividendPerMember,
      render: (a) => (
        <span className="font-mono tabular-nums font-medium text-accent-700">
          {formatIndianCurrency(a.dividendPerMember)}
        </span>
      ),
    },
    {
      key: 'netPayout',
      header: 'Net Payout',
      align: 'right',
      sortValue: (a) => a.netPayout,
      render: (a) => (
        <span className="font-mono tabular-nums font-semibold text-slate-950">
          {formatIndianCurrency(a.netPayout)}
        </span>
      ),
    },
  ];

  return (
    <KycGate actionLabel="run groups and record monthly auctions">
      <div className="space-y-6">
        {(groupsError || dataError) && (
          <ErrorState
            compact
            title="Unable to load auctions"
            message={groupsError || dataError || ''}
          />
        )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Record Auction Form */}
        <Card padding="lg" className="lg:col-span-7">
          <h2 className="font-display text-base font-semibold text-slate-950">
            {t('dashboard:organizer.auctions.heading')}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {t('dashboard:organizer.auctions.subtitle')}
          </p>

          <form onSubmit={(e) => void handleRecordAuction(e)} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField id="auc-group" label="Chit group" required>
                <select
                  id="auc-group"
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

              <FormField id="auc-month" label="Auction month" required>
                <select
                  id="auc-month"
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
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                id="auc-winner"
                label="Winning member"
                required
                hint={
                  activeMembers.length === 0
                    ? 'Approve at least one active member first.'
                    : undefined
                }
              >
                <select
                  id="auc-winner"
                  required
                  value={winnerId}
                  onChange={(e) => setWinnerId(e.target.value)}
                  className={SELECT_CLASS}
                >
                  <option value="">Select winner…</option>
                  {activeMembers.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField id="auc-date" label="Auction date" required>
                <input
                  id="auc-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </FormField>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                id="auc-discount"
                label="Winning discount foregone (₹)"
                hint="Total discount bid by the prized subscriber."
                required
              >
                <input
                  id="auc-discount"
                  type="number"
                  min={0}
                  max={selectedGroup?.chitValue}
                  step={1}
                  required
                  value={discount}
                  onChange={(e) => handleDiscountChange(e.target.value)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                  placeholder="30000"
                />
              </FormField>

              <FormField
                id="auc-bid"
                label="Winning bid / prize amount (₹)"
                hint="Chit Value − Discount"
                required
              >
                <input
                  id="auc-bid"
                  type="number"
                  min={0}
                  max={selectedGroup?.chitValue}
                  step={1}
                  required
                  value={bidAmount}
                  onChange={(e) => handleBidAmountChange(e.target.value)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                  placeholder="170000"
                />
              </FormField>
            </div>

            <div className="pt-2 flex justify-end">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={isSaving}
                disabled={activeMembers.length === 0}
                leftIcon={<Gavel className="h-4 w-4" />}
              >
                {t('dashboard:organizer.auctions.recordAuction')}
              </Button>
            </div>
          </form>
        </Card>

        {/* Transparent Formula & Live Breakdown */}
        <Card padding="lg" className="lg:col-span-5 bg-surface-subtle">
          <div className="flex items-center gap-2 text-brand-800">
            <Calculator className="h-4 w-4" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-slate-950">
              Auction formula &amp; calculation
            </h2>
          </div>

          {selectedGroup && calc ? (
            <div className="mt-4 space-y-4 text-sm">
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 text-xs text-slate-600 leading-relaxed">
                <p>
                  <strong className="text-slate-900">1. Foreman Commission</strong> = Chit Value × Commission %
                </p>
                <p>
                  <strong className="text-slate-900">2. Dividend Pool</strong> = max(0, Discount − Commission)
                </p>
                <p>
                  <strong className="text-slate-900">3. Dividend / Member</strong> = Dividend Pool ÷ Total Members
                </p>
                <p>
                  <strong className="text-slate-900">4. Winner Net Payout</strong> = Chit Value − Discount
                </p>
              </div>

              <dl className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Chit Value</dt>
                  <dd className="font-mono tabular-nums font-medium text-slate-900">
                    {formatIndianCurrency(selectedGroup.chitValue)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">
                    Foreman Commission ({selectedGroup.commissionPercent}%)
                  </dt>
                  <dd className="font-mono tabular-nums font-medium text-slate-900">
                    {formatIndianCurrency(calc.commissionAmount)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Distributable Dividend Pool</dt>
                  <dd className="font-mono tabular-nums font-medium text-slate-900">
                    {formatIndianCurrency(calc.distributablePool)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2.5">
                  <dt className="font-medium text-slate-800">
                    Dividend / Member (÷ {selectedGroup.totalMembers})
                  </dt>
                  <dd className="font-mono tabular-nums font-semibold text-accent-700">
                    {formatIndianCurrency(calc.dividendPerMember)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="font-medium text-slate-800">Winner Net Payout</dt>
                  <dd className="font-mono tabular-nums text-base font-bold text-brand-900">
                    {formatIndianCurrency(calc.netPayout)}
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-500">Select a group to preview calculations.</p>
          )}
        </Card>
      </div>

      <DataTable
        columns={columns}
        data={auctions}
        rowKey={(a) => a.id}
        isLoading={groupsLoading || dataLoading}
        searchable
        searchPlaceholder="Search auctions by winner or month…"
        getSearchText={(a) => `month ${a.month} ${a.winnerName} ${a.date}`}
        emptyTitle="No auctions recorded yet"
        emptyDescription="Record your first monthly auction above to calculate dividends and net payouts."
        caption="Recorded group auctions"
      />
      </div>
    </KycGate>
  );
}
