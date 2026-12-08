import { useCallback, useEffect, useState } from 'react';
import { fetchSiteStatsSummary } from '../lib/dashboardApi';
import type { PlatformStats } from '../types/api';

export interface UseStatsResult {
  stats: PlatformStats | null;
  isLoading: boolean;
  error: string | null;
  retry: () => void;
}

/**
 * Fetches live platform statistics from Firestore stats/summary.
 * Returns null values when stats/summary has not been published yet (never fabricates numbers).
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
    let isActive = true;
    setIsLoading(true);
    setError(null);

    fetchSiteStatsSummary()
      .then((data) => {
        if (!isActive) return;
        setStats(data);
        setIsLoading(false);
      })
      .catch((err: unknown) => {
        if (!isActive) return;
        setStats(null);
        setError(
          err instanceof Error
            ? 'Unable to load live platform statistics right now.'
            : 'Unable to load platform statistics at this time.'
        );
        setIsLoading(false);
      });

    return () => {
      isActive = false;
    };
  }, [attempt]);

  return { stats, isLoading, error, retry };
}
