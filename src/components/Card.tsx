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
 * Single-elevation container card with hairline border and rounded-xl corners.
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
        'rounded-xl bg-white border border-slate-200 shadow-card',
        interactive
          ? 'transition-[border-color,box-shadow,transform] duration-200 ease-out hover:border-slate-300 hover:shadow-card-hover hover:-translate-y-0.5'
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
