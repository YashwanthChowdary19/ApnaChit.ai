import { useTranslation } from 'react-i18next';
import { BrandMark } from './BrandMark';

export interface TypingIndicatorProps {
  /** Screen-reader label announcing assistant activity. */
  label?: string;
}

/**
 * Accessible animated typing indicator shown while waiting for the assistant reply.
 */
export function TypingIndicator({ label }: TypingIndicatorProps) {
  const { t } = useTranslation('assistant');
  const resolvedLabel = label ?? t('typingLabel');

  return (
    <div
      className="flex items-start gap-3"
      role="status"
      aria-live="polite"
      aria-label={resolvedLabel}
    >
      <div className="mt-0.5 shrink-0" aria-hidden="true">
        <BrandMark size={30} />
      </div>
      <div className="rounded-2xl rounded-ss-xs bg-surface-muted border border-border px-4 py-3.5 inline-flex items-center gap-1.5">
        <span className="typing-dot h-2 w-2 rounded-full bg-text-muted" aria-hidden="true" />
        <span className="typing-dot h-2 w-2 rounded-full bg-text-muted" aria-hidden="true" />
        <span className="typing-dot h-2 w-2 rounded-full bg-text-muted" aria-hidden="true" />
        <span className="sr-only">{resolvedLabel}</span>
      </div>
    </div>
  );
}
