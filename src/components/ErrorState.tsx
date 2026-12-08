import { useTranslation } from 'react-i18next';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from './Button';

export interface ErrorStateProps {
  /** Short explicit error heading (never rely on color alone). */
  title?: string;
  /** User-facing explanation of what failed. */
  message: string;
  /** Optional small diagnostic details line (never contains secrets). */
  details?: string;
  /** Callback invoked when the user clicks Retry. */
  onRetry?: () => void;
  /** Label for the retry action button. */
  retryLabel?: string;
  /** Compact inline layout for chat messages and banners. */
  compact?: boolean;
  className?: string;
}

/**
 * Accessible error state with explicit icon + label signaling and optional Retry button.
 */
export function ErrorState({
  title,
  message,
  details,
  onRetry,
  retryLabel,
  compact = false,
  className = '',
}: ErrorStateProps) {
  const { t } = useTranslation(['common', 'errors']);
  const resolvedTitle = title ?? t('errors:genericTitle');
  const resolvedRetryLabel = retryLabel ?? t('common:actions.retry');

  if (compact) {
    return (
      <div
        role="alert"
        className={[
          'flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger-border bg-danger-soft px-4 py-3 text-sm text-danger-text',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <AlertCircle className="h-4 w-4 text-danger-text shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0">
            <div>
              <span className="font-semibold">{resolvedTitle}: </span>
              <span>{message}</span>
            </div>
            {details && (
              <p className="mt-1 text-xs opacity-90 break-words font-mono">
                {t('common:detailsPrefix')} {details}
              </p>
            )}
          </div>
        </div>
        {onRetry && (
          <Button
            variant="secondary"
            size="sm"
            onClick={onRetry}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            className="border-danger-border text-danger-text hover:bg-surface"
          >
            {resolvedRetryLabel}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div
      role="alert"
      className={[
        'rounded-2xl border border-danger-border bg-danger-soft p-6 text-center',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-surface text-danger-text border border-danger-border">
        <AlertCircle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="font-display text-base font-semibold text-danger-text">
        {resolvedTitle}
      </h3>
      <p className="mt-1.5 text-sm text-danger-text/90 max-w-md mx-auto leading-relaxed">
        {message}
      </p>
      {onRetry && (
        <div className="mt-4">
          <Button
            variant="secondary"
            size="sm"
            onClick={onRetry}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            className="border-danger-border text-danger-text hover:bg-surface"
          >
            {resolvedRetryLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
