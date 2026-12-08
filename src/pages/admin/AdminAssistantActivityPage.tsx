import { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, RefreshCw } from 'lucide-react';
import { Button } from '../../components/Button';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { Modal } from '../../components/Modal';
import { Skeleton } from '../../components/Skeleton';
import {
  fetchAdminChatsWithCounts,
  subscribeAllUsers,
} from '../../lib/dashboardApi';
import { loadChatMessagesFromFirestore } from '../../lib/firebase';
import { formatDateTime } from '../../lib/format';
import type { ChatMessage } from '../../types/api';
import type { AdminChatSummary, UserProfile } from '../../types/dashboard';

export function AdminAssistantActivityPage() {
  const [chats, setChats] = useState<AdminChatSummary[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedChat, setSelectedChat] = useState<AdminChatSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);

  const loadChats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchAdminChatsWithCounts();
      setChats(list);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load assistant activity.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadChats();
    const unsubUsers = subscribeAllUsers(setUsers, () => {});
    return unsubUsers;
  }, [loadChats]);

  const userById = useMemo(
    () => new Map(users.map((u) => [u.uid, u])),
    [users]
  );

  const openChatTranscript = async (chat: AdminChatSummary) => {
    setSelectedChat(chat);
    setMessages([]);
    setMessagesError(null);
    setMessagesLoading(true);
    try {
      const loaded = await loadChatMessagesFromFirestore(chat.id);
      setMessages(loaded);
    } catch (err) {
      setMessagesError(
        err instanceof Error ? err.message : 'Unable to load conversation messages.'
      );
    } finally {
      setMessagesLoading(false);
    }
  };

  const columns: DataTableColumn<AdminChatSummary>[] = [
    {
      key: 'user',
      header: 'User',
      sortValue: (c) => userById.get(c.userId)?.displayName || c.userId,
      render: (c) => {
        const owner = userById.get(c.userId);
        return (
          <div>
            <p className="font-medium text-slate-950">
              {owner?.displayName || 'Registered User'}
            </p>
            <p className="text-xs text-slate-500">
              {owner?.email || c.userId}
            </p>
          </div>
        );
      },
    },
    {
      key: 'title',
      header: 'Conversation Title',
      sortValue: (c) => c.title,
      render: (c) => (
        <p className="font-medium text-slate-900 max-w-sm truncate">{c.title}</p>
      ),
    },
    {
      key: 'messageCount',
      header: 'Messages',
      align: 'right',
      sortValue: (c) => c.messageCount,
      render: (c) => (
        <span className="font-mono tabular-nums font-medium text-slate-700">
          {c.messageCount}
        </span>
      ),
    },
    {
      key: 'updatedAt',
      header: 'Last Activity',
      sortValue: (c) => c.updatedAt,
      render: (c) => (
        <span className="font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
          {formatDateTime(c.updatedAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (c) => (
        <Button
          variant="ghost"
          size="sm"
          leftIcon={<Eye className="h-3.5 w-3.5" />}
          onClick={() => void openChatTranscript(c)}
        >
          Inspect
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {error && (
        <ErrorState
          compact
          title="Unable to load assistant activity"
          message={error}
          onRetry={() => void loadChats()}
        />
      )}

      <DataTable
        columns={columns}
        data={chats}
        rowKey={(c) => c.id}
        isLoading={loading}
        searchable
        searchPlaceholder="Search conversations by title or user…"
        getSearchText={(c) => {
          const owner = userById.get(c.userId);
          return `${c.title} ${owner?.displayName || ''} ${owner?.email || ''} ${c.userId}`;
        }}
        headerActions={
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => void loadChats()}
          >
            Refresh
          </Button>
        }
        emptyTitle="No saved assistant conversations yet"
        emptyDescription="Signed-in user conversations with the ApnaChit Assistant will appear here (read-only)."
        caption="Read-only assistant chat activity"
      />

      <Modal
        isOpen={Boolean(selectedChat)}
        onClose={() => setSelectedChat(null)}
        title={selectedChat?.title ?? 'Conversation'}
        description={
          selectedChat
            ? `Read-only transcript · Last updated ${formatDateTime(selectedChat.updatedAt)}`
            : undefined
        }
        size="xl"
      >
        {messagesLoading ? (
          <div className="space-y-3">
            <Skeleton variant="block" className="h-16" />
            <Skeleton variant="block" className="h-24" />
          </div>
        ) : messagesError ? (
          <ErrorState compact title="Could not load transcript" message={messagesError} />
        ) : messages.length === 0 ? (
          <p className="text-sm text-slate-500 py-4 text-center">
            No messages recorded in this chat.
          </p>
        ) : (
          <div className="space-y-3">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={[
                  'rounded-xl border p-3.5 text-sm',
                  msg.role === 'user'
                    ? 'border-brand-100 bg-brand-50/60 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-800',
                ].join(' ')}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5 text-xs">
                  <span className="font-semibold uppercase tracking-wide text-slate-600">
                    {msg.role === 'user' ? 'User' : 'ApnaChit Assistant'}
                  </span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {formatDateTime(msg.timestamp)}
                  </span>
                </div>
                <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
