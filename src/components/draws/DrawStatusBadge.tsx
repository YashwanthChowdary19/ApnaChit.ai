import { useTranslation } from 'react-i18next';
import type { DrawStatus } from '../../types/draws';

export interface DrawStatusBadgeProps {
  status: DrawStatus;
  className?: string;
}

const STATUS_STYLE_MAP: Record<DrawStatus, string> = {
  scheduled: 'bg-primary-soft text-primary-text border-primary/25',
  attendance_open: 'bg-warning-soft text-warning-text border-warning-border',
  bidding_open: 'bg-success-soft text-success-text border-success-border',
  closed: 'bg-surface-muted text-text-muted border-border',
  drawn: 'bg-primary-soft text-primary-text border-primary/30',
  settled: 'bg-success-soft text-success-text border-success-border',
  postponed_no_quorum: 'bg-warning-soft text-warning-text border-warning-border',
  postponed_no_bids: 'bg-warning-soft text-warning-text border-warning-border',
  voided: 'bg-danger-soft text-danger-text border-danger-border',
};

const STATUS_DOT_MAP: Record<DrawStatus, string> = {
  scheduled: 'bg-primary',
  attendance_open: 'bg-warning',
  bidding_open: 'bg-success animate-pulse',
  closed: 'bg-text-muted',
  drawn: 'bg-primary',
  settled: 'bg-success',
  postponed_no_quorum: 'bg-warning',
  postponed_no_bids: 'bg-warning',
  voided: 'bg-danger',
};

/**
 * Theme-token-based status badge for all automated chit draw lifecycle states.
 */
export function DrawStatusBadge({ status, className = '' }: DrawStatusBadgeProps) {
  const { t } = useTranslation('dashboard');

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE_MAP[status]} ${className}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT_MAP[status]}`} aria-hidden="true" />
      <span>{t(`draws.status.${status}`)}</span>
    </span>
  );
}
