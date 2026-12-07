import { useCallback, useEffect, useRef, useState } from 'react';
import {
  deleteUserChatFromFirestore,
  loadChatMessagesFromFirestore,
  loadUserChatsFromFirestore,
  saveMessageToFirestore,
  syncUserProfile,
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
      .filter((session) => session.messages.length > 0)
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

export function deriveSessionTitle(firstUserMessage: string): string {
  const cleaned = firstUserMessage.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Conversation';
  return cleaned.length > 48 ? `${cleaned.slice(0, 48).trim()}…` : cleaned;
}

export interface UseChatStorageResult {
  sessions: ChatSession[];
  activeSessionId: string | null;
  activeSession: ChatSession | null;
  isLoadingHistory: boolean;
  selectSession: (sessionId: string) => void;
  startNewChat: () => void;
  upsertSession: (session: ChatSession) => void;
  persistMessageToCloud: (params: {
    chatId: string;
    title: string;
    isNewChat: boolean;
    message: Pick<ChatMessage, 'id' | 'role' | 'content'>;
  }) => Promise<void>;
  deleteSession: (sessionId: string) => void;
}

/**
 * Persists real user chat conversations:
 * - Signed-in verified Google users: synced securely in Firestore under /users/{uid}/chats
 * - Guests: stored locally in localStorage
 * Starts completely empty until real conversations exist.
 */
export function useChatStorage(): UseChatStorageResult {
  const { user, authReady } = useAuth();
  const uid = user?.emailVerified ? user.uid : null;

  const [sessions, setSessions] = useState<ChatSession[]>(() => loadSessionsFromStorage());
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => {
    const loaded = loadSessionsFromStorage();
    return loaded.length > 0 ? loaded[0].id : null;
  });
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(false);
  const loadedMessageChatsRef = useRef<Set<string>>(new Set());

  // Sync between guest localStorage and authenticated Firestore chats when auth changes
  useEffect(() => {
    if (!authReady) return;

    if (!uid) {
      loadedMessageChatsRef.current.clear();
      const localSessions = loadSessionsFromStorage();
      setSessions(localSessions);
      setActiveSessionId(localSessions.length > 0 ? localSessions[0].id : null);
      setIsLoadingHistory(false);
      return;
    }

    let isActive = true;
    loadedMessageChatsRef.current.clear();
    setIsLoadingHistory(true);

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
        const firstMessages = await loadChatMessagesFromFirestore(uid, firstChat.id);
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

  // Persist guest sessions to localStorage when not signed in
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
        loadChatMessagesFromFirestore(uid, sessionId)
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
      if (!uid || !user) return;
      try {
        if (params.isNewChat) {
          await syncUserProfile(user);
        }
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
    [uid, user]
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
        void deleteUserChatFromFirestore(uid, sessionId).catch((err) => {
          console.error('Failed to delete cloud chat:', err);
        });
      }
    },
    [uid]
  );

  return {
    sessions,
    activeSessionId,
    activeSession,
    isLoadingHistory,
    selectSession,
    startNewChat,
    upsertSession,
    persistMessageToCloud,
    deleteSession,
  };
}
