/**
 * Strongly typed RAG (Retrieval-Augmented Generation) knowledge base contracts for ApnaChit.
 */

export const KNOWLEDGE_CATEGORIES = [
  'basics',
  'auctions',
  'dividends',
  'legal',
  'faq',
  'app-help',
  'other',
] as const;

export type KnowledgeCategory = (typeof KNOWLEDGE_CATEGORIES)[number];

export type KnowledgeSourceType = 'file' | 'text' | 'faq';

export type KnowledgeDocStatus = 'processing' | 'ready' | 'failed' | 'disabled';

export type RagIntent = 'chit_fund' | 'greeting' | 'off_topic';

export type RagAnswerType = 'answered' | 'off_topic' | 'no_kb_match' | 'greeting';

export type IngestionStage =
  | 'validating'
  | 'uploading'
  | 'extracting'
  | 'transcribing'
  | 'chunking'
  | 'embedding'
  | 'saving'
  | 'ready'
  | 'failed';

export interface KnowledgeDocument {
  id: string;
  title: string;
  description: string;
  category: KnowledgeCategory;
  language: string;
  sourceType: KnowledgeSourceType;
  fileName: string | null;
  storagePath: string | null;
  mimeType: string | null;
  fileSize: number | null;
  contentHash: string;
  status: KnowledgeDocStatus;
  enabled: boolean;
  stage: string;
  errorMessage: string | null;
  storageWarning: string | null;
  storageErrorCode: string | null;
  chunkCount: number;
  charCount: number;
  version: number;
  uploadedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeChunk {
  id: string;
  docId: string;
  docTitle: string;
  category: KnowledgeCategory;
  chunkIndex: number;
  text: string;
  charCount: number;
  page: number | null;
  embedding: number[];
  embeddingModel: string;
  createdAt: string;
}

export interface KbMetaState {
  version: number;
  totalDocs: number;
  totalChunks: number;
  updatedAt: string | null;
}

export interface KbSettings {
  topK: number;
  minScore: number;
  chunkSize: number;
  chunkOverlap: number;
  maxChunksPerDoc: number;
}

export const DEFAULT_KB_SETTINGS: KbSettings = {
  topK: 5,
  minScore: 0.55,
  chunkSize: 900,
  chunkOverlap: 150,
  maxChunksPerDoc: 3,
};

export interface KbQueryLog {
  id: string;
  question: string;
  answerType: RagAnswerType;
  topScore: number | null;
  userId: string | null;
  resolved: boolean;
  createdAt: string;
}

export interface RetrievedChunk {
  chunk: KnowledgeChunk;
  score: number;
  passedThreshold: boolean;
}

export interface MessageSource {
  docId: string;
  docTitle: string;
  chunkId: string;
  category?: KnowledgeCategory;
  snippet?: string;
  page?: number | null;
  score: number;
}

export interface FaqPairInput {
  id: string;
  question: string;
  answer: string;
}

export interface IngestionProgress {
  stage: IngestionStage;
  message: string;
  percent: number;
  embeddedDone?: number;
  embeddedTotal?: number;
}

export interface RagContextItem {
  title: string;
  category: string;
  text: string;
}

export interface UnderstandQueryResult {
  intent: RagIntent;
  standaloneQuestion: string;
  fallbackUsed?: boolean;
}
