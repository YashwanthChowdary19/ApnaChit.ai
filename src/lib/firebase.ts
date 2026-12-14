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
import { getFunctions } from 'firebase/functions';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';
import type { ChatMessage, ChatSession } from '../types/api';
import type { Role } from '../types/dashboard';
import { getActiveFormatLanguage, getUseNativeNumerals } from './format';
import { normalizeLanguageCode } from './languages';
import { isBootstrapAdminEmail } from './siteConfig';
import { normalizeThemePreference } from './theme';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const functions = getFunctions(app, 'us-central1');

export const configuredStorageBucket =
  typeof firebaseConfig.storageBucket === 'string'
    ? firebaseConfig.storageBucket.trim()
    : '';
export const isStorageConfigured = configuredStorageBucket.length > 0;
export const storage: FirebaseStorage = isStorageConfigured
  ? getStorage(app, `gs://${configuredStorageBucket}`)
  : getStorage(app);

/**
 * Returns an alternate FirebaseStorage instance checking the other standard bucket suffix
 * (.appspot.com vs .firebasestorage.app) when the primary bucket is unreachable.
 */
export function getAlternateStorageInstance(): {
  instance: FirebaseStorage;
  bucket: string;
} | null {
  if (!isStorageConfigured || !firebaseConfig.projectId) return null;
  const projectId = firebaseConfig.projectId.trim();
  const altBucket = configuredStorageBucket.endsWith('.firebasestorage.app')
    ? `${projectId}.appspot.com`
    : configuredStorageBucket.endsWith('.appspot.com')
      ? `${projectId}.firebasestorage.app`
      : null;
  if (!altBucket || altBucket === configuredStorageBucket) return null;
  return {
    instance: getStorage(app, `gs://${altBucket}`),
    bucket: altBucket,
  };
}

export const GMAIL_SCOPES = [
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/gmail.addons.current.action.compose',
  'https://www.googleapis.com/auth/gmail.addons.current.message.action',
  'https://www.googleapis.com/auth/gmail.addons.current.message.metadata',
  'https://www.googleapis.com/auth/gmail.addons.current.message.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.insert',
  'https://www.googleapis.com/auth/gmail.labels',
  'https://www.googleapis.com/auth/gmail.metadata',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.settings.basic',
  'https://www.googleapis.com/auth/gmail.settings.sharing',
] as const;

export const SHEETS_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
] as const;

export const WORKSPACE_SCOPES = [...GMAIL_SCOPES, ...SHEETS_SCOPES] as const;

export const googleProvider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

/**
 * Builds a GoogleAuthProvider configured with all Workspace scopes (Gmail + Google Sheets/Drive)
 * and explicit consent prompt for connecting or re-authorizing Google Workspace access.
 */
export function createWorkspaceConsentProvider(loginHint?: string | null): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = {
    prompt: 'consent select_account',
  };
  if (loginHint) {
    params.login_hint = loginHint;
  }
  provider.setCustomParameters(params);
  return provider;
}

export const createGmailConsentProvider = createWorkspaceConsentProvider;

// In-memory storage for the Google OAuth Gmail access token.
// Intentionally never persisted to localStorage or sessionStorage.
let inMemoryGmailAccessToken: string | null = null;

export function getGmailAccessToken(): string | null {
  return inMemoryGmailAccessToken;
}

export function setGmailAccessToken(token: string | null): void {
  inMemoryGmailAccessToken = token && token.trim().length > 0 ? token.trim() : null;
}

export function clearGmailAccessToken(): void {
  inMemoryGmailAccessToken = null;
}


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

export const CONTACT_SUBJECTS = [
  'General enquiry',
  'Support',
  'Partnership',
  'Feedback',
  'Other',
] as const;

export type ContactSubject = (typeof CONTACT_SUBJECTS)[number];

const MAX_DISPLAY_NAME_LEN = 120;
const MAX_EMAIL_LEN = 254;
const MAX_PHOTO_URL_LEN = 500;
const MAX_PHONE_LEN = 30;
const MAX_DOB_LEN = 20;
const MAX_ADDRESS_LEN = 300;
const MAX_CITY_LEN = 80;
const MAX_STATE_LEN = 80;
const MAX_PINCODE_LEN = 10;
const MAX_OCCUPATION_LEN = 120;
const MAX_NOMINEE_NAME_LEN = 120;
const MAX_NOMINEE_RELATIONSHIP_LEN = 60;
const MAX_SHEET_ID_LEN = 128;
const MAX_SHEET_URL_LEN = 300;
const MAX_SHEET_TAB_LEN = 100;
const MAX_SYNCED_AT_LEN = 40;
const MAX_CHAT_TITLE_LEN = 120;
const MAX_MESSAGE_CONTENT_LEN = 20000;
const MAX_CONTACT_NAME_LEN = 120;
const MAX_CONTACT_MESSAGE_LEN = 2000;
const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (VALID_ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function truncateText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function toIsoString(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return new Date().toISOString();
}

export function getDashboardPathForRole(role: Role): string {
  switch (role) {
    case 'admin':
      return '/admin';
    case 'organizer':
      return '/organizer';
    default:
      return '/member';
  }
}

/**
 * Returns true when the Firebase user signed in with Google using a verified
 * email address listed in ADMIN_EMAILS (case-insensitive).
 */
export function isVerifiedGoogleBootstrapAdmin(
  user: User | null | undefined
): boolean {
  if (!user?.email || !user.emailVerified) {
    return false;
  }
  if (!isBootstrapAdminEmail(user.email)) {
    return false;
  }
  return (user.providerData ?? []).some(
    (provider) => provider.providerId === 'google.com'
  );
}

/**
 * Creates or updates users/{uid} with { uid, displayName, email, photoURL, phone, role, kycStatus, disabled, createdAt, lastLoginAt }.
 * Regular new users default to role: "member", kycStatus: "not_submitted", and disabled: false.
 * Verified Google accounts matching ADMIN_EMAILS are promoted to role: "admin" and kycStatus: "approved" on every login.
 */
export async function syncUserProfile(
  user: User,
  forceUpdateLoginTimestamp = false,
  overrideDisplayName?: string
): Promise<Role> {
  if (!user.uid || !user.email) {
    return 'member';
  }

  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const isBootstrapAdmin = isVerifiedGoogleBootstrapAdmin(user);

  const fallbackName = user.email.split('@')[0] || 'ApnaChit Member';
  const displayName =
    truncateText(
      overrideDisplayName || user.displayName || fallbackName,
      MAX_DISPLAY_NAME_LEN
    ) || 'ApnaChit Member';
  const email = truncateText(user.email, MAX_EMAIL_LEN);
  const photoURL = truncateText(user.photoURL ?? '', MAX_PHOTO_URL_LEN);

  try {
    const existingSnap = await getDoc(userRef);
    if (!existingSnap.exists()) {
      const initialRole: Role = isBootstrapAdmin ? 'admin' : 'member';
      const initialKycStatus = isBootstrapAdmin ? 'approved' : 'not_submitted';
      await setDoc(userRef, {
        uid: user.uid,
        displayName,
        email,
        photoURL,
        phone: '',
        role: initialRole,
        kycStatus: initialKycStatus,
        disabled: false,
        emailNotifications: true,
        preferredLanguage: getActiveFormatLanguage(),
        useNativeNumerals: getUseNativeNumerals(),
        createdAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      });
      return initialRole;
    }

    const existingData = existingSnap.data();
    const hasRole =
      existingData.role === 'admin' ||
      existingData.role === 'organizer' ||
      existingData.role === 'member';
    const hasKycStatus =
      existingData.kycStatus === 'not_submitted' ||
      existingData.kycStatus === 'pending' ||
      existingData.kycStatus === 'approved' ||
      existingData.kycStatus === 'rejected' ||
      existingData.kycStatus === 'needs_more_info';
    const hasDisabled = typeof existingData.disabled === 'boolean';
    const hasPhone = typeof existingData.phone === 'string';
    const needsBootstrapPromotion =
      isBootstrapAdmin &&
      (existingData.role !== 'admin' || existingData.kycStatus !== 'approved');
    const resolvedRole: Role = isBootstrapAdmin
      ? 'admin'
      : existingData.role === 'admin' || existingData.role === 'organizer'
        ? existingData.role
        : 'member';

    if (
      forceUpdateLoginTimestamp ||
      needsBootstrapPromotion ||
      !hasRole ||
      !hasKycStatus ||
      !hasDisabled ||
      !hasPhone ||
      existingData.displayName !== displayName ||
      existingData.email !== email ||
      existingData.photoURL !== photoURL
    ) {
      const updates: Record<string, unknown> = {
        displayName: existingData.displayName || displayName,
        email,
        photoURL,
        phone: hasPhone ? existingData.phone : '',
        lastLoginAt: serverTimestamp(),
      };
      if (isBootstrapAdmin) {
        updates.role = 'admin';
        updates.kycStatus = 'approved';
      } else {
        if (!hasRole) {
          updates.role = 'member';
        }
        if (!hasKycStatus) {
          updates.kycStatus = 'not_submitted';
        }
      }
      if (!hasDisabled) {
        updates.disabled = false;
      }
      await updateDoc(userRef, updates);
    }

    return resolvedRole;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export interface MemberProfileUpdateInput {
  displayName: string;
  phone: string;
  dateOfBirth?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  occupation?: string;
  nomineeName?: string;
  nomineeRelationship?: string;
  nomineePhone?: string;
}

/**
 * Allows a signed-in user to update their own editable member profile details in Firestore.
 * Never touches role, disabled, or kycStatus.
 */
export async function updateOwnUserProfile(
  uid: string,
  updates: MemberProfileUpdateInput
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const userPath = `users/${safeUid}`;
  const displayName = truncateText(updates.displayName, MAX_DISPLAY_NAME_LEN);
  const phone = truncateText(updates.phone, MAX_PHONE_LEN);

  if (!displayName) {
    throw new Error('Display name cannot be empty.');
  }

  const payload: Record<string, string> = {
    displayName,
    phone,
  };

  if (updates.dateOfBirth !== undefined) {
    payload.dateOfBirth = truncateText(updates.dateOfBirth, MAX_DOB_LEN);
  }
  if (updates.address !== undefined) {
    payload.address = truncateText(updates.address, MAX_ADDRESS_LEN);
  }
  if (updates.city !== undefined) {
    payload.city = truncateText(updates.city, MAX_CITY_LEN);
  }
  if (updates.state !== undefined) {
    payload.state = truncateText(updates.state, MAX_STATE_LEN);
  }
  if (updates.pincode !== undefined) {
    payload.pincode = truncateText(updates.pincode, MAX_PINCODE_LEN);
  }
  if (updates.occupation !== undefined) {
    payload.occupation = truncateText(updates.occupation, MAX_OCCUPATION_LEN);
  }
  if (updates.nomineeName !== undefined) {
    payload.nomineeName = truncateText(updates.nomineeName, MAX_NOMINEE_NAME_LEN);
  }
  if (updates.nomineeRelationship !== undefined) {
    payload.nomineeRelationship = truncateText(
      updates.nomineeRelationship,
      MAX_NOMINEE_RELATIONSHIP_LEN
    );
  }
  if (updates.nomineePhone !== undefined) {
    payload.nomineePhone = truncateText(updates.nomineePhone, MAX_PHONE_LEN);
  }

  try {
    await updateDoc(doc(db, 'users', safeUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

/**
 * Persists the user's connected Google Sheet link and last sync timestamp in users/{uid}.
 */
export async function updateOwnGoogleSheetLink(
  uid: string,
  meta: {
    googleSheetId: string;
    googleSheetUrl: string;
    googleSheetTab: string;
    googleSheetLastSyncedAt?: string;
  }
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const userPath = `users/${safeUid}`;

  const payload: Record<string, string> = {
    googleSheetId: truncateText(meta.googleSheetId, MAX_SHEET_ID_LEN),
    googleSheetUrl: truncateText(meta.googleSheetUrl, MAX_SHEET_URL_LEN),
    googleSheetTab: truncateText(meta.googleSheetTab, MAX_SHEET_TAB_LEN),
  };
  if (meta.googleSheetLastSyncedAt !== undefined) {
    payload.googleSheetLastSyncedAt = truncateText(
      meta.googleSheetLastSyncedAt,
      MAX_SYNCED_AT_LEN
    );
  }

  try {
    await updateDoc(doc(db, 'users', safeUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

/**
 * Allows a signed-in user to toggle optional reminder and receipt emails (users/{uid}.emailNotifications).
 */
export async function updateOwnEmailNotifications(
  uid: string,
  enabled: boolean
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const userPath = `users/${safeUid}`;
  try {
    await updateDoc(doc(db, 'users', safeUid), {
      emailNotifications: Boolean(enabled),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

/**
 * Persists the signed-in user's preferred UI & assistant language in users/{uid}.preferredLanguage.
 */
export async function updateOwnLanguagePreference(
  uid: string,
  languageCode: string
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const normalized = normalizeLanguageCode(languageCode);
  const userPath = `users/${safeUid}`;
  try {
    await updateDoc(doc(db, 'users', safeUid), {
      preferredLanguage: normalized,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

/**
 * Persists the signed-in user's native numerals preference in users/{uid}.useNativeNumerals.
 */
export async function updateOwnNativeNumerals(
  uid: string,
  enabled: boolean
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const userPath = `users/${safeUid}`;
  try {
    await updateDoc(doc(db, 'users', safeUid), {
      useNativeNumerals: Boolean(enabled),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

/**
 * Persists the signed-in user's preferred color theme in users/{uid}.preferredTheme.
 * Never touches role, disabled, or kycStatus.
 */
export async function updateOwnThemePreference(
  uid: string,
  preferredTheme: string
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const normalized = normalizeThemePreference(preferredTheme);
  const userPath = `users/${safeUid}`;
  try {
    await updateDoc(doc(db, 'users', safeUid), {
      preferredTheme: normalized,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

/**
 * Loads up to 50 saved conversations owned by the signed-in user from top-level chats/.
 */
export async function loadUserChatsFromFirestore(userId: string): Promise<ChatSession[]> {
  const chatsPath = 'chats';
  try {
    const chatsQuery = query(
      collection(db, 'chats'),
      where('userId', '==', userId),
      limit(50)
    );
    const snapshot = await getDocs(chatsQuery);
    const sessions = snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        title: typeof data.title === 'string' ? data.title : 'Conversation',
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
        messages: [],
      };
    });

    return sessions.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, chatsPath);
  }
}

function sanitizeMessageSources(raw: unknown): ChatMessage['sources'] {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const cleaned = raw
    .slice(0, 10)
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const rec = item as Record<string, unknown>;
      const docId = typeof rec.docId === 'string' ? rec.docId.slice(0, 128) : '';
      const docTitle = typeof rec.docTitle === 'string' ? rec.docTitle.slice(0, 200) : '';
      const chunkId = typeof rec.chunkId === 'string' ? rec.chunkId.slice(0, 128) : '';
      const score =
        typeof rec.score === 'number' && Number.isFinite(rec.score)
          ? Math.max(-1, Math.min(1, Number(rec.score.toFixed(4))))
          : 0;
      if (!docId || !docTitle || !chunkId) return null;
      return {
        docId,
        docTitle,
        chunkId,
        score,
        ...(typeof rec.category === 'string' && rec.category.length <= 32
          ? { category: rec.category as NonNullable<ChatMessage['sources']>[number]['category'] }
          : {}),
        ...(typeof rec.snippet === 'string' && rec.snippet.length > 0
          ? { snippet: rec.snippet.slice(0, 320) }
          : {}),
        ...(typeof rec.page === 'number' && Number.isInteger(rec.page)
          ? { page: rec.page }
          : {}),
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  return cleaned.length > 0 ? cleaned : undefined;
}

function sanitizeAnswerType(raw: unknown): ChatMessage['answerType'] {
  if (
    raw === 'answered' ||
    raw === 'off_topic' ||
    raw === 'no_kb_match' ||
    raw === 'greeting'
  ) {
    return raw;
  }
  return undefined;
}

/**
 * Loads ordered messages from chats/{chatId}/messages.
 */
export async function loadChatMessagesFromFirestore(
  chatId: string
): Promise<ChatMessage[]> {
  const safeChatId = sanitizeFirestoreId(chatId);
  const messagesPath = `chats/${safeChatId}/messages`;
  try {
    const messagesQuery = query(
      collection(db, 'chats', safeChatId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(100)
    );
    const snapshot = await getDocs(messagesQuery);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      const sources = sanitizeMessageSources(data.sources);
      const answerType = sanitizeAnswerType(data.answerType);
      return {
        id: docSnap.id,
        role: data.role === 'assistant' ? 'assistant' : 'user',
        content: typeof data.content === 'string' ? data.content : '',
        timestamp: toIsoString(data.createdAt),
        status: 'sent' as const,
        ...(sources ? { sources } : {}),
        ...(answerType ? { answerType } : {}),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, messagesPath);
  }
}

/**
 * Atomically writes chats/{chatId} and chats/{chatId}/messages/{messageId}.
 */
export async function saveMessageToFirestore(params: {
  userId: string;
  chatId: string;
  title: string;
  isNewChat: boolean;
  message: Pick<ChatMessage, 'id' | 'role' | 'content' | 'sources' | 'answerType'>;
}): Promise<void> {
  const safeChatId = sanitizeFirestoreId(params.chatId);
  const safeMessageId = sanitizeFirestoreId(params.message.id);
  const safeTitle = truncateText(params.title, MAX_CHAT_TITLE_LEN) || 'Conversation';
  const safeContent = truncateText(params.message.content, MAX_MESSAGE_CONTENT_LEN);
  if (!safeContent) return;

  const chatRef = doc(db, 'chats', safeChatId);
  const messageRef = doc(db, 'chats', safeChatId, 'messages', safeMessageId);
  const path = `chats/${safeChatId}/messages/${safeMessageId}`;

  const cleanSources = sanitizeMessageSources(params.message.sources);
  const cleanAnswerType = sanitizeAnswerType(params.message.answerType);

  const messagePayload: Record<string, unknown> = {
    role: params.message.role,
    content: safeContent,
    createdAt: serverTimestamp(),
  };

  if (cleanSources) {
    messagePayload.sources = cleanSources.map((src) => ({
      docId: src.docId,
      docTitle: src.docTitle,
      chunkId: src.chunkId,
      score: src.score,
      ...(src.category ? { category: src.category } : {}),
      ...(src.snippet ? { snippet: src.snippet } : {}),
      ...(typeof src.page === 'number' ? { page: src.page } : {}),
    }));
  }

  if (cleanAnswerType) {
    messagePayload.answerType = cleanAnswerType;
  }

  try {
    const batch = writeBatch(db);
    if (params.isNewChat) {
      batch.set(chatRef, {
        userId: params.userId,
        title: safeTitle,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(chatRef, {
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(messageRef, messagePayload);

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Renames a saved chat in chats/{chatId}.
 */
export async function renameUserChatInFirestore(
  chatId: string,
  newTitle: string
): Promise<string> {
  const safeChatId = sanitizeFirestoreId(chatId);
  const safeTitle = truncateText(newTitle, MAX_CHAT_TITLE_LEN);
  if (!safeTitle) {
    throw new Error('Chat title cannot be empty.');
  }

  const chatPath = `chats/${safeChatId}`;
  try {
    await updateDoc(doc(db, 'chats', safeChatId), {
      title: safeTitle,
      updatedAt: serverTimestamp(),
    });
    return safeTitle;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, chatPath);
  }
}

/**
 * Deletes chats/{chatId} and its messages subcollection.
 */
export async function deleteUserChatFromFirestore(chatId: string): Promise<void> {
  const safeChatId = sanitizeFirestoreId(chatId);
  const chatPath = `chats/${safeChatId}`;
  try {
    const messagesQuery = query(
      collection(db, 'chats', safeChatId, 'messages'),
      limit(100)
    );
    const messagesSnap = await getDocs(messagesQuery);
    const batch = writeBatch(db);
    for (const msgDoc of messagesSnap.docs) {
      batch.delete(msgDoc.ref);
    }
    batch.delete(doc(db, 'chats', safeChatId));
    await batch.commit();
  } catch (error) {
    try {
      await deleteDoc(doc(db, 'chats', safeChatId));
    } catch {
      handleFirestoreError(error, OperationType.DELETE, chatPath);
    }
  }
}

/**
 * Migrates localStorage guest conversations into Firestore under the signed-in user's account.
 */
export async function importGuestChatsToFirestore(
  userId: string,
  guestSessions: ChatSession[]
): Promise<ChatSession[]> {
  const imported: ChatSession[] = [];

  for (const session of guestSessions) {
    const validMessages = session.messages.filter(
      (msg) => msg.status !== 'error' && msg.content.trim().length > 0
    );
    if (validMessages.length === 0) continue;

    const safeChatId = sanitizeFirestoreId(session.id);
    const safeTitle = truncateText(session.title, MAX_CHAT_TITLE_LEN) || 'Conversation';
    const chatRef = doc(db, 'chats', safeChatId);
    const path = `chats/${safeChatId}`;

    try {
      const batch = writeBatch(db);
      batch.set(chatRef, {
        userId,
        title: safeTitle,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const persistedMessages: ChatMessage[] = [];
      for (const msg of validMessages.slice(0, 100)) {
        const safeMsgId = sanitizeFirestoreId(msg.id);
        const safeContent = truncateText(msg.content, MAX_MESSAGE_CONTENT_LEN);
        if (!safeContent) continue;

        const cleanSources = sanitizeMessageSources(msg.sources);
        const cleanAnswerType = sanitizeAnswerType(msg.answerType);
        const msgPayload: Record<string, unknown> = {
          role: msg.role,
          content: safeContent,
          createdAt: serverTimestamp(),
        };
        if (cleanSources) {
          msgPayload.sources = cleanSources.map((src) => ({
            docId: src.docId,
            docTitle: src.docTitle,
            chunkId: src.chunkId,
            score: src.score,
            ...(src.category ? { category: src.category } : {}),
            ...(src.snippet ? { snippet: src.snippet } : {}),
            ...(typeof src.page === 'number' ? { page: src.page } : {}),
          }));
        }
        if (cleanAnswerType) {
          msgPayload.answerType = cleanAnswerType;
        }

        const msgRef = doc(db, 'chats', safeChatId, 'messages', safeMsgId);
        batch.set(msgRef, msgPayload);

        persistedMessages.push({
          ...msg,
          id: safeMsgId,
          content: safeContent,
          status: 'sent',
          ...(cleanSources ? { sources: cleanSources } : {}),
          ...(cleanAnswerType ? { answerType: cleanAnswerType } : {}),
        });
      }

      await batch.commit();
      imported.push({
        id: safeChatId,
        title: safeTitle,
        createdAt: session.createdAt,
        updatedAt: new Date().toISOString(),
        messages: persistedMessages,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  return imported;
}

export interface SubmitContactMessageInput {
  name: string;
  email: string;
  subject: ContactSubject;
  message: string;
  userId: string | null;
}

/**
 * Saves a contact enquiry to Firestore contactMessages/{messageId}.
 */
export async function submitContactMessageToFirestore(
  input: SubmitContactMessageInput
): Promise<string> {
  const messageId = sanitizeFirestoreId(
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `msg_${crypto.randomUUID()}`
      : `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  );

  const safeName = truncateText(input.name, MAX_CONTACT_NAME_LEN);
  const safeEmail = truncateText(input.email, MAX_EMAIL_LEN);
  const safeMessage = truncateText(input.message, MAX_CONTACT_MESSAGE_LEN);
  const path = `contactMessages/${messageId}`;

  try {
    await setDoc(doc(db, 'contactMessages', messageId), {
      name: safeName,
      email: safeEmail,
      subject: input.subject,
      message: safeMessage,
      userId: input.userId ?? null,
      status: 'new',
      createdAt: serverTimestamp(),
    });
    return messageId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
