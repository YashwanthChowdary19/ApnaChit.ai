import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Mail, User } from 'lucide-react';
import { formatChatTimestamp, useFormatSettings } from '../lib/format';
import type { ChatMessage } from '../types/api';
import { BrandMark } from './BrandMark';
import { ErrorState } from './ErrorState';
import { SourcesList } from './SourcesList';

export interface ChatMessageBubbleProps {
  /** The chat message object to display. */
  message: ChatMessage;
  /** Optional retry callback displayed when the message failed. */
  onRetry?: () => void;
  /** Starter prompts shown inline beneath friendly greeting replies. */
  starterPrompts?: string[];
  /** Called when the user clicks an inline starter prompt. */
  onSelectPrompt?: (prompt: string) => void;
  /** Disables inline starter prompts while the assistant is busy. */
  isAssistantBusy?: boolean;
}

/**
 * Renders a user or assistant chat message with avatar, dir="auto" text direction,
 * locale-aware timestamp, safe theme-aware Markdown formatting, RAG citations,
 * /contact link on knowledge gaps, starter prompts on greetings, and inline error recovery.
 */
export function ChatMessageBubble({
  message,
  onRetry,
  starterPrompts,
  onSelectPrompt,
  isAssistantBusy = false,
}: ChatMessageBubbleProps) {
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
          <div className="w-full">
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

              {/* Contact CTA when the question is a chit fund query not yet in the KB */}
              {message.answerType === 'no_kb_match' && (
                <div className="mt-3 pt-3 border-t border-border">
                  <Link
                    to="/contact"
                    className="inline-flex items-center gap-2 rounded-lg border border-primary-soft-border bg-primary-soft px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary hover:text-primary-contrast transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                  >
                    <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t('assistant:contactTeamLink')}</span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 rtl:-scale-x-100" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </div>

            {/* Inline starter prompts beneath friendly greetings */}
            {message.answerType === 'greeting' &&
              starterPrompts &&
              starterPrompts.length > 0 &&
              onSelectPrompt && (
                <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={isAssistantBusy}
                      onClick={() => onSelectPrompt(prompt)}
                      className="group flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-start text-xs font-medium text-text hover:border-primary hover:bg-primary-soft hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring disabled:opacity-50 disabled:pointer-events-none"
                    >
                      <span className="leading-snug">{prompt}</span>
                      <ArrowUpRight
                        className="h-3.5 w-3.5 shrink-0 text-text-muted group-hover:text-primary rtl:-scale-x-100"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              )}

            {/* Collapsible grounded sources list */}
            {message.sources && message.sources.length > 0 && (
              <SourcesList sources={message.sources} />
            )}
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
