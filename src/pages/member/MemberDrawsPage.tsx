import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Calendar, CheckCircle2, Download, ShieldCheck, Sparkles } from 'lucide-react';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { EmptyState } from '../../components/EmptyState';
import { Skeleton } from '../../components/Skeleton';
import { useToast } from '../../components/Toast';
import { AuctionRoom } from '../../components/draws/AuctionRoom';
import { DrawCountdown } from '../../components/draws/DrawCountdown';
import { DrawResultPanel } from '../../components/draws/DrawResultPanel';
import { DrawStatusBadge } from '../../components/draws/DrawStatusBadge';
import { LotteryReveal } from '../../components/draws/LotteryReveal';
import { QuorumMeter } from '../../components/draws/QuorumMeter';
import { VerifyDrawDialog } from '../../components/draws/VerifyDrawDialog';
import { useAuth } from '../../hooks/useAuth';
import { useMemberDashboardData } from '../../hooks/useMemberDashboardData';
import { downloadDrawMinutesPdf } from '../../lib/drawMinutesPdf';
import {
  callJoinWitnessList,
  confirmAttendanceDirectFallback,
  createDefaultDrawConfig,
  probeDrawAutomation,
  subscribeDrawAttendance,
  subscribeDrawLeaderboard,
  subscribeDrawMinutes,
  subscribeGroupDraws,
  subscribeMyBid,
} from '../../lib/draws';
import { formatCurrency, formatDateTime, useFormatSettings } from '../../lib/format';
import type { Group, Membership } from '../../types/dashboard';
import type {
  Draw,
  DrawAttendance,
  DrawBid,
  DrawMinutesRecord,
  PublicLeaderboard,
} from '../../types/draws';

export interface GroupDrawsMemberTabProps {
  group: Group;
  myMembership: Membership | null;
  currentUserId: string;
  currentUserName: string;
}

/**
 * Member-facing Draws tab embedded inside MemberGroupDetailPage.
 */
export function GroupDrawsMemberTab({
  group,
  myMembership,
  currentUserId,
  currentUserName,
}: GroupDrawsMemberTabProps) {
  useFormatSettings();
  const { t } = useTranslation('dashboard');
  const { showToast } = useToast();

  const [draws, setDraws] = useState<Draw[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDrawMonth, setSelectedDrawMonth] = useState<number | null>(null);
  const [leaderboard, setLeaderboard] = useState<PublicLeaderboard | null>(null);
  const [myBid, setMyBid] = useState<DrawBid | null>(null);
  const [attendance, setAttendance] = useState<DrawAttendance[]>([]);
  const [minutes, setMinutes] = useState<DrawMinutesRecord | null>(null);
  const [verifyDraw, setVerifyDraw] = useState<Draw | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const [automationDeployed, setAutomationDeployed] = useState(true);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  const drawConfig = useMemo(
    () => group.drawConfig ?? createDefaultDrawConfig(group),
    [group]
  );

  useEffect(() => {
    void probeDrawAutomation().then((res) => {
      setAutomationDeployed(res.deployed);
      setServerOffsetMs(res.serverOffsetMs);
    });
  }, []);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeGroupDraws(
      group.id,
      (rows) => {
        setDraws(rows);
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, [group.id]);

  // Pick active draw (bidding_open > attendance_open > scheduled > latest)
  const activeDraw = useMemo(() => {
    if (draws.length === 0) return null;
    if (selectedDrawMonth !== null) {
      const explicit = draws.find((d) => d.month === selectedDrawMonth);
      if (explicit) return explicit;
    }
    const live =
      draws.find((d) => d.status === 'bidding_open') ||
      draws.find((d) => d.status === 'attendance_open') ||
      draws.find((d) => d.status === 'scheduled') ||
      draws[0];
    return live ?? null;
  }, [draws, selectedDrawMonth]);

  useEffect(() => {
    if (!activeDraw) {
      setLeaderboard(null);
      setMyBid(null);
      setAttendance([]);
      setMinutes(null);
      return;
    }
    const u1 = subscribeDrawLeaderboard(group.id, activeDraw.month, setLeaderboard);
    const u2 = subscribeMyBid(group.id, activeDraw.month, currentUserId, setMyBid);
    const u3 = subscribeDrawAttendance(group.id, activeDraw.month, setAttendance);
    const u4 = subscribeDrawMinutes(group.id, activeDraw.month, setMinutes);
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [group.id, activeDraw?.month, currentUserId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleConfirmWitness = async () => {
    if (!activeDraw) return;
    setCheckingIn(true);
    try {
      if (automationDeployed) {
        await callJoinWitnessList({ groupId: group.id, month: activeDraw.month });
      } else {
        await confirmAttendanceDirectFallback({
          groupId: group.id,
          month: activeDraw.month,
          memberId: currentUserId,
          memberName: currentUserName || myMembership?.name || 'Member',
          isWitness: true,
        });
      }
      showToast({
        variant: 'success',
        title: t('draws.quorum.checkedIn'),
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: t('draws.errors.actionFailed'),
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setCheckingIn(false);
    }
  };

  const historyColumns: DataTableColumn<Draw>[] = [
    {
      key: 'month',
      header: t('draws.table.month'),
      sortValue: (d) => d.month,
      render: (d) => <span className="font-semibold text-text">#{d.month}</span>,
    },
    {
      key: 'mode',
      header: t('draws.table.mode'),
      render: (d) => (
        <span className="text-xs font-medium text-text-muted">
          {t(`draws.mode.${d.mode}`)}
        </span>
      ),
    },
    {
      key: 'status',
      header: t('draws.table.status'),
      render: (d) => <DrawStatusBadge status={d.status} />,
    },
    {
      key: 'winner',
      header: t('draws.table.winner'),
      render: (d) => <span className="text-sm text-text">{d.winnerName || '—'}</span>,
    },
    {
      key: 'discount',
      header: t('draws.terms.winningDiscount'),
      render: (d) => (
        <span className="tabular-nums text-text">
          {typeof d.winningDiscount === 'number' ? formatCurrency(d.winningDiscount) : '—'}
        </span>
      ),
    },
    {
      key: 'share',
      header: t('draws.terms.shareOfDiscount'),
      render: (d) => (
        <span className="tabular-nums text-success-text font-medium">
          {typeof d.shareOfDiscountPerMember === 'number'
            ? formatCurrency(d.shareOfDiscountPerMember)
            : '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: t('draws.table.actions'),
      render: (d) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setSelectedDrawMonth(d.month)}
          >
            {t('draws.actions.view')}
          </Button>
          {d.revealedSeed && (
            <Button variant="secondary" size="sm" onClick={() => setVerifyDraw(d)}>
              <ShieldCheck className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
              <span>{t('draws.verify.shortButton')}</span>
            </Button>
          )}
          {d.status === 'settled' && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => downloadDrawMinutesPdf({ draw: d, group })}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton variant="block" className="h-36" />
        <Skeleton variant="block" className="h-52" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {!automationDeployed && (
        <div className="flex items-start gap-3 rounded-xl border border-warning-border bg-warning-soft p-3.5 text-xs text-warning-text">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('draws.automationNotDeployedBanner')}</span>
        </div>
      )}

      {!activeDraw ? (
        <EmptyState
          icon={<Calendar className="h-6 w-6" />}
          title={t('draws.empty.memberTitle')}
          description={t('draws.empty.memberDesc')}
        />
      ) : (
        <>
          {/* Active draw banner */}
          <Card padding="md" className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-lg font-bold text-text">
                    {t('draws.cycleHeading', { month: activeDraw.month })}
                  </h3>
                  <DrawStatusBadge status={activeDraw.status} />
                  <span className="rounded-md border border-border bg-surface-muted px-2 py-0.5 text-xs font-medium text-text-muted">
                    {t(`draws.mode.${activeDraw.mode}`)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-text-muted">
                  {t('draws.scheduledFor', {
                    time: formatDateTime(activeDraw.scheduledAt),
                  })}
                </p>
              </div>

              {/* Eligibility badge */}
              <div className="flex flex-wrap items-center gap-2">
                {myMembership?.prized ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-muted px-3 py-1.5 text-xs font-semibold text-text-muted">
                    <CheckCircle2 className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                    {t('draws.eligibility.alreadyPrized', {
                      month: myMembership.prizedMonth ?? '—',
                    })}
                  </span>
                ) : activeDraw.eligibleMemberIds.includes(currentUserId) ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-success-border bg-success-soft px-3 py-1.5 text-xs font-semibold text-success-text">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('draws.eligibility.eligible')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-warning-border bg-warning-soft px-3 py-1.5 text-xs font-semibold text-warning-text">
                    {t('draws.eligibility.notEligible')}
                  </span>
                )}
              </div>
            </div>

            {(activeDraw.status === 'scheduled' || activeDraw.status === 'attendance_open') && (
              <DrawCountdown
                targetIso={activeDraw.scheduledAt}
                serverOffsetMs={serverOffsetMs}
                label={t('draws.countdown.startsIn')}
              />
            )}

            {(activeDraw.status === 'scheduled' ||
              activeDraw.status === 'attendance_open' ||
              activeDraw.status === 'bidding_open') && (
              <QuorumMeter
                draw={activeDraw}
                attendance={attendance}
                currentUserId={currentUserId}
                canCheckIn={myMembership?.status === 'active'}
                isCheckingIn={checkingIn}
                onConfirmAttendance={handleConfirmWitness}
              />
            )}
          </Card>

          {/* Live Auction Room */}
          {activeDraw.status === 'bidding_open' && (
            <AuctionRoom
              group={group}
              draw={activeDraw}
              drawConfig={drawConfig}
              leaderboard={leaderboard}
              myBid={myBid}
              currentUserId={currentUserId}
              serverOffsetMs={serverOffsetMs}
              automationDeployed={automationDeployed}
            />
          )}

          {/* Lottery Reveal */}
          {(activeDraw.status === 'drawn' || activeDraw.status === 'settled') &&
            (activeDraw.methodUsed === 'lottery' ||
              activeDraw.methodUsed === 'tie_lottery' ||
              activeDraw.methodUsed === 'no_bid_lottery' ||
              activeDraw.methodUsed === 'last_member') && (
              <LotteryReveal
                draw={activeDraw}
                onVerifyClick={() => setVerifyDraw(activeDraw)}
              />
            )}

          {/* Settled / Drawn / Voided Result Panel */}
          {(activeDraw.status === 'drawn' ||
            activeDraw.status === 'settled' ||
            activeDraw.status === 'voided') && (
            <DrawResultPanel
              draw={activeDraw}
              group={group}
              minutes={minutes}
              onVerifyClick={() => setVerifyDraw(activeDraw)}
            />
          )}
        </>
      )}

      {/* Draw History Table */}
      <Card padding="none" className="overflow-hidden">
        <div className="border-b border-border px-5 py-3.5">
          <h4 className="text-sm font-semibold text-text">{t('draws.history.title')}</h4>
        </div>
        <DataTable
          columns={historyColumns}
          data={draws}
          rowKey={(d) => `${d.groupId}_${d.month}`}
          emptyTitle={t('draws.empty.historyTitle')}
          emptyDescription={t('draws.empty.historyDesc')}
          caption={t('draws.history.title')}
        />
      </Card>

      <VerifyDrawDialog
        isOpen={Boolean(verifyDraw)}
        onClose={() => setVerifyDraw(null)}
        draw={verifyDraw}
      />
    </div>
  );
}

/**
 * Standalone Member Draws Page (/member/draws) showing active & historical draws
 * across all chit groups the member participates in.
 */
export function MemberDrawsPage() {
  useFormatSettings();
  const { t } = useTranslation('dashboard');
  const { user, userProfile } = useAuth();
  const { loading, myGroups } = useMemberDashboardData();

  const activeEntries = useMemo(
    () => myGroups.filter((entry) => entry.membership.status === 'active'),
    [myGroups]
  );

  const [selectedGroupId, setSelectedGroupId] = useState<string>('');

  const activeEntry = useMemo(
    () =>
      activeEntries.find((entry) => entry.group.id === selectedGroupId) ??
      activeEntries[0] ??
      null,
    [activeEntries, selectedGroupId]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-text">
            {t('draws.memberPage.title')}
          </h1>
          <p className="mt-1 text-sm text-text-muted">
            {t('draws.memberPage.subtitle')}
          </p>
        </div>

        {activeEntries.length > 1 && (
          <div className="min-w-[220px]">
            <label htmlFor="member-draw-group-select" className="sr-only">
              {t('draws.selectGroup')}
            </label>
            <select
              id="member-draw-group-select"
              value={activeEntry?.group.id ?? ''}
              onChange={(e) => setSelectedGroupId(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm font-medium text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              {activeEntries.map(({ group: g }) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {loading ? (
        <div className="space-y-4">
          <Skeleton variant="block" className="h-40" />
          <Skeleton variant="block" className="h-64" />
        </div>
      ) : !activeEntry || !user ? (
        <EmptyState
          icon={<Calendar className="h-6 w-6" />}
          title={t('draws.empty.noGroupsTitle')}
          description={t('draws.empty.noGroupsDesc')}
        >
          <div className="flex justify-center">
            <Link to="/member/browse">
              <Button variant="primary" size="sm">
                {t('draws.actions.browseGroups')}
              </Button>
            </Link>
          </div>
        </EmptyState>
      ) : (
        <GroupDrawsMemberTab
          group={activeEntry.group}
          myMembership={activeEntry.membership}
          currentUserId={user.uid}
          currentUserName={userProfile?.displayName || user.displayName || 'Member'}
        />
      )}
    </div>
  );
}
