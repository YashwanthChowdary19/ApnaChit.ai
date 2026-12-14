import type { MessageSource, RagAnswerType } from './rag';

/**
 * Strongly typed API & domain contracts for ApnaChit.
 */

export interface PlatformStats {
  activeGroups: number | null;
  totalSaved: number | null;
  members: number | null;
  payoutsCompleted: number | null;
  updatedAt?: string;
}

export interface RawPlatformStatsResponse {
  activeGroups?: unknown;
  active_groups?: unknown;
  totalSaved?: unknown;
  total_saved?: unknown;
  totalSavedInr?: unknown;
  total_saved_inr?: unknown;
  members?: unknown;
  totalMembers?: unknown;
  total_members?: unknown;
  payoutsCompleted?: unknown;
  payouts_completed?: unknown;
  updatedAt?: unknown;
  updated_at?: unknown;
}

export type ChatRole = 'user' | 'assistant';

export interface ChatRequestMessage {
  role: ChatRole;
  content: string;
}

export interface ChatRequestPayload {
  messages: ChatRequestMessage[];
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  timestamp: string;
  status?: 'sending' | 'streaming' | 'sent' | 'error';
  errorMessage?: string;
  errorDetails?: string;
  sources?: MessageSource[];
  answerType?: RagAnswerType;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface ChatJsonResponse {
  content?: string;
  reply?: string;
  response?: string;
  text?: string;
  message?: string | { role?: string; content?: string };
  choices?: Array<{
    message?: { content?: string };
    delta?: { content?: string };
    text?: string;
  }>;
  error?: string;
}

export type ApiErrorCode =
  | 'NETWORK_ERROR'
  | 'UNAVAILABLE'
  | 'HTTP_ERROR'
  | 'INVALID_RESPONSE'
  | 'ABORTED';

export class ApiClientError extends Error {
  readonly code: ApiErrorCode;
  readonly status?: number;

  constructor(message: string, code: ApiErrorCode, status?: number) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
  }
}
