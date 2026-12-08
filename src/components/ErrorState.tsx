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
          'flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-900',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0">
            <div>
              <span className="font-semibold text-red-950">{resolvedTitle}: </span>
              <span className="text-red-800">{message}</span>
            </div>
            {details && (
              <p className="mt-1 text-xs text-red-700/85 break-words font-mono">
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
            className="border-red-300 text-red-900 hover:bg-red-100/70"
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
        'rounded-xl border border-red-200 bg-red-50/70 p-6 text-center',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-red-100 text-red-700">
        <AlertCircle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="font-display text-base font-semibold text-red-950">
        {resolvedTitle}
      </h3>
      <p className="mt-1.5 text-sm text-red-800 max-w-md mx-auto leading-relaxed">
        {message}
      </p>
      {onRetry && (
        <div className="mt-4">
          <Button
            variant="secondary"
            size="sm"
            onClick={onRetry}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            className="border-red-300 text-red-900 hover:bg-red-100/70"
          >
            {resolvedRetryLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
