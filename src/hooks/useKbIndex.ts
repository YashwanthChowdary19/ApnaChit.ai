import { useCallback, useEffect, useRef, useState } from 'react';
import { KbUnavailableError, loadKbIndex, type LoadedKbIndex } from '../lib/kbCache';

export interface UseKbIndexResult {
  index: LoadedKbIndex | null;
  isLoading: boolean;
  error: string | null;
  isEmpty: boolean;
  reload: (forceRefresh?: boolean) => Promise<LoadedKbIndex | null>;
  ensureLoaded: () => Promise<LoadedKbIndex>;
}

/**
 * Loads and caches the active Knowledge Base index (versioned via kbMeta/state in IndexedDB).
 * Surfaces an explicit error if the KB cannot be loaded so the assistant never falls back
 * to ungrounded outside knowledge.
 */
export function useKbIndex(): UseKbIndexResult {
  const [index, setIndex] = useState<LoadedKbIndex | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef<Promise<LoadedKbIndex> | null>(null);

  const fetchIndex = useCallback(async (forceRefresh = false): Promise<LoadedKbIndex> => {
    if (!forceRefresh && inFlightRef.current) {
      return inFlightRef.current;
    }

    setIsLoading(true);
    setError(null);

    const promise = loadKbIndex({ forceRefresh })
      .then((loaded) => {
        setIndex(loaded);
        setError(null);
        return loaded;
      })
      .catch((err: unknown) => {
        const msg =
          err instanceof KbUnavailableError
            ? err.message
            : 'The knowledge base is unavailable right now. Please try again.';
        setError(msg);
        throw err instanceof KbUnavailableError ? err : new KbUnavailableError(msg);
      })
      .finally(() => {
        setIsLoading(false);
        inFlightRef.current = null;
      });

    inFlightRef.current = promise;
    return promise;
  }, []);

  useEffect(() => {
    void fetchIndex(false).catch(() => {
      // Error state is already captured cleanly
    });
  }, [fetchIndex]);

  const reload = useCallback(
    async (forceRefresh = true): Promise<LoadedKbIndex | null> => {
      try {
        return await fetchIndex(forceRefresh);
      } catch {
        return null;
      }
    },
    [fetchIndex]
  );

  const ensureLoaded = useCallback(async (): Promise<LoadedKbIndex> => {
    // Always validate kbMeta/state version (fast single doc read; chunks come from memory/IndexedDB when unchanged)
    return fetchIndex(false);
  }, [fetchIndex]);

  const isEmpty = !isLoading && !error && (index?.chunks.length ?? 0) === 0;

  return {
    index,
    isLoading,
    error,
    isEmpty,
    reload,
    ensureLoaded,
  };
}
