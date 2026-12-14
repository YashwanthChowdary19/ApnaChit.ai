import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Ban, ShieldCheck } from 'lucide-react';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { Skeleton } from '../../components/Skeleton';
import { Tabs } from '../../components/Tabs';
import { useToast } from '../../components/Toast';
import { DrawResultPanel } from '../../components/draws/DrawResultPanel';
import { DrawStatusBadge } from '../../components/draws/DrawStatusBadge';
import { VerifyDrawDialog } from '../../components/draws/VerifyDrawDialog';
import {
  callVoidDraw,
  probeDrawAutomation,
  subscribeAdminAllDrawLogs,
  subscribeAdminAllDraws,
} from '../../lib/draws';
import { formatCurrency, formatDateTime, useFormatSettings } from '../../lib/format';
import type { Draw, DrawLog, DrawMode, DrawStatus } from '../../types/draws';

type AdminTab = 'overview' | 'stuck' | 'logs';

const STUCK_THRESHOLD_MS = 15 * 60_000;

/**
 * Admin Cross-Group Draws Monitor (/admin/draws):
 * - Automation deployment status banner
 * - Stuck draws monitor (open > 15m past closesAt or settlement balance failure)
 * - Read-only cross-group Draws overview with filters
 * - Cryptographic verifier & Admin-only "Void draw" action with mandatory reason
 * - Cross-group Draw audit logs viewer
 */
export function AdminDrawsPage() {
  useFormatSettings();
  const { t } = useTranslation('dashboard');
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [draws, setDraws] = useState<Draw[]>([]);
  const [logs, setLogs] = useState<DrawLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [automationDeployed, setAutomationDeployed] = useState(true);

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Inspect / Verify / Void dialogs
  const [inspectDraw, setInspectDraw] = useState<Draw | null>(null);
  const [verifyDraw, setVerifyDraw] = useState<Draw | null>(null);
  const [voidTarget, setVoidTarget] = useState<Draw | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voiding, setVoiding] = useState(false);

  useEffect(() => {
    void probeDrawAutomation().then((res) => setAutomationDeployed(res.deployed));
  }, []);

  useEffect(() => {
    setLoading(true);
    const u1 = subscribeAdminAllDraws(
      (rows) => {
        setDraws(rows);
        setLoading(false);
      },
      () => setLoading(false)
    );
    const u2 = subscribeAdminAllDrawLogs(setLogs);
    return () => {
      u1();
      u2();
    };
  }, []);

  const stuckDraws = useMemo(() => {
    const now = Date.now();
    return draws.filter((d) => {
      if (d.stuckFlagged || d.settlementError) return true;
      if (d.status === 'bidding_open' && d.closesAt) {
        const closeMs = new Date(d.closesAt).getTime();
        if (Number.isFinite(closeMs) && now - closeMs > STUCK_THRESHOLD_MS) {
          return true;
        }
      }
      return false;
    });
  }, [draws]);

  const filteredDraws = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return draws.filter((d) => {
      if (statusFilter !== 'all' && d.status !== (statusFilter as DrawStatus)) return false;
      if (modeFilter !== 'all' && d.mode !== (modeFilter as DrawMode)) return false;
      if (q) {
        const hay = `${d.groupId} ${d.groupName ?? ''} ${d.winnerName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [draws, statusFilter, modeFilter, searchQuery]);

  const handleConfirmVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget || voidReason.trim().length < 5) return;
    setVoiding(true);
    try {
      await callVoidDraw({
        groupId: voidTarget.groupId,
        month: voidTarget.month,
        reason: voidReason.trim(),
      });
      showToast({
        variant: 'success',
        title: t('draws.admin.voidedToast', { month: voidTarget.month }),
      });
      setVoidTarget(null);
      setVoidReason('');
    } catch (err) {
      showToast({
        variant: 'error',
        title: t('draws.errors.actionFailed'),
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setVoiding(false);
    }
  };

  const drawColumns: DataTableColumn<Draw>[] = [
    {
      key: 'group',
      header: t('draws.table.group'),
      render: (d) => (
        <div>
          <div className="font-semibold text-text">{d.groupName || d.groupId}</div>
          <div className="font-mono text-[11px] text-text-muted">{d.groupId}</div>
        </div>
      ),
    },
    {
      key: 'month',
      header: t('draws.table.month'),
      sortValue: (d) => d.month,
      render: (d) => <span className="font-semibold text-text">#{d.month}</span>,
    },
    {
      key: 'mode',
      header: t('draws.table.mode'),
      render: (d) => <span className="text-xs text-text-muted">{t(`draws.mode.${d.mode}`)}</span>,
    },
    {
      key: 'status',
      header: t('draws.table.status'),
      render: (d) => (
        <div className="flex flex-col items-start gap-1">
          <DrawStatusBadge status={d.status} />
          {d.settlementError && (
            <span className="text-[11px] font-medium text-danger-text">
              {t('draws.admin.balanceErrorBadge')}
            </span>
          )}
        </div>
      ),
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
      key: 'scheduledAt',
      header: t('draws.table.scheduled'),
      render: (d) => (
        <span className="text-xs text-text-muted">{formatDateTime(d.scheduledAt)}</span>
      ),
    },
    {
      key: 'actions',
      header: t('draws.table.actions'),
      render: (d) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="secondary" size="sm" onClick={() => setInspectDraw(d)}>
            {t('draws.actions.view')}
          </Button>
          {d.revealedSeed && (
            <Button variant="secondary" size="sm" onClick={() => setVerifyDraw(d)}>
              <ShieldCheck className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
            </Button>
          )}
          {d.status !== 'voided' && automationDeployed && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setVoidTarget(d);
                setVoidReason('');
              }}
              className="!text-danger-text !border-danger-border hover:!bg-danger-soft"
            >
              <Ban className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('draws.admin.voidButton')}</span>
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
      key: 'group',
      header: t('draws.table.group'),
      render: (l) => <span className="text-xs font-semibold text-text">{l.groupName || l.groupId}</span>,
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
      key: 'details',
      header: t('draws.logs.details'),
      render: (l) => <span className="text-xs text-text">{l.details}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-text">
          {t('draws.admin.title')}
        </h1>
        <p className="mt-1 text-sm text-text-muted">{t('draws.admin.subtitle')}</p>
      </div>

      {/* Automation not deployed banner */}
      {!automationDeployed && (
        <div className="flex items-start gap-3 rounded-xl border border-warning-border bg-warning-soft p-4 text-sm text-warning-text">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">{t('draws.automationNotDeployedBanner')}</p>
            <p className="mt-0.5 text-xs opacity-90">{t('draws.admin.deployInstructionsHint')}</p>
          </div>
        </div>
      )}

      {/* Stuck draws alert strip */}
      {stuckDraws.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger-border bg-danger-soft p-4 text-sm text-danger-text">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="font-semibold">
              {t('draws.admin.stuckAlertBanner', { count: stuckDraws.length })}
            </span>
          </div>
          <Button variant="secondary" size="sm" onClick={() => setActiveTab('stuck')}>
            {t('draws.admin.viewStuckButton')}
          </Button>
        </div>
      )}

      <Tabs
        items={[
          { id: 'overview', label: t('draws.admin.tabs.overview'), count: draws.length },
          { id: 'stuck', label: t('draws.admin.tabs.stuck'), count: stuckDraws.length },
          { id: 'logs', label: t('draws.admin.tabs.logs'), count: logs.length },
        ]}
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as AdminTab)}
        ariaLabel={t('draws.admin.title')}
      />

      {loading ? (
        <Skeleton variant="block" className="h-64" />
      ) : activeTab === 'overview' ? (
        <div className="space-y-4">
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('draws.admin.searchPlaceholder')}
              className="w-full max-w-xs rounded-xl border border-border bg-surface px-3.5 py-2 text-sm text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text"
            >
              <option value="all">{t('draws.admin.allStatuses')}</option>
              {[
                'scheduled',
                'attendance_open',
                'bidding_open',
                'closed',
                'drawn',
                'settled',
                'postponed_no_quorum',
                'postponed_no_bids',
                'voided',
              ].map((st) => (
                <option key={st} value={st}>
                  {t(`draws.status.${st}`)}
                </option>
              ))}
            </select>
            <select
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text"
            >
              <option value="all">{t('draws.admin.allModes')}</option>
              <option value="auction">{t('draws.mode.auction')}</option>
              <option value="lottery">{t('draws.mode.lottery')}</option>
              <option value="fixed_order">{t('draws.mode.fixed_order')}</option>
            </select>
          </div>

          <Card padding="none" className="overflow-hidden">
            <DataTable
              columns={drawColumns}
              data={filteredDraws}
              rowKey={(d) => `${d.groupId}_${d.month}`}
              emptyTitle={t('draws.empty.adminTitle')}
              emptyDescription={t('draws.empty.adminDesc')}
              caption={t('draws.admin.tabs.overview')}
            />
          </Card>
        </div>
      ) : activeTab === 'stuck' ? (
        <Card padding="none" className="overflow-hidden">
          <DataTable
            columns={drawColumns}
            data={stuckDraws}
            rowKey={(d) => `${d.groupId}_${d.month}`}
            emptyTitle={t('draws.admin.noStuckTitle')}
            emptyDescription={t('draws.admin.noStuckDesc')}
            caption={t('draws.admin.tabs.stuck')}
          />
        </Card>
      ) : (
        <Card padding="none" className="overflow-hidden">
          <DataTable
            columns={logColumns}
            data={logs}
            rowKey={(l) => l.id}
            emptyTitle={t('draws.logs.emptyTitle')}
            emptyDescription={t('draws.logs.emptyDesc')}
            caption={t('draws.admin.tabs.logs')}
          />
        </Card>
      )}

      {/* Inspect Draw Modal */}
      <Modal
        isOpen={Boolean(inspectDraw)}
        onClose={() => setInspectDraw(null)}
        title={
          inspectDraw
            ? `${inspectDraw.groupName || inspectDraw.groupId} — ${t('draws.cycleHeading', {
                month: inspectDraw.month,
              })}`
            : ''
        }
        size="lg"
      >
        {inspectDraw && (
          <DrawResultPanel
            draw={inspectDraw}
            onVerifyClick={() => {
              setVerifyDraw(inspectDraw);
            }}
          />
        )}
      </Modal>

      {/* Void Draw Modal (Admin Only, mandatory reason) */}
      <Modal
        isOpen={Boolean(voidTarget)}
        onClose={() => (voiding ? undefined : setVoidTarget(null))}
        title={t('draws.admin.voidModalTitle')}
        size="sm"
      >
        <form onSubmit={handleConfirmVoid} className="space-y-4">
          <p className="text-xs leading-relaxed text-text-muted">
            {t('draws.admin.voidModalDesc', {
              group: voidTarget?.groupName || voidTarget?.groupId || '—',
              month: voidTarget?.month ?? '—',
            })}
          </p>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-text">
              {t('draws.admin.voidReasonLabel')}
            </label>
            <textarea
              rows={3}
              required
              minLength={5}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder={t('draws.admin.voidReasonPlaceholder')}
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setVoidTarget(null)}
              disabled={voiding}
            >
              {t('draws.actions.cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={voiding}
              disabled={voidReason.trim().length < 5}
              className="!bg-danger !text-primary-contrast !border-danger"
            >
              {t('draws.admin.confirmVoidButton')}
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
