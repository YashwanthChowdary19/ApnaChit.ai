import { useCallback, useEffect, useState } from 'react';
import { fetchPlatformStats } from '../lib/api';
import type { PlatformStats } from '../types/api';

export interface UseStatsResult {
  stats: PlatformStats | null;
  isLoading: boolean;
  error: string | null;
  retry: () => void;
}

/**
 * Fetches live platform statistics from GET /api/stats with abort cleanup and retry support.
 */
export function useStats(): UseStatsResult {
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<number>(0);

  const retry = useCallback(() => {
    setAttempt((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let isActive = true;

    setIsLoading(true);
    setError(null);

    fetchPlatformStats(controller.signal)
      .then((data) => {
        if (!isActive) return;
        setStats(data);
        setIsLoading(false);
      })
      .catch((err: unknown) => {
        if (!isActive) return;
        if (err instanceof Error && err.name === 'ApiClientError' && err.message === 'Request cancelled.') {
          return;
        }
        setStats(null);
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load platform statistics at this time.'
        );
        setIsLoading(false);
      });

    return () => {
      isActive = false;
      controller.abort();
    };
  }, [attempt]);

  return { stats, isLoading, error, retry };
}
