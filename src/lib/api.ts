import {
  ApiClientError,
  type ChatJsonResponse,
  type ChatRequestPayload,
  type PlatformStats,
  type RawPlatformStatsResponse,
} from '../types/api';

const rawBaseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
const API_BASE_URL = rawBaseUrl.trim().replace(/\/+$/, '');

/**
 * Builds an absolute or root-relative API endpoint URL using VITE_API_BASE_URL.
 */
export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}

/**
 * Returns the backend redirect URL for Google OAuth sign-in.
 */
export function getGoogleAuthUrl(): string {
  return buildApiUrl('/api/auth/google');
}

function parseOptionalFiniteNumber(...candidates: unknown[]): number | null {
  for (const value of candidates) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim() !== '') {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return null;
}

function isHtmlResponse(response: Response): boolean {
  const contentType = response.headers.get('content-type') ?? '';
  return contentType.toLowerCase().includes('text/html');
}

/**
 * Fetches live platform statistics from GET /api/stats.
 * Never fabricates fallback values when the backend is unavailable.
 */
export async function fetchPlatformStats(signal?: AbortSignal): Promise<PlatformStats> {
  let response: Response;
  try {
    response = await fetch(buildApiUrl('/api/stats'), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiClientError('Request cancelled.', 'ABORTED');
    }
    throw new ApiClientError(
      'Unable to reach the statistics service. Please check your connection and try again.',
      'NETWORK_ERROR'
    );
  }

  if (isHtmlResponse(response)) {
    throw new ApiClientError(
      'Live platform statistics are currently unavailable.',
      'UNAVAILABLE',
      response.status
    );
  }

  if (!response.ok) {
    throw new ApiClientError(
      `Statistics service returned an error (HTTP ${response.status}).`,
      'HTTP_ERROR',
      response.status
    );
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new ApiClientError(
      'Received an unexpected response format from the statistics service.',
      'INVALID_RESPONSE',
      response.status
    );
  }

  let payload: RawPlatformStatsResponse;
  try {
    payload = (await response.json()) as RawPlatformStatsResponse;
  } catch {
    throw new ApiClientError(
      'Unable to parse platform statistics response.',
      'INVALID_RESPONSE',
      response.status
    );
  }

  if (!payload || typeof payload !== 'object') {
    throw new ApiClientError(
      'Invalid platform statistics payload.',
      'INVALID_RESPONSE',
      response.status
    );
  }

  const stats: PlatformStats = {
    activeGroups: parseOptionalFiniteNumber(payload.activeGroups, payload.active_groups),
    totalSaved: parseOptionalFiniteNumber(
      payload.totalSaved,
      payload.total_saved,
      payload.totalSavedInr,
      payload.total_saved_inr
    ),
    members: parseOptionalFiniteNumber(
      payload.members,
      payload.totalMembers,
      payload.total_members
    ),
    payoutsCompleted: parseOptionalFiniteNumber(
      payload.payoutsCompleted,
      payload.payouts_completed
    ),
    updatedAt:
      typeof payload.updatedAt === 'string'
        ? payload.updatedAt
        : typeof payload.updated_at === 'string'
          ? payload.updated_at
          : undefined,
  };

  return stats;
}

function extractTextFromJsonPayload(data: ChatJsonResponse): string | null {
  if (typeof data.content === 'string') return data.content;
  if (typeof data.reply === 'string') return data.reply;
  if (typeof data.response === 'string') return data.response;
  if (typeof data.text === 'string') return data.text;
  if (typeof data.message === 'string') return data.message;
  if (data.message && typeof data.message === 'object' && typeof data.message.content === 'string') {
    return data.message.content;
  }
  const firstChoice = data.choices?.[0];
  if (firstChoice?.message?.content) return firstChoice.message.content;
  if (firstChoice?.delta?.content) return firstChoice.delta.content;
  if (firstChoice?.text) return firstChoice.text;
  return null;
}

function extractSseChunkText(rawData: string): string {
  const trimmed = rawData.trim();
  if (!trimmed || trimmed === '[DONE]') {
    return '';
  }

  try {
    const parsed = JSON.parse(trimmed) as ChatJsonResponse & { delta?: string; token?: string };
    if (typeof parsed === 'string') return parsed;
    if (typeof parsed.error === 'string' && parsed.error.trim()) {
      throw new ApiClientError(parsed.error, 'HTTP_ERROR');
    }
    if (typeof parsed.delta === 'string') return parsed.delta;
    if (typeof parsed.token === 'string') return parsed.token;
    const extracted = extractTextFromJsonPayload(parsed);
    if (extracted !== null) return extracted;
    return '';
  } catch (err) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    return rawData;
  }
}

export interface SendChatOptions {
  signal?: AbortSignal;
  onChunk?: (accumulatedText: string) => void;
}

/**
 * Sends a conversation history to POST /api/chat.
 * Supports both streamed (SSE / chunked plain text) and standard JSON responses.
 */
export async function sendChatMessage(
  payload: ChatRequestPayload,
  options: SendChatOptions = {}
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(buildApiUrl('/api/chat'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream, application/json, text/plain',
      },
      body: JSON.stringify(payload),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiClientError('Message cancelled.', 'ABORTED');
    }
    throw new ApiClientError(
      'Unable to connect to the ApnaChit Assistant service. Please try again.',
      'NETWORK_ERROR'
    );
  }

  if (isHtmlResponse(response)) {
    throw new ApiClientError(
      'The ApnaChit Assistant backend is currently unreachable. Please try again once the service is connected.',
      'UNAVAILABLE',
      response.status
    );
  }

  if (!response.ok) {
    let serverMessage = `The assistant service returned an error (HTTP ${response.status}).`;
    try {
      const errJson = (await response.json()) as { error?: string; message?: string };
      if (typeof errJson.error === 'string' && errJson.error.trim()) {
        serverMessage = errJson.error;
      } else if (typeof errJson.message === 'string' && errJson.message.trim()) {
        serverMessage = errJson.message;
      }
    } catch {
      // Keep default status error message
    }
    throw new ApiClientError(serverMessage, 'HTTP_ERROR', response.status);
  }

  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();

  // Case 1: Standard JSON response
  if (contentType.includes('application/json')) {
    let data: ChatJsonResponse;
    try {
      data = (await response.json()) as ChatJsonResponse;
    } catch {
      throw new ApiClientError(
        'Received an unreadable response from the assistant.',
        'INVALID_RESPONSE',
        response.status
      );
    }

    const content = extractTextFromJsonPayload(data);
    if (!content || !content.trim()) {
      throw new ApiClientError(
        'The assistant returned an empty response. Please try again.',
        'INVALID_RESPONSE',
        response.status
      );
    }

    options.onChunk?.(content);
    return content;
  }

  // Case 2: Streamed response (SSE or plain text chunks)
  if (!response.body) {
    const plainText = await response.text();
    if (!plainText.trim()) {
      throw new ApiClientError(
        'The assistant returned an empty response. Please try again.',
        'INVALID_RESPONSE',
        response.status
      );
    }
    options.onChunk?.(plainText);
    return plainText;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const isEventStream = contentType.includes('text/event-stream');

  let accumulated = '';
  let sseBuffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      const decoded = decoder.decode(value, { stream: true });

      if (isEventStream) {
        sseBuffer += decoded;
        const lines = sseBuffer.split(/\r?\n/);
        sseBuffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const dataPayload = line.slice(5).trimStart();
          const chunkText = extractSseChunkText(dataPayload);
          if (chunkText) {
            accumulated += chunkText;
            options.onChunk?.(accumulated);
          }
        }
      } else {
        accumulated += decoded;
        options.onChunk?.(accumulated);
      }
    }

    // Flush remaining SSE buffer if present
    if (isEventStream && sseBuffer.startsWith('data:')) {
      const chunkText = extractSseChunkText(sseBuffer.slice(5).trimStart());
      if (chunkText) {
        accumulated += chunkText;
        options.onChunk?.(accumulated);
      }
    }
  } catch (error) {
    if (error instanceof ApiClientError) {
      throw error;
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiClientError('Message cancelled.', 'ABORTED');
    }
    throw new ApiClientError(
      'The connection was interrupted while receiving the assistant response.',
      'NETWORK_ERROR'
    );
  } finally {
    reader.releaseLock();
  }

  if (!accumulated.trim()) {
    throw new ApiClientError(
      'The assistant returned an empty response. Please try again.',
      'INVALID_RESPONSE',
      response.status
    );
  }

  return accumulated;
}
