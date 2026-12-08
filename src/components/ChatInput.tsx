import { useEffect, useRef, type FormEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUp, Square } from 'lucide-react';
import { Button } from './Button';

export interface ChatInputProps {
  /** Controlled textarea value. */
  value: string;
  /** Change handler for textarea value. */
  onChange: (value: string) => void;
  /** Submit handler invoked when the user sends a non-empty message. */
  onSend: () => void;
  /** Cancel handler shown as a "Stop generating" button while streaming. */
  onStop?: () => void;
  /** Disables sending while a request is active. */
  isLoading: boolean;
  /** Placeholder text inside the textarea. */
  placeholder?: string;
}

const MAX_TEXTAREA_HEIGHT = 160;

/**
 * Auto-growing chat composer with dir="auto" for mixed-script/RTL input,
 * Enter-to-send, Shift+Enter newline, explicit "Stop generating" button,
 * and translated financial verification footer.
 */
export function ChatInput({
  value,
  onChange,
  onSend,
  onStop,
  isLoading,
  placeholder,
}: ChatInputProps) {
  const { t } = useTranslation('assistant');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const canSend = value.trim().length > 0 && !isLoading;
  const resolvedPlaceholder = placeholder ?? t('inputPlaceholder');

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT);
    el.style.height = `${nextHeight}px`;
  }, [value]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSend) return;
    onSend();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (canSend) {
        onSend();
      }
    }
  };

  return (
    <div className="border-t border-border bg-surface/95 backdrop-blur-xs px-3 sm:px-6 pt-3 pb-3 sm:pb-4">
      <div className="mx-auto max-w-3xl">
        {isLoading && onStop && (
          <div className="mb-2.5 flex justify-center">
            <Button
              variant="secondary"
              size="sm"
              onClick={onStop}
              leftIcon={<Square className="h-3.5 w-3.5 fill-current" />}
            >
              {t('stopGenerating')}
            </Button>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="relative flex items-end gap-2 rounded-2xl border border-border-strong bg-surface px-3 py-2 shadow-xs transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-focus-ring/20"
        >
          <label htmlFor="apnachit-chat-input" className="sr-only">
            {t('inputAriaLabel')}
          </label>
          <textarea
            id="apnachit-chat-input"
            ref={textareaRef}
            rows={1}
            dir="auto"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={resolvedPlaceholder}
            disabled={isLoading}
            aria-label={t('inputAriaLabel')}
            className="flex-1 resize-none bg-transparent py-2 ps-1 text-[15px] leading-6 text-text placeholder:text-text-muted focus:outline-none disabled:opacity-60 max-h-40"
          />

          <button
            type="submit"
            disabled={!canSend}
            aria-label={t('sendAriaLabel')}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-contrast hover:bg-primary-hover active:scale-95 transition-[background-color,transform,opacity] duration-150 disabled:bg-surface-muted disabled:text-text-muted disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface cursor-pointer"
          >
            <ArrowUp className="h-5 w-5" aria-hidden="true" />
          </button>
        </form>

        <p className="mt-2 text-center text-xs text-text-muted">
          {t('disclaimer')}
        </p>
      </div>
    </div>
  );
}
