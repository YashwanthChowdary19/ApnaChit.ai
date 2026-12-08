import {
  ApiClientError,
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

