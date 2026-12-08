import { useEffect, useState } from 'react';
import { resolveSiteContentImageUrl } from '../lib/siteContent';

/**
 * Resolves a Firebase Storage path (e.g. siteContent/team/...) or https:// URL
 * into a displayable image URL.
 */
export function useStorageImage(pathOrUrl: string | null | undefined): {
  url: string | null;
  isLoading: boolean;
} {
  const trimmed = pathOrUrl?.trim() ?? '';
  const isDirectHttps = trimmed.startsWith('https://');
  const [url, setUrl] = useState<string | null>(isDirectHttps ? trimmed : null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(trimmed) && !isDirectHttps);

  useEffect(() => {
    if (!trimmed) {
      setUrl(null);
      setIsLoading(false);
      return;
    }

    if (trimmed.startsWith('https://')) {
      setUrl(trimmed);
      setIsLoading(false);
      return;
    }

    let isActive = true;
    setIsLoading(true);

    resolveSiteContentImageUrl(trimmed)
      .then((resolved) => {
        if (!isActive) return;
        setUrl(resolved);
        setIsLoading(false);
      })
      .catch(() => {
        if (!isActive) return;
        setUrl(null);
        setIsLoading(false);
      });

    return () => {
      isActive = false;
    };
  }, [trimmed]);

  return { url, isLoading };
}
