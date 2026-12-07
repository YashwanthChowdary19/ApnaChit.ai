import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { ChatMessage, ChatSession } from '../types/api';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup connectivity verification
async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

// Blueprint-synced field constraints (see firebase-blueprint.json)
const MAX_DISPLAY_NAME_LEN = 120;
const MAX_EMAIL_LEN = 254;
const MAX_PHOTO_URL_LEN = 500;
const MAX_CHAT_TITLE_LEN = 120;
const MAX_MESSAGE_CONTENT_LEN = 20000;
const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return VALID_ID_REGEX.test(cleaned) ? cleaned : `id_${Date.now()}`;
}

function truncateText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

function toIsoString(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return new Date().toISOString();
}

/**
 * Ensures the signed-in user's private profile exists and stays synced in /users/{uid}.
 */
export async function syncUserProfile(user: User): Promise<void> {
  if (!user.uid || !user.email || !user.emailVerified) {
    return;
  }

  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);

  const fallbackName = user.email.split('@')[0] || 'ApnaChit Member';
  const displayName = truncateText(user.displayName || fallbackName, MAX_DISPLAY_NAME_LEN) || 'ApnaChit Member';
  const email = truncateText(user.email, MAX_EMAIL_LEN);
  const photoURL = truncateText(user.photoURL ?? '', MAX_PHOTO_URL_LEN);

  try {
    const existingSnap = await getDoc(userRef);
    if (!existingSnap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        displayName,
        email,
        photoURL,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingData = existingSnap.data();
      if (
        existingData.displayName !== displayName ||
        existingData.email !== email ||
        existingData.photoURL !== photoURL
      ) {
        await updateDoc(userRef, {
          displayName,
          email,
          photoURL,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

/**
 * Loads up to 50 saved conversation headers for a verified signed-in user.
 */
export async function loadUserChatsFromFirestore(userId: string): Promise<ChatSession[]> {
  const chatsPath = `users/${userId}/chats`;
  try {
    const chatsQuery = query(
      collection(db, 'users', userId, 'chats'),
      where('ownerId', '==', userId),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const snapshot = await getDocs(chatsQuery);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        title: typeof data.title === 'string' ? data.title : 'Conversation',
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
        messages: [],
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, chatsPath);
  }
}

/**
 * Loads ordered messages for a specific saved chat owned by the signed-in user.
 */
export async function loadChatMessagesFromFirestore(
  userId: string,
  chatId: string
): Promise<ChatMessage[]> {
  const messagesPath = `users/${userId}/chats/${chatId}/messages`;
  try {
    const messagesQuery = query(
      collection(db, 'users', userId, 'chats', chatId, 'messages'),
      where('ownerId', '==', userId),
      orderBy('createdAt', 'asc'),
      limit(100)
    );
    const snapshot = await getDocs(messagesQuery);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        role: data.role === 'assistant' ? 'assistant' : 'user',
        content: typeof data.content === 'string' ? data.content : '',
        timestamp: toIsoString(data.createdAt),
        status: 'sent' as const,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, messagesPath);
  }
}

/**
 * Atomically saves a chat header (if new or updated) and a single message to Firestore.
 */
export async function saveMessageToFirestore(params: {
  userId: string;
  chatId: string;
  title: string;
  isNewChat: boolean;
  message: Pick<ChatMessage, 'id' | 'role' | 'content'>;
}): Promise<void> {
  const safeChatId = sanitizeId(params.chatId);
  const safeMessageId = sanitizeId(params.message.id);
  const safeTitle = truncateText(params.title, MAX_CHAT_TITLE_LEN) || 'Conversation';
  const safeContent = truncateText(params.message.content, MAX_MESSAGE_CONTENT_LEN);
  if (!safeContent) return;

  const chatRef = doc(db, 'users', params.userId, 'chats', safeChatId);
  const messageRef = doc(db, 'users', params.userId, 'chats', safeChatId, 'messages', safeMessageId);
  const path = `users/${params.userId}/chats/${safeChatId}/messages/${safeMessageId}`;

  try {
    const batch = writeBatch(db);
    if (params.isNewChat) {
      batch.set(chatRef, {
        ownerId: params.userId,
        title: safeTitle,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(chatRef, {
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(messageRef, {
      ownerId: params.userId,
      chatId: safeChatId,
      role: params.message.role,
      content: safeContent,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Deletes a user's saved chat and its messages subcollection documents.
 */
export async function deleteUserChatFromFirestore(
  userId: string,
  chatId: string
): Promise<void> {
  const chatPath = `users/${userId}/chats/${chatId}`;
  try {
    const messagesQuery = query(
      collection(db, 'users', userId, 'chats', chatId, 'messages'),
      where('ownerId', '==', userId),
      limit(100)
    );
    const messagesSnap = await getDocs(messagesQuery);
    const batch = writeBatch(db);
    for (const msgDoc of messagesSnap.docs) {
      batch.delete(msgDoc.ref);
    }
    batch.delete(doc(db, 'users', userId, 'chats', chatId));
    await batch.commit();
  } catch (error) {
    try {
      await deleteDoc(doc(db, 'users', userId, 'chats', chatId));
    } catch {
      handleFirestoreError(error, OperationType.DELETE, chatPath);
    }
  }
}
