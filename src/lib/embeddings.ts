/**
 * Client-side embeddings client calling server-side /api/rag/embeddings.
 * Handles batching (<= 50), exponential backoff on HTTP 429, L2 normalization, and cosine dot product.
 */

const MAX_BATCH_SIZE = 50;
const MAX_RETRIES = 4;
const BASE_RETRY_MS = 1000;

export type EmbeddingTaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

export interface EmbedBatchResult {
  embeddings: number[][];
  model: string;
}

function l2Normalize(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i += 1) {
    const v = Number.isFinite(vec[i]) ? vec[i] : 0;
    sumSq += v * v;
  }
  const norm = Math.sqrt(sumSq);
  if (norm === 0 || !Number.isFinite(norm)) {
    return vec.map(() => 0);
  }
  return vec.map((v) => (Number.isFinite(v) ? v / norm : 0));
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function requestEmbeddingBatch(
  texts: string[],
  taskType: EmbeddingTaskType,
  signal?: AbortSignal
): Promise<EmbedBatchResult> {
  let attempt = 0;

  while (true) {
    const response = await fetch('/api/rag/embeddings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        texts,
        taskType,
        outputDimensionality: 768,
      }),
      signal,
    });

    if (response.status === 429 && attempt < MAX_RETRIES) {
      const waitMs = BASE_RETRY_MS * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
      attempt += 1;
      await sleep(waitMs, signal);
      continue;
    }

    if (!response.ok) {
      let message = `Embedding request failed (${response.status}).`;
      try {
        const errPayload = (await response.json()) as { error?: string; details?: string };
        if (errPayload.error) {
          message = errPayload.details
            ? `${errPayload.error} (${errPayload.details})`
            : errPayload.error;
        }
      } catch {
        // ignore JSON parse error
      }
      throw new Error(message);
    }

    const data = (await response.json()) as {
      embeddings?: number[][];
      model?: string;
    };

    if (!Array.isArray(data.embeddings) || data.embeddings.length !== texts.length) {
      throw new Error('Embedding response count did not match input batch size.');
    }

    return {
      embeddings: data.embeddings.map(l2Normalize),
      model: typeof data.model === 'string' && data.model ? data.model : 'gemini-embedding-2',
    };
  }
}

/**
 * Embeds document chunks in batches of up to 50 with RETRIEVAL_DOCUMENT taskType
 * using "title: {docTitle} | text: {chunk}" formatting and a progress callback.
 */
export async function embedDocumentChunks(params: {
  docTitle: string;
  chunkTexts: string[];
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}): Promise<EmbedBatchResult> {
  const { docTitle, chunkTexts, signal, onProgress } = params;
  const total = chunkTexts.length;
  const allEmbeddings: number[][] = [];
  let usedModel = 'gemini-embedding-2';

  const formatted = chunkTexts.map(
    (text) => `title: ${docTitle.trim().slice(0, 200)} | text: ${text}`
  );

  for (let offset = 0; offset < total; offset += MAX_BATCH_SIZE) {
    const batch = formatted.slice(offset, offset + MAX_BATCH_SIZE);
    const result = await requestEmbeddingBatch(batch, 'RETRIEVAL_DOCUMENT', signal);
    allEmbeddings.push(...result.embeddings);
    usedModel = result.model;
    onProgress?.(Math.min(offset + batch.length, total), total);
  }

  return { embeddings: allEmbeddings, model: usedModel };
}

/**
 * Embeds a single user query with RETRIEVAL_QUERY taskType.
 */
export async function embedQuery(
  queryText: string,
  signal?: AbortSignal
): Promise<number[]> {
  const result = await requestEmbeddingBatch([queryText.trim()], 'RETRIEVAL_QUERY', signal);
  return result.embeddings[0];
}

/**
 * Computes cosine similarity via dot product (both vectors are L2-normalized).
 */
export function dotProduct(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i += 1) {
    sum += a[i] * b[i];
  }
  return sum;
}
