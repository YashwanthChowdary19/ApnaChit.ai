import { collection, doc, getDoc, getDocs, Timestamp } from 'firebase/firestore';
import {
  DEFAULT_KB_SETTINGS,
  type KbMetaState,
  type KbSettings,
  type KnowledgeCategory,
  type KnowledgeChunk,
} from '../types/rag';
import { db } from './firebase';

const IDB_NAME = 'apnachit_kb_cache_v1';
const IDB_STORE = 'index_cache';
const IDB_KEY = 'active_kb_index';

export class KbUnavailableError extends Error {
  constructor(message = 'The knowledge base is unavailable right now. Please try again.') {
    super(message);
    this.name = 'KbUnavailableError';
  }
}

export interface LoadedKbIndex {
  meta: KbMetaState;
  settings: KbSettings;
  chunks: KnowledgeChunk[];
  loadedFromCache: boolean;
}

interface PersistedKbCacheRecord {
  version: number;
  meta: KbMetaState;
  chunks: KnowledgeChunk[];
  cachedAt: string;
}

let inMemoryIndex: LoadedKbIndex | null = null;

function toIsoOrNull(value: unknown): string | null {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string' && value.trim()) return value;
  return null;
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(IDB_NAME, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readFromIndexedDb(): Promise<PersistedKbCacheRecord | null> {
  const database = await openCacheDb();
  if (!database) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => {
        const result = req.result as PersistedKbCacheRecord | undefined;
        resolve(result && typeof result.version === 'number' ? result : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeToIndexedDb(record: PersistedKbCacheRecord): Promise<void> {
  const database = await openCacheDb();
  if (!database) return;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(record, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function clearKbMemoryCache(): void {
  inMemoryIndex = null;
}

export async function clearKbIndexedDbCache(): Promise<void> {
  inMemoryIndex = null;
  const database = await openCacheDb();
  if (!database) return;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function normalizeKbSettings(raw: Record<string, unknown> | undefined): KbSettings {
  if (!raw) return { ...DEFAULT_KB_SETTINGS };
  const topK =
    typeof raw.topK === 'number' && Number.isInteger(raw.topK) && raw.topK >= 1 && raw.topK <= 20
      ? raw.topK
      : DEFAULT_KB_SETTINGS.topK;
  const minScore =
    typeof raw.minScore === 'number' && Number.isFinite(raw.minScore) && raw.minScore >= 0 && raw.minScore <= 1
      ? raw.minScore
      : DEFAULT_KB_SETTINGS.minScore;
  const chunkSize =
    typeof raw.chunkSize === 'number' && Number.isInteger(raw.chunkSize) && raw.chunkSize >= 200 && raw.chunkSize <= 3000
      ? raw.chunkSize
      : DEFAULT_KB_SETTINGS.chunkSize;
  const rawOverlap =
    typeof raw.chunkOverlap === 'number' && Number.isInteger(raw.chunkOverlap) && raw.chunkOverlap >= 0
      ? raw.chunkOverlap
      : DEFAULT_KB_SETTINGS.chunkOverlap;
  const chunkOverlap = Math.min(rawOverlap, Math.max(0, chunkSize - 50));
  const maxChunksPerDoc =
    typeof raw.maxChunksPerDoc === 'number' &&
    Number.isInteger(raw.maxChunksPerDoc) &&
    raw.maxChunksPerDoc >= 1 &&
    raw.maxChunksPerDoc <= 10
      ? raw.maxChunksPerDoc
      : DEFAULT_KB_SETTINGS.maxChunksPerDoc;

  return { topK, minScore, chunkSize, chunkOverlap, maxChunksPerDoc };
}

/**
 * Loads the active Knowledge Base index (enabled + ready documents' chunks).
 * Checks kbMeta/state first and reuses in-memory or IndexedDB cache when the version matches.
 * Throws KbUnavailableError if Firestore cannot be reached so the assistant never falls back to outside knowledge.
 */
export async function loadKbIndex(options?: { forceRefresh?: boolean }): Promise<LoadedKbIndex> {
  try {
    const [metaSnap, settingsSnap] = await Promise.all([
      getDoc(doc(db, 'kbMeta', 'state')),
      getDoc(doc(db, 'kbSettings', 'config')),
    ]);

    const metaData = metaSnap.exists() ? (metaSnap.data() as Record<string, unknown>) : null;
    const meta: KbMetaState = {
      version: typeof metaData?.version === 'number' ? metaData.version : 0,
      totalDocs: typeof metaData?.totalDocs === 'number' ? metaData.totalDocs : 0,
      totalChunks: typeof metaData?.totalChunks === 'number' ? metaData.totalChunks : 0,
      updatedAt: toIsoOrNull(metaData?.updatedAt),
    };

    const settings = normalizeKbSettings(
      settingsSnap.exists() ? (settingsSnap.data() as Record<string, unknown>) : undefined
    );

    // If KB has never been populated (no meta doc or 0 chunks), return empty cleanly
    if (meta.version === 0 && meta.totalChunks === 0) {
      const emptyResult: LoadedKbIndex = {
        meta,
        settings,
        chunks: [],
        loadedFromCache: false,
      };
      inMemoryIndex = emptyResult;
      return emptyResult;
    }

    if (!options?.forceRefresh) {
      if (inMemoryIndex && inMemoryIndex.meta.version === meta.version) {
        const refreshed = { ...inMemoryIndex, settings, loadedFromCache: true };
        inMemoryIndex = refreshed;
        return refreshed;
      }

      const idbRecord = await readFromIndexedDb();
      if (idbRecord && idbRecord.version === meta.version) {
        const hydrated: LoadedKbIndex = {
          meta,
          settings,
          chunks: idbRecord.chunks,
          loadedFromCache: true,
        };
        inMemoryIndex = hydrated;
        return hydrated;
      }
    }

    // Version changed or cache miss: fetch enabled ready docs & all chunks
    const [docsSnap, chunksSnap] = await Promise.all([
      getDocs(collection(db, 'knowledgeDocuments')),
      getDocs(collection(db, 'knowledgeChunks')),
    ]);

    const enabledReadyDocIds = new Set<string>();
    for (const docSnap of docsSnap.docs) {
      const data = docSnap.data();
      if (data.status === 'ready' && data.enabled === true) {
        enabledReadyDocIds.add(docSnap.id);
      }
    }

    const activeChunks: KnowledgeChunk[] = [];
    for (const chunkDoc of chunksSnap.docs) {
      const data = chunkDoc.data();
      const docId = typeof data.docId === 'string' ? data.docId : '';
      if (!enabledReadyDocIds.has(docId)) continue;
      if (!Array.isArray(data.embedding) || data.embedding.length !== 768) continue;

      activeChunks.push({
        id: chunkDoc.id,
        docId,
        docTitle: typeof data.docTitle === 'string' ? data.docTitle : 'Document',
        category: (typeof data.category === 'string' ? data.category : 'other') as KnowledgeCategory,
        chunkIndex: typeof data.chunkIndex === 'number' ? data.chunkIndex : 0,
        text: typeof data.text === 'string' ? data.text : '',
        charCount: typeof data.charCount === 'number' ? data.charCount : 0,
        page: typeof data.page === 'number' ? data.page : null,
        embedding: data.embedding as number[],
        embeddingModel:
          typeof data.embeddingModel === 'string' ? data.embeddingModel : 'gemini-embedding-2',
        createdAt: toIsoOrNull(data.createdAt) ?? new Date().toISOString(),
      });
    }

    await writeToIndexedDb({
      version: meta.version,
      meta,
      chunks: activeChunks,
      cachedAt: new Date().toISOString(),
    });

    const loaded: LoadedKbIndex = {
      meta,
      settings,
      chunks: activeChunks,
      loadedFromCache: false,
    };
    inMemoryIndex = loaded;
    return loaded;
  } catch (error) {
    console.error('[ApnaChit KB] Failed to load knowledge base index:', error);
    throw new KbUnavailableError();
  }
}
