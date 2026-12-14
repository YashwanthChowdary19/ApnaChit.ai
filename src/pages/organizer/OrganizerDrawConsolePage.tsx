import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Gavel,
  Lock,
  Play,
  Plus,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { MAX_COMMISSION_PERCENT } from '../../../shared/chitMath';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { EmptyState } from '../../components/EmptyState';
import { Modal } from '../../components/Modal';
import { Skeleton } from '../../components/Skeleton';
import { Tabs } from '../../components/Tabs';
import { useToast } from '../../components/Toast';
import { DrawCountdown } from '../../components/draws/DrawCountdown';
import { DrawResultPanel } from '../../components/draws/DrawResultPanel';
import { DrawStatusBadge } from '../../components/draws/DrawStatusBadge';
import { QuorumMeter } from '../../components/draws/QuorumMeter';
import { VerifyDrawDialog } from '../../components/draws/VerifyDrawDialog';
import { useAuth } from '../../hooks/useAuth';
import {
  computeCurrentMonth,
  subscribeGroupMembers,
  subscribeOrganizerGroups,
} from '../../lib/dashboardApi';
import { downloadDrawMinutesPdf } from '../../lib/drawMinutesPdf';
import {
  callConfirmDrawSettlement,
  callExtendDraw,
  callPostponeDraw,
  callRunDrawNow,
  callScheduleDraw,
  createDefaultDrawConfig,
  probeDrawAutomation,
  saveGroupDrawConfig,
  subscribeClosedDrawBids,
  subscribeDrawAttendance,
  subscribeDrawLeaderboard,
  subscribeDrawMinutes,
  subscribeGroupDrawLogs,
  subscribeGroupDraws,
} from '../../lib/draws';
import { formatCurrency, formatDateTime, useFormatSettings } from '../../lib/format';
import type { Group, Membership } from '../../types/dashboard';
import type {
  AuctionType,
  Draw,
  DrawAttendance,
  DrawBid,
  DrawConfig,
  DrawLog,
  DrawMinutesRecord,
  DrawMode,
  PublicLeaderboard,
} from '../../types/draws';

type OrganizerSubTab = 'console' | 'settings' | 'logs';

export interface GroupDrawsOrganizerTabProps {
  group: Group;
  members: Membership[];
  isAdmin?: boolean;
  onGroupConfigSaved?: (next: DrawConfig) => void;
  onOpenManualFlow?: () => void;
}

/**
 * Organizer Draws Console & Settings tab embedded inside OrganizerGroupDetailPage
 * and rendered inside OrganizerDrawConsolePage.
 */
export function GroupDrawsOrganizerTab({
  group,
  members,
  isAdmin = false,
  onGroupConfigSaved,
  onOpenManualFlow,
}: GroupDrawsOrganizerTabProps) {
  useFormatSettings();
  const { t } = useTranslation('dashboard');
  const { showToast } = useToast();

  const [subTab, setSubTab] = useState<OrganizerSubTab>('console');
  const [draws, setDraws] = useState<Draw[]>([]);
  const [logs, setLogs] = useState<DrawLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [leaderboard, setLeaderboard] = useState<PublicLeaderboard | null>(null);
  const [closedBids, setClosedBids] = useState<DrawBid[]>([]);
  const [attendance, setAttendance] = useState<DrawAttendance[]>([]);
  const [minutes, setMinutes] = useState<DrawMinutesRecord | null>(null);
  const [verifyDraw, setVerifyDraw] = useState<Draw | null>(null);
  const [automationDeployed, setAutomationDeployed] = useState(true);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  // Settings state
  const [config, setConfig] = useState<DrawConfig>(() =>
    group.drawConfig ?? createDefaultDrawConfig(group)
  );
  const [savingConfig, setSavingConfig] = useState(false);

  // Schedule modal state
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [schedMonth, setSchedMonth] = useState<number>(() => computeCurrentMonth(group));
  const [schedDateTime, setSchedDateTime] = useState<string>(() => {
    const dt = new Date(Date.now() + 60 * 60_000);
    dt.setMinutes(0, 0, 0);
    return dt.toISOString().slice(0, 16);
  });
  const [schedMode, setSchedMode] = useState<DrawMode>(config.mode);
  const [schedAuctionType, setSchedAuctionType] = useState<AuctionType>(config.auction.type);
  const [mutating, setMutating] = useState(false);

  // Postpone modal state
  const [postponeOpen, setPostponeOpen] = useState(false);
  const [postponeReason, setPostponeReason] = useState('');
  const [postponeNewTime, setPostponeNewTime] = useState('');

  const settingsLocked = group.firstDrawCompleted === true && !isAdmin;

  useEffect(() => {
    setConfig(group.drawConfig ?? createDefaultDrawConfig(group));
  }, [group]);

  useEffect(() => {
    void probeDrawAutomation().then((res) => {
      setAutomationDeployed(res.deployed);
      setServerOffsetMs(res.serverOffsetMs);
    });
  }, []);

  useEffect(() => {
    setLoading(true);
    const u1 = subscribeGroupDraws(
      group.id,
      (rows) => {
        setDraws(rows);
        setLoading(false);
      },
      () => setLoading(false)
    );
    const u2 = subscribeGroupDrawLogs(group.id, setLogs);
    return () => {
      u1();
      u2();
    };
  }, [group.id]);

  const activeDraw = useMemo(() => {
    if (draws.length === 0) return null;
    if (selectedMonth !== null) {
      const explicit = draws.find((d) => d.month === selectedMonth);
      if (explicit) return explicit;
    }
    return (
      draws.find((d) => d.status === 'bidding_open') ||
      draws.find((d) => d.status === 'attendance_open') ||
      draws.find((d) => d.status === 'drawn') ||
      draws.find((d) => d.status === 'scheduled') ||
      draws[0]
    );
  }, [draws, selectedMonth]);

  const isClosedState = Boolean(
    activeDraw && ['closed', 'drawn', 'settled', 'voided'].includes(activeDraw.status)
  );

  useEffect(() => {
    if (!activeDraw) {
      setLeaderboard(null);
      setClosedBids([]);
      setAttendance([]);
      setMinutes(null);
      return;
    }
    const u1 = subscribeDrawLeaderboard(group.id, activeDraw.month, setLeaderboard);
    const u2 = subscribeDrawAttendance(group.id, activeDraw.month, setAttendance);
    const u3 = subscribeDrawMinutes(group.id, activeDraw.month, setMinutes);
    const u4 = isClosedState
      ? subscribeClosedDrawBids(group.id, activeDraw.month, setClosedBids)
      : () => undefined;
    if (!isClosedState) setClosedBids([]);
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [group.id, activeDraw?.month, isClosedState]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeMembersCount = useMemo(
    () => members.filter((m) => m.status === 'active').length,
    [members]
  );

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (settingsLocked) return;
    if (config.commissionPercent > MAX_COMMISSION_PERCENT || config.commissionPercent < 0) {
      showToast({
        variant: 'error',
        title: t('draws.settings.commissionCapError', { max: MAX_COMMISSION_PERCENT }),
      });
      return;
    }
    setSavingConfig(true);
    try {
      await saveGroupDrawConfig(group.id, config);
      onGroupConfigSaved?.(config);
      showToast({
        variant: 'success',
        title: t('draws.settings.savedToast'),
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: t('draws.errors.actionFailed'),
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleScheduleDraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setMutating(true);
    try {
      const iso = new Date(schedDateTime).toISOString();
      await callScheduleDraw({
        groupId: group.id,
        month: schedMonth,
        scheduledAt: iso,
        mode: schedMode,
        auctionType: schedAuctionType,
      });
      setScheduleOpen(false);
      setSelectedMonth(schedMonth);
      showToast({
        variant: 'success',
        title: t('draws.organizer.scheduledToast', { month: schedMonth }),
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: t('draws.errors.actionFailed'),
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setMutating(false);
    }
  };

  const handleRunDrawNow = async (draw: Draw) => {
    setMutating(true);
    try {
      await callRunDrawNow({ groupId: group.id, month: draw.month, manualMode: !automationDeployed });
      showToast({
        variant: 'success',
        title: t('draws.organizer.runNowToast', { month: draw.month }),
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: t('draws.errors.actionFailed'),
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setMutating(false);
    }
  };

  const handleExtendDraw = async (draw: Draw) => {
    setMutating(true);
    try {
      await callExtendDraw({ groupId: group.id, month: draw.month, minutes: 10 });
      showToast({
        variant: 'success',
        title: t('draws.organizer.extendedToast'),
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: t('draws.errors.actionFailed'),
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setMutating(false);
    }
  };

  const handlePostponeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDraw || postponeReason.trim().length < 3) return;
    setMutating(true);
    try {
      await callPostponeDraw({
        groupId: group.id,
        month: activeDraw.month,
        reason: postponeReason.trim(),
        newScheduledAt: postponeNewTime ? new Date(postponeNewTime).toISOString() : undefined,
      });
      setPostponeOpen(false);
      setPostponeReason('');
      setPostponeNewTime('');
      showToast({
        variant: 'success',
        title: t('draws.organizer.postponedToast'),
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: t('draws.errors.actionFailed'),
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setMutating(false);
    }
  };

  const handleConfirmSettlement = async (draw: Draw) => {
    setMutating(true);
    try {
      await callConfirmDrawSettlement({ groupId: group.id, month: draw.month });
      showToast({
        variant: 'success',
        title: t('draws.organizer.settledToast', { month: draw.month }),
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: t('draws.errors.actionFailed'),
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setMutating(false);
    }
  };

  const calendarColumns: DataTableColumn<Draw>[] = [
    {
      key: 'month',
      header: t('draws.table.month'),
      sortValue: (d) => d.month,
      render: (d) => <span className="font-semibold text-text">#{d.month}</span>,
    },
    {
      key: 'scheduledAt',
      header: t('draws.table.scheduled'),
      render: (d) => (
        <span className="text-xs text-text-muted">{formatDateTime(d.scheduledAt)}</span>
      ),
    },
    {
      key: 'mode',
      header: t('draws.table.mode'),
      render: (d) => <span className="text-xs text-text">{t(`draws.mode.${d.mode}`)}</span>,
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
      key: 'netChit',
      header: t('draws.terms.netChitAmount'),
      render: (d) => (
        <span className="tabular-nums text-text">
          {typeof d.netChitAmount === 'number' ? formatCurrency(d.netChitAmount) : '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: t('draws.table.actions'),
      render: (d) => (
        <div className="flex items-center gap-1.5">
          <Button variant="secondary" size="sm" onClick={() => setSelectedMonth(d.month)}>
            {t('draws.actions.manage')}
          </Button>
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

  const logColumns: DataTableColumn<DrawLog>[] = [
    {
      key: 'createdAt',
      header: t('draws.logs.time'),
      render: (l) => <span className="text-xs text-text-muted">{formatDateTime(l.createdAt)}</span>,
    },
    {
      key: 'month',
      header: t('draws.table.month'),
      render: (l) => <span className="text-xs font-semibold text-text">#{l.month}</span>,
    },
    {
      key: 'event',
      header: t('draws.logs.event'),
      render: (l) => (
        <span className="rounded-md border border-border bg-surface-muted px-2 py-0.5 font-mono text-[11px] text-text">
          {l.event}
        </span>
      ),
    },
    {
      key: 'actorRole',
      header: t('draws.logs.actor'),
      render: (l) => <span className="text-xs text-text-muted">{l.actorRole}</span>,
    },
    {
      key: 'details',
      header: t('draws.logs.details'),
      render: (l) => <span className="text-xs text-text">{l.details}</span>,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Automation deployment warning banner with manual organizer flow fallback */}
      {!automationDeployed && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning-border bg-warning-soft p-4 text-sm text-warning-text">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">{t('draws.automationNotDeployedBanner')}</p>
              <p className="mt-0.5 text-xs opacity-90">
                {t('draws.automationManualFallbackHint')}
              </p>
            </div>
          </div>
          {onOpenManualFlow ? (
            <Button variant="secondary" size="sm" onClick={onOpenManualFlow}>
              <Gavel className="h-4 w-4" aria-hidden="true" />
              <span>{t('draws.actions.openManualFlow')}</span>
            </Button>
          ) : (
            <Link to="/organizer/auctions">
              <Button variant="secondary" size="sm">
                <Gavel className="h-4 w-4" aria-hidden="true" />
                <span>{t('draws.actions.openManualFlow')}</span>
              </Button>
            </Link>
          )}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          items={[
            { id: 'console', label: t('draws.organizer.tabs.console'), count: draws.length },
            { id: 'settings', label: t('draws.organizer.tabs.settings') },
            { id: 'logs', label: t('draws.organizer.tabs.logs'), count: logs.length },
          ]}
          activeId={subTab}
          onChange={(id) => setSubTab(id as OrganizerSubTab)}
          ariaLabel={t('draws.organizerPage.title')}
        />

        {subTab === 'console' && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setSchedMode(config.mode);
              setSchedAuctionType(config.auction.type);
              setScheduleOpen(true);
            }}
            disabled={!automationDeployed}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t('draws.organizer.scheduleButton')}</span>
          </Button>
        )}
      </div>

      {/* TAB 1: LIVE CONSOLE & CALENDAR */}
      {subTab === 'console' && (
        <div className="space-y-5">
          {loading ? (
            <Skeleton variant="block" className="h-48" />
          ) : activeDraw ? (
            <>
              <Card padding="md" className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-lg font-bold text-text">
                        {t('draws.cycleHeading', { month: activeDraw.month })}
                      </h3>
                      <DrawStatusBadge status={activeDraw.status} />
                      <span className="rounded-md border border-border bg-surface-muted px-2 py-0.5 text-xs text-text-muted">
                        {t(`draws.mode.${activeDraw.mode}`)}
                        {activeDraw.mode === 'auction'
                          ? ` · ${t(`draws.auctionType.${activeDraw.auctionType}`)}`
                          : ''}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-text-muted">
                      {t('draws.scheduledFor', {
                        time: formatDateTime(activeDraw.scheduledAt),
                      })}{' '}
                      · {t('draws.eligibleCount', { count: activeDraw.eligibleMemberIds.length })}
                    </p>
                  </div>

                  {/* Organizer Live Controls */}
                  <div className="flex flex-wrap items-center gap-2">
                    {activeDraw.status === 'bidding_open' && automationDeployed && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleExtendDraw(activeDraw)}
                        isLoading={mutating}
                      >
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('draws.organizer.extend10m')}</span>
                      </Button>
                    )}

                    {['scheduled', 'attendance_open', 'bidding_open'].includes(activeDraw.status) &&
                      automationDeployed && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setPostponeOpen(true)}
                          disabled={mutating}
                        >
                          <span>{t('draws.organizer.postponeButton')}</span>
                        </Button>
                      )}

                    {['scheduled', 'attendance_open', 'bidding_open', 'postponed_no_bids'].includes(
                      activeDraw.status
                    ) &&
                      automationDeployed && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => handleRunDrawNow(activeDraw)}
                          isLoading={mutating}
                        >
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t('draws.organizer.runNowButton')}</span>
                        </Button>
                      )}

                    {activeDraw.status === 'drawn' &&
                      activeDraw.awaitingOrganizerConfirmation &&
                      automationDeployed && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => handleConfirmSettlement(activeDraw)}
                          isLoading={mutating}
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          <span>{t('draws.organizer.confirmSettleButton')}</span>
                        </Button>
                      )}
                  </div>
                </div>

                {/* Live metrics */}
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-border bg-surface-muted p-3">
                    <div className="text-xs text-text-muted">{t('draws.organizer.liveBids')}</div>
                    <div className="mt-1 text-lg font-bold tabular-nums text-text">
                      {leaderboard?.bidderCount ?? activeDraw.bidCount}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-surface-muted p-3">
                    <div className="text-xs text-text-muted">
                      {t('draws.auction.highestDiscount')}
                    </div>
                    <div className="mt-1 text-lg font-bold tabular-nums text-text">
                      {activeDraw.auctionType === 'sealed' && activeDraw.status === 'bidding_open'
                        ? t('draws.organizer.sealedHidden')
                        : typeof leaderboard?.highestDiscountRupees === 'number'
                          ? formatCurrency(leaderboard.highestDiscountRupees)
                          : typeof activeDraw.winningDiscount === 'number'
                            ? formatCurrency(activeDraw.winningDiscount)
                            : '—'}
                    </div>
                  </div>
                  <DrawCountdown
                    targetIso={
                      activeDraw.status === 'bidding_open'
                        ? activeDraw.closesAt
                        : activeDraw.scheduledAt
                    }
                    serverOffsetMs={serverOffsetMs}
                    label={
                      activeDraw.status === 'bidding_open'
                        ? t('draws.countdown.biddingClosesIn')
                        : t('draws.countdown.startsIn')
                    }
                  />
                </div>

                <QuorumMeter
                  draw={activeDraw}
                  attendance={attendance}
                  canCheckIn={false}
                />
              </Card>

              {/* Settled / Drawn result panel */}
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

              {/* Post-close bids audit table */}
              {isClosedState && closedBids.length > 0 && (
                <Card padding="none" className="overflow-hidden">
                  <div className="border-b border-border px-5 py-3">
                    <h4 className="text-sm font-semibold text-text">
                      {t('draws.organizer.closedBidsTitle')}
                    </h4>
                  </div>
                  <div className="divide-y divide-border">
                    {closedBids.map((bid) => (
                      <div
                        key={bid.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-text">
                            {bid.memberName || bid.memberLabel}
                          </span>
                          <span className="ms-2 text-text-muted">({bid.memberLabel})</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-bold tabular-nums text-text">
                            {formatCurrency(bid.discountRupees)}
                          </span>
                          <span className="rounded-md border border-border bg-surface-muted px-2 py-0.5 text-[11px] text-text-muted">
                            {t(`draws.auction.bidStatus.${bid.status}`)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </>
          ) : (
            <EmptyState
              icon={<Calendar className="h-6 w-6" />}
              title={t('draws.empty.organizerTitle')}
              description={t('draws.empty.organizerDesc')}
            />
          )}

          {/* Calendar Table */}
          <Card padding="none" className="overflow-hidden">
            <div className="border-b border-border px-5 py-3.5">
              <h4 className="text-sm font-semibold text-text">
                {t('draws.organizer.calendarTitle')}
              </h4>
            </div>
            <DataTable
              columns={calendarColumns}
              data={draws}
              rowKey={(d) => `${d.groupId}_${d.month}`}
              emptyTitle={t('draws.empty.historyTitle')}
              emptyDescription={t('draws.empty.historyDesc')}
              caption={t('draws.organizer.calendarTitle')}
            />
          </Card>
        </div>
      )}

      {/* TAB 2: GROUP DRAW SETTINGS */}
      {subTab === 'settings' && (
        <Card padding="lg">
          <form onSubmit={handleSaveSettings} className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-soft text-primary-text">
                  <Settings className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-text">
                    {t('draws.settings.title')}
                  </h3>
                  <p className="text-xs text-text-muted">
                    {t('draws.settings.subtitle', { activeCount: activeMembersCount })}
                  </p>
                </div>
              </div>

              {settingsLocked && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-warning-border bg-warning-soft px-3 py-1 text-xs font-semibold text-warning-text">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('draws.settings.lockedBadge')}
                </span>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {/* Mode */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-text">
                  {t('draws.settings.mode')}
                </label>
                <select
                  value={config.mode}
                  disabled={settingsLocked}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, mode: e.target.value as DrawMode }))
                  }
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text disabled:opacity-60"
                >
                  <option value="auction">{t('draws.mode.auction')}</option>
                  <option value="lottery">{t('draws.mode.lottery')}</option>
                  <option value="fixed_order">{t('draws.mode.fixed_order')}</option>
                </select>
              </div>

              {/* Auction Type */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-text">
                  {t('draws.settings.auctionType')}
                </label>
                <select
                  value={config.auction.type}
                  disabled={settingsLocked}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      auction: { ...prev.auction, type: e.target.value as AuctionType },
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text disabled:opacity-60"
                >
                  <option value="open">{t('draws.auctionType.open')}</option>
                  <option value="sealed">{t('draws.auctionType.sealed')}</option>
                </select>
              </div>

              {/* Day of month */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-text">
                  {t('draws.settings.dayOfMonth')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={28}
                  disabled={settingsLocked}
                  value={config.schedule.dayOfMonth}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      schedule: {
                        ...prev.schedule,
                        dayOfMonth: Number(e.target.value) || 1,
                      },
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums text-text disabled:opacity-60"
                />
              </div>

              {/* IST time */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-text">
                  {t('draws.settings.timeIst')}
                </label>
                <input
                  type="time"
                  disabled={settingsLocked}
                  value={config.schedule.timeIst}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      schedule: { ...prev.schedule, timeIst: e.target.value || '18:00' },
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text disabled:opacity-60"
                />
              </div>

              {/* Duration minutes */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-text">
                  {t('draws.settings.durationMinutes')}
                </label>
                <input
                  type="number"
                  min={5}
                  max={1440}
                  disabled={settingsLocked}
                  value={config.auction.durationMinutes}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      auction: {
                        ...prev.auction,
                        durationMinutes: Number(e.target.value) || 30,
                      },
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums text-text disabled:opacity-60"
                />
              </div>

              {/* Min bid step */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-text">
                  {t('draws.settings.minBidStep')}
                </label>
                <input
                  type="number"
                  min={1}
                  disabled={settingsLocked}
                  value={config.auction.minBidStepRupees}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      auction: {
                        ...prev.auction,
                        minBidStepRupees: Number(e.target.value) || 500,
                      },
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums text-text disabled:opacity-60"
                />
              </div>

              {/* Max discount % */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-text">
                  {t('draws.settings.maxDiscountPercent')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  disabled={settingsLocked}
                  value={config.auction.maxDiscountPercent}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      auction: {
                        ...prev.auction,
                        maxDiscountPercent: Number(e.target.value) || 40,
                      },
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums text-text disabled:opacity-60"
                />
              </div>

              {/* Starting discount */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-text">
                  {t('draws.settings.startingDiscount')}
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={settingsLocked}
                  value={config.auction.startingDiscountRupees}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      auction: {
                        ...prev.auction,
                        startingDiscountRupees: Math.max(0, Number(e.target.value) || 0),
                      },
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums text-text disabled:opacity-60"
                />
              </div>

              {/* Anti-snipe extension */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-text">
                  {t('draws.settings.antiSnipeMinutes')}
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  disabled={settingsLocked}
                  value={config.auction.antiSnipeExtensionMinutes}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      auction: {
                        ...prev.auction,
                        antiSnipeExtensionMinutes: Math.max(0, Number(e.target.value) || 0),
                      },
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums text-text disabled:opacity-60"
                />
              </div>

              {/* Tie break */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-text">
                  {t('draws.settings.tieBreak')}
                </label>
                <select
                  value={config.auction.tieBreak}
                  disabled={settingsLocked}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      auction: {
                        ...prev.auction,
                        tieBreak: e.target.value as 'earliest_bid' | 'lottery',
                      },
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text disabled:opacity-60"
                >
                  <option value="earliest_bid">{t('draws.tieBreak.earliest_bid')}</option>
                  <option value="lottery">{t('draws.tieBreak.lottery')}</option>
                </select>
              </div>

              {/* No-bid fallback */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-text">
                  {t('draws.settings.noBidFallback')}
                </label>
                <select
                  value={config.noBidFallback}
                  disabled={settingsLocked}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      noBidFallback: e.target.value as DrawConfig['noBidFallback'],
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text disabled:opacity-60"
                >
                  <option value="lottery">{t('draws.noBidFallback.lottery')}</option>
                  <option value="reschedule_24h">{t('draws.noBidFallback.reschedule_24h')}</option>
                  <option value="foreman_decides">{t('draws.noBidFallback.foreman_decides')}</option>
                </select>
              </div>

              {/* Commission % (capped <= 7%) */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-text">
                  {t('draws.settings.commissionPercent')}
                </label>
                <input
                  type="number"
                  min={0}
                  max={MAX_COMMISSION_PERCENT}
                  step={0.5}
                  disabled={settingsLocked}
                  value={config.commissionPercent}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      commissionPercent: Number(e.target.value),
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums text-text disabled:opacity-60"
                />
              </div>

              {/* Quorum witnesses */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-text">
                  {t('draws.settings.quorumWitnesses')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  disabled={settingsLocked}
                  value={config.quorumWitnesses}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      quorumWitnesses: Math.max(1, Number(e.target.value) || 2),
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums text-text disabled:opacity-60"
                />
              </div>

              {/* Attendance window */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-text">
                  {t('draws.settings.attendanceWindow')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  disabled={settingsLocked}
                  value={config.attendanceWindowMinutes}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      attendanceWindowMinutes: Math.max(1, Number(e.target.value) || 15),
                    }))
                  }
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums text-text disabled:opacity-60"
                />
              </div>

              {/* Auto confirm toggle */}
              <div className="flex items-center gap-2.5 pt-5">
                <input
                  id="draw-auto-confirm"
                  type="checkbox"
                  disabled={settingsLocked}
                  checked={config.autoConfirm}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, autoConfirm: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                <label htmlFor="draw-auto-confirm" className="text-xs font-semibold text-text">
                  {t('draws.settings.autoConfirm')}
                </label>
              </div>
            </div>

            {/* Legal note */}
            <div className="flex items-start gap-2.5 rounded-xl border border-border bg-surface-muted p-3.5 text-xs leading-relaxed text-text-muted">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary-text" aria-hidden="true" />
              <span>{t('draws.settings.legalComplianceNote')}</span>
            </div>

            {!settingsLocked && (
              <div className="flex justify-end">
                <Button type="submit" variant="primary" isLoading={savingConfig}>
                  {t('draws.settings.saveButton')}
                </Button>
              </div>
            )}
          </form>
        </Card>
      )}

      {/* TAB 3: DRAW AUDIT LOGS */}
      {subTab === 'logs' && (
        <Card padding="none" className="overflow-hidden">
          <DataTable
            columns={logColumns}
            data={logs}
            rowKey={(l) => l.id}
            emptyTitle={t('draws.logs.emptyTitle')}
            emptyDescription={t('draws.logs.emptyDesc')}
            caption={t('draws.organizer.tabs.logs')}
          />
        </Card>
      )}

      {/* Schedule Draw Modal */}
      <Modal
        isOpen={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        title={t('draws.organizer.scheduleModalTitle')}
        size="sm"
      >
        <form onSubmit={handleScheduleDraw} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-text">{t('draws.table.month')}</label>
            <input
              type="number"
              min={1}
              max={group.durationMonths}
              value={schedMonth}
              onChange={(e) => setSchedMonth(Number(e.target.value) || 1)}
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm tabular-nums text-text"
              required
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-text">
              {t('draws.organizer.scheduleDateTime')}
            </label>
            <input
              type="datetime-local"
              value={schedDateTime}
              onChange={(e) => setSchedDateTime(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text">{t('draws.settings.mode')}</label>
              <select
                value={schedMode}
                onChange={(e) => setSchedMode(e.target.value as DrawMode)}
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text"
              >
                <option value="auction">{t('draws.mode.auction')}</option>
                <option value="lottery">{t('draws.mode.lottery')}</option>
                <option value="fixed_order">{t('draws.mode.fixed_order')}</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text">
                {t('draws.settings.auctionType')}
              </label>
              <select
                value={schedAuctionType}
                onChange={(e) => setSchedAuctionType(e.target.value as AuctionType)}
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text"
              >
                <option value="open">{t('draws.auctionType.open')}</option>
                <option value="sealed">{t('draws.auctionType.sealed')}</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setScheduleOpen(false)}
            >
              {t('draws.actions.cancel')}
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={mutating}>
              {t('draws.organizer.scheduleConfirm')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Postpone Modal */}
      <Modal
        isOpen={postponeOpen}
        onClose={() => setPostponeOpen(false)}
        title={t('draws.organizer.postponeModalTitle')}
        size="sm"
      >
        <form onSubmit={handlePostponeSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-text">
              {t('draws.organizer.postponeReasonLabel')}
            </label>
            <textarea
              rows={3}
              required
              minLength={3}
              value={postponeReason}
              onChange={(e) => setPostponeReason(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-text">
              {t('draws.organizer.newScheduleOptional')}
            </label>
            <input
              type="datetime-local"
              value={postponeNewTime}
              onChange={(e) => setPostponeNewTime(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setPostponeOpen(false)}
            >
              {t('draws.actions.cancel')}
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={mutating}>
              {t('draws.organizer.postponeButton')}
            </Button>
          </div>
        </form>
      </Modal>

      <VerifyDrawDialog
        isOpen={Boolean(verifyDraw)}
        onClose={() => setVerifyDraw(null)}
        draw={verifyDraw}
      />
    </div>
  );
}

/**
 * Standalone Organizer Draw Console page (/organizer/draws).
 */
export function OrganizerDrawConsolePage() {
  useFormatSettings();
  const { t } = useTranslation('dashboard');
  const { user, role } = useAuth();

  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [members, setMembers] = useState<Membership[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    const unsub = subscribeOrganizerGroups(
      user.uid,
      (rows) => {
        setGroups(rows);
        setLoading(false);
        if (rows.length > 0 && !selectedGroupId) {
          setSelectedGroupId(rows[0].id);
        }
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? groups[0] ?? null,
    [groups, selectedGroupId]
  );

  useEffect(() => {
    if (!activeGroup) {
      setMembers([]);
      return;
    }
    const unsub = subscribeGroupMembers(activeGroup.id, setMembers, () => undefined);
    return () => unsub();
  }, [activeGroup?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-text">
            {t('draws.organizerPage.title')}
          </h1>
          <p className="mt-1 text-sm text-text-muted">
            {t('draws.organizerPage.subtitle')}
          </p>
        </div>

        {groups.length > 0 && (
          <div className="min-w-[240px]">
            <label htmlFor="organizer-draw-group-select" className="sr-only">
              {t('draws.selectGroup')}
            </label>
            <select
              id="organizer-draw-group-select"
              value={activeGroup?.id ?? ''}
              onChange={(e) => setSelectedGroupId(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm font-medium text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {loading ? (
        <Skeleton variant="block" className="h-64" />
      ) : !activeGroup ? (
        <EmptyState
          icon={<Calendar className="h-6 w-6" />}
          title={t('draws.empty.organizerNoGroupsTitle')}
          description={t('draws.empty.organizerNoGroupsDesc')}
        >
          <div className="flex justify-center">
            <Link to="/organizer/groups">
              <Button variant="primary" size="sm">
                {t('draws.actions.manageGroups')}
              </Button>
            </Link>
          </div>
        </EmptyState>
      ) : (
        <GroupDrawsOrganizerTab
          group={activeGroup}
          members={members}
          isAdmin={role === 'admin'}
        />
      )}
    </div>
  );
}
