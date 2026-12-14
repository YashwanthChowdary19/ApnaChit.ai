import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, Hash, Search, X } from 'lucide-react';
import { formatNumber } from '../lib/format';
import { fetchDocumentChunks } from '../lib/knowledgeBaseApi';
import type { KnowledgeChunk, KnowledgeDocument } from '../types/rag';
import { ErrorState } from './ErrorState';
import { Skeleton } from './Skeleton';

export interface ChunkViewerProps {
  document: KnowledgeDocument | null;
  onClose: () => void;
}

/**
 * Accessible slide-over drawer showing indexed chunks, page numbers, and character counts
 * for a selected knowledge base document.
 */
export function ChunkViewer({ document: docItem, onClose }: ChunkViewerProps) {
  const { t } = useTranslation(['dashboard', 'common']);
  const [chunks, setChunks] = useState<KnowledgeChunk[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!docItem) return;
    let active = true;
    setIsLoading(true);
    setError(null);
    setSearchQuery('');

    fetchDocumentChunks(docItem.id)
      .then((loaded) => {
        if (!active) return;
        setChunks(loaded);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load chunks.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [docItem]);

  useEffect(() => {
    if (!docItem) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const prevOverflow = window.document.body.style.overflow;
    window.document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [docItem, onClose]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return chunks;
    return chunks.filter((c) => c.text.toLowerCase().includes(q));
  }, [chunks, searchQuery]);

  if (!docItem) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={t('dashboard:admin.knowledgeBase.chunkViewer.title', {
        title: docItem.title,
      })}
    >
      <div
        className="fixed inset-0 backdrop-blur-[1px]"
        style={{ backgroundColor: 'var(--overlay-backdrop)' }}
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col border-s border-border bg-surface text-text shadow-card-hover">
        {/* Drawer header */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-primary">
              <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t(`dashboard:admin.knowledgeBase.categories.${docItem.category}`)}</span>
            </div>
            <h2 className="mt-1 font-display text-lg font-semibold text-text truncate">
              {docItem.title}
            </h2>
            <p className="mt-0.5 text-xs text-text-muted font-mono tabular-nums">
              {t('dashboard:admin.knowledgeBase.chunkViewer.summary', {
                chunks: formatNumber(chunks.length || docItem.chunkCount),
                chars: formatNumber(docItem.charCount),
              })}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('common:actions.close')}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-muted hover:text-text cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Search chunks */}
        <div className="border-b border-border bg-surface-subtle px-5 py-3 sm:px-6">
          <div className="relative">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('dashboard:admin.knowledgeBase.chunkViewer.searchPlaceholder')}
              aria-label={t('dashboard:admin.knowledgeBase.chunkViewer.searchPlaceholder')}
              className="w-full rounded-xl border border-border-strong bg-surface py-2 ps-9 pe-3 text-sm text-text placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
            />
          </div>
        </div>

        {/* Chunk list */}
        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 space-y-3">
          {isLoading ? (
            <div className="space-y-3" role="status">
              <Skeleton variant="block" className="h-28" />
              <Skeleton variant="block" className="h-28" />
              <Skeleton variant="block" className="h-28" />
            </div>
          ) : error ? (
            <ErrorState
              title={t('dashboard:admin.knowledgeBase.chunkViewer.loadError')}
              message={error}
            />
          ) : filtered.length === 0 ? (
            <p className="py-10 text-center text-sm text-text-muted">
              {t('dashboard:admin.knowledgeBase.chunkViewer.empty')}
            </p>
          ) : (
            filtered.map((chunk) => (
              <article
                key={chunk.id}
                className="rounded-xl border border-border bg-surface-subtle p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 mb-2.5 text-xs text-text-muted">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-md bg-primary-soft px-2 py-0.5 font-mono text-xs font-semibold text-primary tabular-nums">
                      <Hash className="h-3 w-3" aria-hidden="true" />
                      {formatNumber(chunk.chunkIndex + 1)}
                    </span>
                    {typeof chunk.page === 'number' && (
                      <span className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono tabular-nums">
                        {t('dashboard:admin.knowledgeBase.chunkViewer.pageLabel', {
                          page: formatNumber(chunk.page),
                        })}
                      </span>
                    )}
                  </div>
                  <span className="font-mono tabular-nums">
                    {t('dashboard:admin.knowledgeBase.chunkViewer.charCount', {
                      count: formatNumber(chunk.charCount),
                    })}
                  </span>
                </div>
                <p className="whitespace-pre-wrap text-sm text-text leading-relaxed break-words">
                  {chunk.text}
                </p>
              </article>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
