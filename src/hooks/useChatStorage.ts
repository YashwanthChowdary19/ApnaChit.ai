import { useCallback, useEffect, useRef, useState } from 'react';
import {
  deleteUserChatFromFirestore,
  importGuestChatsToFirestore,
  loadChatMessagesFromFirestore,
  loadUserChatsFromFirestore,
  renameUserChatInFirestore,
  saveMessageToFirestore,
} from '../lib/firebase';
import type { ChatMessage, ChatSession } from '../types/api';
import { useAuth } from './useAuth';

const STORAGE_KEY = 'apnachit_assistant_sessions_v1';

function isValidChatMessage(item: unknown): item is ChatMessage {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    (candidate.role === 'user' || candidate.role === 'assistant') &&
    typeof candidate.content === 'string' &&
    typeof candidate.timestamp === 'string'
  );
}

function isValidChatSession(item: unknown): item is ChatSession {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.title === 'string' &&
    typeof candidate.createdAt === 'string' &&
    typeof candidate.updatedAt === 'string' &&
    Array.isArray(candidate.messages) &&
    candidate.messages.every(isValidChatMessage)
  );
}

function loadSessionsFromStorage(): ChatSession[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isValidChatSession)
      .filter((session) => session.messages.some((m) => m.status !== 'error'))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  } catch {
    return [];
  }
}

function saveSessionsToStorage(sessions: ChatSession[]): void {
  if (typeof window === 'undefined') return;
  try {
    const nonEmpty = sessions.filter((session) => session.messages.length > 0);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nonEmpty));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function clearGuestStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function deriveSessionTitle(firstUserMessage: string): string {
  const cleaned = firstUserMessage.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Conversation';
  return cleaned.length > 56 ? `${cleaned.slice(0, 56).trim()}…` : cleaned;
}

export interface UseChatStorageResult {
  sessions: ChatSession[];
  activeSessionId: string | null;
  activeSession: ChatSession | null;
  isLoadingHistory: boolean;
  isSignedIn: boolean;
  guestChatsPendingImport: ChatSession[];
  isImportingGuestChats: boolean;
  guestImportError: string | null;
  selectSession: (sessionId: string) => void;
  startNewChat: () => void;
  upsertSession: (session: ChatSession) => void;
  persistMessageToCloud: (params: {
    chatId: string;
    title: string;
    isNewChat: boolean;
    message: Pick<ChatMessage, 'id' | 'role' | 'content'>;
  }) => Promise<void>;
  renameSession: (sessionId: string, newTitle: string) => Promise<void>;
  deleteSession: (sessionId: string) => void;
  importGuestChats: () => Promise<void>;
  dismissGuestImport: () => void;
}

/**
 * Persists real user chat conversations:
 * - Signed-in verified Google users: stored in Firestore under chats/{chatId} + messages/{messageId}
 * - Guests: stored in localStorage, with an opt-in banner to save them to Firestore after sign-in
 */
export function useChatStorage(): UseChatStorageResult {
  const { user, authReady } = useAuth();
  const uid = user?.emailVerified ? user.uid : null;
  const isSignedIn = Boolean(uid);

  const [sessions, setSessions] = useState<ChatSession[]>(() => loadSessionsFromStorage());
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => {
    const loaded = loadSessionsFromStorage();
    return loaded.length > 0 ? loaded[0].id : null;
  });
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(false);
  const [guestChatsPendingImport, setGuestChatsPendingImport] = useState<ChatSession[]>([]);
  const [isImportingGuestChats, setIsImportingGuestChats] = useState<boolean>(false);
  const [guestImportError, setGuestImportError] = useState<string | null>(null);

  const loadedMessageChatsRef = useRef<Set<string>>(new Set());

  // Sync between guest localStorage and authenticated Firestore chats when auth changes
  useEffect(() => {
    if (!authReady) return;

    if (!uid) {
      loadedMessageChatsRef.current.clear();
      setGuestChatsPendingImport([]);
      setGuestImportError(null);
      const localSessions = loadSessionsFromStorage();
      setSessions(localSessions);
      setActiveSessionId(localSessions.length > 0 ? localSessions[0].id : null);
      setIsLoadingHistory(false);
      return;
    }

    let isActive = true;
    loadedMessageChatsRef.current.clear();
    setIsLoadingHistory(true);
    setGuestImportError(null);

    // Check if guest had real chats saved in localStorage before signing in
    const localGuestSessions = loadSessionsFromStorage();
    setGuestChatsPendingImport(localGuestSessions);

    loadUserChatsFromFirestore(uid)
      .then(async (cloudSessions) => {
        if (!isActive) return;
        if (cloudSessions.length === 0) {
          setSessions([]);
          setActiveSessionId(null);
          setIsLoadingHistory(false);
          return;
        }

        const firstChat = cloudSessions[0];
        const firstMessages = await loadChatMessagesFromFirestore(firstChat.id);
        if (!isActive) return;

        loadedMessageChatsRef.current.add(firstChat.id);
        const hydrated = cloudSessions.map((session, idx) =>
          idx === 0 ? { ...session, messages: firstMessages } : session
        );
        setSessions(hydrated);
        setActiveSessionId(firstChat.id);
        setIsLoadingHistory(false);
      })
      .catch((err) => {
        if (!isActive) return;
        console.error('Failed to load cloud chat history:', err);
        setSessions([]);
        setActiveSessionId(null);
        setIsLoadingHistory(false);
      });

    return () => {
      isActive = false;
    };
  }, [authReady, uid]);

  // Persist guest sessions to localStorage when signed out
  useEffect(() => {
    if (!authReady || uid) return;
    saveSessionsToStorage(sessions);
  }, [authReady, uid, sessions]);

  const activeSession =
    activeSessionId !== null
      ? sessions.find((session) => session.id === activeSessionId) ?? null
      : null;

  const selectSession = useCallback(
    (sessionId: string) => {
      setActiveSessionId(sessionId);

      if (uid && !loadedMessageChatsRef.current.has(sessionId)) {
        setIsLoadingHistory(true);
        loadChatMessagesFromFirestore(sessionId)
          .then((messages) => {
            loadedMessageChatsRef.current.add(sessionId);
            setSessions((prev) =>
              prev.map((session) =>
                session.id === sessionId ? { ...session, messages } : session
              )
            );
          })
          .catch((err) => {
            console.error('Failed to load chat messages:', err);
          })
          .finally(() => {
            setIsLoadingHistory(false);
          });
      }
    },
    [uid]
  );

  const startNewChat = useCallback(() => {
    setActiveSessionId(null);
  }, []);

  const upsertSession = useCallback((updatedSession: ChatSession) => {
    loadedMessageChatsRef.current.add(updatedSession.id);
    setSessions((prev) => {
      const existingIndex = prev.findIndex((s) => s.id === updatedSession.id);
      const next =
        existingIndex >= 0
          ? prev.map((s) => (s.id === updatedSession.id ? updatedSession : s))
          : [updatedSession, ...prev];
      return next.sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
    });
    setActiveSessionId(updatedSession.id);
  }, []);

  const persistMessageToCloud = useCallback(
    async (params: {
      chatId: string;
      title: string;
      isNewChat: boolean;
      message: Pick<ChatMessage, 'id' | 'role' | 'content'>;
    }): Promise<void> => {
      if (!uid) return;
      try {
        await saveMessageToFirestore({
          userId: uid,
          chatId: params.chatId,
          title: params.title,
          isNewChat: params.isNewChat,
          message: params.message,
        });
      } catch (err) {
        console.error('Cloud chat sync error:', err);
      }
    },
    [uid]
  );

  const renameSession = useCallback(
    async (sessionId: string, newTitle: string): Promise<void> => {
      const cleaned = newTitle.trim().slice(0, 120);
      if (!cleaned) return;

      const updatedAt = new Date().toISOString();
      setSessions((prev) =>
        prev.map((session) =>
          session.id === sessionId
            ? { ...session, title: cleaned, updatedAt }
            : session
        )
      );

      if (uid) {
        await renameUserChatInFirestore(sessionId, cleaned);
      }
    },
    [uid]
  );

  const deleteSession = useCallback(
    (sessionId: string) => {
      loadedMessageChatsRef.current.delete(sessionId);
      setSessions((prev) => {
        const next = prev.filter((s) => s.id !== sessionId);
        setActiveSessionId((currentId) => {
          if (currentId !== sessionId) return currentId;
          return next.length > 0 ? next[0].id : null;
        });
        return next;
      });

      if (uid) {
        void deleteUserChatFromFirestore(sessionId).catch((err) => {
          console.error('Failed to delete cloud chat:', err);
        });
      }
    },
    [uid]
  );

  const importGuestChats = useCallback(async () => {
    if (!uid || guestChatsPendingImport.length === 0 || isImportingGuestChats) {
      return;
    }

    setIsImportingGuestChats(true);
    setGuestImportError(null);
    try {
      const imported = await importGuestChatsToFirestore(uid, guestChatsPendingImport);
      clearGuestStorage();
      setGuestChatsPendingImport([]);

      if (imported.length > 0) {
        for (const item of imported) {
          loadedMessageChatsRef.current.add(item.id);
        }
        setSessions((prev) => {
          const existingIds = new Set(prev.map((s) => s.id));
          const merged = [
            ...imported.filter((s) => !existingIds.has(s.id)),
            ...prev,
          ];
          return merged.sort(
            (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
          );
        });
        setActiveSessionId(imported[0].id);
      }
    } catch (error) {
      console.error('Guest chat import failed:', error);
      setGuestImportError(
        'Could not save your guest conversations right now. Please try again.'
      );
    } finally {
      setIsImportingGuestChats(false);
    }
  }, [uid, guestChatsPendingImport, isImportingGuestChats]);

  const dismissGuestImport = useCallback(() => {
    setGuestChatsPendingImport([]);
    setGuestImportError(null);
  }, []);

  return {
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
  };
}
