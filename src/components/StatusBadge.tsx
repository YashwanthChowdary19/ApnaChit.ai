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
  label: string;
  classes: string;
  icon: typeof CheckCircle2;
}

const STATUS_STYLES: Record<StatusValue, StatusStyle> = {
  admin: {
    label: 'Admin',
    classes: 'bg-brand-50 text-brand-800 border-brand-200',
    icon: Shield,
  },
  organizer: {
    label: 'Organizer',
    classes: 'bg-accent-50 text-accent-800 border-accent-200',
    icon: UserCheck,
  },
  member: {
    label: 'Member',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: Users,
  },
  draft: {
    label: 'Draft',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: Clock,
  },
  open: {
    label: 'Open',
    classes: 'bg-brand-50 text-brand-800 border-brand-200',
    icon: CheckCircle2,
  },
  running: {
    label: 'Running',
    classes: 'bg-accent-50 text-accent-800 border-accent-200',
    icon: CheckCircle2,
  },
  completed: {
    label: 'Completed',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: CheckCircle2,
  },
  suspended: {
    label: 'Suspended',
    classes: 'bg-red-50 text-red-800 border-red-200',
    icon: PauseCircle,
  },
  pending: {
    label: 'Pending',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: Clock,
  },
  active: {
    label: 'Active',
    classes: 'bg-accent-50 text-accent-800 border-accent-200',
    icon: CheckCircle2,
  },
  approved: {
    label: 'Approved',
    classes: 'bg-accent-50 text-accent-800 border-accent-200',
    icon: CheckCircle2,
  },
  rejected: {
    label: 'Rejected',
    classes: 'bg-red-50 text-red-800 border-red-200',
    icon: XCircle,
  },
  removed: {
    label: 'Removed',
    classes: 'bg-slate-100 text-slate-600 border-slate-200',
    icon: Slash,
  },
  paid: {
    label: 'Paid',
    classes: 'bg-accent-50 text-accent-800 border-accent-200',
    icon: CheckCircle2,
  },
  partial: {
    label: 'Partial',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: Clock,
  },
  overdue: {
    label: 'Overdue',
    classes: 'bg-red-50 text-red-800 border-red-200',
    icon: AlertCircle,
  },
  processing: {
    label: 'Processing',
    classes: 'bg-brand-50 text-brand-800 border-brand-200',
    icon: Clock,
  },
  new: {
    label: 'New',
    classes: 'bg-brand-50 text-brand-800 border-brand-200',
    icon: AlertCircle,
  },
  'in-progress': {
    label: 'In progress',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: Clock,
  },
  resolved: {
    label: 'Resolved',
    classes: 'bg-accent-50 text-accent-800 border-accent-200',
    icon: CheckCircle2,
  },
  not_submitted: {
    label: 'Not submitted',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: AlertCircle,
  },
  needs_more_info: {
    label: 'More info needed',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: AlertCircle,
  },
  disabled: {
    label: 'Disabled',
    classes: 'bg-red-50 text-red-800 border-red-200',
    icon: Slash,
  },
  sent: {
    label: 'Sent',
    classes: 'bg-accent-50 text-accent-800 border-accent-200',
    icon: CheckCircle2,
  },
  failed: {
    label: 'Failed',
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
 * Semantic status indicator pairing an icon and explicit text label
 * (never relying on color alone for WCAG AA accessibility).
 */
export function StatusBadge({ status, label, className = '' }: StatusBadgeProps) {
  const key = status as StatusValue;
  const config = STATUS_STYLES[key] ?? {
    label: status || 'Unknown',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: Clock,
  };
  const Icon = config.icon;

  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        config.classes,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label ?? config.label}</span>
    </span>
  );
}
