import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  FileText,
  Inbox,
  LogOut,
  Mail,
  MailCheck,
  MailOpen,
  Paperclip,
  PenSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from './Button';
import { Card } from './Card';
import { ConfirmDialog } from './ConfirmDialog';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { FormField, INPUT_CLASS, TEXTAREA_CLASS } from './FormField';
import { GoogleSignInButton } from './GoogleSignInButton';
import { Modal } from './Modal';
import { Skeleton } from './Skeleton';
import { Tabs, type TabItem } from './Tabs';
import { useToast } from './Toast';
import { useAuth } from '../hooks/useAuth';
import { formatDateTime, formatIndianNumber, formatSessionDate, useFormatSettings } from '../lib/format';
import {
  createGmailDraft,
  extractEmailAddress,
  fetchGmailMessageDetail,
  fetchGmailProfile,
  formatSenderName,
  GmailAuthError,
  listGmailMessages,
  modifyGmailMessageLabels,
  sendGmailMessage,
  trashGmailMessage,
  type GmailMessageDetail,
  type GmailMessageSummary,
  type GmailProfile,
} from '../lib/gmail';

type FolderId = 'INBOX' | 'SENT' | 'DRAFT' | 'ALL' | 'TRASH';

export interface GmailComposePrefill {
  to?: string;
  cc?: string;
  subject?: string;
  body?: string;
  threadId?: string;
  inReplyTo?: string;
}

interface ComposeFormState {
  to: string;
  cc: string;
  subject: string;
  body: string;
  threadId?: string;
  inReplyTo?: string;
}

type PendingAction =
  | { type: 'send'; payload: ComposeFormState }
  | { type: 'draft'; payload: ComposeFormState }
  | { type: 'trash'; message: GmailMessageSummary }
  | { type: 'toggleRead'; message: GmailMessageSummary; markAsRead: boolean };

const FOLDER_TABS: TabItem<FolderId>[] = [
  { id: 'INBOX', label: 'Inbox', icon: <Inbox className="h-4 w-4" /> },
  { id: 'SENT', label: 'Sent', icon: <Send className="h-4 w-4" /> },
  { id: 'DRAFT', label: 'Drafts', icon: <FileText className="h-4 w-4" /> },
  { id: 'ALL', label: 'All Mail', icon: <Mail className="h-4 w-4" /> },
  { id: 'TRASH', label: 'Trash', icon: <Trash2 className="h-4 w-4" /> },
];

const EMAIL_LIST_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateEmailList(raw: string): boolean {
  const parts = raw
    .split(',')
    .map((p) => extractEmailAddress(p))
    .filter(Boolean);
  if (parts.length === 0) return false;
  return parts.every((addr) => EMAIL_LIST_REGEX.test(addr));
}

function emptyComposeForm(): ComposeFormState {
  return { to: '', cc: '', subject: '', body: '' };
}

export function GmailWorkspace() {
  const { t } = useTranslation(['dashboard', 'common']);
  useFormatSettings();
  const {
    user,
    gmailAccessToken,
    connectGmail,
    clearGmailAccessToken,
    authError,
    clearAuthError,
  } = useAuth();
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const folderTabs = useMemo<TabItem<FolderId>[]>(
    () => [
      { id: 'INBOX', label: t('dashboard:gmail.inbox'), icon: <Inbox className="h-4 w-4" /> },
      { id: 'SENT', label: t('dashboard:gmail.sent'), icon: <Send className="h-4 w-4" /> },
      ...FOLDER_TABS.slice(2),
    ],
    [t]
  );

  const [profile, setProfile] = useState<GmailProfile | null>(null);
  const [activeFolder, setActiveFolder] = useState<FolderId>('INBOX');
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');

  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  // Reader modal state
  const [selectedSummary, setSelectedSummary] = useState<GmailMessageSummary | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<GmailMessageDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Compose modal state
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeForm, setComposeForm] = useState<ComposeFormState>(emptyComposeForm);
  const [composeErrors, setComposeErrors] = useState<{
    to?: string;
    cc?: string;
    subject?: string;
    body?: string;
  }>({});

  // Confirmation dialog state (mandatory before every mutating/destructive Gmail API call)
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [executingAction, setExecutingAction] = useState(false);

  const handleAuthFailure = useCallback(
    (err: unknown): boolean => {
      if (err instanceof GmailAuthError) {
        clearGmailAccessToken();
        setProfile(null);
        setSelectedSummary(null);
        setSelectedDetail(null);
        setPendingAction(null);
        showToast({
          variant: 'error',
          title: 'Gmail session expired',
          description: 'Please reconnect your Google account to continue using Gmail.',
        });
        return true;
      }
      return false;
    },
    [clearGmailAccessToken, showToast]
  );

  // Consume pre-filled compose state when navigated from another page (e.g. Admin Contact Messages)
  useEffect(() => {
    const state = location.state as { compose?: GmailComposePrefill } | null;
    if (!state?.compose) return;
    setComposeForm({
      to: state.compose.to ?? '',
      cc: state.compose.cc ?? '',
      subject: state.compose.subject ?? '',
      body: state.compose.body ?? '',
      threadId: state.compose.threadId,
      inReplyTo: state.compose.inReplyTo,
    });
    setComposeErrors({});
    setComposeOpen(true);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state, navigate]);

  const loadProfileAndMessages = useCallback(
    async (folder: FolderId, queryText: string, appendPageToken?: string) => {
      if (!gmailAccessToken) return;

      if (appendPageToken) {
        setLoadingMore(true);
      } else {
        setLoadingList(true);
        setListError(null);
      }

      try {
        const [profileResult, listResult] = await Promise.all([
          !profile && !appendPageToken
            ? fetchGmailProfile(gmailAccessToken)
            : Promise.resolve(profile),
          listGmailMessages(gmailAccessToken, {
            labelId: folder,
            query: queryText,
            maxResults: 15,
            pageToken: appendPageToken,
          }),
        ]);

        if (profileResult) {
          setProfile(profileResult);
        }

        setMessages((prev) =>
          appendPageToken ? [...prev, ...listResult.messages] : listResult.messages
        );
        setNextPageToken(listResult.nextPageToken);
      } catch (err) {
        if (handleAuthFailure(err)) return;
        const msg =
          err instanceof Error ? err.message : 'Unable to load Gmail messages right now.';
        setListError(msg);
      } finally {
        setLoadingList(false);
        setLoadingMore(false);
      }
    },
    [gmailAccessToken, handleAuthFailure, profile]
  );

  useEffect(() => {
    if (!gmailAccessToken) {
      setMessages([]);
      setNextPageToken(null);
      setProfile(null);
      setListError(null);
      return;
    }
    void loadProfileAndMessages(activeFolder, activeQuery);
  }, [gmailAccessToken, activeFolder, activeQuery, loadProfileAndMessages]);

  const handleConnectGmail = async () => {
    clearAuthError();
    const token = await connectGmail();
    if (token) {
      showToast({
        variant: 'success',
        title: 'Gmail connected',
        description: 'Your Gmail mailbox is now ready for this session.',
      });
    }
  };

  const handleSearchSubmit = (event: FormEvent) => {
    event.preventDefault();
    setActiveQuery(searchInput.trim());
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setActiveQuery('');
  };

  const handleQuickFilter = (q: string) => {
    setSearchInput(q);
    setActiveQuery(q);
  };

  const handleOpenMessage = async (summary: GmailMessageSummary) => {
    if (!gmailAccessToken) return;
    setSelectedSummary(summary);
    setSelectedDetail(null);
    setDetailError(null);
    setLoadingDetail(true);

    try {
      const detail = await fetchGmailMessageDetail(gmailAccessToken, summary.id);
      setSelectedDetail(detail);
    } catch (err) {
      if (handleAuthFailure(err)) return;
      setDetailError(
        err instanceof Error ? err.message : 'Unable to load this email right now.'
      );
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleOpenCompose = (prefill?: GmailComposePrefill) => {
    setComposeForm({
      to: prefill?.to ?? '',
      cc: prefill?.cc ?? '',
      subject: prefill?.subject ?? '',
      body: prefill?.body ?? '',
      threadId: prefill?.threadId,
      inReplyTo: prefill?.inReplyTo,
    });
    setComposeErrors({});
    setComposeOpen(true);
  };

  const handleStartReply = (detail: GmailMessageDetail) => {
    const replyRecipient = extractEmailAddress(detail.from);
    const replySubject = /^re:/i.test(detail.subject)
      ? detail.subject
      : `Re: ${detail.subject}`;
    const quotedDate = formatDateTime(detail.internalDate);
    const quotedBody = `\n\n--- On ${quotedDate}, ${detail.from} wrote ---\n${detail.bodyText}`;

    setSelectedSummary(null);
    setSelectedDetail(null);
    handleOpenCompose({
      to: replyRecipient,
      subject: replySubject,
      body: quotedBody,
      threadId: detail.threadId,
      inReplyTo: detail.messageIdHeader || undefined,
    });
  };

  const validateComposeForm = (requireBody: boolean): boolean => {
    const errors: { to?: string; cc?: string; subject?: string; body?: string } = {};

    if (!composeForm.to.trim()) {
      errors.to = 'Please enter at least one recipient email address.';
    } else if (!validateEmailList(composeForm.to)) {
      errors.to = 'Please enter valid email address(es), separated by commas.';
    }

    if (composeForm.cc.trim() && !validateEmailList(composeForm.cc)) {
      errors.cc = 'Please enter valid CC email address(es), separated by commas.';
    }

    if (!composeForm.subject.trim()) {
      errors.subject = 'Please enter an email subject.';
    }

    if (requireBody && !composeForm.body.trim()) {
      errors.body = 'Please write a message before sending.';
    }

    setComposeErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleRequestSend = () => {
    if (!validateComposeForm(true)) return;
    setPendingAction({ type: 'send', payload: { ...composeForm } });
  };

  const handleRequestSaveDraft = () => {
    if (!validateComposeForm(false)) return;
    setPendingAction({ type: 'draft', payload: { ...composeForm } });
  };

  const handleConfirmPendingAction = async () => {
    if (!pendingAction || !gmailAccessToken) return;
    setExecutingAction(true);

    try {
      if (pendingAction.type === 'send') {
        await sendGmailMessage(gmailAccessToken, pendingAction.payload);
        setComposeOpen(false);
        setComposeForm(emptyComposeForm());
        setPendingAction(null);
        showToast({
          variant: 'success',
          title: 'Email sent',
          description: `Sent to ${pendingAction.payload.to.trim()}.`,
        });
        if (activeFolder === 'SENT' || activeFolder === 'ALL') {
          void loadProfileAndMessages(activeFolder, activeQuery);
        }
      } else if (pendingAction.type === 'draft') {
        await createGmailDraft(gmailAccessToken, pendingAction.payload);
        setComposeOpen(false);
        setComposeForm(emptyComposeForm());
        setPendingAction(null);
        showToast({
          variant: 'success',
          title: 'Draft saved',
          description: 'Your draft has been saved to Gmail.',
        });
        if (activeFolder === 'DRAFT' || activeFolder === 'ALL') {
          void loadProfileAndMessages(activeFolder, activeQuery);
        }
      } else if (pendingAction.type === 'trash') {
        await trashGmailMessage(gmailAccessToken, pendingAction.message.id);
        const removedId = pendingAction.message.id;
        setMessages((prev) => prev.filter((m) => m.id !== removedId));
        if (selectedSummary?.id === removedId) {
          setSelectedSummary(null);
          setSelectedDetail(null);
        }
        setPendingAction(null);
        showToast({
          variant: 'success',
          title: 'Moved to Trash',
          description: 'The email was moved to your Gmail Trash.',
        });
      } else if (pendingAction.type === 'toggleRead') {
        const { message, markAsRead } = pendingAction;
        await modifyGmailMessageLabels(
          gmailAccessToken,
          message.id,
          markAsRead ? { removeLabelIds: ['UNREAD'] } : { addLabelIds: ['UNREAD'] }
        );
        const nextUnread = !markAsRead;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === message.id
              ? {
                  ...m,
                  isUnread: nextUnread,
                  labelIds: markAsRead
                    ? m.labelIds.filter((l) => l !== 'UNREAD')
                    : Array.from(new Set([...m.labelIds, 'UNREAD'])),
                }
              : m
          )
        );
        if (selectedDetail?.id === message.id) {
          setSelectedDetail({ ...selectedDetail, isUnread: nextUnread });
        }
        if (selectedSummary?.id === message.id) {
          setSelectedSummary({ ...selectedSummary, isUnread: nextUnread });
        }
        setPendingAction(null);
        showToast({
          variant: 'success',
          title: markAsRead ? 'Marked as read' : 'Marked as unread',
        });
      }
    } catch (err) {
      if (handleAuthFailure(err)) return;
      showToast({
        variant: 'error',
        title: 'Gmail action failed',
        description:
          err instanceof Error ? err.message : 'Unable to complete the Gmail action.',
      });
      setPendingAction(null);
    } finally {
      setExecutingAction(false);
    }
  };

  const confirmDialogConfig = useMemo(() => {
    if (!pendingAction) return null;
    switch (pendingAction.type) {
      case 'send':
        return {
          title: 'Send this email?',
          description: `This will send an email from your connected Gmail account to ${pendingAction.payload.to.trim()} with subject "${pendingAction.payload.subject.trim()}".`,
          confirmLabel: 'Send email',
          destructive: false,
        };
      case 'draft':
        return {
          title: 'Save as Gmail draft?',
          description: `Save a draft addressed to ${pendingAction.payload.to.trim()} with subject "${pendingAction.payload.subject.trim()}" in your Gmail Drafts folder.`,
          confirmLabel: 'Save draft',
          destructive: false,
        };
      case 'trash':
        return {
          title: 'Move email to Trash?',
          description: `Move "${pendingAction.message.subject}" from ${formatSenderName(pendingAction.message.from)} to Gmail Trash? You can restore it from Trash within 30 days.`,
          confirmLabel: 'Move to Trash',
          destructive: true,
        };
      case 'toggleRead':
        return {
          title: pendingAction.markAsRead ? 'Mark email as read?' : 'Mark email as unread?',
          description: `Update the read status of "${pendingAction.message.subject}" in your Gmail account.`,
          confirmLabel: pendingAction.markAsRead ? 'Mark as read' : 'Mark as unread',
          destructive: false,
        };
    }
  }, [pendingAction]);

  // Disconnected / Needs Gmail OAuth authorization state
  if (!gmailAccessToken) {
    return (
      <div className="space-y-6">
        <Card padding="lg" className="max-w-2xl mx-auto">
          <div className="flex flex-col items-center text-center py-4">
            <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-soft text-primary border border-primary-soft-border">
              <Mail className="h-6 w-6" aria-hidden="true" />
            </div>

            <h2 className="font-display text-2xl font-bold tracking-tight text-text">
              {t('dashboard:gmail.heading')}
            </h2>
            <p className="mt-2.5 max-w-lg text-sm text-text-muted leading-relaxed">
              {t('dashboard:gmail.subtitle')}
            </p>

            {authError && (
              <div
                role="alert"
                className="mt-5 w-full rounded-xl border border-danger-border bg-danger-soft px-4 py-3 text-start text-sm text-danger-text"
              >
                {authError}
              </div>
            )}

            <div className="mt-6">
              <GoogleSignInButton
                size="lg"
                label={t('dashboard:gmail.connectButton')}
                busyLabel={t('common:actions.saving')}
                onAction={handleConnectGmail}
              />
            </div>

            {composeOpen && composeForm.to && (
              <p className="mt-4 text-xs font-medium text-primary">
                Your pre-filled email to {composeForm.to} will open as soon as Gmail is
                connected.
              </p>
            )}

            <div className="mt-8 w-full rounded-xl border border-border bg-surface-subtle p-4 text-left">
              <div className="flex items-start gap-3">
                <ShieldCheck
                  className="h-4 w-4 text-success-text shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="text-xs text-text-muted space-y-1.5 leading-relaxed">
                  <p className="font-semibold text-text">
                    Session-only access & confirmation controls
                  </p>
                  <p>
                    Your Google OAuth token is held strictly in browser memory for this
                    session and is cleared automatically when you sign out or refresh.
                    ApnaChit always asks for your confirmation before sending, drafting,
                    updating, or trashing any email.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top mailbox bar */}
      <Card padding="md">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary border border-primary-soft-border">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-text truncate">
                  {profile?.emailAddress ?? user?.email ?? 'Connected Gmail'}
                </p>
                <span className="inline-flex items-center gap-1 rounded-md border border-success-border bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success-text">
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-success"
                    aria-hidden="true"
                  />
                  Connected
                </span>
              </div>
              <p className="text-xs text-text-muted mt-0.5 font-mono tabular-nums">
                {profile
                  ? `${formatIndianNumber(profile.messagesTotal)} messages · ${formatIndianNumber(profile.threadsTotal)} threads`
                  : 'Loading mailbox summary…'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              leftIcon={<PenSquare className="h-4 w-4" />}
              onClick={() => handleOpenCompose()}
            >
              {t('dashboard:gmail.composeButton')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={
                <RefreshCw
                  className={`h-4 w-4 ${loadingList ? 'animate-spin' : ''}`}
                />
              }
              onClick={() => void loadProfileAndMessages(activeFolder, activeQuery)}
              disabled={loadingList}
            >
              {t('common:actions.refresh')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<LogOut className="h-4 w-4" />}
              onClick={() => {
                clearGmailAccessToken();
                showToast({
                  variant: 'info',
                  title: 'Gmail disconnected',
                  description: 'Your Gmail access token was cleared from this session.',
                });
              }}
            >
              {t('common:nav.signOut')}
            </Button>
          </div>
        </div>
      </Card>

      {/* Main Mailbox Card */}
      <Card padding="none" className="overflow-hidden">
        <div className="px-4 pt-3 sm:px-5">
          <Tabs
            items={folderTabs}
            activeId={activeFolder}
            onChange={(nextFolder) => {
              setActiveFolder(nextFolder);
            }}
            ariaLabel={t('dashboard:gmail.heading')}
          />
        </div>

        {/* Search & Quick filters */}
        <div className="flex flex-col gap-3 border-b border-border bg-surface-subtle px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-1 items-center gap-2 max-w-xl"
            role="search"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={t('common:table.searchPlaceholder')}
                aria-label={t('common:actions.search')}
                className="w-full rounded-xl border border-border-strong bg-surface ps-9 pe-9 py-2 text-sm text-text placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus-ring/25"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label={t('common:actions.clear')}
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-text-muted hover:text-text cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
            <Button type="submit" variant="secondary" size="sm">
              {t('common:actions.search')}
            </Button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleQuickFilter('ApnaChit')}
              className={[
                'rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                activeQuery === 'ApnaChit'
                  ? 'border-brand-700 bg-primary-soft text-primary'
                  : 'border-border-strong bg-surface text-text hover:bg-surface-muted',
              ].join(' ')}
            >
              ApnaChit emails
            </button>
            <button
              type="button"
              onClick={() => handleQuickFilter('is:unread')}
              className={[
                'rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                activeQuery === 'is:unread'
                  ? 'border-brand-700 bg-primary-soft text-primary'
                  : 'border-border-strong bg-surface text-text hover:bg-surface-muted',
              ].join(' ')}
            >
              Unread
            </button>
            {activeQuery && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-text-muted hover:bg-surface-muted cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Message List Body */}
        {listError ? (
          <div className="p-5">
            <ErrorState
              compact
              title="Unable to load Gmail messages"
              message={listError}
              onRetry={() => void loadProfileAndMessages(activeFolder, activeQuery)}
            />
          </div>
        ) : loadingList ? (
          <div className="divide-y divide-border">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="flex items-start justify-between gap-4 px-5 py-4">
                <div className="flex-1 space-y-2">
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-4 w-36" />
                    <Skeleton className="h-4 w-56" />
                  </div>
                  <Skeleton className="h-3.5 w-3/4" />
                </div>
                <Skeleton className="h-3.5 w-16 shrink-0" />
              </div>
            ))}
          </div>
        ) : messages.length === 0 ? (
          <EmptyState
            icon={<Inbox className="h-5 w-5" />}
            title={activeQuery ? 'No matching emails' : 'No emails in this folder'}
            description={
              activeQuery
                ? `No messages matched "${activeQuery}". Try clearing your search filter or switching folders.`
                : 'Messages in this Gmail folder will appear here automatically.'
            }
          >
            <div className="flex items-center justify-center gap-2.5">
              {activeQuery && (
                <Button variant="secondary" size="sm" onClick={handleClearSearch}>
                  Clear search
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                leftIcon={<PenSquare className="h-4 w-4" />}
                onClick={() => handleOpenCompose()}
              >
                Compose email
              </Button>
            </div>
          </EmptyState>
        ) : (
          <>
            <ul className="divide-y divide-border" aria-label="Gmail message list">
              {messages.map((msg) => (
                <li key={msg.id}>
                  <button
                    type="button"
                    onClick={() => void handleOpenMessage(msg)}
                    className={[
                      'w-full text-start px-4 py-3.5 sm:px-5 transition-colors cursor-pointer',
                      'hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring',
                      msg.isUnread ? 'bg-primary-soft' : 'bg-surface',
                    ].join(' ')}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <span
                          className={[
                            'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                            msg.isUnread ? 'bg-primary' : 'bg-transparent',
                          ].join(' ')}
                          aria-label={msg.isUnread ? 'Unread' : undefined}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span
                              className={[
                                'text-sm truncate max-w-[240px]',
                                msg.isUnread
                                  ? 'font-semibold text-text'
                                  : 'font-medium text-text',
                              ].join(' ')}
                            >
                              {activeFolder === 'SENT' || activeFolder === 'DRAFT'
                                ? `To: ${formatSenderName(msg.to || '(No recipient)')}`
                                : formatSenderName(msg.from)}
                            </span>
                            <span
                              className={[
                                'text-sm truncate',
                                msg.isUnread
                                  ? 'font-semibold text-text'
                                  : 'font-normal text-text',
                              ].join(' ')}
                            >
                              {msg.subject}
                            </span>
                          </div>
                          {msg.snippet && (
                            <p className="mt-1 text-xs text-text-muted truncate">
                              {msg.snippet}
                            </p>
                          )}
                        </div>
                      </div>

                      <span className="shrink-0 font-mono tabular-nums text-xs text-text-muted whitespace-nowrap pt-0.5">
                        {formatSessionDate(msg.internalDate)}
                      </span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>

            {nextPageToken && (
              <div className="flex justify-center border-t border-border bg-surface-subtle px-5 py-3.5">
                <Button
                  variant="secondary"
                  size="sm"
                  isLoading={loadingMore}
                  onClick={() =>
                    void loadProfileAndMessages(activeFolder, activeQuery, nextPageToken)
                  }
                >
                  Load more emails
                </Button>
              </div>
            )}
          </>
        )}
      </Card>

      {/* Message Reader Modal */}
      <Modal
        isOpen={Boolean(selectedSummary)}
        onClose={() => {
          setSelectedSummary(null);
          setSelectedDetail(null);
          setDetailError(null);
        }}
        title={selectedDetail?.subject ?? selectedSummary?.subject ?? 'Email'}
        description={
          selectedSummary
            ? `Received ${formatDateTime(selectedSummary.internalDate)}`
            : undefined
        }
        size="lg"
        footer={
          selectedSummary && (
            <div className="flex w-full flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {selectedDetail && (
                  <Button
                    variant="primary"
                    size="sm"
                    leftIcon={<Reply className="h-3.5 w-3.5" />}
                    onClick={() => handleStartReply(selectedDetail)}
                  >
                    Reply
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={
                    selectedSummary.isUnread ? (
                      <MailCheck className="h-3.5 w-3.5" />
                    ) : (
                      <MailOpen className="h-3.5 w-3.5" />
                    )
                  }
                  onClick={() =>
                    setPendingAction({
                      type: 'toggleRead',
                      message: selectedSummary,
                      markAsRead: selectedSummary.isUnread,
                    })
                  }
                >
                  {selectedSummary.isUnread ? 'Mark as read' : 'Mark as unread'}
                </Button>
                {activeFolder !== 'TRASH' && (
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<Trash2 className="h-3.5 w-3.5 text-danger-text" />}
                    className="text-danger-text hover:bg-danger-soft hover:text-danger-text"
                    onClick={() =>
                      setPendingAction({
                        type: 'trash',
                        message: selectedSummary,
                      })
                    }
                  >
                    Move to Trash
                  </Button>
                )}
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSelectedSummary(null);
                  setSelectedDetail(null);
                }}
              >
                Close
              </Button>
            </div>
          )
        }
      >
        {loadingDetail ? (
          <div className="space-y-4">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
            <div className="pt-3 space-y-2.5">
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-5/6" />
              <Skeleton className="h-3.5 w-4/5" />
              <Skeleton className="h-3.5 w-2/3" />
            </div>
          </div>
        ) : detailError ? (
          <ErrorState
            compact
            title="Unable to load message"
            message={detailError}
            onRetry={() => selectedSummary && void handleOpenMessage(selectedSummary)}
          />
        ) : selectedDetail ? (
          <div className="space-y-4">
            <dl className="grid grid-cols-1 gap-2 rounded-xl border border-border bg-surface-subtle p-3.5 text-xs sm:grid-cols-[72px_1fr]">
              <dt className="font-semibold text-text-muted">From</dt>
              <dd className="text-text break-words">{selectedDetail.from}</dd>

              {selectedDetail.to && (
                <>
                  <dt className="font-semibold text-text-muted">To</dt>
                  <dd className="text-text break-words">{selectedDetail.to}</dd>
                </>
              )}

              {selectedDetail.cc && (
                <>
                  <dt className="font-semibold text-text-muted">Cc</dt>
                  <dd className="text-text break-words">{selectedDetail.cc}</dd>
                </>
              )}

              <dt className="font-semibold text-text-muted">Date</dt>
              <dd className="font-mono tabular-nums text-text">
                {formatDateTime(selectedDetail.internalDate)}
              </dd>
            </dl>

            {selectedDetail.attachmentNames.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs text-text">
                <Paperclip className="h-3.5 w-3.5 text-text-muted shrink-0" aria-hidden="true" />
                <span className="font-medium text-text-muted">Attachments:</span>
                {selectedDetail.attachmentNames.map((name, i) => (
                  <span
                    key={`${name}-${i}`}
                    className="rounded-md bg-surface-muted px-2 py-0.5 font-mono text-[11px] text-text"
                  >
                    {name}
                  </span>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-border bg-surface p-4 text-sm text-text leading-relaxed whitespace-pre-wrap break-words">
              {selectedDetail.bodyText}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Compose / Reply Modal */}
      <Modal
        isOpen={composeOpen}
        onClose={() => {
          setComposeOpen(false);
          setComposeErrors({});
        }}
        title={composeForm.threadId ? 'Reply via Gmail' : 'Compose email'}
        description={`Sending from ${profile?.emailAddress ?? user?.email ?? 'your Gmail account'}`}
        size="lg"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2.5">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<FileText className="h-3.5 w-3.5" />}
              onClick={handleRequestSaveDraft}
            >
              Save draft
            </Button>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setComposeOpen(false);
                  setComposeErrors({});
                }}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Send className="h-3.5 w-3.5" />}
                onClick={handleRequestSend}
              >
                Send email
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <FormField id="gmail-to" label="To" required error={composeErrors.to}>
            <input
              id="gmail-to"
              type="text"
              value={composeForm.to}
              onChange={(e) => setComposeForm((prev) => ({ ...prev, to: e.target.value }))}
              placeholder="recipient@example.com"
              className={INPUT_CLASS}
            />
          </FormField>

          <FormField
            id="gmail-cc"
            label="Cc"
            hint="Optional. Separate multiple email addresses with commas."
            error={composeErrors.cc}
          >
            <input
              id="gmail-cc"
              type="text"
              value={composeForm.cc}
              onChange={(e) => setComposeForm((prev) => ({ ...prev, cc: e.target.value }))}
              placeholder="cc@example.com"
              className={INPUT_CLASS}
            />
          </FormField>

          <FormField id="gmail-subject" label="Subject" required error={composeErrors.subject}>
            <input
              id="gmail-subject"
              type="text"
              value={composeForm.subject}
              onChange={(e) =>
                setComposeForm((prev) => ({ ...prev, subject: e.target.value }))
              }
              placeholder="Subject line"
              className={INPUT_CLASS}
            />
          </FormField>

          <FormField id="gmail-body" label="Message" required error={composeErrors.body}>
            <textarea
              id="gmail-body"
              rows={8}
              value={composeForm.body}
              onChange={(e) => setComposeForm((prev) => ({ ...prev, body: e.target.value }))}
              placeholder="Write your email message…"
              className={TEXTAREA_CLASS}
            />
          </FormField>
        </div>
      </Modal>

      {/* Mandatory Confirmation Dialog for every mutating/destructive Gmail API call */}
      <ConfirmDialog
        isOpen={Boolean(pendingAction && confirmDialogConfig)}
        onClose={() => {
          if (!executingAction) {
            setPendingAction(null);
          }
        }}
        onConfirm={() => void handleConfirmPendingAction()}
        title={confirmDialogConfig?.title ?? 'Confirm action'}
        description={confirmDialogConfig?.description ?? ''}
        confirmLabel={confirmDialogConfig?.confirmLabel ?? 'Confirm'}
        destructive={confirmDialogConfig?.destructive ?? false}
        isLoading={executingAction}
      />
    </div>
  );
}
