import type { ReactNode } from 'react';

export interface EmptyStateProps {
  /** Leading icon rendered in a subtle surface container. */
  icon?: ReactNode;
  /** Primary heading explaining the current state. */
  title: string;
  /** Concise supporting explanation. */
  description?: string;
  /** Optional interactive content (buttons, starter prompts, etc.). */
  children?: ReactNode;
  /** Additional wrapper classes. */
  className?: string;
}

/**
 * Reusable empty state panel with clear hierarchy and optional actions.
 */
export function EmptyState({
  icon,
  title,
  description,
  children,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={[
        'flex flex-col items-center justify-center text-center px-4 py-8 sm:py-12',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {icon && (
        <div
          className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary border border-primary-soft-border"
          aria-hidden="true"
        >
          {icon}
        </div>
      )}
      <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-text">
        {title}
      </h2>
      {description && (
        <p className="mt-2.5 max-w-lg text-sm sm:text-base text-text-muted leading-relaxed">
          {description}
        </p>
      )}
      {children && <div className="mt-7 w-full">{children}</div>}
    </div>
  );
}
