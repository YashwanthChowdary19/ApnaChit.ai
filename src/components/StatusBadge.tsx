import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  PauseCircle,
  Shield,
  Slash,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';

export type StatusValue =
  | 'admin'
  | 'organizer'
  | 'member'
  | 'draft'
  | 'open'
  | 'running'
  | 'completed'
  | 'suspended'
  | 'pending'
  | 'active'
  | 'rejected'
  | 'removed'
  | 'paid'
  | 'partial'
  | 'overdue'
  | 'processing'
  | 'new'
  | 'in-progress'
  | 'resolved'
  | 'approved'
  | 'not_submitted'
  | 'needs_more_info'
  | 'disabled'
  | 'sent'
  | 'failed'
  | 'ready';

interface StatusStyle {
  i18nKey: string;
  classes: string;
  icon: typeof CheckCircle2;
}

const PRIMARY_BADGE = 'bg-primary-soft text-primary border-primary-soft-border';
const SUCCESS_BADGE = 'bg-success-soft text-success-text border-success-border';
const WARNING_BADGE = 'bg-warning-soft text-warning-text border-warning-border';
const DANGER_BADGE = 'bg-danger-soft text-danger-text border-danger-border';
const INFO_BADGE = 'bg-info-soft text-info-text border-info-border';
const NEUTRAL_BADGE = 'bg-surface-muted text-text-muted border-border';

const STATUS_STYLES: Record<StatusValue, StatusStyle> = {
  admin: {
    i18nKey: 'status.admin',
    classes: PRIMARY_BADGE,
    icon: Shield,
  },
  organizer: {
    i18nKey: 'status.organizer',
    classes: SUCCESS_BADGE,
    icon: UserCheck,
  },
  member: {
    i18nKey: 'status.member',
    classes: NEUTRAL_BADGE,
    icon: Users,
  },
  draft: {
    i18nKey: 'status.draft',
    classes: NEUTRAL_BADGE,
    icon: Clock,
  },
  open: {
    i18nKey: 'status.open',
    classes: INFO_BADGE,
    icon: CheckCircle2,
  },
  running: {
    i18nKey: 'status.running',
    classes: SUCCESS_BADGE,
    icon: CheckCircle2,
  },
  completed: {
    i18nKey: 'status.completed',
    classes: NEUTRAL_BADGE,
    icon: CheckCircle2,
  },
  suspended: {
    i18nKey: 'status.suspended',
    classes: DANGER_BADGE,
    icon: PauseCircle,
  },
  pending: {
    i18nKey: 'status.pending',
    classes: WARNING_BADGE,
    icon: Clock,
  },
  active: {
    i18nKey: 'status.active',
    classes: SUCCESS_BADGE,
    icon: CheckCircle2,
  },
  approved: {
    i18nKey: 'status.approved',
    classes: SUCCESS_BADGE,
    icon: CheckCircle2,
  },
  rejected: {
    i18nKey: 'status.rejected',
    classes: DANGER_BADGE,
    icon: XCircle,
  },
  removed: {
    i18nKey: 'status.removed',
    classes: NEUTRAL_BADGE,
    icon: Slash,
  },
  paid: {
    i18nKey: 'status.paid',
    classes: SUCCESS_BADGE,
    icon: CheckCircle2,
  },
  partial: {
    i18nKey: 'status.partial',
    classes: WARNING_BADGE,
    icon: Clock,
  },
  overdue: {
    i18nKey: 'status.overdue',
    classes: DANGER_BADGE,
    icon: AlertCircle,
  },
  processing: {
    i18nKey: 'status.processing',
    classes: INFO_BADGE,
    icon: Clock,
  },
  new: {
    i18nKey: 'status.new',
    classes: INFO_BADGE,
    icon: AlertCircle,
  },
  'in-progress': {
    i18nKey: 'status.inProgress',
    classes: WARNING_BADGE,
    icon: Clock,
  },
  resolved: {
    i18nKey: 'status.resolved',
    classes: SUCCESS_BADGE,
    icon: CheckCircle2,
  },
  not_submitted: {
    i18nKey: 'status.notSubmitted',
    classes: NEUTRAL_BADGE,
    icon: AlertCircle,
  },
  needs_more_info: {
    i18nKey: 'status.needsMoreInfo',
    classes: WARNING_BADGE,
    icon: AlertCircle,
  },
  disabled: {
    i18nKey: 'status.disabled',
    classes: DANGER_BADGE,
    icon: Slash,
  },
  sent: {
    i18nKey: 'status.sent',
    classes: SUCCESS_BADGE,
    icon: CheckCircle2,
  },
  failed: {
    i18nKey: 'status.failed',
    classes: DANGER_BADGE,
    icon: XCircle,
  },
  ready: {
    i18nKey: 'status.ready',
    classes: SUCCESS_BADGE,
    icon: CheckCircle2,
  },
};

export interface StatusBadgeProps {
  status: string;
  label?: string;
  className?: string;
}

/**
 * Semantic status indicator pairing an icon and translated text label
 * with WCAG AA contrast across Modern Blue, Dark Gold, and Minimal White themes.
 */
export function StatusBadge({ status, label, className = '' }: StatusBadgeProps) {
  const { t } = useTranslation('common');
  const key = status as StatusValue;
  const config = STATUS_STYLES[key];
  const Icon = config?.icon ?? Clock;
  const resolvedLabel =
    label ?? (config ? t(config.i18nKey) : status || t('status.unknown'));

  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-xs font-medium leading-snug',
        config?.classes ?? NEUTRAL_BADGE,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{resolvedLabel}</span>
    </span>
  );
}
