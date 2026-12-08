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
 * locale-aware timestamp, safe Markdown formatting, and inline error recovery.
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
          <div className="flex h-[30px] w-[30px] items-center justify-center rounded-lg bg-brand-700 text-white">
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
            className="rounded-xl rounded-se-xs bg-brand-700 text-white px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap break-words shadow-xs"
          >
            {message.content}
          </div>
        ) : (
          <div
            dir="auto"
            className="rounded-xl rounded-ss-xs bg-surface-muted border border-slate-200/90 text-slate-900 px-4 py-3.5 text-[15px] leading-relaxed break-words w-full"
          >
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                h1: ({ children }) => (
                  <h3 className="font-display text-lg font-bold text-slate-950 mt-3 mb-2 first:mt-0">
                    {children}
                  </h3>
                ),
                h2: ({ children }) => (
                  <h4 className="font-display text-base font-bold text-slate-950 mt-3 mb-1.5 first:mt-0">
                    {children}
                  </h4>
                ),
                h3: ({ children }) => (
                  <h5 className="font-display text-sm font-semibold text-slate-950 mt-2.5 mb-1 first:mt-0">
                    {children}
                  </h5>
                ),
                p: ({ children }) => (
                  <p className="mb-2.5 last:mb-0 text-slate-800">{children}</p>
                ),
                strong: ({ children }) => (
                  <strong className="font-semibold text-slate-950">{children}</strong>
                ),
                ul: ({ children }) => (
                  <ul className="my-2 ms-5 list-disc space-y-1 text-slate-800">
                    {children}
                  </ul>
                ),
                ol: ({ children }) => (
                  <ol className="my-2 ms-5 list-decimal space-y-1 text-slate-800">
                    {children}
                  </ol>
                ),
                li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                table: ({ children }) => (
                  <div className="my-3 overflow-x-auto rounded-lg border border-slate-200 bg-white">
                    <table className="w-full border-collapse text-start text-sm">
                      {children}
                    </table>
                  </div>
                ),
                thead: ({ children }) => (
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                    {children}
                  </thead>
                ),
                th: ({ children }) => (
                  <th className="px-3 py-2 font-semibold">{children}</th>
                ),
                td: ({ children }) => (
                  <td className="px-3 py-2 border-t border-slate-100 text-slate-800 font-mono text-[13px] tabular-nums">
                    {children}
                  </td>
                ),
                code: ({ children, className }) => {
                  const isBlock = Boolean(className);
                  return isBlock ? (
                    <code
                      dir="ltr"
                      className="block overflow-x-auto rounded-lg bg-slate-900 text-slate-100 p-3 font-mono text-xs my-2 text-left"
                    >
                      {children}
                    </code>
                  ) : (
                    <code className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[13px] text-brand-900">
                      {children}
                    </code>
                  );
                },
                blockquote: ({ children }) => (
                  <blockquote className="my-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700">
                    {children}
                  </blockquote>
                ),
                hr: () => <hr className="my-3 border-slate-200" />,
              }}
            >
              {message.content}
            </ReactMarkdown>
          </div>
        )}

        {/* Metadata timestamp */}
        {timeLabel && (
          <div className="mt-1.5 px-1 flex items-center gap-1.5 text-xs text-slate-500">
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
