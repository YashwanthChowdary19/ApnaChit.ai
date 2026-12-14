import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { Card } from '../../components/Card';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { StatusBadge } from '../../components/StatusBadge';
import { Tabs } from '../../components/Tabs';
import { useAuth } from '../../hooks/useAuth';
import {
  computeCurrentMonth,
  computeNextDueDate,
  fetchGroupAuctions,
  fetchGroupById,
  fetchGroupInstallments,
  fetchGroupMembers,
  fetchMemberRecordForGroup,
} from '../../lib/dashboardApi';
import { formatDate, formatIndianCurrency, formatNumber, useFormatSettings } from '../../lib/format';
import type { Auction, Group, Installment, Membership } from '../../types/dashboard';
import { GroupDrawsMemberTab } from './MemberDrawsPage';

type DetailTab = 'schedule' | 'draws' | 'payments' | 'auctions' | 'members';

interface ScheduleRow {
  month: number;
  dueDate: string;
  baseSubscription: number;
  dividend: number | null;
  payableAmount: number;
  paymentStatus: string;
  winnerName: string;
}

export function MemberGroupDetailPage() {
  const { t } = useTranslation(['dashboard', 'common', 'errors']);
  useFormatSettings();
  const { groupId } = useParams<{ groupId: string }>();
  const { user, role, userProfile } = useAuth();

  const [group, setGroup] = useState<Group | null>(null);
  const [myMembership, setMyMembership] = useState<Membership | null>(null);
  const [allMembers, setAllMembers] = useState<Membership[]>([]);
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [auctions, setAuctions] = useState<Auction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('schedule');

  const loadData = useCallback(async () => {
    if (!groupId || !user) return;
    setLoading(true);
    setError(null);
    try {
      const grp = await fetchGroupById(groupId);
      if (!grp) {
        setGroup(null);
        setLoading(false);
        return;
      }

      const canReadAllMembers = role === 'admin' || grp.organizerId === user.uid;
      const ownRec = await fetchMemberRecordForGroup(grp.id, user.uid);
      const canReadAuctions = canReadAllMembers || ownRec?.status === 'active';

      const [ownInsts, grpAuctions, fullMembers] = await Promise.all([
        fetchGroupInstallments(grp.id, user.uid),
        canReadAuctions ? fetchGroupAuctions(grp.id) : Promise.resolve([]),
        canReadAllMembers ? fetchGroupMembers(grp.id) : Promise.resolve([]),
      ]);

      setGroup(grp);
      setMyMembership(ownRec);
      setInstallments(ownInsts);
      setAuctions(grpAuctions);
      setAllMembers(fullMembers);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load group details.'
      );
    } finally {
      setLoading(false);
    }
  }, [groupId, user, role]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const scheduleRows = useMemo<ScheduleRow[]>(() => {
    if (!group) return [];
    const auctionByMonth = new Map(auctions.map((a) => [a.month, a]));
    const instByMonth = new Map(installments.map((i) => [i.month, i]));

    return Array.from({ length: group.durationMonths }, (_, index) => {
      const month = index + 1;
      const auction = auctionByMonth.get(month);
      const inst = instByMonth.get(month);
      const dividend = auction ? auction.dividendPerMember : null;
      const payableAmount =
        inst?.amountDue ??
        Math.max(0, group.monthlySubscription - (dividend ?? 0));

      return {
        month,
        dueDate: computeNextDueDate(group, month),
        baseSubscription: group.monthlySubscription,
        dividend,
        payableAmount,
        paymentStatus: inst ? inst.status : '—',
        winnerName: auction ? auction.winnerName : '—',
      };
    });
  }, [group, auctions, installments]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton variant="text" className="h-6 w-36" />
        <Skeleton variant="block" className="h-40" />
        <Skeleton variant="block" className="h-64" />
      </div>
    );
  }

  if (error) {
    return <ErrorState title="Unable to load group" message={error} onRetry={loadData} />;
  }

  if (!group) {
    return (
      <Card padding="lg" className="text-center">
        <h2 className="font-display text-lg font-semibold text-text">
          Group not found
        </h2>
        <p className="mt-1 text-sm text-text-muted">
          This chit group does not exist or is no longer accessible.
        </p>
        <div className="mt-4">
          <Link
            to="/member/groups"
            className="text-sm font-medium text-primary hover:text-primary"
          >
            Back to My Groups
          </Link>
        </div>
      </Card>
    );
  }

  const currentMonth = computeCurrentMonth(group);
  const canReadAllMembers = role === 'admin' || group.organizerId === user?.uid;

  const scheduleColumns: DataTableColumn<ScheduleRow>[] = [
    {
      key: 'month',
      header: 'Month',
      sortValue: (r) => r.month,
      render: (r) => (
        <span className="font-mono tabular-nums font-medium text-text">
          Month {r.month}
        </span>
      ),
    },
    {
      key: 'dueDate',
      header: 'Scheduled Date',
      render: (r) => <span className="font-mono tabular-nums text-text-muted">{r.dueDate}</span>,
    },
    {
      key: 'base',
      header: 'Subscription',
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums">{formatIndianCurrency(r.baseSubscription)}</span>
      ),
    },
    {
      key: 'dividend',
      header: 'Dividend',
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums text-success-text">
          {r.dividend !== null ? formatIndianCurrency(r.dividend) : '—'}
        </span>
      ),
    },
    {
      key: 'payable',
      header: 'Net Payable',
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums font-semibold text-text">
          {formatIndianCurrency(r.payableAmount)}
        </span>
      ),
    },
    {
      key: 'winner',
      header: 'Auction Winner',
      render: (r) => <span className="text-text">{r.winnerName}</span>,
    },
    {
      key: 'status',
      header: 'My Payment',
      render: (r) =>
        r.paymentStatus === '—' ? (
          <span className="text-text-muted">—</span>
        ) : (
          <StatusBadge status={r.paymentStatus} />
        ),
    },
  ];

  const paymentColumns: DataTableColumn<Installment>[] = [
    {
      key: 'month',
      header: 'Month',
      sortValue: (r) => r.month,
      render: (r) => <span className="font-mono tabular-nums font-medium">Month {r.month}</span>,
    },
    {
      key: 'amountDue',
      header: 'Amount Due',
      align: 'right',
      render: (r) => <span className="font-mono tabular-nums">{formatIndianCurrency(r.amountDue)}</span>,
    },
    {
      key: 'amountPaid',
      header: 'Amount Paid',
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums font-semibold text-text">
          {formatIndianCurrency(r.amountPaid)}
        </span>
      ),
    },
    {
      key: 'paidAt',
      header: 'Date',
      render: (r) => <span className="font-mono tabular-nums text-text-muted">{formatDate(r.paidAt)}</span>,
    },
    {
      key: 'mode',
      header: 'Mode',
      render: (r) => <span className="text-text-muted">{r.paymentMode || '—'}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
  ];

  const auctionColumns: DataTableColumn<Auction>[] = [
    {
      key: 'month',
      header: 'Month',
      sortValue: (r) => r.month,
      render: (r) => <span className="font-mono tabular-nums font-medium">Month {r.month}</span>,
    },
    {
      key: 'date',
      header: 'Auction Date',
      render: (r) => <span className="font-mono tabular-nums text-text-muted">{formatDate(r.date)}</span>,
    },
    {
      key: 'winner',
      header: 'Winner',
      render: (r) => <span className="font-medium text-text">{r.winnerName}</span>,
    },
    {
      key: 'discount',
      header: 'Discount',
      align: 'right',
      render: (r) => <span className="font-mono tabular-nums">{formatIndianCurrency(r.discount)}</span>,
    },
    {
      key: 'dividend',
      header: 'Dividend / Member',
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums text-success-text font-medium">
          {formatIndianCurrency(r.dividendPerMember)}
        </span>
      ),
    },
    {
      key: 'netPayout',
      header: 'Net Payout',
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums font-semibold text-text">
          {formatIndianCurrency(r.netPayout)}
        </span>
      ),
    },
  ];

  const memberColumns: DataTableColumn<Membership>[] = [
    {
      key: 'name',
      header: 'Member',
      render: (m) => <span className="font-medium text-text">{m.name}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (m) => <StatusBadge status={m.status} />,
    },
    {
      key: 'joinedAt',
      header: 'Joined',
      render: (m) => <span className="font-mono tabular-nums text-text-muted">{formatDate(m.joinedAt)}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <Link
        to="/member/groups"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-text-muted hover:text-primary transition-colors"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        <span>{t('dashboard:nav.myGroups')}</span>
      </Link>

      {/* Group Summary Card */}
      <Card padding="lg">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-2xl font-bold tracking-tight text-text">
                {group.name}
              </h2>
              <StatusBadge status={group.status} />
              {myMembership && <StatusBadge status={myMembership.status} />}
            </div>
            <p className="mt-1.5 text-sm text-text-muted">
              {t('dashboard:member.myGroups.foremanLabel', { name: group.organizerName })} ·{' '}
              {formatDate(group.startDate)}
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
              {t('dashboard:member.myGroups.monthlySubscription')}
            </dt>
            <dd className="mt-1 font-mono tabular-nums text-base font-semibold text-text">
              {formatIndianCurrency(group.monthlySubscription)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-text-muted">{t('dashboard:member.myGroups.duration')}</dt>
            <dd className="mt-1 font-mono tabular-nums text-base font-semibold text-text">
              {formatNumber(currentMonth)} / {formatNumber(group.durationMonths)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-text-muted">
              {t('dashboard:organizer.groups.totalMembers')}
            </dt>
            <dd className="mt-1 font-mono tabular-nums text-base font-semibold text-text">
              {t('common:units.members', { count: group.totalMembers })}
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
        </dl>
      </Card>

      <Tabs
        activeId={activeTab}
        onChange={setActiveTab}
        ariaLabel="Group detail sections"
        items={[
          { id: 'schedule', label: 'Month-wise Schedule', count: scheduleRows.length },
          { id: 'draws', label: t('dashboard:nav.draws') },
          { id: 'payments', label: 'My Payments', count: installments.length },
          { id: 'auctions', label: 'Auction Results', count: auctions.length },
          {
            id: 'members',
            label: 'Members',
            count: canReadAllMembers ? allMembers.length : myMembership ? 1 : 0,
          },
        ]}
      />

      {activeTab === 'schedule' && (
        <DataTable
          columns={scheduleColumns}
          data={scheduleRows}
          rowKey={(r) => String(r.month)}
          pageSize={12}
          emptyTitle="No schedule available"
          emptyDescription="This group does not have duration months configured."
          caption="Month-wise chit schedule"
        />
      )}

      {activeTab === 'draws' && user && (
        <GroupDrawsMemberTab
          group={group}
          myMembership={myMembership}
          currentUserId={user.uid}
          currentUserName={userProfile?.displayName || user.displayName || 'Member'}
        />
      )}

      {activeTab === 'payments' && (
        <DataTable
          columns={paymentColumns}
          data={installments}
          rowKey={(r) => r.id}
          emptyTitle="No installments recorded yet"
          emptyDescription="Payments recorded by the foreman for this group will appear here."
          caption="Member payment history for group"
        />
      )}

      {activeTab === 'auctions' && (
        <DataTable
          columns={auctionColumns}
          data={auctions}
          rowKey={(r) => r.id}
          emptyTitle="No auctions recorded yet"
          emptyDescription="Monthly auction winners, discounts, dividends, and net payouts will appear here once recorded."
          caption="Group auction results"
        />
      )}

      {activeTab === 'members' && (
        canReadAllMembers ? (
          <DataTable
            columns={memberColumns}
            data={allMembers}
            rowKey={(m) => m.id}
            emptyTitle="No members yet"
            emptyDescription="Approved and pending members for this group will appear here."
            caption="Group members"
          />
        ) : (
          <Card padding="md">
            <h3 className="font-display text-base font-semibold text-text">
              Your membership &amp; group capacity
            </h3>
            <p className="mt-1 text-sm text-text-muted">
              To protect subscriber privacy, full member directories are visible only to the
              group foreman and platform administrators.
            </p>
            <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3 border-t border-border pt-4">
              <div>
                <dt className="text-xs text-text-muted">Your Seat Status</dt>
                <dd className="mt-1">
                  {myMembership ? (
                    <StatusBadge status={myMembership.status} />
                  ) : (
                    <span className="text-sm text-text-muted">Not a member</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">Joined On</dt>
                <dd className="mt-1 font-mono tabular-nums text-sm font-medium text-text">
                  {myMembership ? formatDate(myMembership.joinedAt) : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">Total Group Seats</dt>
                <dd className="mt-1 font-mono tabular-nums text-sm font-medium text-text">
                  {group.totalMembers}
                </dd>
              </div>
            </dl>
          </Card>
        )
      )}
    </div>
  );
}
