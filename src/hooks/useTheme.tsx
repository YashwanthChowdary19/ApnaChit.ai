import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  applyThemeToDocument,
  getSystemPrefersDark,
  isLegacyThemeValue,
  normalizeThemePreference,
  readStoredThemePreference,
  resolveTheme,
  runDevThemeTokenAudit,
  writeStoredThemePreference,
  type ResolvedTheme,
  type ThemePreference,
} from '../lib/theme';
import { updateOwnThemePreference } from '../lib/firebase';
import { useAuth } from './useAuth';

export interface ThemeContextValue {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  isDark: boolean;
  setTheme: (next: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/**
 * Provides app-wide theme state ("modern-blue", "dark-gold", "minimal-white", "auto"),
 * listens to OS prefers-color-scheme changes in Auto mode, persists to localStorage,
 * and syncs users/{uid}.preferredTheme across devices for signed-in users.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const { user, userProfile } = useAuth();
  const [theme, setThemeState] = useState<ThemePreference>(() =>
    readStoredThemePreference()
  );
  const [prefersDark, setPrefersDark] = useState<boolean>(() =>
    getSystemPrefersDark()
  );

  const resolvedTheme = useMemo(
    () => resolveTheme(theme, prefersDark),
    [theme, prefersDark]
  );

  // Enable smooth transitions only after first paint so initial load never flickers
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      document.documentElement.classList.add('theme-ready');
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  // Sync DOM attributes + meta theme-color whenever resolvedTheme changes
  useEffect(() => {
    applyThemeToDocument(resolvedTheme);

    if (import.meta.env.DEV) {
      const timer = window.setTimeout(() => {
        runDevThemeTokenAudit();
      }, 400);
      return () => window.clearTimeout(timer);
    }
  }, [resolvedTheme]);

  // Listen to device color-scheme changes for "auto" mode
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event: MediaQueryListEvent) => {
      setPrefersDark(event.matches);
    };
    setPrefersDark(mediaQuery.matches);
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  // Load saved preferredTheme from Firestore on login (with legacy migration)
  const syncedUidRef = useRef<string | null>(null);
  useEffect(() => {
    const uid = user?.uid ?? null;
    if (!uid) {
      syncedUidRef.current = null;
      return;
    }
    if (!userProfile || syncedUidRef.current === uid) {
      return;
    }
    syncedUidRef.current = uid;

    const rawRemote = userProfile.preferredTheme;
    if (rawRemote) {
      const migrated = normalizeThemePreference(rawRemote);
      setThemeState(migrated);
      writeStoredThemePreference(migrated);
      if (isLegacyThemeValue(rawRemote)) {
        void updateOwnThemePreference(uid, migrated).catch((err) => {
          console.error('Failed to migrate legacy theme preference:', err);
        });
      }
    }
  }, [user?.uid, userProfile]);

  const setTheme = useCallback(
    (next: ThemePreference) => {
      const normalized = normalizeThemePreference(next);
      setThemeState(normalized);
      writeStoredThemePreference(normalized);
      applyThemeToDocument(resolveTheme(normalized, getSystemPrefersDark()));

      if (user?.uid) {
        void updateOwnThemePreference(user.uid, normalized).catch((err) => {
          console.error('Failed to persist theme preference:', err);
        });
      }
    },
    [user?.uid]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      resolvedTheme,
      isDark: resolvedTheme === 'dark-gold',
      setTheme,
    }),
    [theme, resolvedTheme, setTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider.');
  }
  return ctx;
}
