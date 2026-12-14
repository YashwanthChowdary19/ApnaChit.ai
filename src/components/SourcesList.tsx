import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BookOpen, ChevronDown, ChevronUp, FileText } from 'lucide-react';
import { formatNumber } from '../lib/format';
import type { MessageSource } from '../types/rag';

export interface SourcesListProps {
  sources: MessageSource[];
}

/**
 * Collapsible "Sources (n)" list displayed below grounded RAG assistant messages.
 * Displays document title, category, optional page number, and snippet — never raw file links.
 */
export function SourcesList({ sources }: SourcesListProps) {
  const { t } = useTranslation(['assistant', 'dashboard']);
  const [isOpen, setIsOpen] = useState(false);

  if (!sources || sources.length === 0) return null;

  return (
    <div className="mt-2 w-full">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-text-muted hover:text-text hover:bg-surface-muted transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
      >
        <BookOpen className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
        <span>
          {t('assistant:sourcesToggle', {
            count: sources.length,
            formattedCount: formatNumber(sources.length),
          })}
        </span>
        {isOpen ? (
          <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        )}
      </button>

      {isOpen && (
        <ul
          className="mt-2 space-y-2 rounded-xl border border-border bg-surface p-3"
          aria-label={t('assistant:sourcesHeading')}
        >
          {sources.map((src, idx) => {
            const categoryLabel = src.category
              ? t(`dashboard:admin.knowledgeBase.categories.${src.category}`, {
                  defaultValue: src.category,
                })
              : null;

            return (
              <li
                key={`${src.chunkId}-${idx}`}
                className="rounded-lg border border-border bg-surface-subtle p-2.5 text-start"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary font-mono text-[11px] font-semibold">
                      {formatNumber(idx + 1)}
                    </span>
                    <FileText
                      className="h-3.5 w-3.5 shrink-0 text-text-muted"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold text-text truncate">
                      {src.docTitle}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {categoryLabel && (
                      <span className="rounded-md border border-border bg-surface px-1.5 py-0.5 text-[11px] font-medium text-text-muted">
                        {categoryLabel}
                      </span>
                    )}
                    {typeof src.page === 'number' && (
                      <span className="rounded-md border border-border bg-surface px-1.5 py-0.5 text-[11px] font-mono tabular-nums text-text-muted">
                        {t('assistant:sourcePage', { page: formatNumber(src.page) })}
                      </span>
                    )}
                  </div>
                </div>

                {src.snippet && (
                  <p className="mt-1.5 text-xs text-text-muted leading-relaxed line-clamp-3">
                    {src.snippet}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
