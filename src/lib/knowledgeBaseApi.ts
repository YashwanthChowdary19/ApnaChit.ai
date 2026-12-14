import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  deleteObject,
  getBytes,
  ref,
  uploadBytesResumable,
  type FirebaseStorage,
} from 'firebase/storage';
import type {
  FaqPairInput,
  IngestionProgress,
  KbMetaState,
  KbSettings,
  KnowledgeCategory,
  KnowledgeChunk,
  KnowledgeDocStatus,
  KnowledgeDocument,
  KnowledgeSourceType,
} from '../types/rag';
import { chunkExtractedPages, chunkFaqPairs, type TextChunkDraft } from './chunker';
import { embedDocumentChunks } from './embeddings';
import {
  cleanPlainText,
  computeSha256Hex,
  extractDocumentText,
  validateKbFile,
} from './extract';
import {
  auth,
  configuredStorageBucket,
  db,
  getAlternateStorageInstance,
  handleFirestoreError,
  isStorageConfigured,
  OperationType,
  sanitizeFirestoreId,
  storage,
} from './firebase';
import { clearKbIndexedDbCache, normalizeKbSettings } from './kbCache';

const FIRESTORE_BATCH_LIMIT = 400;
const FIRESTORE_FILE_STORAGE_PREFIX = 'firestore:knowledgeDocuments/';
const FIRESTORE_FILE_PART_BYTES = 524288; // 512 KiB raw -> ~699 KB base64 (safely under 1 MiB doc limit)
export const ORIGINAL_FILE_NOT_STORED_WARNING = 'Original file not stored';

/**
 * In-memory cache of File objects whose optional Storage upload failed during this session,
 * allowing one-click "Retry file upload" without re-picking the file or re-indexing chunks.
 */
const pendingRetryFiles = new Map<string, File>();

export function getPendingRetryFile(docId: string): File | null {
  return pendingRetryFiles.get(sanitizeFirestoreId(docId)) ?? null;
}

export class KbStorageUploadError extends Error {
  readonly code: string;
  readonly details: string;

  constructor(hint: string, code: string, details: string) {
    super(hint);
    this.name = 'KbStorageUploadError';
    this.code = code;
    this.details = details;
  }
}

interface StorageUploadOutcome {
  uploaded: boolean;
  storagePath: string | null;
  warning: string | null;
  errorCode: string | null;
  errorHint: string | null;
  errorDetails: string | null;
}

function redactSensitiveText(input: string): string {
  return input
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/(token|authorization|key)=[^&\s"']+/gi, '$1=[REDACTED]');
}

function getStorageErrorHint(code: string): string {
  switch (code) {
    case 'storage/unauthorized':
      return 'Permission denied by Firebase Storage rules (storage/unauthorized). Verify your admin email is verified and Storage rules are published.';
    case 'storage/bucket-not-found':
      return 'Cloud Storage bucket was not found (storage/bucket-not-found). Enable Cloud Storage in the Firebase Console and confirm the bucket name.';
    case 'storage/project-not-found':
      return 'Firebase project was not found for Cloud Storage (storage/project-not-found). Verify your Firebase project configuration.';
    case 'storage/retry-limit-exceeded':
      return 'Storage upload timed out after retries (storage/retry-limit-exceeded). Check your network connection and try again.';
    case 'storage/not-configured':
      return 'Cloud Storage is not set up for this project.';
    case 'storage/unauthenticated':
      return 'You must be signed in as an admin to upload files to Cloud Storage.';
    case 'storage/unknown':
    default:
      return `Firebase Storage returned an error (${code}). Cloud Storage may not be enabled for this project yet, or the bucket/CORS configuration may be blocking uploads.`;
  }
}

function extractAndLogStorageError(
  err: unknown,
  context: { bucket: string; storagePath: string }
): { code: string; hint: string; details: string } {
  const errObj = (err && typeof err === 'object' ? err : {}) as {
    code?: unknown;
    message?: unknown;
    serverResponse?: unknown;
    customData?: { serverResponse?: unknown };
  };

  const code =
    typeof errObj.code === 'string' && errObj.code.trim()
      ? errObj.code.trim()
      : 'storage/unknown';
  const rawMessage =
    typeof errObj.message === 'string' && errObj.message.trim()
      ? redactSensitiveText(errObj.message.trim())
      : 'An unknown Firebase Storage error occurred.';
  const rawServerResponse =
    typeof errObj.serverResponse === 'string' && errObj.serverResponse.trim()
      ? redactSensitiveText(errObj.serverResponse.trim())
      : typeof errObj.customData?.serverResponse === 'string' &&
          errObj.customData.serverResponse.trim()
        ? redactSensitiveText(errObj.customData.serverResponse.trim())
        : null;

  const isHttp404Payload =
    rawServerResponse !== null &&
    (rawServerResponse.includes('"code": 404') ||
      rawServerResponse.includes('"code":404') ||
      rawServerResponse.includes('Not Found'));
  const effectiveCode = code === 'storage/unknown' && isHttp404Payload ? 'storage/bucket-not-found' : code;

  // Log diagnostic fields (never any auth tokens)
  console.warn('[ApnaChit KB Storage] Cloud Storage upload unavailable:', {
    code: effectiveCode,
    rawCode: code,
    message: rawMessage,
    serverResponse: rawServerResponse,
    bucket: context.bucket,
    storagePath: context.storagePath,
  });

  const hint = getStorageErrorHint(effectiveCode);
  const detailLines = [
    `Code: ${effectiveCode}`,
    `Bucket: ${context.bucket || '(not configured)'}`,
    `Path: ${context.storagePath}`,
    `Message: ${rawMessage}`,
  ];
  if (rawServerResponse) {
    detailLines.push(`Server response: ${rawServerResponse.slice(0, 400)}`);
  }

  return {
    code: effectiveCode,
    hint,
    details: detailLines.join('\n'),
  };
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function isFirestoreStoredFilePath(storagePath: string | null | undefined): boolean {
  return typeof storagePath === 'string' && storagePath.startsWith(FIRESTORE_FILE_STORAGE_PREFIX);
}

async function deleteFirestoreFileParts(docId: string): Promise<void> {
  const safeDocId = sanitizeFirestoreId(docId);
  const snap = await getDocs(collection(db, 'knowledgeDocuments', safeDocId, 'fileParts'));
  if (snap.empty) return;
  const batch = writeBatch(db);
  for (const partDoc of snap.docs) {
    batch.delete(partDoc.ref);
  }
  await batch.commit();
}

async function storeFilePartsInFirestore(
  docId: string,
  buffer: ArrayBuffer,
  onProgress?: (ratio: number) => void
): Promise<string> {
  const safeDocId = sanitizeFirestoreId(docId);
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength === 0) {
    throw new Error('Cannot store an empty file.');
  }

  const totalParts = Math.ceil(bytes.byteLength / FIRESTORE_FILE_PART_BYTES);
  if (totalParts > 30) {
    throw new Error('File exceeds maximum storage slice count.');
  }

  await deleteFirestoreFileParts(safeDocId).catch(() => {});

  for (let partIndex = 0; partIndex < totalParts; partIndex += 1) {
    const start = partIndex * FIRESTORE_FILE_PART_BYTES;
    const end = Math.min(start + FIRESTORE_FILE_PART_BYTES, bytes.byteLength);
    const slice = bytes.subarray(start, end);
    const dataBase64 = uint8ArrayToBase64(slice);

    await setDoc(doc(db, 'knowledgeDocuments', safeDocId, 'fileParts', `part_${partIndex}`), {
      partIndex,
      totalParts,
      dataBase64,
      byteLength: slice.byteLength,
      createdAt: serverTimestamp(),
    });
    onProgress?.((partIndex + 1) / totalParts);
  }

  return `${FIRESTORE_FILE_STORAGE_PREFIX}${safeDocId}/fileParts`;
}

async function loadFilePartsFromFirestore(docId: string): Promise<ArrayBuffer> {
  const safeDocId = sanitizeFirestoreId(docId);
  const snap = await getDocs(collection(db, 'knowledgeDocuments', safeDocId, 'fileParts'));
  if (snap.empty) {
    throw new Error('Stored file parts not found in Firestore.');
  }

  const parts = snap.docs
    .map((d) => {
      const data = d.data();
      return {
        partIndex: typeof data.partIndex === 'number' ? data.partIndex : 0,
        dataBase64: typeof data.dataBase64 === 'string' ? data.dataBase64 : '',
      };
    })
    .sort((a, b) => a.partIndex - b.partIndex);

  const decodedParts = parts.map((p) => base64ToUint8Array(p.dataBase64));
  const totalBytes = decodedParts.reduce((sum, arr) => sum + arr.byteLength, 0);
  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const arr of decodedParts) {
    merged.set(arr, offset);
    offset += arr.byteLength;
  }
  return merged.buffer;
}

function runResumableUpload(
  storageInstance: FirebaseStorage,
  storagePath: string,
  file: File,
  contentType: string,
  onTransferProgress?: (ratio: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const fileRef = ref(storageInstance, storagePath);
    const task = uploadBytesResumable(fileRef, file, { contentType });

    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0) {
          onTransferProgress?.(snapshot.bytesTransferred / snapshot.totalBytes);
        }
      },
      (error) => {
        reject(error);
      },
      () => {
        resolve();
      }
    );
  });
}

/**
 * Attempts a resilient resumable upload to Firebase Storage inside its own try/catch.
 * Refreshes the user's ID token first, passes explicit contentType metadata,
 * checks both .firebasestorage.app and .appspot.com bucket forms if needed,
 * and never throws so RAG indexing is never blocked by Storage issues.
 */
async function uploadFileToStorageNonBlocking(params: {
  docId: string;
  file: File;
  mimeType: string;
  buffer?: ArrayBuffer;
  onTransferProgress?: (ratio: number) => void;
}): Promise<StorageUploadOutcome> {
  const { docId, file, mimeType, buffer, onTransferProgress } = params;
  const safeFileName = sanitizeStorageFileName(file.name);
  const storagePath = `knowledgeBase/${docId}/${safeFileName}`;

  const tryFirestoreFileFallback = async (): Promise<StorageUploadOutcome | null> => {
    try {
      const fileBuffer = buffer ?? (await file.arrayBuffer());
      const firestorePath = await storeFilePartsInFirestore(
        docId,
        fileBuffer,
        onTransferProgress
      );
      return {
        uploaded: true,
        storagePath: firestorePath,
        warning: null,
        errorCode: null,
        errorHint: null,
        errorDetails: null,
      };
    } catch (fallbackErr) {
      console.warn('[ApnaChit KB Storage] Firestore fileParts fallback failed:', fallbackErr);
      return null;
    }
  };

  const currentUser = auth.currentUser;
  if (!currentUser) {
    return {
      uploaded: false,
      storagePath: null,
      warning: ORIGINAL_FILE_NOT_STORED_WARNING,
      errorCode: 'storage/unauthenticated',
      errorHint: getStorageErrorHint('storage/unauthenticated'),
      errorDetails: 'Code: storage/unauthenticated\nNo signed-in Firebase user.',
    };
  }

  if (!isStorageConfigured) {
    const fallbackOutcome = await tryFirestoreFileFallback();
    if (fallbackOutcome) return fallbackOutcome;

    return {
      uploaded: false,
      storagePath: null,
      warning: ORIGINAL_FILE_NOT_STORED_WARNING,
      errorCode: 'storage/not-configured',
      errorHint: getStorageErrorHint('storage/not-configured'),
      errorDetails: 'Code: storage/not-configured\nstorageBucket is empty in firebase-applet-config.json.',
    };
  }

  const resolvedContentType = mimeType || file.type || 'application/pdf';

  try {
    // Ensure fresh ID token before uploading to Storage
    await currentUser.getIdToken(true);
  } catch (tokenErr) {
    const info = extractAndLogStorageError(tokenErr, {
      bucket: configuredStorageBucket,
      storagePath,
    });
    return {
      uploaded: false,
      storagePath: null,
      warning: ORIGINAL_FILE_NOT_STORED_WARNING,
      errorCode: info.code,
      errorHint: info.hint,
      errorDetails: info.details,
    };
  }

  try {
    await runResumableUpload(
      storage,
      storagePath,
      file,
      resolvedContentType,
      onTransferProgress
    );
    return {
      uploaded: true,
      storagePath,
      warning: null,
      errorCode: null,
      errorHint: null,
      errorDetails: null,
    };
  } catch (primaryErr) {
    const primaryInfo = extractAndLogStorageError(primaryErr, {
      bucket: configuredStorageBucket,
      storagePath,
    });

    // If bucket-not-found or unknown, try the alternate bucket suffix (.appspot.com vs .firebasestorage.app) once
    if (
      primaryInfo.code === 'storage/bucket-not-found' ||
      primaryInfo.code === 'storage/unknown'
    ) {
      const alternate = getAlternateStorageInstance();
      if (alternate) {
        try {
          await runResumableUpload(
            alternate.instance,
            storagePath,
            file,
            resolvedContentType,
            onTransferProgress
          );
          return {
            uploaded: true,
            storagePath,
            warning: null,
            errorCode: null,
            errorHint: null,
            errorDetails: null,
          };
        } catch (altErr) {
          extractAndLogStorageError(altErr, {
            bucket: alternate.bucket,
            storagePath,
          });
        }
      }

      // If Cloud Storage is not provisioned on this Firebase project, persist original file slices in Firestore
      const fallbackOutcome = await tryFirestoreFileFallback();
      if (fallbackOutcome) {
        return fallbackOutcome;
      }
    }

    return {
      uploaded: false,
      storagePath: null,
      warning: ORIGINAL_FILE_NOT_STORED_WARNING,
      errorCode: primaryInfo.code,
      errorHint: primaryInfo.hint,
      errorDetails: primaryInfo.details,
    };
  }
}

export interface AdminActor {
  uid: string;
  email: string | null;
}

function createDocId(prefix: string): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `${prefix}_${crypto.randomUUID()}`
      : `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  return sanitizeFirestoreId(raw);
}

function toIsoString(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string' && value.trim()) return value;
  return new Date().toISOString();
}

export function normalizeKnowledgeDocument(
  id: string,
  data: Record<string, unknown>
): KnowledgeDocument {
  return {
    id,
    title: typeof data.title === 'string' ? data.title : 'Untitled document',
    description: typeof data.description === 'string' ? data.description : '',
    category: (typeof data.category === 'string' ? data.category : 'other') as KnowledgeCategory,
    language: typeof data.language === 'string' ? data.language : 'en',
    sourceType: (typeof data.sourceType === 'string'
      ? data.sourceType
      : 'file') as KnowledgeSourceType,
    fileName: typeof data.fileName === 'string' ? data.fileName : null,
    storagePath: typeof data.storagePath === 'string' ? data.storagePath : null,
    mimeType: typeof data.mimeType === 'string' ? data.mimeType : null,
    fileSize: typeof data.fileSize === 'number' ? data.fileSize : null,
    contentHash: typeof data.contentHash === 'string' ? data.contentHash : '',
    status: (typeof data.status === 'string' ? data.status : 'processing') as KnowledgeDocStatus,
    enabled: Boolean(data.enabled),
    stage: typeof data.stage === 'string' ? data.stage : '',
    errorMessage: typeof data.errorMessage === 'string' ? data.errorMessage : null,
    storageWarning: typeof data.storageWarning === 'string' ? data.storageWarning : null,
    storageErrorCode: typeof data.storageErrorCode === 'string' ? data.storageErrorCode : null,
    chunkCount: typeof data.chunkCount === 'number' ? data.chunkCount : 0,
    charCount: typeof data.charCount === 'number' ? data.charCount : 0,
    version: typeof data.version === 'number' ? data.version : 1,
    uploadedBy: typeof data.uploadedBy === 'string' ? data.uploadedBy : '',
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

/**
 * Logs every administrative Knowledge Base action to auditLogs.
 */
export async function recordKbAuditLog(params: {
  actor: AdminActor;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  const logId = createDocId('audit');
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      action: params.action.slice(0, 120),
      actorUid: sanitizeFirestoreId(params.actor.uid),
      actorEmail: (params.actor.email ?? '').slice(0, 254),
      actorRole: 'admin',
      targetType: params.targetType.slice(0, 80),
      targetId: sanitizeFirestoreId(params.targetId),
      summary: params.summary.slice(0, 500),
      ...(params.details ? { details: params.details } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('[ApnaChit KB] Failed to write audit log:', err);
  }
}

/**
 * Checks if a document with the exact SHA-256 content hash already exists.
 */
export async function findDuplicateDocumentByHash(
  contentHash: string
): Promise<KnowledgeDocument | null> {
  if (!contentHash) return null;
  const q = query(
    collection(db, 'knowledgeDocuments'),
    where('contentHash', '==', contentHash)
  );
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const first = snap.docs[0];
  return normalizeKnowledgeDocument(first.id, first.data() as Record<string, unknown>);
}

/**
 * Recomputes totalDocs and totalChunks across ready+enabled documents and bumps kbMeta/state.version.
 */
async function syncKbMetaState(
  extraReadyDoc?: { id: string; chunkCount: number; enabled: boolean } | null,
  removedDocId?: string | null
): Promise<KbMetaState> {
  const [metaSnap, docsSnap] = await Promise.all([
    getDoc(doc(db, 'kbMeta', 'state')),
    getDocs(collection(db, 'knowledgeDocuments')),
  ]);

  const currentVersion =
    metaSnap.exists() && typeof metaSnap.data().version === 'number'
      ? (metaSnap.data().version as number)
      : 0;

  let totalDocs = 0;
  let totalChunks = 0;
  let seenExtra = false;

  for (const d of docsSnap.docs) {
    if (removedDocId && d.id === removedDocId) continue;
    const data = d.data();
    if (extraReadyDoc && d.id === extraReadyDoc.id) {
      seenExtra = true;
      if (extraReadyDoc.enabled) {
        totalDocs += 1;
        totalChunks += extraReadyDoc.chunkCount;
      }
      continue;
    }
    if (data.status === 'ready' && data.enabled === true) {
      totalDocs += 1;
      totalChunks += typeof data.chunkCount === 'number' ? data.chunkCount : 0;
    }
  }

  if (extraReadyDoc && !seenExtra && extraReadyDoc.enabled) {
    totalDocs += 1;
    totalChunks += extraReadyDoc.chunkCount;
  }

  const nextVersion = currentVersion + 1;
  await setDoc(doc(db, 'kbMeta', 'state'), {
    version: nextVersion,
    totalDocs,
    totalChunks,
    updatedAt: serverTimestamp(),
  });

  await clearKbIndexedDbCache();

  return {
    version: nextVersion,
    totalDocs,
    totalChunks,
    updatedAt: new Date().toISOString(),
  };
}

async function deleteChunksByIds(chunkIds: string[]): Promise<void> {
  for (let i = 0; i < chunkIds.length; i += FIRESTORE_BATCH_LIMIT) {
    const slice = chunkIds.slice(i, i + FIRESTORE_BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const id of slice) {
      batch.delete(doc(db, 'knowledgeChunks', id));
    }
    await batch.commit();
  }
}

export async function fetchDocumentChunks(docId: string): Promise<KnowledgeChunk[]> {
  const safeDocId = sanitizeFirestoreId(docId);
  try {
    const q = query(
      collection(db, 'knowledgeChunks'),
      where('docId', '==', safeDocId)
    );
    const snap = await getDocs(q);
    const items: KnowledgeChunk[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        docId: typeof data.docId === 'string' ? data.docId : safeDocId,
        docTitle: typeof data.docTitle === 'string' ? data.docTitle : '',
        category: (typeof data.category === 'string' ? data.category : 'other') as KnowledgeCategory,
        chunkIndex: typeof data.chunkIndex === 'number' ? data.chunkIndex : 0,
        text: typeof data.text === 'string' ? data.text : '',
        charCount: typeof data.charCount === 'number' ? data.charCount : 0,
        page: typeof data.page === 'number' ? data.page : null,
        embedding: Array.isArray(data.embedding) ? (data.embedding as number[]) : [],
        embeddingModel:
          typeof data.embeddingModel === 'string' ? data.embeddingModel : 'gemini-embedding-2',
        createdAt: toIsoString(data.createdAt),
      };
    });
    return items.sort((a, b) => a.chunkIndex - b.chunkIndex);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `knowledgeChunks?docId=${safeDocId}`);
  }
}

async function commitEmbeddedChunksAndFinalize(params: {
  docId: string;
  docTitle: string;
  category: KnowledgeCategory;
  drafts: TextChunkDraft[];
  embeddings: number[][];
  embeddingModel: string;
  charCount: number;
  enabled: boolean;
  version: number;
  storagePath?: string | null;
  storageWarning?: string | null;
  storageErrorCode?: string | null;
  oldChunkIdsToDelete?: string[];
  onProgress?: (progress: IngestionProgress) => void;
}): Promise<string[]> {
  const {
    docId,
    docTitle,
    category,
    drafts,
    embeddings,
    embeddingModel,
    charCount,
    enabled,
    version,
    storagePath,
    storageWarning,
    storageErrorCode,
    oldChunkIdsToDelete = [],
    onProgress,
  } = params;

  const createdChunkIds: string[] = [];

  try {
    onProgress?.({
      stage: 'saving',
      message: 'Saving indexed chunks…',
      percent: 88,
    });

    // Write chunks in batches <= 400
    for (let offset = 0; offset < drafts.length; offset += FIRESTORE_BATCH_LIMIT) {
      const batch = writeBatch(db);
      const end = Math.min(offset + FIRESTORE_BATCH_LIMIT, drafts.length);
      for (let i = offset; i < end; i += 1) {
        const draft = drafts[i];
        const chunkId = createDocId('chk');
        createdChunkIds.push(chunkId);
        batch.set(doc(db, 'knowledgeChunks', chunkId), {
          docId,
          docTitle: docTitle.trim().slice(0, 200) || 'Untitled',
          category,
          chunkIndex: draft.chunkIndex,
          text: draft.text,
          charCount: draft.charCount,
          page: draft.page ?? null,
          embedding: embeddings[i],
          embeddingModel: embeddingModel.slice(0, 100),
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    // Finalize document status
    const finalizePayload: Record<string, unknown> = {
      status: enabled ? 'ready' : 'disabled',
      enabled,
      stage: 'ready',
      errorMessage: null,
      chunkCount: drafts.length,
      charCount,
      version,
      updatedAt: serverTimestamp(),
    };
    if (storagePath !== undefined) {
      finalizePayload.storagePath = storagePath;
    }
    if (storageWarning !== undefined) {
      finalizePayload.storageWarning = storageWarning;
    }
    if (storageErrorCode !== undefined) {
      finalizePayload.storageErrorCode = storageErrorCode;
    }
    await updateDoc(doc(db, 'knowledgeDocuments', docId), finalizePayload);

    // Delete old chunks ONLY AFTER new chunks and ready status are safely committed
    if (oldChunkIdsToDelete.length > 0) {
      await deleteChunksByIds(oldChunkIdsToDelete);
    }

    await syncKbMetaState({ id: docId, chunkCount: drafts.length, enabled });

    onProgress?.({
      stage: 'ready',
      message: 'Ready',
      percent: 100,
    });

    return createdChunkIds;
  } catch (error) {
    // Roll back any newly created partial chunks
    if (createdChunkIds.length > 0) {
      await deleteChunksByIds(createdChunkIds).catch(() => {});
    }
    throw error;
  }
}

async function markDocumentFailed(docId: string, error: unknown): Promise<void> {
  const message =
    error instanceof Error ? error.message.slice(0, 950) : 'Document indexing failed.';
  try {
    await updateDoc(doc(db, 'knowledgeDocuments', docId), {
      status: 'failed',
      stage: 'failed',
      errorMessage: message,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore secondary failure
  }
}

function sanitizeStorageFileName(fileName: string): string {
  const cleaned = fileName
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 140);
  return cleaned || 'document.pdf';
}

export interface IngestFileOptions {
  file: File;
  title: string;
  description: string;
  category: KnowledgeCategory;
  language: string;
  settings: KbSettings;
  actor: AdminActor;
  replaceDoc?: KnowledgeDocument | null;
  onProgress?: (progress: IngestionProgress) => void;
}

export interface IngestFileResult {
  document: KnowledgeDocument;
  storageWarning: string | null;
  storageErrorCode: string | null;
  storageErrorHint: string | null;
  storageErrorDetails: string | null;
}

/**
 * Full browser-side ingestion pipeline for PDF, DOCX, TXT, and MD uploads.
 * Storing the original file in Cloud Storage is optional and runs in its own try/catch:
 * text extraction, chunking, embedding, and Firestore indexing always proceed and mark the
 * document "ready" even if Storage is unavailable or fails.
 */
export async function ingestFileDocument(
  options: IngestFileOptions
): Promise<IngestFileResult> {
  const { file, title, description, category, language, settings, actor, replaceDoc, onProgress } =
    options;

  onProgress?.({ stage: 'validating', message: 'Validating file…', percent: 5 });

  const validation = validateKbFile(file);
  if (!validation.valid || !validation.mimeType) {
    throw new Error(validation.error ?? 'Invalid file.');
  }

  const resolvedMimeType = validation.mimeType || file.type || 'application/pdf';
  const buffer = await file.arrayBuffer();
  const contentHash = await computeSha256Hex(buffer);

  const isReplace = Boolean(replaceDoc);
  const docId = replaceDoc ? sanitizeFirestoreId(replaceDoc.id) : createDocId('kbdoc');
  const nextVersion = replaceDoc ? replaceDoc.version + 1 : 1;
  const cleanTitle = (title.trim() || file.name.replace(/\.[^.]+$/, '')).slice(0, 200);
  const cleanDescription = description.trim().slice(0, 1000);
  const cleanLang = (language.trim() || 'en').slice(0, 16);

  let oldChunkIds: string[] = [];
  if (replaceDoc) {
    const existingChunks = await fetchDocumentChunks(docId);
    oldChunkIds = existingChunks.map((c) => c.id);
  }

  // Step 1: Create or update knowledgeDocuments/{docId} in processing state
  if (replaceDoc) {
    await updateDoc(doc(db, 'knowledgeDocuments', docId), {
      title: cleanTitle,
      description: cleanDescription,
      category,
      language: cleanLang,
      sourceType: 'file',
      fileName: file.name.slice(0, 255),
      storagePath: null,
      mimeType: resolvedMimeType,
      fileSize: file.size,
      contentHash,
      status: 'processing',
      stage: 'uploading',
      errorMessage: null,
      storageWarning: null,
      storageErrorCode: null,
      version: nextVersion,
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(doc(db, 'knowledgeDocuments', docId), {
      title: cleanTitle,
      description: cleanDescription,
      category,
      language: cleanLang,
      sourceType: 'file',
      fileName: file.name.slice(0, 255),
      storagePath: null,
      mimeType: resolvedMimeType,
      fileSize: file.size,
      contentHash,
      status: 'processing',
      enabled: true,
      stage: 'uploading',
      errorMessage: null,
      storageWarning: null,
      storageErrorCode: null,
      chunkCount: 0,
      charCount: 0,
      version: 1,
      uploadedBy: sanitizeFirestoreId(auth.currentUser?.uid || actor.uid),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // Step 2: Optional Cloud Storage upload in its own isolated try/catch.
  // An upload error NEVER sets the document status to "failed" and NEVER blocks indexing.
  let storageOutcome: StorageUploadOutcome = {
    uploaded: false,
    storagePath: null,
    warning: ORIGINAL_FILE_NOT_STORED_WARNING,
    errorCode: 'storage/unknown',
    errorHint: getStorageErrorHint('storage/unknown'),
    errorDetails: 'Code: storage/unknown',
  };

  try {
    onProgress?.({ stage: 'uploading', message: 'Uploading original file…', percent: 12 });
    storageOutcome = await uploadFileToStorageNonBlocking({
      docId,
      file,
      mimeType: resolvedMimeType,
      buffer,
      onTransferProgress: (ratio) => {
        const pct = 12 + Math.round(Math.max(0, Math.min(1, ratio)) * 12);
        onProgress?.({
          stage: 'uploading',
          message: `Uploading original file (${Math.round(ratio * 100)}%)…`,
          percent: pct,
        });
      },
    });

    if (storageOutcome.uploaded && storageOutcome.storagePath) {
      pendingRetryFiles.delete(docId);
      // Clean up previous Cloud Storage object if replacing and the path changed
      if (
        replaceDoc?.storagePath &&
        replaceDoc.storagePath !== storageOutcome.storagePath &&
        !isFirestoreStoredFilePath(replaceDoc.storagePath)
      ) {
        await deleteObject(ref(storage, replaceDoc.storagePath)).catch(() => {});
      }
      // Clean up previous Firestore fileParts if the replacement succeeded in Cloud Storage
      if (!isFirestoreStoredFilePath(storageOutcome.storagePath)) {
        await deleteFirestoreFileParts(docId).catch(() => {});
      }
    } else {
      pendingRetryFiles.set(docId, file);
    }
  } catch (unexpectedStorageErr) {
    const info = extractAndLogStorageError(unexpectedStorageErr, {
      bucket: configuredStorageBucket,
      storagePath: `knowledgeBase/${docId}/${sanitizeStorageFileName(file.name)}`,
    });
    pendingRetryFiles.set(docId, file);
    storageOutcome = {
      uploaded: false,
      storagePath: null,
      warning: ORIGINAL_FILE_NOT_STORED_WARNING,
      errorCode: info.code,
      errorHint: info.hint,
      errorDetails: info.details,
    };
  }

  // Step 3..7: Extract text, chunk, embed, and save to Firestore (always runs regardless of Storage)
  try {
    onProgress?.({ stage: 'extracting', message: 'Extracting text…', percent: 30 });
    await updateDoc(doc(db, 'knowledgeDocuments', docId), {
      stage: 'extracting',
      storagePath: storageOutcome.storagePath,
      storageWarning: storageOutcome.warning,
      storageErrorCode: storageOutcome.errorCode,
      updatedAt: serverTimestamp(),
    });

    const extracted = await extractDocumentText({
      buffer,
      fileName: file.name,
      mimeType: resolvedMimeType,
      onScannedPdfFallback: () => {
        onProgress?.({
          stage: 'transcribing',
          message: 'Transcribing scanned PDF…',
          percent: 38,
        });
      },
    });

    // Step 4: Chunk
    onProgress?.({ stage: 'chunking', message: 'Chunking text…', percent: 48 });
    await updateDoc(doc(db, 'knowledgeDocuments', docId), {
      stage: 'chunking',
      updatedAt: serverTimestamp(),
    });

    const drafts = chunkExtractedPages(extracted.pages, {
      chunkSize: settings.chunkSize,
      chunkOverlap: settings.chunkOverlap,
    });

    if (drafts.length === 0) {
      throw new Error('Document text was too short to create any valid knowledge chunks.');
    }

    // Step 5: Embed in batches of up to 50
    onProgress?.({
      stage: 'embedding',
      message: `Embedding 0/${drafts.length}…`,
      percent: 55,
      embeddedDone: 0,
      embeddedTotal: drafts.length,
    });
    await updateDoc(doc(db, 'knowledgeDocuments', docId), {
      stage: 'embedding',
      updatedAt: serverTimestamp(),
    });

    const { embeddings, model } = await embedDocumentChunks({
      docTitle: cleanTitle,
      chunkTexts: drafts.map((d) => d.text),
      onProgress: (done, total) => {
        const pct = 55 + Math.round((done / Math.max(1, total)) * 30);
        onProgress?.({
          stage: 'embedding',
          message: `Embedding ${done}/${total}…`,
          percent: pct,
          embeddedDone: done,
          embeddedTotal: total,
        });
      },
    });

    // Step 6 & 7: Batched writes + finalize + update kbMeta/state
    await commitEmbeddedChunksAndFinalize({
      docId,
      docTitle: cleanTitle,
      category,
      drafts,
      embeddings,
      embeddingModel: model,
      charCount: extracted.fullText.length,
      enabled: replaceDoc ? replaceDoc.enabled : true,
      version: nextVersion,
      storagePath: storageOutcome.storagePath,
      storageWarning: storageOutcome.warning,
      storageErrorCode: storageOutcome.errorCode,
      oldChunkIdsToDelete: oldChunkIds,
      onProgress,
    });

    await recordKbAuditLog({
      actor,
      action: isReplace ? 'kb_document_replaced' : 'kb_document_uploaded',
      targetType: 'knowledgeDocument',
      targetId: docId,
      summary: `${isReplace ? 'Replaced' : 'Uploaded'} "${cleanTitle}" (${drafts.length} chunks${storageOutcome.uploaded ? '' : ', original file not stored'}).`,
      details: {
        fileName: file.name,
        category,
        chunkCount: drafts.length,
        usedOcrFallback: extracted.usedOcrFallback,
        originalFileStored: storageOutcome.uploaded,
        ...(storageOutcome.errorCode ? { storageErrorCode: storageOutcome.errorCode } : {}),
      },
    });

    const finalSnap = await getDoc(doc(db, 'knowledgeDocuments', docId));
    return {
      document: normalizeKnowledgeDocument(docId, finalSnap.data() as Record<string, unknown>),
      storageWarning: storageOutcome.warning,
      storageErrorCode: storageOutcome.errorCode,
      storageErrorHint: storageOutcome.errorHint,
      storageErrorDetails: storageOutcome.errorDetails,
    };
  } catch (error) {
    await markDocumentFailed(docId, error);
    onProgress?.({
      stage: 'failed',
      message: error instanceof Error ? error.message : 'Indexing failed',
      percent: 100,
    });
    throw error;
  }
}

/**
 * Retries uploading the original file to Cloud Storage for an already-indexed document
 * WITHOUT re-extracting, re-chunking, or re-embedding any chunks.
 */
export async function retryKnowledgeDocumentFileUpload(params: {
  document: KnowledgeDocument;
  file: File;
  actor: AdminActor;
  onProgress?: (percent: number) => void;
}): Promise<{ storagePath: string }> {
  const { document: docItem, file, actor, onProgress } = params;
  const docId = sanitizeFirestoreId(docItem.id);

  const validation = validateKbFile(file);
  if (!validation.valid || !validation.mimeType) {
    throw new Error(validation.error ?? 'Invalid file.');
  }

  const resolvedMimeType = validation.mimeType || file.type || 'application/pdf';
  const outcome = await uploadFileToStorageNonBlocking({
    docId,
    file,
    mimeType: resolvedMimeType,
    onTransferProgress: (ratio) => onProgress?.(Math.round(ratio * 100)),
  });

  if (!outcome.uploaded || !outcome.storagePath) {
    // Keep document status "ready" untouched; only record latest Storage warning/code
    pendingRetryFiles.set(docId, file);
    await updateDoc(doc(db, 'knowledgeDocuments', docId), {
      storagePath: null,
      storageWarning: ORIGINAL_FILE_NOT_STORED_WARNING,
      storageErrorCode: outcome.errorCode,
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    throw new KbStorageUploadError(
      outcome.errorHint ?? getStorageErrorHint(outcome.errorCode ?? 'storage/unknown'),
      outcome.errorCode ?? 'storage/unknown',
      outcome.errorDetails ?? `Code: ${outcome.errorCode ?? 'storage/unknown'}`
    );
  }

  pendingRetryFiles.delete(docId);

  await updateDoc(doc(db, 'knowledgeDocuments', docId), {
    storagePath: outcome.storagePath,
    fileName: file.name.slice(0, 255),
    mimeType: resolvedMimeType,
    fileSize: file.size,
    storageWarning: null,
    storageErrorCode: null,
    updatedAt: serverTimestamp(),
  });

  await recordKbAuditLog({
    actor,
    action: 'kb_document_file_uploaded',
    targetType: 'knowledgeDocument',
    targetId: docId,
    summary: `Stored original file for "${docItem.title}" without re-indexing.`,
    details: {
      fileName: file.name,
      storagePath: outcome.storagePath,
    },
  });

  return { storagePath: outcome.storagePath };
}

export interface IngestTextOptions {
  title: string;
  description: string;
  category: KnowledgeCategory;
  language: string;
  text: string;
  settings: KbSettings;
  actor: AdminActor;
  replaceDoc?: KnowledgeDocument | null;
  onProgress?: (progress: IngestionProgress) => void;
}

/**
 * Ingests pasted plain text / markdown content directly into the knowledge base.
 */
export async function ingestTextDocument(
  options: IngestTextOptions
): Promise<KnowledgeDocument> {
  const { title, description, category, language, text, settings, actor, replaceDoc, onProgress } =
    options;

  const cleaned = cleanPlainText(text);
  if (cleaned.length < 40) {
    throw new Error('Please enter at least 40 characters of content.');
  }

  onProgress?.({ stage: 'validating', message: 'Preparing text…', percent: 10 });
  const contentHash = await computeSha256Hex(cleaned);
  const docId = replaceDoc ? sanitizeFirestoreId(replaceDoc.id) : createDocId('kbdoc');
  const nextVersion = replaceDoc ? replaceDoc.version + 1 : 1;
  const cleanTitle = title.trim().slice(0, 200);
  const cleanDescription = description.trim().slice(0, 1000);
  const cleanLang = (language.trim() || 'en').slice(0, 16);

  if (!cleanTitle) {
    throw new Error('Title is required.');
  }

  let oldChunkIds: string[] = [];
  if (replaceDoc) {
    const existingChunks = await fetchDocumentChunks(docId);
    oldChunkIds = existingChunks.map((c) => c.id);
  }

  if (replaceDoc) {
    await updateDoc(doc(db, 'knowledgeDocuments', docId), {
      title: cleanTitle,
      description: cleanDescription,
      category,
      language: cleanLang,
      sourceType: 'text',
      fileName: null,
      storagePath: null,
      mimeType: 'text/plain',
      fileSize: new TextEncoder().encode(cleaned).byteLength,
      contentHash,
      status: 'processing',
      stage: 'chunking',
      errorMessage: null,
      version: nextVersion,
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(doc(db, 'knowledgeDocuments', docId), {
      title: cleanTitle,
      description: cleanDescription,
      category,
      language: cleanLang,
      sourceType: 'text',
      fileName: null,
      storagePath: null,
      mimeType: 'text/plain',
      fileSize: new TextEncoder().encode(cleaned).byteLength,
      contentHash,
      status: 'processing',
      enabled: true,
      stage: 'chunking',
      errorMessage: null,
      chunkCount: 0,
      charCount: 0,
      version: 1,
      uploadedBy: sanitizeFirestoreId(auth.currentUser?.uid || actor.uid),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    onProgress?.({ stage: 'chunking', message: 'Chunking text…', percent: 35 });
    const drafts = chunkExtractedPages([{ page: null, text: cleaned }], {
      chunkSize: settings.chunkSize,
      chunkOverlap: settings.chunkOverlap,
    });

    if (drafts.length === 0) {
      throw new Error('Content was too short to create valid chunks.');
    }

    onProgress?.({
      stage: 'embedding',
      message: `Embedding 0/${drafts.length}…`,
      percent: 50,
      embeddedDone: 0,
      embeddedTotal: drafts.length,
    });

    const { embeddings, model } = await embedDocumentChunks({
      docTitle: cleanTitle,
      chunkTexts: drafts.map((d) => d.text),
      onProgress: (done, total) => {
        const pct = 50 + Math.round((done / Math.max(1, total)) * 35);
        onProgress?.({
          stage: 'embedding',
          message: `Embedding ${done}/${total}…`,
          percent: pct,
          embeddedDone: done,
          embeddedTotal: total,
        });
      },
    });

    await commitEmbeddedChunksAndFinalize({
      docId,
      docTitle: cleanTitle,
      category,
      drafts,
      embeddings,
      embeddingModel: model,
      charCount: cleaned.length,
      enabled: replaceDoc ? replaceDoc.enabled : true,
      version: nextVersion,
      oldChunkIdsToDelete: oldChunkIds,
      onProgress,
    });

    await recordKbAuditLog({
      actor,
      action: replaceDoc ? 'kb_document_replaced' : 'kb_text_added',
      targetType: 'knowledgeDocument',
      targetId: docId,
      summary: `Saved pasted text "${cleanTitle}" (${drafts.length} chunks).`,
      details: { category, chunkCount: drafts.length },
    });

    const finalSnap = await getDoc(doc(db, 'knowledgeDocuments', docId));
    return normalizeKnowledgeDocument(docId, finalSnap.data() as Record<string, unknown>);
  } catch (error) {
    await markDocumentFailed(docId, error);
    onProgress?.({
      stage: 'failed',
      message: error instanceof Error ? error.message : 'Indexing failed',
      percent: 100,
    });
    throw error;
  }
}

export interface IngestFaqOptions {
  title: string;
  description: string;
  category: KnowledgeCategory;
  language: string;
  pairs: FaqPairInput[];
  actor: AdminActor;
  onProgress?: (progress: IngestionProgress) => void;
}

/**
 * Ingests FAQ Q&A pairs as 1 chunk per Q&A pair.
 */
export async function ingestFaqDocument(
  options: IngestFaqOptions
): Promise<KnowledgeDocument> {
  const { title, description, category, language, pairs, actor, onProgress } = options;

  const cleanTitle = title.trim().slice(0, 200);
  if (!cleanTitle) {
    throw new Error('Title is required.');
  }

  const drafts = chunkFaqPairs(pairs);
  if (drafts.length === 0) {
    throw new Error('Add at least one complete Question & Answer pair (minimum 40 characters combined).');
  }

  onProgress?.({ stage: 'validating', message: 'Preparing FAQ pairs…', percent: 15 });
  const combinedText = drafts.map((d) => d.text).join('\n\n');
  const contentHash = await computeSha256Hex(combinedText);
  const docId = createDocId('kbfaq');
  const cleanDescription = description.trim().slice(0, 1000);
  const cleanLang = (language.trim() || 'en').slice(0, 16);

  await setDoc(doc(db, 'knowledgeDocuments', docId), {
    title: cleanTitle,
    description: cleanDescription,
    category,
    language: cleanLang,
    sourceType: 'faq',
    fileName: null,
    storagePath: null,
    mimeType: 'text/plain',
    fileSize: new TextEncoder().encode(combinedText).byteLength,
    contentHash,
    status: 'processing',
    enabled: true,
    stage: 'embedding',
    errorMessage: null,
    chunkCount: 0,
    charCount: 0,
    version: 1,
    uploadedBy: sanitizeFirestoreId(auth.currentUser?.uid || actor.uid),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    onProgress?.({
      stage: 'embedding',
      message: `Embedding 0/${drafts.length}…`,
      percent: 45,
      embeddedDone: 0,
      embeddedTotal: drafts.length,
    });

    const { embeddings, model } = await embedDocumentChunks({
      docTitle: cleanTitle,
      chunkTexts: drafts.map((d) => d.text),
      onProgress: (done, total) => {
        const pct = 45 + Math.round((done / Math.max(1, total)) * 40);
        onProgress?.({
          stage: 'embedding',
          message: `Embedding ${done}/${total}…`,
          percent: pct,
          embeddedDone: done,
          embeddedTotal: total,
        });
      },
    });

    await commitEmbeddedChunksAndFinalize({
      docId,
      docTitle: cleanTitle,
      category,
      drafts,
      embeddings,
      embeddingModel: model,
      charCount: combinedText.length,
      enabled: true,
      version: 1,
      onProgress,
    });

    await recordKbAuditLog({
      actor,
      action: 'kb_faq_added',
      targetType: 'knowledgeDocument',
      targetId: docId,
      summary: `Saved FAQ set "${cleanTitle}" (${drafts.length} Q&A pairs).`,
      details: { category, chunkCount: drafts.length },
    });

    const finalSnap = await getDoc(doc(db, 'knowledgeDocuments', docId));
    return normalizeKnowledgeDocument(docId, finalSnap.data() as Record<string, unknown>);
  } catch (error) {
    await markDocumentFailed(docId, error);
    onProgress?.({
      stage: 'failed',
      message: error instanceof Error ? error.message : 'Indexing failed',
      percent: 100,
    });
    throw error;
  }
}

/**
 * Re-indexes a document using the latest kbSettings.
 * Keeps existing chunks live until the new chunks are completely written and ready!
 */
export async function reindexKnowledgeDocument(params: {
  document: KnowledgeDocument;
  settings: KbSettings;
  actor: AdminActor;
  onProgress?: (progress: IngestionProgress) => void;
}): Promise<void> {
  const { document: docItem, settings, actor, onProgress } = params;
  const docId = sanitizeFirestoreId(docItem.id);
  const existingChunks = await fetchDocumentChunks(docId);
  const oldChunkIds = existingChunks.map((c) => c.id);

  await updateDoc(doc(db, 'knowledgeDocuments', docId), {
    status: 'processing',
    stage: 'extracting',
    errorMessage: null,
    updatedAt: serverTimestamp(),
  });

  try {
    let drafts: TextChunkDraft[] = [];
    let totalChars = 0;

    if (docItem.sourceType === 'file' && docItem.storagePath) {
      let extractedFromStorage = false;
      try {
        onProgress?.({ stage: 'extracting', message: 'Downloading stored file…', percent: 20 });
        const fileBytes = isFirestoreStoredFilePath(docItem.storagePath)
          ? await loadFilePartsFromFirestore(docId)
          : await getBytes(ref(storage, docItem.storagePath));
        const extracted = await extractDocumentText({
          buffer: fileBytes,
          fileName: docItem.fileName ?? `${docItem.title}.txt`,
          mimeType: docItem.mimeType ?? 'text/plain',
          onScannedPdfFallback: () => {
            onProgress?.({
              stage: 'transcribing',
              message: 'Transcribing scanned PDF…',
              percent: 35,
            });
          },
        });
        totalChars = extracted.fullText.length;

        onProgress?.({ stage: 'chunking', message: 'Re-chunking document…', percent: 48 });
        drafts = chunkExtractedPages(extracted.pages, {
          chunkSize: settings.chunkSize,
          chunkOverlap: settings.chunkOverlap,
        });
        extractedFromStorage = true;
      } catch (downloadErr) {
        if (existingChunks.length === 0) {
          throw downloadErr;
        }
        extractAndLogStorageError(downloadErr, {
          bucket: configuredStorageBucket,
          storagePath: docItem.storagePath,
        });
      }

      if (!extractedFromStorage && existingChunks.length > 0) {
        const mergedText = existingChunks.map((c) => c.text).join('\n\n');
        totalChars = mergedText.length;
        onProgress?.({ stage: 'chunking', message: 'Re-chunking existing text…', percent: 45 });
        drafts = chunkExtractedPages([{ page: null, text: mergedText }], {
          chunkSize: settings.chunkSize,
          chunkOverlap: settings.chunkOverlap,
        });
      }
    } else if (docItem.sourceType === 'faq' && existingChunks.length > 0) {
      // Keep 1 chunk per Q&A pair and re-embed
      drafts = existingChunks.map((c, idx) => ({
        chunkIndex: idx,
        text: c.text,
        charCount: c.text.length,
        page: null,
      }));
      totalChars = drafts.reduce((sum, d) => sum + d.charCount, 0);
    } else if (existingChunks.length > 0) {
      const mergedText = existingChunks.map((c) => c.text).join('\n\n');
      totalChars = mergedText.length;
      onProgress?.({ stage: 'chunking', message: 'Re-chunking text…', percent: 45 });
      drafts = chunkExtractedPages([{ page: null, text: mergedText }], {
        chunkSize: settings.chunkSize,
        chunkOverlap: settings.chunkOverlap,
      });
    } else {
      throw new Error('No source file or existing chunks available to re-index.');
    }

    if (drafts.length === 0) {
      throw new Error('Re-indexing produced zero valid chunks.');
    }

    onProgress?.({
      stage: 'embedding',
      message: `Embedding 0/${drafts.length}…`,
      percent: 55,
      embeddedDone: 0,
      embeddedTotal: drafts.length,
    });

    const { embeddings, model } = await embedDocumentChunks({
      docTitle: docItem.title,
      chunkTexts: drafts.map((d) => d.text),
      onProgress: (done, total) => {
        const pct = 55 + Math.round((done / Math.max(1, total)) * 30);
        onProgress?.({
          stage: 'embedding',
          message: `Embedding ${done}/${total}…`,
          percent: pct,
          embeddedDone: done,
          embeddedTotal: total,
        });
      },
    });

    await commitEmbeddedChunksAndFinalize({
      docId,
      docTitle: docItem.title,
      category: docItem.category,
      drafts,
      embeddings,
      embeddingModel: model,
      charCount: totalChars,
      enabled: docItem.enabled,
      version: docItem.version + 1,
      oldChunkIdsToDelete: oldChunkIds,
      onProgress,
    });

    await recordKbAuditLog({
      actor,
      action: 'kb_document_reindexed',
      targetType: 'knowledgeDocument',
      targetId: docId,
      summary: `Re-indexed "${docItem.title}" (${drafts.length} chunks).`,
      details: { chunkCount: drafts.length, version: docItem.version + 1 },
    });
  } catch (error) {
    await markDocumentFailed(docId, error);
    throw error;
  }
}

/**
 * Toggles a document's enabled state without deleting chunks and bumps kbMeta/state.version.
 */
export async function toggleKnowledgeDocumentEnabled(params: {
  document: KnowledgeDocument;
  enabled: boolean;
  actor: AdminActor;
}): Promise<void> {
  const { document: docItem, enabled, actor } = params;
  const docId = sanitizeFirestoreId(docItem.id);
  const nextStatus: KnowledgeDocStatus =
    docItem.status === 'failed' ? 'failed' : enabled ? 'ready' : 'disabled';

  try {
    await updateDoc(doc(db, 'knowledgeDocuments', docId), {
      enabled,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });

    await syncKbMetaState({
      id: docId,
      chunkCount: docItem.chunkCount,
      enabled: enabled && nextStatus === 'ready',
    });

    await recordKbAuditLog({
      actor,
      action: enabled ? 'kb_document_enabled' : 'kb_document_disabled',
      targetType: 'knowledgeDocument',
      targetId: docId,
      summary: `${enabled ? 'Enabled' : 'Disabled'} "${docItem.title}".`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `knowledgeDocuments/${docId}`);
  }
}

/**
 * Deletes a knowledge document, all of its chunks in batches, and its Storage file if present.
 */
export async function deleteKnowledgeDocument(params: {
  document: KnowledgeDocument;
  actor: AdminActor;
}): Promise<void> {
  const { document: docItem, actor } = params;
  const docId = sanitizeFirestoreId(docItem.id);

  try {
    const chunks = await fetchDocumentChunks(docId);
    if (chunks.length > 0) {
      await deleteChunksByIds(chunks.map((c) => c.id));
    }

    if (docItem.storagePath) {
      if (isFirestoreStoredFilePath(docItem.storagePath)) {
        await deleteFirestoreFileParts(docId).catch(() => {});
      } else {
        await deleteObject(ref(storage, docItem.storagePath)).catch(() => {});
      }
    } else {
      await deleteFirestoreFileParts(docId).catch(() => {});
    }

    await deleteDoc(doc(db, 'knowledgeDocuments', docId));
    await syncKbMetaState(null, docId);

    await recordKbAuditLog({
      actor,
      action: 'kb_document_deleted',
      targetType: 'knowledgeDocument',
      targetId: docId,
      summary: `Deleted "${docItem.title}" and ${chunks.length} chunks.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `knowledgeDocuments/${docId}`);
  }
}

/**
 * Validates and persists kbSettings/config.
 */
export async function saveKbSettings(params: {
  settings: KbSettings;
  actor: AdminActor;
}): Promise<KbSettings> {
  const normalized = normalizeKbSettings(params.settings as unknown as Record<string, unknown>);
  if (normalized.chunkOverlap >= normalized.chunkSize) {
    throw new Error('Chunk overlap must be smaller than chunk size.');
  }

  try {
    await setDoc(doc(db, 'kbSettings', 'config'), {
      topK: normalized.topK,
      minScore: normalized.minScore,
      chunkSize: normalized.chunkSize,
      chunkOverlap: normalized.chunkOverlap,
      maxChunksPerDoc: normalized.maxChunksPerDoc,
      updatedAt: serverTimestamp(),
    });

    await recordKbAuditLog({
      actor: params.actor,
      action: 'kb_settings_updated',
      targetType: 'kbSettings',
      targetId: 'config',
      summary: `Updated retrieval settings (topK=${normalized.topK}, minScore=${normalized.minScore}, chunkSize=${normalized.chunkSize}).`,
      details: { ...normalized },
    });

    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'kbSettings/config');
  }
}

/**
 * Marks one or more grouped knowledge gap query logs as resolved.
 */
export async function resolveKbQueryGaps(params: {
  logIds: string[];
  questionLabel: string;
  actor: AdminActor;
}): Promise<void> {
  const { logIds, questionLabel, actor } = params;
  if (logIds.length === 0) return;

  try {
    for (let i = 0; i < logIds.length; i += FIRESTORE_BATCH_LIMIT) {
      const slice = logIds.slice(i, i + FIRESTORE_BATCH_LIMIT);
      const batch = writeBatch(db);
      for (const id of slice) {
        batch.update(doc(db, 'kbQueryLogs', sanitizeFirestoreId(id)), {
          resolved: true,
        });
      }
      await batch.commit();
    }

    await recordKbAuditLog({
      actor,
      action: 'kb_gap_resolved',
      targetType: 'kbQueryLog',
      targetId: sanitizeFirestoreId(logIds[0]),
      summary: `Marked knowledge gap resolved: "${questionLabel.slice(0, 120)}" (${logIds.length} occurrences).`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'kbQueryLogs');
  }
}
