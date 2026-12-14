import type { ChatMessage, ChatRequestMessage } from '../types/api';
import type { RagContextItem } from '../types/rag';
import i18n from './i18n';

export interface StreamGeminiChatOptions {
  signal?: AbortSignal;
  onChunk?: (accumulatedText: string) => void;
  languageName?: string;
  ragContext: RagContextItem[];
  originalQuestion: string;
}

export interface StreamGeminiChatResult {
  text: string;
  stopped: boolean;
}

export class GeminiChatError extends Error {
  readonly details?: string;
  readonly status?: number;
  readonly aborted: boolean;

  constructor(
    message: string,
    options: { details?: string; status?: number; aborted?: boolean } = {}
  ) {
    super(message);
    this.name = 'GeminiChatError';
    this.details = options.details;
    this.status = options.status;
    this.aborted = Boolean(options.aborted);
  }
}

/**
 * Prepares clean chat messages for the server-side /api/chat route:
 * - Drops welcome messages and any empty, failed, or streaming/sending entries
 * - Ensures the conversation starts with a "user" turn
 * - Merges consecutive messages with the same role
 */
export function buildRequestMessages(
  messages: Array<Pick<ChatMessage, 'role' | 'content' | 'status'> & { id?: string }>
): ChatRequestMessage[] {
  const normalized: ChatRequestMessage[] = [];

  for (const msg of messages) {
    if (msg.id === 'welcome') continue;
    if (msg.status === 'error' || msg.status === 'streaming' || msg.status === 'sending') {
      continue;
    }
    const text = typeof msg.content === 'string' ? msg.content.trim() : '';
    if (!text) continue;

    const role: 'user' | 'assistant' = msg.role === 'assistant' ? 'assistant' : 'user';
    normalized.push({ role, content: text });
  }

  const firstUserIdx = normalized.findIndex((item) => item.role === 'user');
  if (firstUserIdx < 0) {
    return [];
  }

  const trimmed = normalized.slice(firstUserIdx);
  const merged: ChatRequestMessage[] = [];

  for (const item of trimmed) {
    const prev = merged[merged.length - 1];
    if (prev && prev.role === item.role) {
      prev.content = `${prev.content}\n\n${item.content}`;
    } else {
      merged.push({ ...item });
    }
  }

  return merged;
}

function mapHttpStatusMessage(status: number, fallbackMessage?: string): string {
  if (status === 400) return i18n.t('errors:gemini.badRequest');
  if (status === 401 || status === 403) {
    return i18n.t('errors:gemini.unauthorized');
  }
  if (status === 404) return i18n.t('errors:gemini.notFound');
  if (status === 429) return i18n.t('errors:gemini.rateLimited');
  if (status >= 500 && status < 600) {
    if (fallbackMessage && /api key is not configured/i.test(fallbackMessage)) {
      return i18n.t('errors:gemini.notConfigured');
    }
    return i18n.t('errors:gemini.serverError');
  }
  if (fallbackMessage && fallbackMessage.trim()) {
    return fallbackMessage.trim();
  }
  return i18n.t('assistant:fallbackError');
}

function isAbortError(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  if (error instanceof DOMException && error.name === 'AbortError') return true;
  if (error instanceof Error && error.name === 'AbortError') return true;
  return false;
}

/**
 * Streams a multi-turn Gemini response via the server-side POST /api/chat SSE endpoint.
 * Keeps all Gemini API credentials and SDK calls strictly on the server.
 */
export async function streamGeminiChat(
  messages: Array<Pick<ChatMessage, 'role' | 'content' | 'status'> & { id?: string }>,
  options: StreamGeminiChatOptions
): Promise<StreamGeminiChatResult> {
  if (options.signal?.aborted) {
    return { text: '', stopped: true };
  }

  const requestMessages = buildRequestMessages(messages);
  if (!options.ragContext || options.ragContext.length === 0) {
    throw new GeminiChatError(i18n.t('errors:gemini.badRequest'), {
      details: '400 — Knowledge base context is required.',
      status: 400,
    });
  }

  const sendChatRequest = async (): Promise<Response> => {
    try {
      return await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
        },
        body: JSON.stringify({
          messages: requestMessages,
          languageName: options.languageName ?? 'English',
          ragContext: options.ragContext,
          originalQuestion: options.originalQuestion,
        }),
        signal: options.signal,
      });
    } catch (error) {
      if (isAbortError(error, options.signal)) {
        throw new GeminiChatError(i18n.t('assistant:live.stopped'), { aborted: true });
      }
      console.error('[ApnaChit Assistant] Network error calling /api/chat:', error);
      const detailText = error instanceof Error ? error.message : 'Failed to fetch';
      throw new GeminiChatError(i18n.t('errors:gemini.networkError'), { details: detailText });
    }
  };

  let response: Response;
  try {
    response = await sendChatRequest();
    const initialContentType = (response.headers.get('content-type') ?? '').toLowerCase();
    // If an upstream proxy returns a transient HTML 502/503/504 page while the server restarts,
    // wait briefly and retry once before surfacing an error.
    if (
      initialContentType.includes('text/html') &&
      (response.status === 502 || response.status === 503 || response.status === 504) &&
      !options.signal?.aborted
    ) {
      await new Promise<void>((resolve) => setTimeout(resolve, 1200));
      if (options.signal?.aborted) {
        return { text: '', stopped: true };
      }
      response = await sendChatRequest();
    }
  } catch (error) {
    if (error instanceof GeminiChatError && error.aborted) {
      return { text: '', stopped: true };
    }
    throw error;
  }

  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();

  if (contentType.includes('text/html')) {
    const err = new GeminiChatError(i18n.t('errors:gemini.serverError'), {
      details: `${response.status} — Unexpected HTML response from /api/chat`,
      status: response.status,
    });
    console.error('[ApnaChit Assistant] Unexpected HTML response from /api/chat:', err);
    throw err;
  }

  if (!response.ok) {
    let serverError: string | undefined;
    let serverDetails: string | undefined;
    let upstreamStatus = response.status;
    try {
      const payload = (await response.json()) as {
        error?: unknown;
        details?: unknown;
        message?: unknown;
        status?: unknown;
      };
      if (typeof payload.status === 'number' && payload.status >= 400 && payload.status < 600) {
        upstreamStatus = payload.status;
      }
      if (typeof payload.error === 'string' && payload.error.trim()) {
        serverError = payload.error.trim();
      } else if (typeof payload.message === 'string' && payload.message.trim()) {
        serverError = payload.message.trim();
      }
      if (typeof payload.details === 'string' && payload.details.trim()) {
        serverDetails = payload.details.trim();
      }
    } catch {
      // Ignore JSON parse errors on error payloads
    }

    const mappedMessage = mapHttpStatusMessage(upstreamStatus, serverError);
    const err = new GeminiChatError(mappedMessage, {
      details: serverDetails ?? `${upstreamStatus} — ${mappedMessage}`,
      status: upstreamStatus,
    });
    console.error('[ApnaChit Assistant] Server chat error:', err);
    throw err;
  }

  // Handle non-streaming JSON response if returned
  if (contentType.includes('application/json')) {
    const data = (await response.json()) as {
      text?: string;
      reply?: string;
      content?: string;
      error?: string;
      details?: string;
    };
    if (data.error) {
      const err = new GeminiChatError(data.error, {
        details: data.details ?? data.error,
        status: response.status,
      });
      console.error('[ApnaChit Assistant] Chat JSON error:', err);
      throw err;
    }
    const text = data.text ?? data.reply ?? data.content ?? '';
    if (!text.trim()) {
      throw new GeminiChatError('Unable to generate a response right now. Please try again.', {
        details: 'The AI model returned an empty response.',
      });
    }
    options.onChunk?.(text);
    return { text, stopped: false };
  }

  if (!response.body) {
    const plainText = await response.text();
    if (!plainText.trim()) {
      throw new GeminiChatError('Unable to generate a response right now. Please try again.', {
        details: 'The AI model returned an empty response.',
      });
    }
    options.onChunk?.(plainText);
    return { text: plainText, stopped: false };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let accumulated = '';
  let sseBuffer = '';

  const processEventData = (rawData: string) => {
    const trimmed = rawData.trim();
    if (!trimmed || trimmed === '[DONE]') return;

    try {
      const parsed = JSON.parse(trimmed) as {
        delta?: string;
        error?: string;
        details?: string;
        status?: number;
      };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        throw new GeminiChatError(parsed.error.trim(), {
          details: parsed.details ?? parsed.error.trim(),
          status: typeof parsed.status === 'number' ? parsed.status : undefined,
        });
      }
      if (typeof parsed.delta === 'string' && parsed.delta.length > 0) {
        accumulated += parsed.delta;
        options.onChunk?.(accumulated);
      }
    } catch (err) {
      if (err instanceof GeminiChatError) {
        throw err;
      }
      // Plain text fallback chunk
      accumulated += rawData;
      options.onChunk?.(accumulated);
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (options.signal?.aborted) {
        return { text: accumulated, stopped: true };
      }

      sseBuffer += decoder.decode(value, { stream: true });
      const lines = sseBuffer.split(/\r?\n/);
      sseBuffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        processEventData(line.slice(5).trimStart());
      }
    }

    if (sseBuffer.startsWith('data:')) {
      processEventData(sseBuffer.slice(5).trimStart());
    }
  } catch (error) {
    if (isAbortError(error, options.signal)) {
      return { text: accumulated, stopped: true };
    }
    if (error instanceof GeminiChatError) {
      console.error('[ApnaChit Assistant] Stream error:', error);
      throw error;
    }
    console.error('[ApnaChit Assistant] Network error while streaming /api/chat:', error);
    const detailText = error instanceof Error ? error.message : 'Stream interrupted';
    throw new GeminiChatError(i18n.t('errors:gemini.networkError'), { details: detailText });
  } finally {
    reader.releaseLock();
  }

  if (options.signal?.aborted) {
    return { text: accumulated, stopped: true };
  }

  if (!accumulated.trim()) {
    throw new GeminiChatError(i18n.t('assistant:fallbackError'), {
      details: 'The AI model returned an empty response.',
    });
  }

  return { text: accumulated, stopped: false };
}
