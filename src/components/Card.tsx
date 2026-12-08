import type { HTMLAttributes, ReactNode } from 'react';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Surface padding density. */
  padding?: 'none' | 'sm' | 'md' | 'lg';
  /** Enables subtle hover border and lift elevation for interactive containers. */
  interactive?: boolean;
  children: ReactNode;
}

const PADDING_CLASSES = {
  none: '',
  sm: 'p-4',
  md: 'p-6',
  lg: 'p-6 sm:p-8',
};

/**
 * Single-elevation container card with rounded-2xl corners and theme-aware surface/border/shadow.
 */
export function Card({
  padding = 'md',
  interactive = false,
  className = '',
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={[
        'rounded-2xl bg-surface border border-border shadow-card',
        interactive
          ? 'transition-[border-color,box-shadow,transform] duration-200 ease-out hover:border-border-strong hover:shadow-card-hover hover:-translate-y-0.5'
          : '',
        PADDING_CLASSES[padding],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {children}
    </div>
  );
}
