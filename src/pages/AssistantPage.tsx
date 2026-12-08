import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowUpRight,
  Check,
  CloudUpload,
  MessageSquare,
  PanelLeft,
  PanelLeftClose,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { Button } from '../components/Button';
import { ChatInput } from '../components/ChatInput';
import { ChatMessageBubble } from '../components/ChatMessageBubble';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { useToast } from '../components/Toast';
import { TypingIndicator } from '../components/TypingIndicator';
import { deriveSessionTitle, useChatStorage } from '../hooks/useChatStorage';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import { sanitizeFirestoreId } from '../lib/firebase';
import { formatNumber, formatSessionDate, useFormatSettings } from '../lib/format';
import { GeminiChatError, streamGeminiChat } from '../lib/gemini';
import { getLanguageConfig } from '../lib/languages';
import type { ChatMessage, ChatSession } from '../types/api';

function createId(): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return sanitizeFirestoreId(raw);
}

/**
 * Full-height Chit Fund Assistant chat interface (/assistant).
 * Streams responses from Gemini via the server-side /api/chat endpoint in the active language,
 * persists signed-in chats in Firestore (open, rename, delete + empty state),
 * and offers guest-to-account migration after sign-in.
 */
export function AssistantPage() {
  const { t, i18n } = useTranslation(['assistant', 'common']);
  useFormatSettings();
  const { showToast } = useToast();
  const {
    sessions,
    activeSessionId,
    activeSession,
    isLoadingHistory,
    isSignedIn,
    guestChatsPendingImport,
    isImportingGuestChats,
    guestImportError,
    selectSession,
    startNewChat,
    upsertSession,
    persistMessageToCloud,
    renameSession,
    deleteSession,
    importGuestChats,
    dismissGuestImport,
  } = useChatStorage();

  const prefersReducedMotion = usePrefersReducedMotion();
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isAwaitingFirstToken, setIsAwaitingFirstToken] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  // Inline rename state
  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const showSidebarSupport = isSignedIn || sessions.length > 0;
  const messages = activeSession?.messages ?? [];

  const starterPrompts = [
    t('assistant:starters.auction'),
    t('assistant:starters.dividend'),
    t('assistant:starters.risks'),
    t('assistant:starters.setup'),
  ];

  // Auto-scroll to latest message or typing indicator
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [
    messages.length,
    messages[messages.length - 1]?.content,
    isAwaitingFirstToken,
    prefersReducedMotion,
  ]);

  // Abort any pending chat request on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // Close mobile sidebar drawer on Escape
  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown as unknown as EventListener);
    return () =>
      window.removeEventListener('keydown', handleKeyDown as unknown as EventListener);
  }, [mobileDrawerOpen]);

  const executeChatRequest = useCallback(
    async (
      baseSession: ChatSession,
      options?: {
        pendingUserMessage?: ChatMessage;
        isNewChat?: boolean;
      }
    ) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsLoading(true);
      setIsAwaitingFirstToken(true);
      setLiveAnnouncement(t('assistant:live.waiting'));

      const assistantMessageId = createId();
      const assistantTimestamp = new Date().toISOString();
      const activeLanguageName = getLanguageConfig(i18n.language).englishName;

      let completedAssistantMsg: ChatMessage | null = null;
      let stopped = false;

      try {
        const result = await streamGeminiChat(baseSession.messages, {
          signal: controller.signal,
          languageName: activeLanguageName,
          onChunk: (accumulatedText) => {
            if (!accumulatedText) return;
            setIsAwaitingFirstToken(false);

            const streamingAssistantMsg: ChatMessage = {
              id: assistantMessageId,
              role: 'assistant',
              content: accumulatedText,
              timestamp: assistantTimestamp,
              status: 'streaming',
            };

            upsertSession({
              ...baseSession,
              updatedAt: new Date().toISOString(),
              messages: [...baseSession.messages, streamingAssistantMsg],
            });
          },
        });

        stopped = result.stopped;

        if (result.stopped && !result.text.trim()) {
          upsertSession(baseSession);
          setLiveAnnouncement(t('assistant:live.stopped'));
          return;
        }

        completedAssistantMsg = {
          id: assistantMessageId,
          role: 'assistant',
          content: result.text,
          timestamp: assistantTimestamp,
          status: 'sent',
        };

        upsertSession({
          ...baseSession,
          updatedAt: new Date().toISOString(),
          messages: [...baseSession.messages, completedAssistantMsg],
        });

        setLiveAnnouncement(
          stopped ? t('assistant:live.stopped') : t('assistant:live.replied')
        );
      } catch (err: unknown) {
        if (err instanceof GeminiChatError && err.aborted) {
          upsertSession(baseSession);
          setLiveAnnouncement(t('assistant:live.stopped'));
          return;
        }

        const errorMessage =
          err instanceof Error ? err.message : t('assistant:fallbackError');
        const errorDetails = err instanceof GeminiChatError ? err.details : undefined;

        const failedAssistantMsg: ChatMessage = {
          id: assistantMessageId,
          role: 'assistant',
          content: '',
          timestamp: new Date().toISOString(),
          status: 'error',
          errorMessage,
          errorDetails,
        };

        upsertSession({
          ...baseSession,
          updatedAt: new Date().toISOString(),
          messages: [...baseSession.messages, failedAssistantMsg],
        });
        setLiveAnnouncement(
          t('assistant:live.errorPrefix', { message: errorMessage })
        );
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsLoading(false);
        setIsAwaitingFirstToken(false);
      }

      // Save to Firestore strictly in its own try/catch after the reply completes.
      // A save error must only show a small toast and never "Response failed".
      if (completedAssistantMsg) {
        try {
          let chatCreated = !(options?.isNewChat ?? false);
          if (options?.pendingUserMessage) {
            await persistMessageToCloud({
              chatId: baseSession.id,
              title: baseSession.title,
              isNewChat: !chatCreated,
              message: options.pendingUserMessage,
            });
            chatCreated = true;
          }

          await persistMessageToCloud({
            chatId: baseSession.id,
            title: baseSession.title,
            isNewChat: !chatCreated,
            message: completedAssistantMsg,
          });
        } catch (saveErr) {
          console.error('[ApnaChit Assistant] Failed to save chat to Firestore:', saveErr);
          showToast({
            variant: 'error',
            title: t('assistant:saveErrorToast'),
          });
        }
      }
    },
    [i18n.language, upsertSession, persistMessageToCloud, showToast, t]
  );

  const handleSendText = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || isLoading) return;

      const now = new Date().toISOString();
      const userMessage: ChatMessage = {
        id: createId(),
        role: 'user',
        content: trimmed,
        timestamp: now,
        status: 'sent',
      };

      const isNewChat = !activeSession;

      const priorValidMessages = (activeSession?.messages ?? []).filter(
        (msg) => msg.status !== 'error'
      );

      const nextSession: ChatSession = activeSession
        ? {
            ...activeSession,
            updatedAt: now,
            messages: [...priorValidMessages, userMessage],
          }
        : {
            id: createId(),
            title: deriveSessionTitle(trimmed),
            createdAt: now,
            updatedAt: now,
            messages: [userMessage],
          };

      setInputValue('');
      upsertSession(nextSession);

      await executeChatRequest(nextSession, {
        pendingUserMessage: userMessage,
        isNewChat,
      });
    },
    [activeSession, isLoading, upsertSession, executeChatRequest]
  );

  const handleRetryMessage = useCallback(
    async (failedMessageId: string) => {
      if (!activeSession || isLoading) return;

      const messagesWithoutFailed = activeSession.messages.filter(
        (msg) => msg.id !== failedMessageId && msg.status !== 'error'
      );

      if (messagesWithoutFailed.length === 0) return;

      const cleanedSession: ChatSession = {
        ...activeSession,
        updatedAt: new Date().toISOString(),
        messages: messagesWithoutFailed,
      };

      upsertSession(cleanedSession);

      const lastMessage = messagesWithoutFailed[messagesWithoutFailed.length - 1];
      const isNewChat = messagesWithoutFailed.length === 1;

      await executeChatRequest(cleanedSession, {
        pendingUserMessage: lastMessage?.role === 'user' ? lastMessage : undefined,
        isNewChat,
      });
    },
    [activeSession, isLoading, upsertSession, executeChatRequest]
  );

  const handleStop = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const handleNewChat = useCallback(() => {
    abortControllerRef.current?.abort();
    setIsLoading(false);
    setIsAwaitingFirstToken(false);
    setInputValue('');
    setRenamingSessionId(null);
    startNewChat();
    setMobileDrawerOpen(false);
  }, [startNewChat]);

  const handleSelectSession = useCallback(
    (sessionId: string) => {
      abortControllerRef.current?.abort();
      setIsLoading(false);
      setIsAwaitingFirstToken(false);
      setRenamingSessionId(null);
      selectSession(sessionId);
      setMobileDrawerOpen(false);
    },
    [selectSession]
  );

  const handleStartRename = useCallback((session: ChatSession) => {
    setRenamingSessionId(session.id);
    setRenameDraft(session.title);
  }, []);

  const handleCancelRename = useCallback(() => {
    setRenamingSessionId(null);
    setRenameDraft('');
  }, []);

  const handleCommitRename = useCallback(
    async (sessionId: string) => {
      const cleaned = renameDraft.trim();
      setRenamingSessionId(null);
      if (!cleaned) return;
      try {
        await renameSession(sessionId, cleaned);
      } catch (err) {
        console.error('Failed to rename chat:', err);
      }
    },
    [renameDraft, renameSession]
  );

  const handleRenameKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    sessionId: string
  ) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void handleCommitRename(sessionId);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      handleCancelRename();
    }
  };

  const handleDeleteSession = useCallback(
    (sessionId: string) => {
      if (activeSessionId === sessionId) {
        abortControllerRef.current?.abort();
        setIsLoading(false);
        setIsAwaitingFirstToken(false);
      }
      if (renamingSessionId === sessionId) {
        setRenamingSessionId(null);
      }
      deleteSession(sessionId);
    },
    [activeSessionId, renamingSessionId, deleteSession]
  );

  const renderSidebarList = () => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5">
        <h2 className="font-display text-sm font-semibold text-slate-900">
          {t('assistant:historyHeading')}
        </h2>
        <button
          type="button"
          onClick={handleNewChat}
          aria-label={t('assistant:startNewChat')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-200/70 hover:text-slate-950 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <nav aria-label={t('assistant:savedHistoryLabel')} className="flex-1 overflow-y-auto p-2.5">
        {isLoadingHistory && sessions.length === 0 ? (
          <div className="space-y-2 p-1.5" role="status" aria-label={t('assistant:loadingChats')}>
            <div className="h-12 rounded-xl bg-slate-200/70 animate-pulse" />
            <div className="h-12 rounded-xl bg-slate-200/70 animate-pulse" />
            <div className="h-12 rounded-xl bg-slate-200/70 animate-pulse" />
          </div>
        ) : sessions.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-sm font-medium text-slate-700">
              {t('assistant:noSavedChatsTitle')}
            </p>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              {t('assistant:noSavedChatsDesc')}
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {sessions.map((session) => {
              const isCurrent = session.id === activeSessionId;
              const isRenaming = renamingSessionId === session.id;

              return (
                <div
                  key={session.id}
                  className={[
                    'group flex items-center gap-1 rounded-xl transition-colors',
                    isCurrent
                      ? 'bg-brand-50 text-brand-900 border border-brand-100'
                      : 'text-slate-700 hover:bg-slate-200/60 border border-transparent',
                  ].join(' ')}
                >
                  {isRenaming ? (
                    <div className="flex flex-1 items-center gap-1 px-2 py-1.5 min-w-0">
                      <input
                        type="text"
                        dir="auto"
                        value={renameDraft}
                        maxLength={120}
                        autoFocus
                        aria-label={t('assistant:renameInputAria')}
                        onChange={(event) => setRenameDraft(event.target.value)}
                        onKeyDown={(event) => handleRenameKeyDown(event, session.id)}
                        className="flex-1 min-w-0 rounded-lg border border-brand-400 bg-white px-2.5 py-1 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-700"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCommitRename(session.id)}
                        aria-label={t('assistant:saveChatTitleAria')}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-accent-700 hover:bg-accent-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                      >
                        <Check className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelRename}
                        aria-label={t('assistant:cancelRenameAria')}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/80 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleSelectSession(session.id)}
                        className="flex flex-1 min-w-0 flex-col items-start px-3 py-2.5 text-start cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 rounded-xl"
                      >
                        <span dir="auto" className="w-full truncate text-sm font-medium">
                          {session.title}
                        </span>
                        <span className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
                          {formatSessionDate(session.updatedAt)}
                        </span>
                      </button>

                      <div className="me-1 flex items-center shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => handleStartRename(session)}
                          aria-label={t('assistant:renameConversationAria', {
                            title: session.title,
                          })}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/80 hover:text-slate-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSession(session.id)}
                          aria-label={t('assistant:deleteConversationAria', {
                            title: session.title,
                          })}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </nav>
    </div>
  );

  return (
    <div className="flex h-[calc(100dvh-var(--spacing-nav-height))] bg-surface-canvas overflow-hidden">
      {/* Desktop collapsible sidebar */}
      {showSidebarSupport && sidebarOpen && (
        <aside
          aria-label={t('assistant:savedHistoryLabel')}
          className="hidden md:flex w-68 lg:w-72 shrink-0 flex-col border-e border-slate-200 bg-surface-subtle"
        >
          {renderSidebarList()}
        </aside>
      )}

      {/* Mobile drawer for past chats */}
      {showSidebarSupport && mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label={t('assistant:historyHeading')}
        >
          <div
            className="fixed inset-0 bg-slate-950/35 backdrop-blur-[1px]"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-72 max-w-[84vw] flex-col bg-surface-subtle border-e border-slate-200 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <span className="font-display text-sm font-semibold text-slate-900">
                {t('assistant:mobileHistoryHeading')}
              </span>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label={t('assistant:closePastChats')}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-200/70 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-hidden">{renderSidebarList()}</div>
          </aside>
        </div>
      )}

      {/* Main chat column */}
      <div className="flex flex-1 flex-col min-w-0 bg-surface-canvas">
        {/* Chat toolbar */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 sm:px-6 py-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {showSidebarSupport && (
              <>
                <button
                  type="button"
                  onClick={() => setSidebarOpen((prev) => !prev)}
                  aria-label={
                    sidebarOpen ? t('assistant:hideSidebar') : t('assistant:showSidebar')
                  }
                  aria-expanded={sidebarOpen}
                  className="hidden md:inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-950 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                >
                  {sidebarOpen ? (
                    <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <PanelLeft className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(true)}
                  aria-label={t('assistant:openPastChats')}
                  className="md:hidden inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-950 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                >
                  <PanelLeft className="h-4 w-4" aria-hidden="true" />
                </button>
              </>
            )}

            <div className="flex items-center gap-2 min-w-0">
              <MessageSquare className="h-4 w-4 text-brand-700 shrink-0" aria-hidden="true" />
              <h1
                dir="auto"
                className="font-display text-sm sm:text-base font-semibold text-slate-900 truncate"
              >
                {activeSession ? activeSession.title : t('assistant:title')}
              </h1>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleNewChat}
            leftIcon={<Plus className="h-4 w-4" />}
          >
            {t('assistant:newChat')}
          </Button>
        </div>

        {/* Offer to save guest localStorage chats into the user's account after signing in */}
        {isSignedIn && guestChatsPendingImport.length > 0 && (
          <div className="border-b border-brand-100 bg-brand-50/70 px-3 sm:px-6 py-3 shrink-0">
            <div className="mx-auto max-w-3xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start sm:items-center gap-2.5 text-sm text-brand-950">
                <CloudUpload
                  className="h-4 w-4 text-brand-700 shrink-0 mt-0.5 sm:mt-0"
                  aria-hidden="true"
                />
                <span>
                  {t('assistant:guestImport.prompt', {
                    count: guestChatsPendingImport.length,
                    formattedCount: formatNumber(guestChatsPendingImport.length),
                  })}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="primary"
                  size="sm"
                  isLoading={isImportingGuestChats}
                  onClick={() => void importGuestChats()}
                >
                  {t('assistant:guestImport.saveToAccount')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={isImportingGuestChats}
                  onClick={dismissGuestImport}
                >
                  {t('common:actions.dismiss')}
                </Button>
              </div>
            </div>
            {guestImportError && (
              <div className="mx-auto max-w-3xl mt-2.5">
                <ErrorState
                  compact
                  title={t('assistant:guestImport.importFailed')}
                  message={guestImportError}
                  onRetry={() => void importGuestChats()}
                />
              </div>
            )}
          </div>
        )}

        {/* Screen-reader live region for assistant responses */}
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {liveAnnouncement}
        </div>

        {/* Scrollable message history / empty state */}
        <div
          className="flex-1 overflow-y-auto px-3 sm:px-6 py-6"
          role="log"
          aria-label={t('assistant:chatMessagesAria')}
          aria-live="polite"
          aria-relevant="additions"
        >
          <div className="mx-auto max-w-3xl">
            {isLoadingHistory && messages.length === 0 ? (
              <div
                className="space-y-4 py-6"
                role="status"
                aria-label={t('assistant:loadingConversation')}
              >
                <div className="h-14 w-2/3 ms-auto rounded-xl bg-slate-200/70 animate-pulse" />
                <div className="h-24 w-3/4 rounded-xl bg-slate-200/70 animate-pulse" />
                <div className="h-12 w-1/2 ms-auto rounded-xl bg-slate-200/70 animate-pulse" />
              </div>
            ) : messages.length === 0 ? (
              <EmptyState
                icon={<BrandMark size={28} />}
                title={t('assistant:welcomeTitle')}
                description={t('assistant:welcomeDescription')}
                className="min-h-[55vh]"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-start max-w-2xl mx-auto">
                  {starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={isLoading}
                      onClick={() => void handleSendText(prompt)}
                      className={[
                        'group flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-start',
                        'text-sm font-medium text-slate-800 shadow-card',
                        'hover:border-brand-300 hover:bg-brand-50/40 hover:text-brand-900 active:scale-[0.99]',
                        'transition-[border-color,background-color,color,transform] duration-150 cursor-pointer',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2',
                        'disabled:opacity-50 disabled:pointer-events-none',
                      ].join(' ')}
                    >
                      <span className="leading-snug">{prompt}</span>
                      <ArrowUpRight
                        className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-brand-700 transition-colors rtl:-scale-x-100"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              </EmptyState>
            ) : (
              <div className="space-y-6 pb-4">
                {messages.map((message) => (
                  <ChatMessageBubble
                    key={message.id}
                    message={message}
                    onRetry={
                      message.status === 'error'
                        ? () => void handleRetryMessage(message.id)
                        : undefined
                    }
                  />
                ))}

                {isAwaitingFirstToken && <TypingIndicator />}

                <div ref={messagesEndRef} />
              </div>
            )}
          </div>
        </div>

        {/* Pinned composer with Stop generating button */}
        <ChatInput
          value={inputValue}
          onChange={setInputValue}
          onSend={() => void handleSendText(inputValue)}
          onStop={isLoading ? handleStop : undefined}
          isLoading={isLoading}
        />
      </div>
    </div>
  );
}
