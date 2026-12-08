import {
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Eye,
  HeartHandshake,
  Lock,
  Scale,
  ShieldCheck,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { ValueIconKey } from '../types/siteContent';
import { Card } from './Card';

export const VALUE_ICON_MAP: Record<ValueIconKey, LucideIcon> = {
  eye: Eye,
  shield: ShieldCheck,
  sparkles: Sparkles,
  clipboard: ClipboardCheck,
  scale: Scale,
  users: Users,
  heart: HeartHandshake,
  lock: Lock,
  compass: Compass,
  check: CheckCircle2,
};

export interface ValueCardProps {
  icon: ValueIconKey;
  title: string;
  description: string;
  tone?: 'navy' | 'emerald';
  /** Apply dir="auto" when rendering admin-entered freeform text. */
  autoDirection?: boolean;
}

/**
 * Reusable core value card with clean hairline border and accessible icon framing.
 */
export function ValueCard({
  icon,
  title,
  description,
  tone = 'navy',
  autoDirection = false,
}: ValueCardProps) {
  const Icon = VALUE_ICON_MAP[icon] ?? ShieldCheck;
  const dirAttr = autoDirection ? 'auto' : undefined;

  return (
    <Card padding="lg" interactive className="h-full flex flex-col">
      <div
        className={[
          'mb-5 flex h-11 w-11 items-center justify-center rounded-xl border shrink-0',
          tone === 'emerald'
            ? 'bg-accent-50 text-accent-700 border-accent-100'
            : 'bg-brand-50 text-brand-700 border-brand-100',
        ].join(' ')}
        aria-hidden="true"
      >
        <Icon className="h-5 w-5" />
      </div>
      <h3
        dir={dirAttr}
        className="font-display text-lg font-semibold tracking-tight text-slate-900 text-start"
      >
        {title}
      </h3>
      {description && (
        <p
          dir={dirAttr}
          className="mt-2 text-sm sm:text-[15px] text-slate-600 leading-relaxed text-start"
        >
          {description}
        </p>
      )}
    </Card>
  );
}
