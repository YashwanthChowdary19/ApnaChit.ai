import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Eye,
  FilePlus2,
  FlaskConical,
  Power,
  RefreshCw,
  Replace,
  Settings2,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { ChunkViewer } from '../../components/ChunkViewer';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { DocumentUploader } from '../../components/DocumentUploader';
import { ErrorState } from '../../components/ErrorState';
import { GapsTable } from '../../components/GapsTable';
import { RetrievalPlayground } from '../../components/RetrievalPlayground';
import { Skeleton } from '../../components/Skeleton';
import { StatusBadge } from '../../components/StatusBadge';
import { Tabs, type TabItem } from '../../components/Tabs';
import { useToast } from '../../components/Toast';
import { useAuth } from '../../hooks/useAuth';
import { useKnowledgeBase } from '../../hooks/useKnowledgeBase';
import { isStorageConfigured } from '../../lib/firebase';
import { formatDate, formatNumber, useFormatSettings } from '../../lib/format';
import {
  deleteKnowledgeDocument,
  getPendingRetryFile,
  KbStorageUploadError,
  reindexKnowledgeDocument,
  retryKnowledgeDocumentFileUpload,
  saveKbSettings,
  toggleKnowledgeDocumentEnabled,
  type AdminActor,
} from '../../lib/knowledgeBaseApi';
import {
  KNOWLEDGE_CATEGORIES,
  type KbSettings,
  type KnowledgeDocument,
} from '../../types/rag';

type KbTabId = 'documents' | 'add' | 'test' | 'gaps' | 'settings';

function formatBytes(bytes: number | null): string {
  if (bytes === null || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Admin Knowledge Base Console (/admin/knowledge-base).
 * Manages RAG documents, browser-side ingestion, retrieval testing, knowledge gaps, and settings.
 */
export function AdminKnowledgeBasePage() {
  const { t } = useTranslation(['dashboard', 'common']);
  useFormatSettings();
  const { user } = useAuth();
  const { showToast } = useToast();
  const {
    documents,
    meta,
    settings,
    gapLogs,
    isLoadingDocs,
    isLoadingMeta,
    isLoadingGaps,
    error,
  } = useKnowledgeBase();

  const actor: AdminActor = useMemo(
    () => ({
      uid: user?.uid ?? 'admin',
      email: user?.email ?? null,
    }),
    [user?.uid, user?.email]
  );

  const [activeTab, setActiveTab] = useState<KbTabId>('documents');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Row action states
  const [viewingChunksDoc, setViewingChunksDoc] = useState<KnowledgeDocument | null>(null);
  const [deletingDoc, setDeletingDoc] = useState<KnowledgeDocument | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [reindexMessage, setReindexMessage] = useState<string | null>(null);
  const [retryUploadTarget, setRetryUploadTarget] = useState<KnowledgeDocument | null>(null);
  const retryFileInputRef = useRef<HTMLInputElement | null>(null);

  // Cross-tab handoffs (Add answer from Gaps, Replace file from Documents)
  const [prefillFaqQuestion, setPrefillFaqQuestion] = useState<string | null>(null);
  const [replaceTarget, setReplaceTarget] = useState<KnowledgeDocument | null>(null);

  // Settings draft state
  const [settingsDraft, setSettingsDraft] = useState<KbSettings>(settings);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  useEffect(() => {
    setSettingsDraft(settings);
  }, [settings]);

  const unresolvedGapsCount = useMemo(() => {
    const unique = new Set<string>();
    for (const log of gapLogs) {
      if (!log.resolved) {
        unique.add(log.question.trim().toLowerCase().replace(/\s+/g, ' '));
      }
    }
    return unique.size;
  }, [gapLogs]);

  const filteredDocs = useMemo(() => {
    return documents.filter((docItem) => {
      if (categoryFilter !== 'all' && docItem.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && docItem.status !== statusFilter) return false;
      return true;
    });
  }, [documents, categoryFilter, statusFilter]);

  const handleToggleEnabled = async (docItem: KnowledgeDocument) => {
    setBusyDocId(docItem.id);
    try {
      await toggleKnowledgeDocumentEnabled({
        document: docItem,
        enabled: !docItem.enabled,
        actor,
      });
      showToast({
        variant: 'success',
        title: !docItem.enabled
          ? t('dashboard:admin.knowledgeBase.toasts.enabled')
          : t('dashboard:admin.knowledgeBase.toasts.disabled'),
        description: docItem.title,
      });
    } catch (err: unknown) {
      showToast({
        variant: 'error',
        title: t('dashboard:admin.knowledgeBase.toasts.actionFailed'),
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusyDocId(null);
    }
  };

  const handleReindex = async (docItem: KnowledgeDocument) => {
    setBusyDocId(docItem.id);
    setReindexMessage('Starting re-index…');
    try {
      await reindexKnowledgeDocument({
        document: docItem,
        settings,
        actor,
        onProgress: (prog) => setReindexMessage(prog.message),
      });
      showToast({
        variant: 'success',
        title: t('dashboard:admin.knowledgeBase.toasts.reindexed'),
        description: docItem.title,
      });
    } catch (err: unknown) {
      showToast({
        variant: 'error',
        title: t('dashboard:admin.knowledgeBase.toasts.reindexFailed'),
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusyDocId(null);
      setReindexMessage(null);
    }
  };

  const runRetryFileUpload = async (docItem: KnowledgeDocument, file: File) => {
    setBusyDocId(docItem.id);
    setReindexMessage('Uploading original file (0%)…');
    try {
      await retryKnowledgeDocumentFileUpload({
        document: docItem,
        file,
        actor,
        onProgress: (percent) => {
          setReindexMessage(`Uploading original file (${percent}%)…`);
        },
      });
      showToast({
        variant: 'success',
        title: t('dashboard:admin.knowledgeBase.toasts.fileUploadRetried'),
        description: docItem.title,
      });
    } catch (err: unknown) {
      if (err instanceof KbStorageUploadError) {
        showToast({
          variant: 'warning',
          title: t('dashboard:admin.knowledgeBase.toasts.fileUploadRetryFailed'),
          description: err.message,
          details: err.details,
          durationMs: 9000,
        });
      } else {
        showToast({
          variant: 'error',
          title: t('dashboard:admin.knowledgeBase.toasts.fileUploadRetryFailed'),
          description: err instanceof Error ? err.message : undefined,
        });
      }
    } finally {
      setBusyDocId(null);
      setReindexMessage(null);
      setRetryUploadTarget(null);
    }
  };

  const handleRetryFileUploadClick = (docItem: KnowledgeDocument) => {
    if (!isStorageConfigured) {
      showToast({
        variant: 'warning',
        title: t('dashboard:admin.knowledgeBase.storageNotConfiguredBanner'),
      });
      return;
    }

    const cachedFile = getPendingRetryFile(docItem.id);
    if (cachedFile) {
      void runRetryFileUpload(docItem, cachedFile);
      return;
    }

    setRetryUploadTarget(docItem);
    retryFileInputRef.current?.click();
  };

  const handleConfirmDelete = async () => {
    if (!deletingDoc) return;
    setIsDeleting(true);
    try {
      await deleteKnowledgeDocument({ document: deletingDoc, actor });
      showToast({
        variant: 'success',
        title: t('dashboard:admin.knowledgeBase.toasts.deleted'),
        description: deletingDoc.title,
      });
      setDeletingDoc(null);
    } catch (err: unknown) {
      showToast({
        variant: 'error',
        title: t('dashboard:admin.knowledgeBase.toasts.deleteFailed'),
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSaveSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    if (settingsDraft.chunkOverlap >= settingsDraft.chunkSize) {
      showToast({
        variant: 'error',
        title: t('dashboard:admin.knowledgeBase.settings.overlapErrorTitle'),
        description: t('dashboard:admin.knowledgeBase.settings.overlapErrorDesc'),
      });
      return;
    }

    setIsSavingSettings(true);
    try {
      await saveKbSettings({ settings: settingsDraft, actor });
      showToast({
        variant: 'success',
        title: t('dashboard:admin.knowledgeBase.settings.savedToast'),
      });
    } catch (err: unknown) {
      showToast({
        variant: 'error',
        title: t('dashboard:admin.knowledgeBase.settings.saveFailed'),
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setIsSavingSettings(false);
    }
  };

  const docColumns: DataTableColumn<KnowledgeDocument>[] = [
    {
      key: 'title',
      header: t('dashboard:admin.knowledgeBase.columns.title'),
      sortValue: (row) => row.title,
      render: (row) => (
        <div className="min-w-[180px] max-w-xs">
          <p className="font-medium text-text truncate">{row.title}</p>
          <p className="text-xs text-text-muted truncate">
            {row.fileName ?? row.sourceType.toUpperCase()}
          </p>
          {row.status === 'failed' && row.errorMessage && (
            <p className="mt-0.5 text-xs text-danger-text line-clamp-2">{row.errorMessage}</p>
          )}
          {row.sourceType === 'file' &&
            (row.storageWarning || (!row.storagePath && row.status === 'ready')) && (
              <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-warning-text">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t('dashboard:admin.knowledgeBase.originalFileNotStored')}</span>
                {row.storageErrorCode && (
                  <span className="font-mono text-[11px] opacity-80">
                    ({row.storageErrorCode})
                  </span>
                )}
              </p>
            )}
          {busyDocId === row.id && reindexMessage && (
            <p className="mt-0.5 text-xs text-primary">{reindexMessage}</p>
          )}
        </div>
      ),
    },
    {
      key: 'category',
      header: t('dashboard:admin.knowledgeBase.columns.category'),
      sortValue: (row) => row.category,
      render: (row) => (
        <span className="rounded-md border border-border bg-surface-subtle px-2 py-0.5 text-xs text-text-muted whitespace-nowrap">
          {t(`dashboard:admin.knowledgeBase.categories.${row.category}`)}
        </span>
      ),
    },
    {
      key: 'language',
      header: t('dashboard:admin.knowledgeBase.columns.language'),
      sortValue: (row) => row.language,
      render: (row) => (
        <span className="font-mono text-xs uppercase text-text-muted">{row.language}</span>
      ),
    },
    {
      key: 'status',
      header: t('dashboard:admin.knowledgeBase.columns.status'),
      sortValue: (row) => row.status,
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'chunks',
      header: t('dashboard:admin.knowledgeBase.columns.chunks'),
      align: 'right',
      sortValue: (row) => row.chunkCount,
      render: (row) => (
        <span className="font-mono tabular-nums text-sm text-text">
          {formatNumber(row.chunkCount)}
        </span>
      ),
    },
    {
      key: 'size',
      header: t('dashboard:admin.knowledgeBase.columns.size'),
      align: 'right',
      sortValue: (row) => row.fileSize ?? 0,
      render: (row) => (
        <span className="font-mono tabular-nums text-xs text-text-muted whitespace-nowrap">
          {formatBytes(row.fileSize)}
        </span>
      ),
    },
    {
      key: 'updatedAt',
      header: t('dashboard:admin.knowledgeBase.columns.date'),
      sortValue: (row) => new Date(row.updatedAt).getTime(),
      render: (row) => (
        <span className="text-xs text-text-muted whitespace-nowrap">
          {formatDate(row.updatedAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: t('dashboard:admin.knowledgeBase.columns.actions'),
      align: 'right',
      render: (row) => {
        const isBusy = busyDocId === row.id;
        return (
          <div className="flex items-center justify-end gap-1">
            <button
              type="button"
              disabled={isBusy || row.chunkCount === 0}
              onClick={() => setViewingChunksDoc(row)}
              title={t('dashboard:admin.knowledgeBase.actions.viewChunks')}
              aria-label={t('dashboard:admin.knowledgeBase.actions.viewChunks')}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-muted hover:text-text disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={isBusy || row.status === 'processing'}
              onClick={() => void handleToggleEnabled(row)}
              title={
                row.enabled
                  ? t('dashboard:admin.knowledgeBase.actions.disable')
                  : t('dashboard:admin.knowledgeBase.actions.enable')
              }
              aria-label={
                row.enabled
                  ? t('dashboard:admin.knowledgeBase.actions.disable')
                  : t('dashboard:admin.knowledgeBase.actions.enable')
              }
              className={[
                'inline-flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring',
                row.enabled
                  ? 'text-success-text hover:bg-success-soft'
                  : 'text-text-muted hover:bg-surface-muted hover:text-text',
              ].join(' ')}
            >
              <Power className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={isBusy || row.status === 'processing'}
              onClick={() => void handleReindex(row)}
              title={t('dashboard:admin.knowledgeBase.actions.reindex')}
              aria-label={t('dashboard:admin.knowledgeBase.actions.reindex')}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-muted hover:text-primary disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <RefreshCw
                className={`h-4 w-4 ${isBusy ? 'animate-spin text-primary' : ''}`}
                aria-hidden="true"
              />
            </button>

            {row.sourceType === 'file' && !row.storagePath && row.status !== 'processing' && (
              <button
                type="button"
                disabled={isBusy || !isStorageConfigured}
                onClick={() => handleRetryFileUploadClick(row)}
                title={t('dashboard:admin.knowledgeBase.actions.retryFileUpload')}
                aria-label={t('dashboard:admin.knowledgeBase.actions.retryFileUpload')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-warning-text hover:bg-warning-soft disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
              >
                <UploadCloud className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            {row.sourceType === 'file' && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setReplaceTarget(row);
                  setPrefillFaqQuestion(null);
                  setActiveTab('add');
                }}
                title={t('dashboard:admin.knowledgeBase.actions.replaceFile')}
                aria-label={t('dashboard:admin.knowledgeBase.actions.replaceFile')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-muted hover:text-text disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
              >
                <Replace className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              disabled={isBusy}
              onClick={() => setDeletingDoc(row)}
              title={t('common:actions.delete')}
              aria-label={t('common:actions.delete')}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-danger-soft hover:text-danger-text disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        );
      },
    },
  ];

  const tabItems: TabItem<KbTabId>[] = [
    {
      id: 'documents',
      label: t('dashboard:admin.knowledgeBase.tabs.documents'),
      count: documents.length,
      icon: <BookOpen className="h-4 w-4" />,
    },
    {
      id: 'add',
      label: t('dashboard:admin.knowledgeBase.tabs.addContent'),
      icon: <FilePlus2 className="h-4 w-4" />,
    },
    {
      id: 'test',
      label: t('dashboard:admin.knowledgeBase.tabs.testRetrieval'),
      icon: <FlaskConical className="h-4 w-4" />,
    },
    {
      id: 'gaps',
      label: t('dashboard:admin.knowledgeBase.tabs.gaps'),
      count: unresolvedGapsCount,
      icon: <AlertCircle className="h-4 w-4" />,
    },
    {
      id: 'settings',
      label: t('dashboard:admin.knowledgeBase.tabs.settings'),
      icon: <Settings2 className="h-4 w-4" />,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page intro */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-text">
            {t('dashboard:admin.knowledgeBase.heading')}
          </h2>
          <p className="mt-1 text-sm text-text-muted">
            {t('dashboard:admin.knowledgeBase.subtitle')}
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          leftIcon={<FilePlus2 className="h-4 w-4" />}
          onClick={() => {
            setReplaceTarget(null);
            setPrefillFaqQuestion(null);
            setActiveTab('add');
          }}
        >
          {t('dashboard:admin.knowledgeBase.tabs.addContent')}
        </Button>
      </div>

      {/* Storage configuration warning banner */}
      {!isStorageConfigured && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-warning-border bg-warning-soft px-4 py-3 text-sm text-warning-text"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('dashboard:admin.knowledgeBase.storageNotConfiguredBanner')}</span>
        </div>
      )}

      {/* Stat cards computed from kbMeta/state */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card padding="md">
          <p className="text-xs font-medium text-text-muted">
            {t('dashboard:admin.knowledgeBase.stats.activeDocuments')}
          </p>
          <div className="mt-2">
            {isLoadingMeta ? (
              <Skeleton variant="metric" />
            ) : (
              <p className="font-mono tabular-nums text-2xl font-semibold text-text">
                {formatNumber(meta.totalDocs)}
              </p>
            )}
          </div>
          <p className="mt-1 text-xs text-text-muted">
            {t('dashboard:admin.knowledgeBase.stats.indexVersion', {
              version: formatNumber(meta.version),
            })}
          </p>
        </Card>

        <Card padding="md">
          <p className="text-xs font-medium text-text-muted">
            {t('dashboard:admin.knowledgeBase.stats.indexedChunks')}
          </p>
          <div className="mt-2">
            {isLoadingMeta ? (
              <Skeleton variant="metric" />
            ) : (
              <p className="font-mono tabular-nums text-2xl font-semibold text-text">
                {formatNumber(meta.totalChunks)}
              </p>
            )}
          </div>
          <p className="mt-1 text-xs text-text-muted">
            {t('dashboard:admin.knowledgeBase.stats.readyForSearch')}
          </p>
        </Card>

        <Card padding="md">
          <p className="text-xs font-medium text-text-muted">
            {t('dashboard:admin.knowledgeBase.stats.lastUpdated')}
          </p>
          <div className="mt-2">
            {isLoadingMeta ? (
              <Skeleton variant="text" className="h-7 w-32" />
            ) : (
              <p className="font-display text-lg font-semibold text-text">
                {meta.updatedAt ? formatDate(meta.updatedAt) : t('common:notAvailable')}
              </p>
            )}
          </div>
          <p className="mt-1 text-xs text-text-muted">
            {t('dashboard:admin.knowledgeBase.stats.unresolvedGaps', {
              count: formatNumber(unresolvedGapsCount),
            })}
          </p>
        </Card>
      </div>

      {error && (
        <ErrorState
          title={t('dashboard:admin.knowledgeBase.loadErrorTitle')}
          message={error}
        />
      )}

      {/* 5 Tabs */}
      <Tabs
        items={tabItems}
        activeId={activeTab}
        onChange={(id) => {
          setActiveTab(id);
          if (id !== 'add') {
            setReplaceTarget(null);
            setPrefillFaqQuestion(null);
          }
        }}
        ariaLabel={t('dashboard:admin.knowledgeBase.heading')}
      />

      {/* Tab 1: Documents */}
      {activeTab === 'documents' && (
        <DataTable
          columns={docColumns}
          data={filteredDocs}
          rowKey={(row) => row.id}
          isLoading={isLoadingDocs}
          searchable
          searchPlaceholder={t('dashboard:admin.knowledgeBase.searchPlaceholder')}
          getSearchText={(row) => `${row.title} ${row.fileName ?? ''} ${row.description} ${row.category}`}
          emptyTitle={t('dashboard:admin.knowledgeBase.emptyTitle')}
          emptyDescription={t('dashboard:admin.knowledgeBase.emptyDesc')}
          emptyAction={
            <Button
              variant="primary"
              size="sm"
              leftIcon={<FilePlus2 className="h-4 w-4" />}
              onClick={() => setActiveTab('add')}
            >
              {t('dashboard:admin.knowledgeBase.tabs.addContent')}
            </Button>
          }
          headerActions={
            <>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label={t('dashboard:admin.knowledgeBase.fields.category')}
                className="rounded-xl border border-border-strong bg-surface px-3 py-1.5 text-xs text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
              >
                <option value="all">{t('dashboard:admin.knowledgeBase.filters.allCategories')}</option>
                {KNOWLEDGE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {t(`dashboard:admin.knowledgeBase.categories.${cat}`)}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label={t('dashboard:admin.knowledgeBase.columns.status')}
                className="rounded-xl border border-border-strong bg-surface px-3 py-1.5 text-xs text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
              >
                <option value="all">{t('dashboard:admin.knowledgeBase.filters.allStatuses')}</option>
                <option value="ready">{t('common:status.ready')}</option>
                <option value="processing">{t('common:status.processing')}</option>
                <option value="disabled">{t('common:status.disabled')}</option>
                <option value="failed">{t('common:status.failed')}</option>
              </select>
            </>
          }
        />
      )}

      {/* Tab 2: Add content */}
      {activeTab === 'add' && (
        <DocumentUploader
          settings={settings}
          actor={actor}
          initialMode={prefillFaqQuestion ? 'faq' : 'file'}
          prefillFaqQuestion={prefillFaqQuestion}
          replaceTarget={replaceTarget}
          onClearReplaceTarget={() => setReplaceTarget(null)}
        />
      )}

      {/* Tab 3: Test retrieval */}
      {activeTab === 'test' && <RetrievalPlayground settings={settings} />}

      {/* Tab 4: Knowledge gaps */}
      {activeTab === 'gaps' && (
        <GapsTable
          logs={gapLogs}
          isLoading={isLoadingGaps}
          actor={actor}
          onAddAnswer={(question) => {
            setReplaceTarget(null);
            setPrefillFaqQuestion(question);
            setActiveTab('add');
          }}
        />
      )}

      {/* Tab 5: Settings */}
      {activeTab === 'settings' && (
        <Card padding="md" className="max-w-2xl">
          <form onSubmit={(e) => void handleSaveSettings(e)} className="space-y-5">
            <div>
              <h3 className="font-display text-base font-semibold text-text">
                {t('dashboard:admin.knowledgeBase.settings.heading')}
              </h3>
              <p className="mt-1 text-xs text-text-muted leading-relaxed">
                {t('dashboard:admin.knowledgeBase.settings.chunkingNote')}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">
                  {t('dashboard:admin.knowledgeBase.settings.topK')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  step={1}
                  value={settingsDraft.topK}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      topK: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                    }))
                  }
                  className="w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm font-mono text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">
                  {t('dashboard:admin.knowledgeBase.settings.minScore')}
                </label>
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.01}
                  value={settingsDraft.minScore}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      minScore: Math.max(0, Math.min(1, Number(e.target.value) || 0)),
                    }))
                  }
                  className="w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm font-mono text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">
                  {t('dashboard:admin.knowledgeBase.settings.chunkSize')}
                </label>
                <input
                  type="number"
                  min={200}
                  max={3000}
                  step={50}
                  value={settingsDraft.chunkSize}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      chunkSize: Math.max(200, Math.min(3000, Number(e.target.value) || 200)),
                    }))
                  }
                  className="w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm font-mono text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">
                  {t('dashboard:admin.knowledgeBase.settings.chunkOverlap')}
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  step={10}
                  value={settingsDraft.chunkOverlap}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      chunkOverlap: Math.max(0, Math.min(1000, Number(e.target.value) || 0)),
                    }))
                  }
                  className="w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm font-mono text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">
                  {t('dashboard:admin.knowledgeBase.settings.maxChunksPerDoc')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  step={1}
                  value={settingsDraft.maxChunksPerDoc}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      maxChunksPerDoc: Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                    }))
                  }
                  className="w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm font-mono text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" variant="primary" isLoading={isSavingSettings}>
                {t('common:actions.save')}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Chunk viewer drawer */}
      <ChunkViewer
        document={viewingChunksDoc}
        onClose={() => setViewingChunksDoc(null)}
      />

      {/* Delete confirmation dialog */}
      <ConfirmDialog
        isOpen={Boolean(deletingDoc)}
        onClose={() => setDeletingDoc(null)}
        onConfirm={() => void handleConfirmDelete()}
        isLoading={isDeleting}
        destructive
        title={t('dashboard:admin.knowledgeBase.deleteConfirmTitle')}
        description={
          deletingDoc
            ? t('dashboard:admin.knowledgeBase.deleteConfirmDesc', {
                title: deletingDoc.title,
                chunks: formatNumber(deletingDoc.chunkCount),
              })
            : ''
        }
        confirmLabel={t('common:actions.delete')}
      />

      {/* Hidden file input for retrying Cloud Storage upload without re-indexing */}
      <input
        ref={retryFileInputRef}
        type="file"
        accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
        className="sr-only"
        onChange={(e) => {
          const selected = e.target.files?.[0];
          e.target.value = '';
          if (selected && retryUploadTarget) {
            void runRetryFileUpload(retryUploadTarget, selected);
          } else {
            setRetryUploadTarget(null);
          }
        }}
      />
    </div>
  );
}
