import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Check, Download, Trash2, X } from 'lucide-react';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { StatusBadge } from '../../components/StatusBadge';
import { Tabs } from '../../components/Tabs';
import { useToast } from '../../components/Toast';
import { useAuth } from '../../hooks/useAuth';
import { downloadCsv } from '../../lib/csv';
import {
  computeCurrentMonth,
  fetchGroupById,
  removeMembership,
  subscribeGroupAuctions,
  subscribeGroupInstallments,
  subscribeGroupMembers,
  subscribeGroupPayouts,
  updateMembershipStatus,
} from '../../lib/dashboardApi';
import { formatDate, formatIndianCurrency, formatNumber, useFormatSettings } from '../../lib/format';
import type {
  Auction,
  Group,
  Installment,
  Membership,
  Payout,
} from '../../types/dashboard';
import { GroupDrawsOrganizerTab } from './OrganizerDrawConsolePage';

type GroupTab = 'members' | 'draws' | 'installments' | 'auctions' | 'payouts';

export function OrganizerGroupDetailPage() {
  const { t } = useTranslation(['dashboard', 'common', 'errors']);
  useFormatSettings();
  const { groupId } = useParams<{ groupId: string }>();
  const { role } = useAuth();
  const { showToast } = useToast();

  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<Membership[]>([]);
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [auctions, setAuctions] = useState<Auction[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<GroupTab>('members');
  const [removingMember, setRemovingMember] = useState<Membership | null>(null);
  const [isMutating, setIsMutating] = useState(false);

  useEffect(() => {
    if (!groupId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    void fetchGroupById(groupId)
      .then((grp) => {
        if (!cancelled) {
          setGroup(grp);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load group.');
          setLoading(false);
        }
      });

    const unsubMembers = subscribeGroupMembers(groupId, setMembers, (err) =>
      setError(err.message)
    );
    const unsubInst = subscribeGroupInstallments(groupId, setInstallments, (err) =>
      setError(err.message)
    );
    const unsubAuc = subscribeGroupAuctions(groupId, setAuctions, (err) =>
      setError(err.message)
    );
    const unsubPay = subscribeGroupPayouts(groupId, setPayouts, (err) =>
      setError(err.message)
    );

    return () => {
      cancelled = true;
      unsubMembers();
      unsubInst();
      unsubAuc();
      unsubPay();
    };
  }, [groupId]);

  const memberNameById = useMemo(
    () => new Map(members.map((m) => [m.userId, m.name])),
    [members]
  );

  const handleStatusUpdate = async (
    member: Membership,
    nextStatus: 'active' | 'rejected'
  ) => {
    if (!group) return;
    setIsMutating(true);
    try {
      await updateMembershipStatus(group.id, member.userId, nextStatus);
      showToast({
        variant: 'success',
        title: nextStatus === 'active' ? 'Member approved' : 'Member rejected',
        description: `${member.name} is now ${nextStatus}.`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsMutating(false);
    }
  };

  const handleRemoveMember = async () => {
    if (!group || !removingMember) return;
    setIsMutating(true);
    try {
      await removeMembership(group.id, removingMember.userId);
      showToast({
        variant: 'success',
        title: 'Member removed',
        description: `${removingMember.name} was removed from ${group.name}.`,
      });
      setRemovingMember(null);
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Remove failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsMutating(false);
    }
  };

  const slug = group ? group.name.toLowerCase().replace(/\s+/g, '-') : 'group';

  const exportMembersCsv = () => {
    downloadCsv(
      `${slug}-members.csv`,
      ['Member Name', 'User ID', 'Status', 'Joined Date'],
      members.map((m) => [m.name, m.userId, m.status, formatDate(m.joinedAt)])
    );
  };

  const exportInstallmentsCsv = () => {
    downloadCsv(
      `${slug}-installments.csv`,
      ['Month', 'Member', 'Amount Due (INR)', 'Amount Paid (INR)', 'Status', 'Mode', 'Paid Date', 'Note'],
      installments.map((i) => [
        i.month,
        memberNameById.get(i.userId) || i.userId,
        i.amountDue,
        i.amountPaid,
        i.status,
        i.paymentMode,
        formatDate(i.paidAt),
        i.note,
      ])
    );
  };

  const exportPayoutsCsv = () => {
    downloadCsv(
      `${slug}-payouts.csv`,
      ['Month', 'Recipient', 'Amount (INR)', 'Status', 'Paid Date'],
      payouts.map((p) => [
        p.month,
        memberNameById.get(p.userId) || p.userId,
        p.amount,
        p.status,
        formatDate(p.paidAt),
      ])
    );
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton variant="text" className="h-5 w-32" />
        <Skeleton variant="block" className="h-40" />
        <Skeleton variant="block" className="h-64" />
      </div>
    );
  }

  if (error) {
    return <ErrorState title="Unable to load group" message={error} />;
  }

  if (!group) {
    return (
      <Card padding="lg" className="text-center">
        <h2 className="font-display text-lg font-semibold text-text">
          Group not found
        </h2>
        <div className="mt-4">
          <Link
            to="/organizer/groups"
            className="text-sm font-medium text-primary hover:text-primary"
          >
            Back to My Groups
          </Link>
        </div>
      </Card>
    );
  }

  const activeCount = members.filter((m) => m.status === 'active').length;

  const memberColumns: DataTableColumn<Membership>[] = [
    {
      key: 'name',
      header: 'Member',
      sortValue: (m) => m.name,
      render: (m) => <span className="font-medium text-text">{m.name}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (m) => m.status,
      render: (m) => <StatusBadge status={m.status} />,
    },
    {
      key: 'joinedAt',
      header: 'Joined / Requested',
      sortValue: (m) => m.joinedAt,
      render: (m) => (
        <span className="font-mono tabular-nums text-text-muted">
          {formatDate(m.joinedAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (m) => (
        <div className="inline-flex items-center gap-1.5">
          {m.status === 'pending' && (
            <>
              <Button
                variant="primary"
                size="sm"
                disabled={isMutating}
                leftIcon={<Check className="h-3.5 w-3.5" />}
                onClick={() => void handleStatusUpdate(m, 'active')}
              >
                {t('common:actions.approve')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={isMutating}
                leftIcon={<X className="h-3.5 w-3.5 text-danger-text" />}
                onClick={() => void handleStatusUpdate(m, 'rejected')}
              >
                {t('common:actions.reject')}
              </Button>
            </>
          )}
          <Button
            variant="ghost"
            size="sm"
            disabled={isMutating}
            aria-label={`Remove ${m.name}`}
            onClick={() => setRemovingMember(m)}
          >
            <Trash2 className="h-3.5 w-3.5 text-text-muted hover:text-danger-text" aria-hidden="true" />
          </Button>
        </div>
      ),
    },
  ];

  const installmentColumns: DataTableColumn<Installment>[] = [
    {
      key: 'month',
      header: 'Month',
      sortValue: (i) => i.month,
      render: (i) => <span className="font-mono tabular-nums font-medium">Month {i.month}</span>,
    },
    {
      key: 'member',
      header: 'Member',
      sortValue: (i) => memberNameById.get(i.userId) || i.userId,
      render: (i) => (
        <span className="font-medium text-text">
          {memberNameById.get(i.userId) || i.userId}
        </span>
      ),
    },
    {
      key: 'due',
      header: 'Due',
      align: 'right',
      render: (i) => <span className="font-mono tabular-nums">{formatIndianCurrency(i.amountDue)}</span>,
    },
    {
      key: 'paid',
      header: 'Paid',
      align: 'right',
      render: (i) => (
        <span className="font-mono tabular-nums font-semibold">
          {formatIndianCurrency(i.amountPaid)}
        </span>
      ),
    },
    {
      key: 'mode',
      header: 'Mode',
      render: (i) => <span className="text-text-muted">{i.paymentMode || '—'}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (i) => <StatusBadge status={i.status} />,
    },
  ];

  const auctionColumns: DataTableColumn<Auction>[] = [
    {
      key: 'month',
      header: 'Month',
      sortValue: (a) => a.month,
      render: (a) => <span className="font-mono tabular-nums font-medium">Month {a.month}</span>,
    },
    {
      key: 'date',
      header: 'Date',
      render: (a) => <span className="font-mono tabular-nums text-text-muted">{formatDate(a.date)}</span>,
    },
    {
      key: 'winner',
      header: 'Winner',
      render: (a) => <span className="font-medium text-text">{a.winnerName}</span>,
    },
    {
      key: 'discount',
      header: 'Discount',
      align: 'right',
      render: (a) => <span className="font-mono tabular-nums">{formatIndianCurrency(a.discount)}</span>,
    },
    {
      key: 'dividend',
      header: 'Dividend',
      align: 'right',
      render: (a) => (
        <span className="font-mono tabular-nums text-success-text font-medium">
          {formatIndianCurrency(a.dividendPerMember)}
        </span>
      ),
    },
    {
      key: 'netPayout',
      header: 'Net Payout',
      align: 'right',
      render: (a) => (
        <span className="font-mono tabular-nums font-semibold">
          {formatIndianCurrency(a.netPayout)}
        </span>
      ),
    },
  ];

  const payoutColumns: DataTableColumn<Payout>[] = [
    {
      key: 'month',
      header: 'Month',
      sortValue: (p) => p.month,
      render: (p) => <span className="font-mono tabular-nums font-medium">Month {p.month}</span>,
    },
    {
      key: 'recipient',
      header: 'Recipient',
      render: (p) => (
        <span className="font-medium text-text">
          {memberNameById.get(p.userId) || p.userId}
        </span>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (p) => (
        <span className="font-mono tabular-nums font-semibold text-success-text">
          {formatIndianCurrency(p.amount)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (p) => <StatusBadge status={p.status} />,
    },
    {
      key: 'paidAt',
      header: 'Paid Date',
      render: (p) => <span className="font-mono tabular-nums text-text-muted">{formatDate(p.paidAt)}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <Link
        to="/organizer/groups"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-text-muted hover:text-primary"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        <span>{t('dashboard:nav.myGroups')}</span>
      </Link>

      <Card padding="lg">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-2xl font-bold tracking-tight text-text">
                {group.name}
              </h2>
              <StatusBadge status={group.status} />
            </div>
            <p className="mt-1 text-sm text-text-muted">
              {formatDate(group.startDate)} · {formatNumber(computeCurrentMonth(group))} /{' '}
              {formatNumber(group.durationMonths)}
            </p>
          </div>
          <div className="text-start sm:text-end">
            <p className="text-xs font-medium text-text-muted uppercase tracking-wide">
              {t('dashboard:member.myGroups.chitValue')}
            </p>
            <p className="font-mono tabular-nums text-2xl font-bold text-primary">
              {formatIndianCurrency(group.chitValue)}
            </p>
          </div>
        </div>

        <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-border pt-5 sm:grid-cols-4">
          <div>
            <dt className="text-xs text-text-muted">
              {t('dashboard:organizer.overview.activeMembers')}
            </dt>
            <dd className="mt-1 font-mono tabular-nums text-base font-semibold text-text">
              {formatNumber(activeCount)} / {formatNumber(group.totalMembers)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-text-muted">
              {t('dashboard:member.myGroups.monthlySubscription')}
            </dt>
            <dd className="mt-1 font-mono tabular-nums text-base font-semibold text-text">
              {formatIndianCurrency(group.monthlySubscription)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-text-muted">
              {t('dashboard:organizer.groups.commissionPercent')}
            </dt>
            <dd className="mt-1 font-mono tabular-nums text-base font-semibold text-text">
              {t('common:units.percent', { value: formatNumber(group.commissionPercent) })}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-text-muted">{t('dashboard:nav.auctions')}</dt>
            <dd className="mt-1 font-mono tabular-nums text-base font-semibold text-text">
              {formatNumber(auctions.length)}
            </dd>
          </div>
        </dl>
      </Card>

      <Tabs
        activeId={activeTab}
        onChange={setActiveTab}
        ariaLabel={t('dashboard:nav.manageGroup')}
        items={[
          { id: 'members', label: t('dashboard:organizer.groups.totalMembers'), count: members.length },
          { id: 'draws', label: t('dashboard:nav.draws') },
          { id: 'installments', label: t('dashboard:nav.collections'), count: installments.length },
          { id: 'auctions', label: t('dashboard:nav.auctions'), count: auctions.length },
          { id: 'payouts', label: t('dashboard:nav.payouts'), count: payouts.length },
        ]}
      />

      {activeTab === 'members' && (
        <DataTable
          columns={memberColumns}
          data={members}
          rowKey={(m) => m.userId}
          searchable
          searchPlaceholder="Search members…"
          getSearchText={(m) => `${m.name} ${m.status}`}
          headerActions={
            <Button
              variant="secondary"
              size="sm"
              disabled={members.length === 0}
              leftIcon={<Download className="h-4 w-4" />}
              onClick={exportMembersCsv}
            >
              Export CSV
            </Button>
          }
          emptyTitle="No members in this group yet"
          emptyDescription="When subscribers request to join this group, they will appear here."
          caption="Group members"
        />
      )}

      {activeTab === 'draws' && (
        <GroupDrawsOrganizerTab
          group={group}
          members={members}
          isAdmin={role === 'admin'}
          onGroupConfigSaved={(next) =>
            setGroup((prev) => (prev ? { ...prev, drawConfig: next } : prev))
          }
          onOpenManualFlow={() => setActiveTab('auctions')}
        />
      )}

      {activeTab === 'installments' && (
        <DataTable
          columns={installmentColumns}
          data={installments}
          rowKey={(i) => i.id}
          searchable
          searchPlaceholder="Search installments…"
          getSearchText={(i) =>
            `${memberNameById.get(i.userId) || i.userId} month ${i.month} ${i.status} ${i.paymentMode}`
          }
          headerActions={
            <div className="flex items-center gap-2">
              <Link
                to="/organizer/collections"
                className="text-xs font-medium text-primary hover:text-primary px-2"
              >
                Record collections
              </Link>
              <Button
                variant="secondary"
                size="sm"
                disabled={installments.length === 0}
                leftIcon={<Download className="h-4 w-4" />}
                onClick={exportInstallmentsCsv}
              >
                Export CSV
              </Button>
            </div>
          }
          emptyTitle="No installments recorded yet"
          emptyDescription="Use the Collections page to mark monthly member payments."
          caption="Group installments"
        />
      )}

      {activeTab === 'auctions' && (
        <DataTable
          columns={auctionColumns}
          data={auctions}
          rowKey={(a) => a.id}
          headerActions={
            <Link
              to="/organizer/auctions"
              className="text-xs font-medium text-primary hover:text-primary"
            >
              Record auction
            </Link>
          }
          emptyTitle="No auctions recorded yet"
          emptyDescription="Use the Auctions page to log monthly auction winners and dividends."
          caption="Group auctions"
        />
      )}

      {activeTab === 'payouts' && (
        <DataTable
          columns={payoutColumns}
          data={payouts}
          rowKey={(p) => p.id}
          headerActions={
            <div className="flex items-center gap-2">
              <Link
                to="/organizer/payouts"
                className="text-xs font-medium text-primary hover:text-primary px-2"
              >
                Record payout
              </Link>
              <Button
                variant="secondary"
                size="sm"
                disabled={payouts.length === 0}
                leftIcon={<Download className="h-4 w-4" />}
                onClick={exportPayoutsCsv}
              >
                Export CSV
              </Button>
            </div>
          }
          emptyTitle="No payouts recorded yet"
          emptyDescription="Use the Payouts page to log prize money disbursements."
          caption="Group payouts"
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(removingMember)}
        onClose={() => setRemovingMember(null)}
        onConfirm={() => void handleRemoveMember()}
        destructive
        isLoading={isMutating}
        title="Remove member from group?"
        description={
          removingMember
            ? `Remove ${removingMember.name} from "${group.name}"? Their membership document will be deleted.`
            : ''
        }
        confirmLabel="Remove member"
      />
    </div>
  );
}
