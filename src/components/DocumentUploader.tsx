import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  HelpCircle,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { computeSha256Hex, validateKbFile } from '../lib/extract';
import { isStorageConfigured } from '../lib/firebase';
import {
  findDuplicateDocumentByHash,
  ingestFaqDocument,
  ingestFileDocument,
  ingestTextDocument,
  type AdminActor,
} from '../lib/knowledgeBaseApi';
import { SUPPORTED_LANGUAGES as LANGUAGES } from '../lib/languages';
import {
  KNOWLEDGE_CATEGORIES,
  type FaqPairInput,
  type IngestionProgress,
  type KbSettings,
  type KnowledgeCategory,
  type KnowledgeDocument,
} from '../types/rag';
import { Button } from './Button';
import { Card } from './Card';
import { ConfirmDialog } from './ConfirmDialog';
import { useToast } from './Toast';

type UploadMode = 'file' | 'text' | 'faq';

interface QueuedFileItem {
  localId: string;
  file: File;
  title: string;
  description: string;
  category: KnowledgeCategory;
  language: string;
  status: 'queued' | 'running' | 'done' | 'error';
  progress: IngestionProgress | null;
  error: string | null;
  warning: string | null;
  warningDetails: string | null;
  duplicateOf: KnowledgeDocument | null;
}

export interface DocumentUploaderProps {
  settings: KbSettings;
  actor: AdminActor;
  initialMode?: UploadMode;
  prefillFaqQuestion?: string | null;
  replaceTarget?: KnowledgeDocument | null;
  onClearReplaceTarget?: () => void;
  onIngestionComplete?: () => void;
}

function createLocalId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Multi-mode Knowledge Base content uploader:
 * 1) Multi-file drag-and-drop (PDF, DOCX, TXT, MD up to 10 MB) with SHA-256 duplicate warning & progress bar
 * 2) Paste plain text / markdown
 * 3) FAQ builder (1 chunk per Q&A pair, supports prefill from Knowledge Gaps)
 */
export function DocumentUploader({
  settings,
  actor,
  initialMode = 'file',
  prefillFaqQuestion,
  replaceTarget,
  onClearReplaceTarget,
  onIngestionComplete,
}: DocumentUploaderProps) {
  const { t } = useTranslation(['dashboard', 'common']);
  const { showToast } = useToast();

  const [mode, setMode] = useState<UploadMode>(initialMode);
  const [isDragActive, setIsDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // File queue state
  const [queue, setQueue] = useState<QueuedFileItem[]>([]);
  const [isProcessingQueue, setIsProcessingQueue] = useState(false);
  const [duplicatePrompt, setDuplicatePrompt] = useState<{
    item: QueuedFileItem;
    existing: KnowledgeDocument;
  } | null>(null);

  // Default metadata for newly dropped files
  const [defaultCategory, setDefaultCategory] = useState<KnowledgeCategory>('basics');
  const [defaultLanguage, setDefaultLanguage] = useState<string>('en');

  // Paste text mode state
  const [textTitle, setTextTitle] = useState('');
  const [textDescription, setTextDescription] = useState('');
  const [textCategory, setTextCategory] = useState<KnowledgeCategory>('basics');
  const [textLanguage, setTextLanguage] = useState<string>('en');
  const [pastedText, setPastedText] = useState('');
  const [textProgress, setTextProgress] = useState<IngestionProgress | null>(null);
  const [isSubmittingText, setIsSubmittingText] = useState(false);

  // FAQ builder mode state
  const [faqTitle, setFaqTitle] = useState('');
  const [faqDescription, setFaqDescription] = useState('');
  const [faqCategory, setFaqCategory] = useState<KnowledgeCategory>('faq');
  const [faqLanguage, setFaqLanguage] = useState<string>('en');
  const [faqPairs, setFaqPairs] = useState<FaqPairInput[]>([
    { id: createLocalId(), question: '', answer: '' },
  ]);
  const [faqProgress, setFaqProgress] = useState<IngestionProgress | null>(null);
  const [isSubmittingFaq, setIsSubmittingFaq] = useState(false);

  // Sync mode when prefilled from Knowledge Gaps or Replace File action
  useEffect(() => {
    if (prefillFaqQuestion) {
      setMode('faq');
      setFaqTitle((prev) => prev || t('dashboard:admin.knowledgeBase.uploader.gapFaqDefaultTitle'));
      setFaqCategory('faq');
      setFaqPairs([{ id: createLocalId(), question: prefillFaqQuestion, answer: '' }]);
    }
  }, [prefillFaqQuestion, t]);

  useEffect(() => {
    if (replaceTarget) {
      setMode('file');
      setDefaultCategory(replaceTarget.category);
      setDefaultLanguage(replaceTarget.language || 'en');
    }
  }, [replaceTarget]);

  const addFilesToQueue = useCallback(
    (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      const nextItems: QueuedFileItem[] = [];

      for (const file of files) {
        const check = validateKbFile(file);
        if (!check.valid) {
          showToast({
            variant: 'error',
            title: file.name,
            description: check.error,
          });
          continue;
        }
        nextItems.push({
          localId: createLocalId(),
          file,
          title: replaceTarget
            ? replaceTarget.title
            : file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim(),
          description: replaceTarget ? replaceTarget.description : '',
          category: replaceTarget ? replaceTarget.category : defaultCategory,
          language: replaceTarget ? replaceTarget.language : defaultLanguage,
          status: 'queued',
          progress: null,
          error: null,
          warning: null,
          warningDetails: null,
          duplicateOf: null,
        });
      }

      if (nextItems.length > 0) {
        setQueue((prev) => (replaceTarget ? [nextItems[0]] : [...prev, ...nextItems]));
      }
    },
    [defaultCategory, defaultLanguage, replaceTarget, showToast]
  );

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragActive(false);
    if (event.dataTransfer.files?.length) {
      addFilesToQueue(event.dataTransfer.files);
    }
  };

  const updateQueueItem = useCallback(
    (localId: string, updater: (item: QueuedFileItem) => QueuedFileItem) => {
      setQueue((prev) => prev.map((it) => (it.localId === localId ? updater(it) : it)));
    },
    []
  );

  const runSingleFileIngestion = useCallback(
    async (item: QueuedFileItem, replaceDoc: KnowledgeDocument | null) => {
      updateQueueItem(item.localId, (it) => ({
        ...it,
        status: 'running',
        error: null,
        warning: null,
        warningDetails: null,
        progress: { stage: 'validating', message: 'Starting…', percent: 5 },
      }));

      try {
        const result = await ingestFileDocument({
          file: item.file,
          title: item.title,
          description: item.description,
          category: item.category,
          language: item.language,
          settings,
          actor,
          replaceDoc,
          onProgress: (progress) => {
            updateQueueItem(item.localId, (it) => ({ ...it, progress }));
          },
        });

        updateQueueItem(item.localId, (it) => ({
          ...it,
          status: 'done',
          error: null,
          warning: result.storageWarning,
          warningDetails: result.storageErrorDetails,
          progress: {
            stage: 'ready',
            message: `${t('common:status.ready')} (${result.document.chunkCount})`,
            percent: 100,
          },
        }));

        showToast({
          variant: 'success',
          title: t('dashboard:admin.knowledgeBase.uploader.uploadSuccessTitle'),
          description: t('dashboard:admin.knowledgeBase.uploader.uploadSuccessDesc', {
            title: item.title,
          }),
        });

        if (result.storageWarning) {
          showToast({
            variant: 'warning',
            title: t('dashboard:admin.knowledgeBase.originalFileNotStored'),
            description:
              result.storageErrorHint ??
              t('dashboard:admin.knowledgeBase.toasts.indexedWithStorageWarning'),
            details: result.storageErrorDetails ?? undefined,
            durationMs: 9000,
          });
        }

        onClearReplaceTarget?.();
        onIngestionComplete?.();
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Failed to process file.';
        updateQueueItem(item.localId, (it) => ({
          ...it,
          status: 'error',
          error: message,
        }));
        showToast({
          variant: 'error',
          title: t('dashboard:admin.knowledgeBase.uploader.uploadFailedTitle'),
          description: message,
        });
      }
    },
    [actor, onClearReplaceTarget, onIngestionComplete, settings, showToast, t, updateQueueItem]
  );

  const handleProcessItem = useCallback(
    async (item: QueuedFileItem) => {
      if (replaceTarget) {
        await runSingleFileIngestion(item, replaceTarget);
        return;
      }

      // Compute SHA-256 and check for duplicate document
      try {
        const buffer = await item.file.arrayBuffer();
        const hash = await computeSha256Hex(buffer);
        const existing = await findDuplicateDocumentByHash(hash);
        if (existing) {
          updateQueueItem(item.localId, (it) => ({ ...it, duplicateOf: existing }));
          setDuplicatePrompt({ item, existing });
          return;
        }
      } catch {
        // Proceed if duplicate check fails transiently
      }

      await runSingleFileIngestion(item, null);
    },
    [replaceTarget, runSingleFileIngestion, updateQueueItem]
  );

  const handleProcessAllQueued = async () => {
    const pending = queue.filter((q) => q.status === 'queued' || q.status === 'error');
    if (pending.length === 0) return;

    setIsProcessingQueue(true);
    try {
      for (const item of pending) {
        await handleProcessItem(item);
      }
    } finally {
      setIsProcessingQueue(false);
    }
  };

  const handleConfirmDuplicateReplace = async () => {
    if (!duplicatePrompt) return;
    const { item, existing } = duplicatePrompt;
    setDuplicatePrompt(null);
    await runSingleFileIngestion(item, existing);
  };

  const handleSubmitText = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!textTitle.trim() || pastedText.trim().length < 40) {
      showToast({
        variant: 'error',
        title: t('dashboard:admin.knowledgeBase.uploader.validationError'),
        description: t('dashboard:admin.knowledgeBase.uploader.textMinError'),
      });
      return;
    }

    setIsSubmittingText(true);
    setTextProgress({ stage: 'validating', message: 'Preparing text…', percent: 10 });
    try {
      await ingestTextDocument({
        title: textTitle,
        description: textDescription,
        category: textCategory,
        language: textLanguage,
        text: pastedText,
        settings,
        actor,
        onProgress: setTextProgress,
      });

      showToast({
        variant: 'success',
        title: t('dashboard:admin.knowledgeBase.uploader.textSavedTitle'),
        description: textTitle,
      });
      setTextTitle('');
      setTextDescription('');
      setPastedText('');
      setTextProgress(null);
      onIngestionComplete?.();
    } catch (err: unknown) {
      showToast({
        variant: 'error',
        title: t('dashboard:admin.knowledgeBase.uploader.uploadFailedTitle'),
        description: err instanceof Error ? err.message : 'Failed to index text.',
      });
    } finally {
      setIsSubmittingText(false);
    }
  };

  const handleSubmitFaq = async (event: React.FormEvent) => {
    event.preventDefault();
    const validPairs = faqPairs.filter((p) => p.question.trim() && p.answer.trim());
    if (!faqTitle.trim() || validPairs.length === 0) {
      showToast({
        variant: 'error',
        title: t('dashboard:admin.knowledgeBase.uploader.validationError'),
        description: t('dashboard:admin.knowledgeBase.uploader.faqMinError'),
      });
      return;
    }

    setIsSubmittingFaq(true);
    setFaqProgress({ stage: 'validating', message: 'Preparing FAQ pairs…', percent: 15 });
    try {
      await ingestFaqDocument({
        title: faqTitle,
        description: faqDescription,
        category: faqCategory,
        language: faqLanguage,
        pairs: validPairs,
        actor,
        onProgress: setFaqProgress,
      });

      showToast({
        variant: 'success',
        title: t('dashboard:admin.knowledgeBase.uploader.faqSavedTitle'),
        description: faqTitle,
      });
      setFaqTitle('');
      setFaqDescription('');
      setFaqPairs([{ id: createLocalId(), question: '', answer: '' }]);
      setFaqProgress(null);
      onIngestionComplete?.();
    } catch (err: unknown) {
      showToast({
        variant: 'error',
        title: t('dashboard:admin.knowledgeBase.uploader.uploadFailedTitle'),
        description: err instanceof Error ? err.message : 'Failed to index FAQ pairs.',
      });
    } finally {
      setIsSubmittingFaq(false);
    }
  };

  return (
    <div className="space-y-5">
      {replaceTarget && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning-border bg-warning-soft px-4 py-3 text-sm text-warning-text">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {t('dashboard:admin.knowledgeBase.uploader.replacingBanner', {
                title: replaceTarget.title,
              })}
            </span>
          </div>
          {onClearReplaceTarget && (
            <Button variant="ghost" size="sm" onClick={onClearReplaceTarget}>
              {t('common:actions.cancel')}
            </Button>
          )}
        </div>
      )}

      {/* Mode switcher */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Content upload modes">
        {(
          [
            {
              id: 'file',
              label: t('dashboard:admin.knowledgeBase.uploader.modes.file'),
              icon: Upload,
            },
            {
              id: 'text',
              label: t('dashboard:admin.knowledgeBase.uploader.modes.text'),
              icon: Type,
            },
            {
              id: 'faq',
              label: t('dashboard:admin.knowledgeBase.uploader.modes.faq'),
              icon: HelpCircle,
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMode(item.id)}
              className={[
                'inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring',
                active
                  ? 'border-primary bg-primary-soft text-primary'
                  : 'border-border bg-surface text-text-muted hover:text-text hover:bg-surface-muted',
              ].join(' ')}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* MODE 1: File drag-and-drop */}
      {mode === 'file' && (
        <div className="space-y-4">
          {!isStorageConfigured && (
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-xl border border-warning-border bg-warning-soft px-4 py-3 text-sm text-warning-text"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('dashboard:admin.knowledgeBase.storageNotConfiguredBanner')}</span>
            </div>
          )}
          <Card padding="md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">
                  {t('dashboard:admin.knowledgeBase.fields.defaultCategory')}
                </label>
                <select
                  value={defaultCategory}
                  onChange={(e) => setDefaultCategory(e.target.value as KnowledgeCategory)}
                  className="w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                >
                  {KNOWLEDGE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {t(`dashboard:admin.knowledgeBase.categories.${cat}`)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">
                  {t('dashboard:admin.knowledgeBase.fields.language')}
                </label>
                <select
                  value={defaultLanguage}
                  onChange={(e) => setDefaultLanguage(e.target.value)}
                  className="w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                >
                  {LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.englishName} ({lang.nativeName})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Drag and drop zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragActive(true);
              }}
              onDragLeave={() => setIsDragActive(false)}
              onDrop={handleDrop}
              className={[
                'rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors',
                isDragActive
                  ? 'border-primary bg-primary-soft'
                  : 'border-border-strong bg-surface-subtle hover:border-primary/60',
              ].join(' ')}
            >
              <Upload className="mx-auto h-8 w-8 text-primary" aria-hidden="true" />
              <p className="mt-3 font-display text-sm font-semibold text-text">
                {t('dashboard:admin.knowledgeBase.uploader.dropTitle')}
              </p>
              <p className="mt-1 text-xs text-text-muted">
                {t('dashboard:admin.knowledgeBase.uploader.dropSubtitle')}
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple={!replaceTarget}
                accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
                className="sr-only"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    addFilesToQueue(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
              <div className="mt-4">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {t('dashboard:admin.knowledgeBase.uploader.browseFiles')}
                </Button>
              </div>
            </div>
          </Card>

          {/* Queued files list */}
          {queue.length > 0 && (
            <Card padding="md" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-text">
                  {t('dashboard:admin.knowledgeBase.uploader.queueHeading', {
                    count: queue.length,
                  })}
                </h3>
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={isProcessingQueue}
                    onClick={() => setQueue([])}
                  >
                    {t('common:actions.clear')}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    isLoading={isProcessingQueue}
                    disabled={queue.every((q) => q.status === 'done')}
                    onClick={() => void handleProcessAllQueued()}
                  >
                    {t('dashboard:admin.knowledgeBase.uploader.indexAll')}
                  </Button>
                </div>
              </div>

              <div className="space-y-3">
                {queue.map((item) => (
                  <div
                    key={item.localId}
                    className="rounded-xl border border-border bg-surface-subtle p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-text truncate">{item.file.name}</p>
                          <p className="text-xs text-text-muted font-mono tabular-nums">
                            {formatBytes(item.file.size)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.status === 'done' && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-success-text">
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            {t('common:status.ready')}
                          </span>
                        )}
                        {item.status === 'error' && (
                          <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                            onClick={() => void handleProcessItem(item)}
                          >
                            {t('common:actions.retry')}
                          </Button>
                        )}
                        {item.status !== 'running' && (
                          <button
                            type="button"
                            onClick={() =>
                              setQueue((prev) => prev.filter((q) => q.localId !== item.localId))
                            }
                            aria-label={t('common:actions.remove')}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-border hover:text-text cursor-pointer"
                          >
                            <X className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {item.status === 'queued' && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-medium text-text-muted mb-1">
                            {t('dashboard:admin.knowledgeBase.fields.title')}
                          </label>
                          <input
                            type="text"
                            value={item.title}
                            maxLength={200}
                            onChange={(e) =>
                              updateQueueItem(item.localId, (it) => ({
                                ...it,
                                title: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-text-muted mb-1">
                            {t('dashboard:admin.knowledgeBase.fields.category')}
                          </label>
                          <select
                            value={item.category}
                            onChange={(e) =>
                              updateQueueItem(item.localId, (it) => ({
                                ...it,
                                category: e.target.value as KnowledgeCategory,
                              }))
                            }
                            className="w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                          >
                            {KNOWLEDGE_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {t(`dashboard:admin.knowledgeBase.categories.${cat}`)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-xs font-medium text-text-muted mb-1">
                            {t('dashboard:admin.knowledgeBase.fields.description')}
                          </label>
                          <input
                            type="text"
                            value={item.description}
                            maxLength={500}
                            placeholder={t('dashboard:admin.knowledgeBase.fields.descriptionPlaceholder')}
                            onChange={(e) =>
                              updateQueueItem(item.localId, (it) => ({
                                ...it,
                                description: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm text-text placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                          />
                        </div>
                      </div>
                    )}

                    {/* Progress bar */}
                    {item.progress && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-1.5 text-text-muted">
                            {item.status === 'running' && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                            )}
                            {item.progress.message}
                          </span>
                          <span className="font-mono tabular-nums text-text-muted">
                            {item.progress.percent}%
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-border">
                          <div
                            className={[
                              'h-full transition-all duration-200',
                              item.status === 'error'
                                ? 'bg-danger'
                                : item.status === 'done'
                                  ? 'bg-success'
                                  : 'bg-primary',
                            ].join(' ')}
                            style={{ width: `${item.progress.percent}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {item.warning && (
                      <div className="rounded-lg border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning-text">
                        <div className="flex items-center gap-1.5 font-medium">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{t('dashboard:admin.knowledgeBase.originalFileNotStored')}</span>
                        </div>
                        {item.warningDetails && (
                          <details className="mt-1">
                            <summary className="cursor-pointer select-none font-medium opacity-80 hover:opacity-100">
                              {t('common:actions.details')}
                            </summary>
                            <pre className="mt-1 whitespace-pre-wrap break-words rounded border border-warning-border bg-surface p-2 font-mono text-[11px] text-text-muted">
                              {item.warningDetails}
                            </pre>
                          </details>
                        )}
                      </div>
                    )}

                    {item.error && (
                      <p className="text-xs text-danger-text">{item.error}</p>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* MODE 2: Paste text */}
      {mode === 'text' && (
        <Card padding="md">
          <form onSubmit={(e) => void handleSubmitText(e)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-text-muted mb-1">
                  {t('dashboard:admin.knowledgeBase.fields.title')} *
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={textTitle}
                  onChange={(e) => setTextTitle(e.target.value)}
                  placeholder={t('dashboard:admin.knowledgeBase.uploader.textTitlePlaceholder')}
                  className="w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm text-text placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">
                  {t('dashboard:admin.knowledgeBase.fields.category')}
                </label>
                <select
                  value={textCategory}
                  onChange={(e) => setTextCategory(e.target.value as KnowledgeCategory)}
                  className="w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                >
                  {KNOWLEDGE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {t(`dashboard:admin.knowledgeBase.categories.${cat}`)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-text-muted mb-1">
                  {t('dashboard:admin.knowledgeBase.fields.description')}
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={textDescription}
                  onChange={(e) => setTextDescription(e.target.value)}
                  placeholder={t('dashboard:admin.knowledgeBase.fields.descriptionPlaceholder')}
                  className="w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm text-text placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">
                  {t('dashboard:admin.knowledgeBase.fields.language')}
                </label>
                <select
                  value={textLanguage}
                  onChange={(e) => setTextLanguage(e.target.value)}
                  className="w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                >
                  {LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.englishName} ({lang.nativeName})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-text-muted">
                  {t('dashboard:admin.knowledgeBase.uploader.pasteContentLabel')} *
                </label>
                <span className="text-xs font-mono tabular-nums text-text-muted">
                  {pastedText.length.toLocaleString()} chars
                </span>
              </div>
              <textarea
                rows={10}
                required
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder={t('dashboard:admin.knowledgeBase.uploader.pasteContentPlaceholder')}
                className="w-full rounded-xl border border-border-strong bg-surface p-3 text-sm text-text placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
              />
            </div>

            {textProgress && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-text-muted">
                  <span>{textProgress.message}</span>
                  <span className="font-mono tabular-nums">{textProgress.percent}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-border">
                  <div
                    className="h-full bg-primary transition-all duration-200"
                    style={{ width: `${textProgress.percent}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <Button variant="primary" type="submit" isLoading={isSubmittingText}>
                {t('dashboard:admin.knowledgeBase.uploader.saveAndIndex')}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* MODE 3: FAQ Builder */}
      {mode === 'faq' && (
        <Card padding="md">
          <form onSubmit={(e) => void handleSubmitFaq(e)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-text-muted mb-1">
                  {t('dashboard:admin.knowledgeBase.fields.title')} *
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={faqTitle}
                  onChange={(e) => setFaqTitle(e.target.value)}
                  placeholder={t('dashboard:admin.knowledgeBase.uploader.faqTitlePlaceholder')}
                  className="w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm text-text placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">
                  {t('dashboard:admin.knowledgeBase.fields.category')}
                </label>
                <select
                  value={faqCategory}
                  onChange={(e) => setFaqCategory(e.target.value as KnowledgeCategory)}
                  className="w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                >
                  {KNOWLEDGE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {t(`dashboard:admin.knowledgeBase.categories.${cat}`)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-text-muted mb-1">
                  {t('dashboard:admin.knowledgeBase.fields.description')}
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={faqDescription}
                  onChange={(e) => setFaqDescription(e.target.value)}
                  placeholder={t('dashboard:admin.knowledgeBase.fields.descriptionPlaceholder')}
                  className="w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm text-text placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">
                  {t('dashboard:admin.knowledgeBase.fields.language')}
                </label>
                <select
                  value={faqLanguage}
                  onChange={(e) => setFaqLanguage(e.target.value)}
                  className="w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                >
                  {LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.englishName} ({lang.nativeName})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-text-muted">
                  {t('dashboard:admin.knowledgeBase.uploader.faqPairsHint')}
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                  onClick={() =>
                    setFaqPairs((prev) => [
                      ...prev,
                      { id: createLocalId(), question: '', answer: '' },
                    ])
                  }
                >
                  {t('dashboard:admin.knowledgeBase.uploader.addFaqPair')}
                </Button>
              </div>

              {faqPairs.map((pair, idx) => (
                <div
                  key={pair.id}
                  className="rounded-xl border border-border bg-surface-subtle p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-text-muted font-mono">
                      Q&amp;A #{idx + 1}
                    </span>
                    {faqPairs.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setFaqPairs((prev) => prev.filter((p) => p.id !== pair.id))
                        }
                        aria-label={t('common:actions.remove')}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-text-muted hover:bg-danger-soft hover:text-danger-text cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-text-muted mb-1">
                      {t('dashboard:admin.knowledgeBase.uploader.questionLabel')} *
                    </label>
                    <input
                      type="text"
                      required
                      value={pair.question}
                      onChange={(e) =>
                        setFaqPairs((prev) =>
                          prev.map((p) =>
                            p.id === pair.id ? { ...p, question: e.target.value } : p
                          )
                        )
                      }
                      placeholder={t('dashboard:admin.knowledgeBase.uploader.questionPlaceholder')}
                      className="w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-text placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-text-muted mb-1">
                      {t('dashboard:admin.knowledgeBase.uploader.answerLabel')} *
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={pair.answer}
                      onChange={(e) =>
                        setFaqPairs((prev) =>
                          prev.map((p) =>
                            p.id === pair.id ? { ...p, answer: e.target.value } : p
                          )
                        )
                      }
                      placeholder={t('dashboard:admin.knowledgeBase.uploader.answerPlaceholder')}
                      className="w-full rounded-lg border border-border-strong bg-surface p-3 text-sm text-text placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
                    />
                  </div>
                </div>
              ))}
            </div>

            {faqProgress && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-text-muted">
                  <span>{faqProgress.message}</span>
                  <span className="font-mono tabular-nums">{faqProgress.percent}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-border">
                  <div
                    className="h-full bg-primary transition-all duration-200"
                    style={{ width: `${faqProgress.percent}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <Button variant="primary" type="submit" isLoading={isSubmittingFaq}>
                {t('dashboard:admin.knowledgeBase.uploader.saveFaqSet')}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Duplicate file confirmation modal */}
      <ConfirmDialog
        isOpen={Boolean(duplicatePrompt)}
        onClose={() => setDuplicatePrompt(null)}
        onConfirm={() => void handleConfirmDuplicateReplace()}
        title={t('dashboard:admin.knowledgeBase.uploader.duplicateTitle')}
        description={
          duplicatePrompt
            ? t('dashboard:admin.knowledgeBase.uploader.duplicateDesc', {
                title: duplicatePrompt.existing.title,
              })
            : ''
        }
        confirmLabel={t('dashboard:admin.knowledgeBase.uploader.replaceExisting')}
        cancelLabel={t('common:actions.cancel')}
      />
    </div>
  );
}
