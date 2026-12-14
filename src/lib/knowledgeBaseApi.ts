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
  uploadBytes,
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
  db,
  handleFirestoreError,
  OperationType,
  sanitizeFirestoreId,
  storage,
} from './firebase';
import { clearKbIndexedDbCache, normalizeKbSettings } from './kbCache';

const FIRESTORE_BATCH_LIMIT = 400;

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
          docTitle: docTitle.trim().slice(0, 200),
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
    await updateDoc(doc(db, 'knowledgeDocuments', docId), {
      status: enabled ? 'ready' : 'disabled',
      enabled,
      stage: 'ready',
      errorMessage: null,
      chunkCount: drafts.length,
      charCount,
      version,
      updatedAt: serverTimestamp(),
    });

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
    .slice(0, 140);
  return cleaned || 'document.txt';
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

/**
 * Full browser-side ingestion pipeline for PDF, DOCX, TXT, and MD uploads.
 */
export async function ingestFileDocument(
  options: IngestFileOptions
): Promise<KnowledgeDocument> {
  const { file, title, description, category, language, settings, actor, replaceDoc, onProgress } =
    options;

  onProgress?.({ stage: 'validating', message: 'Validating file…', percent: 5 });

  const validation = validateKbFile(file);
  if (!validation.valid || !validation.mimeType) {
    throw new Error(validation.error ?? 'Invalid file.');
  }

  const buffer = await file.arrayBuffer();
  const contentHash = await computeSha256Hex(buffer);

  const isReplace = Boolean(replaceDoc);
  const docId = replaceDoc ? sanitizeFirestoreId(replaceDoc.id) : createDocId('kbdoc');
  const nextVersion = replaceDoc ? replaceDoc.version + 1 : 1;
  const safeFileName = sanitizeStorageFileName(file.name);
  const storagePath = `knowledgeBase/${docId}/${safeFileName}`;
  const cleanTitle = (title.trim() || file.name.replace(/\.[^.]+$/, '')).slice(0, 200);
  const cleanDescription = description.trim().slice(0, 1000);
  const cleanLang = (language.trim() || 'en').slice(0, 16);

  let oldChunkIds: string[] = [];
  if (replaceDoc) {
    const existingChunks = await fetchDocumentChunks(docId);
    oldChunkIds = existingChunks.map((c) => c.id);
  }

  // Step 1: Upload original file to Storage
  onProgress?.({ stage: 'uploading', message: 'Uploading file…', percent: 15 });
  const fileRef = ref(storage, storagePath);
  await uploadBytes(fileRef, new Uint8Array(buffer), {
    contentType: validation.mimeType,
  });

  // Delete previous Storage file if name changed during replace
  if (replaceDoc?.storagePath && replaceDoc.storagePath !== storagePath) {
    await deleteObject(ref(storage, replaceDoc.storagePath)).catch(() => {});
  }

  // Step 2: Create or update knowledgeDocuments/{docId} in processing state
  if (replaceDoc) {
    await updateDoc(doc(db, 'knowledgeDocuments', docId), {
      title: cleanTitle,
      description: cleanDescription,
      category,
      language: cleanLang,
      sourceType: 'file',
      fileName: file.name.slice(0, 255),
      storagePath,
      mimeType: validation.mimeType,
      fileSize: file.size,
      contentHash,
      status: 'processing',
      stage: 'extracting',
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
      sourceType: 'file',
      fileName: file.name.slice(0, 255),
      storagePath,
      mimeType: validation.mimeType,
      fileSize: file.size,
      contentHash,
      status: 'processing',
      enabled: true,
      stage: 'extracting',
      errorMessage: null,
      chunkCount: 0,
      charCount: 0,
      version: 1,
      uploadedBy: sanitizeFirestoreId(actor.uid),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    // Step 3: Extract & clean text (with scanned PDF fallback)
    onProgress?.({ stage: 'extracting', message: 'Extracting text…', percent: 30 });
    const extracted = await extractDocumentText({
      buffer,
      fileName: file.name,
      mimeType: validation.mimeType,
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
      oldChunkIdsToDelete: oldChunkIds,
      onProgress,
    });

    await recordKbAuditLog({
      actor,
      action: isReplace ? 'kb_document_replaced' : 'kb_document_uploaded',
      targetType: 'knowledgeDocument',
      targetId: docId,
      summary: `${isReplace ? 'Replaced' : 'Uploaded'} "${cleanTitle}" (${drafts.length} chunks).`,
      details: {
        fileName: file.name,
        category,
        chunkCount: drafts.length,
        usedOcrFallback: extracted.usedOcrFallback,
      },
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
      uploadedBy: sanitizeFirestoreId(actor.uid),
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
    uploadedBy: sanitizeFirestoreId(actor.uid),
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
      onProgress?.({ stage: 'extracting', message: 'Downloading stored file…', percent: 20 });
      const fileBytes = await getBytes(ref(storage, docItem.storagePath));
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
      await deleteObject(ref(storage, docItem.storagePath)).catch(() => {});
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
