import { useEffect, useRef, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowUp, Square } from 'lucide-react';

export interface ChatInputProps {
  /** Controlled textarea value. */
  value: string;
  /** Change handler for textarea value. */
  onChange: (value: string) => void;
  /** Submit handler invoked when the user sends a non-empty message. */
  onSend: () => void;
  /** Optional cancel handler while waiting for a response. */
  onStop?: () => void;
  /** Disables sending while a request is active. */
  isLoading: boolean;
  /** Placeholder text inside the textarea. */
  placeholder?: string;
}

const MAX_TEXTAREA_HEIGHT = 160;

/**
 * Auto-growing chat composer with Enter-to-send, Shift+Enter newline,
 * accessible send/stop controls, and financial verification footer.
 */
export function ChatInput({
  value,
  onChange,
  onSend,
  onStop,
  isLoading,
  placeholder = 'Ask about chit fund auctions, dividends, schedules, or group setup…',
}: ChatInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const canSend = value.trim().length > 0 && !isLoading;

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
    <div className="border-t border-slate-200 bg-white/95 backdrop-blur-xs px-3 sm:px-6 pt-3 pb-3 sm:pb-4">
      <div className="mx-auto max-w-3xl">
        <form
          onSubmit={handleSubmit}
          className="relative flex items-end gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 shadow-xs transition-colors focus-within:border-brand-700 focus-within:ring-2 focus-within:ring-brand-700/15"
        >
          <label htmlFor="apnachit-chat-input" className="sr-only">
            Message ApnaChit Assistant
          </label>
          <textarea
            id="apnachit-chat-input"
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            disabled={isLoading}
            aria-label="Message ApnaChit Assistant"
            className="flex-1 resize-none bg-transparent py-2 pl-1 text-[15px] leading-6 text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:opacity-60 max-h-40"
          />

          {isLoading && onStop ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop generating response"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white hover:bg-slate-800 active:scale-95 transition-[background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 cursor-pointer"
            >
              <Square className="h-4 w-4 fill-current" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!canSend}
              aria-label="Send message"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-700 text-white hover:bg-brand-800 active:scale-95 transition-[background-color,transform,opacity] duration-150 disabled:bg-slate-200 disabled:text-slate-400 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 cursor-pointer"
            >
              <ArrowUp className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </form>

        <p className="mt-2 text-center text-xs text-slate-500">
          AI can make mistakes. Verify important financial details.
        </p>
      </div>
    </div>
  );
}
