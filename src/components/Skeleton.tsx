import type { HTMLAttributes } from 'react';

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  /** Visual shape preset for loading placeholders. */
  variant?: 'text' | 'metric' | 'block' | 'circle';
}

const VARIANT_CLASSES = {
  text: 'h-4 w-full rounded-md',
  metric: 'h-9 w-28 rounded-lg',
  block: 'h-24 w-full rounded-xl',
  circle: 'h-9 w-9 rounded-full',
};

/**
 * Subtle loading placeholder that respects prefers-reduced-motion.
 */
export function Skeleton({ variant = 'text', className = '', ...props }: SkeletonProps) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={[
        'bg-slate-200/80 animate-pulse',
        VARIANT_CLASSES[variant],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    />
  );
}
