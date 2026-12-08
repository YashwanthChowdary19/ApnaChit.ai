import type { ReactNode } from 'react';

export const INPUT_CLASS =
  'w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-text placeholder:text-text-muted transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25 disabled:bg-surface-muted disabled:text-text-muted disabled:cursor-not-allowed';

export const SELECT_CLASS =
  'w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-text transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25 disabled:bg-surface-muted disabled:text-text-muted disabled:cursor-not-allowed';

export const TEXTAREA_CLASS =
  'w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-text placeholder:text-text-muted transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25 disabled:bg-surface-muted disabled:text-text-muted disabled:cursor-not-allowed resize-y';

export interface FormFieldProps {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}

/**
 * Accessible form field wrapper with associated label, hint, and inline validation message.
 */
export function FormField({
  id,
  label,
  required = false,
  hint,
  error,
  children,
  className = '',
}: FormFieldProps) {
  return (
    <div className={className}>
      <label
        htmlFor={id}
        className="block text-sm font-medium text-text mb-1.5"
      >
        {label}
        {required && (
          <span className="ms-0.5 text-danger-text" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {error ? (
        <p role="alert" className="mt-1.5 text-xs font-medium text-danger-text">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1.5 text-xs text-text-muted">{hint}</p>
      )}
    </div>
  );
}
