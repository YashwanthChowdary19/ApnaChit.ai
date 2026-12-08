import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useTranslation } from 'react-i18next';
import { User } from 'lucide-react';
import { formatChatTimestamp, useFormatSettings } from '../lib/format';
import type { ChatMessage } from '../types/api';
import { BrandMark } from './BrandMark';
import { ErrorState } from './ErrorState';

export interface ChatMessageBubbleProps {
  /** The chat message object to display. */
  message: ChatMessage;
  /** Optional retry callback displayed when the message failed. */
  onRetry?: () => void;
}

/**
 * Renders a user or assistant chat message with avatar, dir="auto" text direction,
 * locale-aware timestamp, safe theme-aware Markdown formatting, and inline error recovery.
 */
export function ChatMessageBubble({ message, onRetry }: ChatMessageBubbleProps) {
  const { t } = useTranslation(['assistant', 'common']);
  useFormatSettings();
  const isUser = message.role === 'user';
  const timeLabel = formatChatTimestamp(message.timestamp);

  return (
    <article
      className={[
        'flex items-start gap-3',
        isUser ? 'flex-row-reverse' : 'flex-row',
      ].join(' ')}
      aria-label={isUser ? t('assistant:yourMessageAria') : t('assistant:assistantResponseAria')}
    >
      {/* Avatar */}
      <div className="mt-0.5 shrink-0" aria-hidden="true">
        {isUser ? (
          <div className="flex h-[30px] w-[30px] items-center justify-center rounded-lg bg-primary text-primary-contrast">
            <User className="h-4 w-4" />
          </div>
        ) : (
          <BrandMark size={30} />
        )}
      </div>

      {/* Bubble + metadata */}
      <div
        className={[
          'flex flex-col max-w-[85%] sm:max-w-[78%] min-w-0',
          isUser ? 'items-end' : 'items-start',
        ].join(' ')}
      >
        {message.status === 'error' ? (
          <ErrorState
            compact
            title={t('assistant:responseFailed')}
            message={message.errorMessage ?? t('assistant:fallbackError')}
            details={message.errorDetails}
            onRetry={onRetry}
            retryLabel={t('common:actions.retry')}
            className="w-full"
          />
        ) : isUser ? (
          <div
            dir="auto"
            className="rounded-2xl rounded-se-xs bg-primary text-primary-contrast px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap break-words shadow-xs"
          >
            {message.content}
          </div>
        ) : (
          <div
            dir="auto"
            className="rounded-2xl rounded-ss-xs bg-surface-muted border border-border text-text px-4 py-3.5 text-[15px] leading-relaxed break-words w-full"
          >
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                h1: ({ children }) => (
                  <h3 className="font-display text-lg font-bold text-text mt-3 mb-2 first:mt-0">
                    {children}
                  </h3>
                ),
                h2: ({ children }) => (
                  <h4 className="font-display text-base font-bold text-text mt-3 mb-1.5 first:mt-0">
                    {children}
                  </h4>
                ),
                h3: ({ children }) => (
                  <h5 className="font-display text-sm font-semibold text-text mt-2.5 mb-1 first:mt-0">
                    {children}
                  </h5>
                ),
                p: ({ children }) => (
                  <p className="mb-2.5 last:mb-0 text-text">{children}</p>
                ),
                strong: ({ children }) => (
                  <strong className="font-semibold text-text">{children}</strong>
                ),
                ul: ({ children }) => (
                  <ul className="my-2 ms-5 list-disc space-y-1 text-text">
                    {children}
                  </ul>
                ),
                ol: ({ children }) => (
                  <ol className="my-2 ms-5 list-decimal space-y-1 text-text">
                    {children}
                  </ol>
                ),
                li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                table: ({ children }) => (
                  <div className="my-3 overflow-x-auto rounded-xl border border-border bg-surface">
                    <table className="w-full border-collapse text-start text-sm">
                      {children}
                    </table>
                  </div>
                ),
                thead: ({ children }) => (
                  <thead className="bg-surface-muted border-b border-border text-text">
                    {children}
                  </thead>
                ),
                th: ({ children }) => (
                  <th className="px-3 py-2 font-semibold">{children}</th>
                ),
                td: ({ children }) => (
                  <td className="px-3 py-2 border-t border-border text-text font-mono text-[13px] tabular-nums">
                    {children}
                  </td>
                ),
                code: ({ children, className }) => {
                  const isBlock = Boolean(className);
                  return isBlock ? (
                    <code
                      dir="ltr"
                      className="block overflow-x-auto rounded-xl border border-border bg-code-bg text-code-text p-3 font-mono text-xs my-2 text-left"
                    >
                      {children}
                    </code>
                  ) : (
                    <code className="rounded bg-primary-soft border border-primary-soft-border px-1.5 py-0.5 font-mono text-[13px] text-primary">
                      {children}
                    </code>
                  );
                },
                blockquote: ({ children }) => (
                  <blockquote className="my-2.5 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-text-muted">
                    {children}
                  </blockquote>
                ),
                hr: () => <hr className="my-3 border-border" />,
              }}
            >
              {message.content}
            </ReactMarkdown>
          </div>
        )}

        {/* Metadata timestamp */}
        {timeLabel && (
          <div className="mt-1.5 px-1 flex items-center gap-1.5 text-xs text-text-muted">
            <span>{isUser ? t('assistant:youLabel') : t('assistant:assistantLabel')}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={message.timestamp} className="font-mono tabular-nums">
              {timeLabel}
            </time>
          </div>
        )}
      </div>
    </article>
  );
}
