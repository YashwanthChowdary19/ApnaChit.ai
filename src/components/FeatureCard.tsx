import type { ReactNode } from 'react';
import { Card } from './Card';

export interface FeatureCardProps {
  /** Leading feature icon. */
  icon: ReactNode;
  /** Concise capability title. */
  title: string;
  /** Plain, honest description without unverifiable claims. */
  description: string;
  /** Accent tint for the icon container. */
  tone?: 'navy' | 'emerald';
}

/**
 * Clean single-elevation feature card with subtle icon container and honest copy.
 */
export function FeatureCard({
  icon,
  title,
  description,
  tone = 'navy',
}: FeatureCardProps) {
  return (
    <Card padding="lg" interactive className="h-full flex flex-col">
      <div
        className={[
          'mb-5 flex h-11 w-11 items-center justify-center rounded-xl border',
          tone === 'emerald'
            ? 'bg-success-soft text-success-text border-success-border'
            : 'bg-primary-soft text-primary border-primary-soft-border',
        ].join(' ')}
        aria-hidden="true"
      >
        {icon}
      </div>
      <h3 className="font-display text-lg font-semibold tracking-tight text-text">
        {title}
      </h3>
      <p className="mt-2 text-sm sm:text-[15px] text-text-muted leading-relaxed">
        {description}
      </p>
    </Card>
  );
}
