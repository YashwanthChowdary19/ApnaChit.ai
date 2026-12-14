import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import type { ChatMessage } from '../types/api';
import type {
  KbSettings,
  KnowledgeChunk,
  MessageSource,
  RagAnswerType,
  RagContextItem,
  RetrievedChunk,
  UnderstandQueryResult,
} from '../types/rag';
import { dotProduct, embedQuery } from './embeddings';
import { db, sanitizeFirestoreId } from './firebase';
import { streamGeminiChat, type StreamGeminiChatResult } from './gemini';

function createLogId(): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `qlog_${crypto.randomUUID()}`
      : `qlog_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  return sanitizeFirestoreId(raw);
}

/**
 * Step 1: Understand intent and rewrite follow-up questions using last 4 turns.
 * If this call fails (non-abort), safely treats intent as "chit_fund" so retrieval decides.
 */
export async function understandQuery(params: {
  question: string;
  history: Array<Pick<ChatMessage, 'role' | 'content' | 'status'>>;
  signal?: AbortSignal;
}): Promise<UnderstandQueryResult> {
  const { question, history, signal } = params;
  const cleanedQuestion = question.trim();

  const recentHistory = history
    .filter((m) => m.status !== 'error' && m.status !== 'streaming' && m.content.trim().length > 0)
    .slice(-4)
    .map((m) => ({
      role: m.role,
      content: m.content.trim().slice(0, 1200),
    }));

  try {
    const response = await fetch('/api/rag/understand', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: cleanedQuestion,
        history: recentHistory,
      }),
      signal,
    });

    if (!response.ok) {
      return {
        intent: 'chit_fund',
        standaloneQuestion: cleanedQuestion,
        fallbackUsed: true,
      };
    }

    const data = (await response.json()) as {
      intent?: unknown;
      standaloneQuestion?: unknown;
    };

    const intent =
      data.intent === 'greeting' ||
      data.intent === 'off_topic' ||
      data.intent === 'chit_fund'
        ? data.intent
        : 'chit_fund';

    const standaloneQuestion =
      typeof data.standaloneQuestion === 'string' && data.standaloneQuestion.trim()
        ? data.standaloneQuestion.trim()
        : cleanedQuestion;

    return { intent, standaloneQuestion, fallbackUsed: false };
  } catch (error) {
    if (signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
      throw error;
    }
    console.warn('[ApnaChit RAG] Intent classification failed; falling back to retrieval:', error);
    return {
      intent: 'chit_fund',
      standaloneQuestion: cleanedQuestion,
      fallbackUsed: true,
    };
  }
}

export interface RetrievalOutcome {
  /** Chunks that passed minScore, capped per doc and trimmed to topK. */
  matches: RetrievedChunk[];
  /** Top candidate chunks regardless of minScore (for admin RetrievalPlayground inspection). */
  topCandidates: RetrievedChunk[];
  /** Highest cosine similarity score across all active chunks, or null if KB is empty. */
  topScore: number | null;
}

/**
 * Step 3: Embed standaloneQuestion and score against cached enabled chunks.
 * Filters by score >= minScore, caps per doc at maxChunksPerDoc, takes topK.
 */
export async function retrieveFromIndex(params: {
  standaloneQuestion: string;
  chunks: KnowledgeChunk[];
  settings: KbSettings;
  signal?: AbortSignal;
}): Promise<RetrievalOutcome> {
  const { standaloneQuestion, chunks, settings, signal } = params;

  if (chunks.length === 0) {
    return {
      matches: [],
      topCandidates: [],
      topScore: null,
    };
  }

  const queryVector = await embedQuery(standaloneQuestion, signal);

  const scored: RetrievedChunk[] = chunks.map((chunk) => {
    const score = dotProduct(queryVector, chunk.embedding);
    return {
      chunk,
      score,
      passedThreshold: score >= settings.minScore,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  const topScore = scored.length > 0 ? scored[0].score : null;
  const topCandidates = scored.slice(0, Math.max(settings.topK, 8));

  const perDocCount = new Map<string, number>();
  const matches: RetrievedChunk[] = [];

  for (const item of scored) {
    if (!item.passedThreshold) break;
    const currentCount = perDocCount.get(item.chunk.docId) ?? 0;
    if (currentCount >= settings.maxChunksPerDoc) continue;
    perDocCount.set(item.chunk.docId, currentCount + 1);
    matches.push(item);
    if (matches.length >= settings.topK) break;
  }

  return {
    matches,
    topCandidates,
    topScore,
  };
}

/**
 * Builds clean, collapsible source metadata for display and persistence (never exposes raw file links).
 */
export function buildMessageSources(matches: RetrievedChunk[]): MessageSource[] {
  return matches.map((item) => {
    const cleanedSnippet = item.chunk.text.replace(/\s+/g, ' ').trim();
    const snippet =
      cleanedSnippet.length > 220 ? `${cleanedSnippet.slice(0, 217).trim()}…` : cleanedSnippet;
    return {
      docId: item.chunk.docId,
      docTitle: item.chunk.docTitle,
      chunkId: item.chunk.id,
      category: item.chunk.category,
      snippet,
      page: item.chunk.page,
      score: Number(item.score.toFixed(4)),
    };
  });
}

/**
 * Step 4: Stream a strictly grounded RAG answer via /api/chat.
 */
export async function streamGroundedAnswer(params: {
  history: Array<Pick<ChatMessage, 'role' | 'content' | 'status'> & { id?: string }>;
  originalQuestion: string;
  matches: RetrievedChunk[];
  languageName: string;
  signal?: AbortSignal;
  onChunk?: (accumulatedText: string) => void;
}): Promise<StreamGeminiChatResult> {
  const ragContext: RagContextItem[] = params.matches.map((item) => ({
    title: item.chunk.docTitle,
    category: item.chunk.category,
    text: item.chunk.text,
  }));

  return streamGeminiChat(params.history, {
    ragContext,
    originalQuestion: params.originalQuestion,
    languageName: params.languageName,
    signal: params.signal,
    onChunk: params.onChunk,
  });
}

/**
 * Logs query outcomes to kbQueryLogs (works for signed-in users and guests).
 * Never throws so analytics/gap logging never disrupts chat UX.
 */
export async function logKbQuery(params: {
  question: string;
  answerType: RagAnswerType;
  topScore: number | null;
  userId: string | null;
}): Promise<void> {
  const trimmed = params.question.trim().slice(0, 300);
  if (!trimmed) return;

  const normalizedScore =
    typeof params.topScore === 'number' && Number.isFinite(params.topScore)
      ? Math.max(-1, Math.min(1, Number(params.topScore.toFixed(4))))
      : null;

  const safeUid = params.userId ? sanitizeFirestoreId(params.userId) : null;
  const logId = createLogId();

  try {
    await setDoc(doc(db, 'kbQueryLogs', logId), {
      question: trimmed,
      answerType: params.answerType,
      topScore: normalizedScore,
      userId: safeUid,
      resolved: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('[ApnaChit KB] Could not log query to kbQueryLogs:', error);
  }
}
