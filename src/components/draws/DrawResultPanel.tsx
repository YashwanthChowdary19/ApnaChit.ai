import { AlertTriangle, Download, HelpCircle, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { downloadDrawMinutesPdf } from '../../lib/drawMinutesPdf';
import { formatCurrency, formatDateTime, useFormatSettings } from '../../lib/format';
import type { Group } from '../../types/dashboard';
import type { Draw, DrawMinutesRecord } from '../../types/draws';
import { Button } from '../Button';
import { DrawStatusBadge } from './DrawStatusBadge';

export interface DrawResultPanelProps {
  draw: Draw;
  group?: Group | null;
  minutes?: DrawMinutesRecord | null;
  onVerifyClick: () => void;
}

/**
 * Displays settled/drawn cycle financials using Chit Funds (Amendment) Act, 2019 terminology
 * (Gross chit amount, Share of discount, Net chit amount) with accessible tooltips for legacy terms.
 */
export function DrawResultPanel({
  draw,
  group,
  minutes,
  onVerifyClick,
}: DrawResultPanelProps) {
  useFormatSettings();
  const { t } = useTranslation('dashboard');

  const fmt = (v: number | null) => (typeof v === 'number' ? formatCurrency(v) : '—');

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-text">
              {t('draws.result.title', { month: draw.month })}
            </h3>
            <DrawStatusBadge status={draw.status} />
          </div>
          <p className="mt-1 text-xs text-text-muted">
            {t('draws.result.winnerLine', {
              winner: draw.winnerName || '—',
              method: draw.methodUsed ? t(`draws.method.${draw.methodUsed}`) : '—',
            })}
            {draw.settledAt ? ` · ${formatDateTime(draw.settledAt)}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {draw.revealedSeed && (
            <Button variant="secondary" size="sm" onClick={onVerifyClick}>
              <ShieldCheck className="h-4 w-4 text-success-text" aria-hidden="true" />
              <span>{t('draws.verify.button')}</span>
            </Button>
          )}
          {draw.status === 'settled' && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => downloadDrawMinutesPdf({ draw, group, minutes })}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{t('draws.minutes.downloadPdf')}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Commission shortfall warning when winningDiscount < foremanCommission */}
      {draw.hasCommissionShortfall && (
        <div className="flex items-start gap-2.5 rounded-xl border border-warning-border bg-warning-soft p-3 text-xs text-warning-text">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {t('draws.result.shortfallWarning', {
              shortfall: formatCurrency(draw.commissionShortfallRupees),
            })}
          </span>
        </div>
      )}

      {/* Settlement error alert */}
      {draw.settlementError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-danger-border bg-danger-soft p-3 text-xs text-danger-text">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{draw.settlementError}</span>
        </div>
      )}

      {/* Financial breakdown grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface-muted p-3">
          <div className="text-xs text-text-muted">{t('draws.terms.grossChitAmount')}</div>
          <div className="mt-1 text-base font-bold tabular-nums text-text">
            {fmt(draw.grossChitAmount)}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface-muted p-3">
          <div className="text-xs text-text-muted">{t('draws.terms.winningDiscount')}</div>
          <div className="mt-1 text-base font-bold tabular-nums text-text">
            {fmt(draw.winningDiscount)}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface-muted p-3">
          <div className="flex items-center gap-1 text-xs text-text-muted">
            <span>{t('draws.terms.netChitAmount')}</span>
            <span
              title={t('draws.terms.netChitTooltip')}
              className="inline-flex cursor-help text-text-muted"
              aria-label={t('draws.terms.netChitTooltip')}
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-1 text-base font-bold tabular-nums text-primary-text">
            {fmt(draw.netChitAmount)}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface-muted p-3">
          <div className="text-xs text-text-muted">{t('draws.terms.foremanCommission')}</div>
          <div className="mt-1 text-base font-bold tabular-nums text-text">
            {fmt(draw.foremanCommission)}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface-muted p-3">
          <div className="flex items-center gap-1 text-xs text-text-muted">
            <span>{t('draws.terms.shareOfDiscount')}</span>
            <span
              title={t('draws.terms.shareOfDiscountTooltip')}
              className="inline-flex cursor-help text-text-muted"
              aria-label={t('draws.terms.shareOfDiscountTooltip')}
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-1 text-base font-bold tabular-nums text-success-text">
            {fmt(draw.shareOfDiscountPerMember)}
          </div>
          {typeof draw.remainderRupees === 'number' && draw.remainderRupees > 0 && (
            <div className="mt-0.5 text-[11px] text-text-muted">
              {t('draws.terms.ledgerRemainder', { amount: formatCurrency(draw.remainderRupees) })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-border bg-surface-muted p-3">
          <div className="text-xs text-text-muted">{t('draws.terms.netInstallment')}</div>
          <div className="mt-1 text-base font-bold tabular-nums text-text">
            {fmt(draw.netPaymentPerMember)}
          </div>
        </div>
      </div>

      {/* Commit-reveal audit strip */}
      {draw.commitHash && (
        <div className="rounded-xl border border-border bg-surface-muted px-3.5 py-2.5 text-xs space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-text-muted">{t('draws.verify.commitHashLabel')}</span>
            <code className="font-mono text-[11px] text-text">
              {draw.commitHash.slice(0, 24)}…
            </code>
          </div>
          {draw.resultHash && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-text-muted">{t('draws.verify.resultHashLabel')}</span>
              <code className="font-mono text-[11px] text-text">
                {draw.resultHash.slice(0, 24)}…
              </code>
            </div>
          )}
        </div>
      )}

      {draw.status === 'voided' && draw.voidReason && (
        <div className="rounded-xl border border-danger-border bg-danger-soft p-3 text-xs text-danger-text">
          <strong>{t('draws.admin.voidReasonLabel')}: </strong>
          {draw.voidReason}
        </div>
      )}
    </div>
  );
}
