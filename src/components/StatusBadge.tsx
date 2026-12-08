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
  | 'failed';

interface StatusStyle {
  i18nKey: string;
  classes: string;
  icon: typeof CheckCircle2;
}

const STATUS_STYLES: Record<StatusValue, StatusStyle> = {
  admin: {
    i18nKey: 'status.admin',
    classes: 'bg-brand-50 text-brand-800 border-brand-200',
    icon: Shield,
  },
  organizer: {
    i18nKey: 'status.organizer',
    classes: 'bg-accent-50 text-accent-800 border-accent-200',
    icon: UserCheck,
  },
  member: {
    i18nKey: 'status.member',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: Users,
  },
  draft: {
    i18nKey: 'status.draft',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: Clock,
  },
  open: {
    i18nKey: 'status.open',
    classes: 'bg-brand-50 text-brand-800 border-brand-200',
    icon: CheckCircle2,
  },
  running: {
    i18nKey: 'status.running',
    classes: 'bg-accent-50 text-accent-800 border-accent-200',
    icon: CheckCircle2,
  },
  completed: {
    i18nKey: 'status.completed',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: CheckCircle2,
  },
  suspended: {
    i18nKey: 'status.suspended',
    classes: 'bg-red-50 text-red-800 border-red-200',
    icon: PauseCircle,
  },
  pending: {
    i18nKey: 'status.pending',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: Clock,
  },
  active: {
    i18nKey: 'status.active',
    classes: 'bg-accent-50 text-accent-800 border-accent-200',
    icon: CheckCircle2,
  },
  approved: {
    i18nKey: 'status.approved',
    classes: 'bg-accent-50 text-accent-800 border-accent-200',
    icon: CheckCircle2,
  },
  rejected: {
    i18nKey: 'status.rejected',
    classes: 'bg-red-50 text-red-800 border-red-200',
    icon: XCircle,
  },
  removed: {
    i18nKey: 'status.removed',
    classes: 'bg-slate-100 text-slate-600 border-slate-200',
    icon: Slash,
  },
  paid: {
    i18nKey: 'status.paid',
    classes: 'bg-accent-50 text-accent-800 border-accent-200',
    icon: CheckCircle2,
  },
  partial: {
    i18nKey: 'status.partial',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: Clock,
  },
  overdue: {
    i18nKey: 'status.overdue',
    classes: 'bg-red-50 text-red-800 border-red-200',
    icon: AlertCircle,
  },
  processing: {
    i18nKey: 'status.processing',
    classes: 'bg-brand-50 text-brand-800 border-brand-200',
    icon: Clock,
  },
  new: {
    i18nKey: 'status.new',
    classes: 'bg-brand-50 text-brand-800 border-brand-200',
    icon: AlertCircle,
  },
  'in-progress': {
    i18nKey: 'status.inProgress',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: Clock,
  },
  resolved: {
    i18nKey: 'status.resolved',
    classes: 'bg-accent-50 text-accent-800 border-accent-200',
    icon: CheckCircle2,
  },
  not_submitted: {
    i18nKey: 'status.notSubmitted',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: AlertCircle,
  },
  needs_more_info: {
    i18nKey: 'status.needsMoreInfo',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: AlertCircle,
  },
  disabled: {
    i18nKey: 'status.disabled',
    classes: 'bg-red-50 text-red-800 border-red-200',
    icon: Slash,
  },
  sent: {
    i18nKey: 'status.sent',
    classes: 'bg-accent-50 text-accent-800 border-accent-200',
    icon: CheckCircle2,
  },
  failed: {
    i18nKey: 'status.failed',
    classes: 'bg-red-50 text-red-800 border-red-200',
    icon: XCircle,
  },
};

export interface StatusBadgeProps {
  status: string;
  label?: string;
  className?: string;
}

/**
 * Semantic status indicator pairing an icon and translated text label
 * while keeping underlying Firestore status values in English.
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
        config?.classes ?? 'bg-slate-100 text-slate-700 border-slate-200',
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
