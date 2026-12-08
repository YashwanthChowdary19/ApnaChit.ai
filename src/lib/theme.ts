import type { ThemePreference, ResolvedTheme } from '../types/theme';

export type { ThemePreference, ResolvedTheme };

export const THEME_STORAGE_KEY = 'apnachit-theme';

export interface ThemeDefinition {
  id: ResolvedTheme;
  nameKey: string;
  taglineKey: string;
  mode: 'light' | 'dark';
  swatchClass: string;
}

export const THEMES: readonly ThemeDefinition[] = [
  {
    id: 'modern-blue',
    nameKey: 'theme.modernBlue.name',
    taglineKey: 'theme.modernBlue.tagline',
    mode: 'light',
    swatchClass: 'theme-swatch-modern-blue',
  },
  {
    id: 'dark-gold',
    nameKey: 'theme.darkGold.name',
    taglineKey: 'theme.darkGold.tagline',
    mode: 'dark',
    swatchClass: 'theme-swatch-dark-gold',
  },
  {
    id: 'minimal-white',
    nameKey: 'theme.minimalWhite.name',
    taglineKey: 'theme.minimalWhite.tagline',
    mode: 'light',
    swatchClass: 'theme-swatch-minimal-white',
  },
] as const;

const LEGACY_THEME_MAP: Record<string, ResolvedTheme> = {
  'trust-blue': 'modern-blue',
  midnight: 'dark-gold',
  emerald: 'minimal-white',
};

const VALID_THEME_PREFERENCES = new Set<string>([
  'modern-blue',
  'dark-gold',
  'minimal-white',
  'auto',
]);

/**
 * Migrates legacy theme values ("trust-blue", "midnight", "emerald") to the new theme IDs
 * and defaults unknown/missing values to "auto".
 */
export function normalizeThemePreference(raw: unknown): ThemePreference {
  if (typeof raw !== 'string') {
    return 'auto';
  }
  const cleaned = raw.trim().toLowerCase();
  if (cleaned in LEGACY_THEME_MAP) {
    return LEGACY_THEME_MAP[cleaned];
  }
  if (VALID_THEME_PREFERENCES.has(cleaned)) {
    return cleaned as ThemePreference;
  }
  return 'auto';
}

export function isLegacyThemeValue(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  return raw.trim().toLowerCase() in LEGACY_THEME_MAP;
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolveTheme(
  preference: ThemePreference,
  prefersDark: boolean
): ResolvedTheme {
  if (preference === 'auto') {
    return prefersDark ? 'dark-gold' : 'modern-blue';
  }
  return preference;
}

export function readStoredThemePreference(): ThemePreference {
  if (typeof window === 'undefined') {
    return 'auto';
  }
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return 'auto';
    const normalized = normalizeThemePreference(raw);
    if (isLegacyThemeValue(raw)) {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalized);
    }
    return normalized;
  } catch {
    return 'auto';
  }
}

export function writeStoredThemePreference(preference: ThemePreference): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function applyThemeToDocument(resolved: ResolvedTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isDark = resolved === 'dark-gold';

  root.setAttribute('data-theme', resolved);
  root.style.colorScheme = isDark ? 'dark' : 'light';
  root.classList.toggle('dark', isDark);

  const metaColor = window
    .getComputedStyle(root)
    .getPropertyValue('--theme-meta-color')
    .trim();

  if (metaColor) {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = metaColor;
  }
}

/**
 * Dev-only audit that inspects rendered inline styles and SVG fill/stroke attributes
 * for hard-coded color values (#hex, rgb, hsl) that bypass CSS theme tokens.
 */
export function runDevThemeTokenAudit(): void {
  if (!import.meta.env.DEV || typeof document === 'undefined') {
    return;
  }

  const rawColorPattern = /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(/;
  const findings: string[] = [];

  const elements = document.querySelectorAll<HTMLElement | SVGElement>(
    'body [style], body svg [fill], body svg [stroke], body svg [stop-color]'
  );

  elements.forEach((el) => {
    if (el.closest('[data-theme-audit-ignore="true"]')) {
      return;
    }
    const styleAttr = el.getAttribute('style');
    if (styleAttr && rawColorPattern.test(styleAttr)) {
      findings.push(
        `<${el.tagName.toLowerCase()}> inline style uses raw color: ${styleAttr.slice(0, 100)}`
      );
    }

    for (const attr of ['fill', 'stroke', 'stop-color']) {
      const value = el.getAttribute(attr);
      if (
        value &&
        value !== 'none' &&
        value !== 'currentColor' &&
        !value.startsWith('var(') &&
        !value.startsWith('url(') &&
        rawColorPattern.test(value)
      ) {
        findings.push(
          `<${el.tagName.toLowerCase()} ${attr}="${value}"> is not a theme token`
        );
      }
    }
  });

  if (findings.length > 0) {
    console.warn(
      `[ApnaChit Theme Audit] Found ${findings.length} non-token color value(s):\n` +
        findings.slice(0, 20).join('\n')
    );
  }
}
