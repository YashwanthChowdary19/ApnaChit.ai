/**
 * Locale-aware Indian currency, number, and date formatting helpers.
 * Uses Intl with Indian grouping (₹5,00,000) and Latin digits by default (-u-nu-latn),
 * with optional native numerals per user preference and safe fallback to en-IN.
 */

import { useSyncExternalStore } from 'react';
import { getLanguageConfig, normalizeLanguageCode, type LanguageCode } from './languages';

export const NATIVE_NUMERALS_STORAGE_KEY = 'apnachit_use_native_numerals';

let activeLanguageCode: LanguageCode = 'en';
let useNativeNumeralsEnabled = false;

const listeners = new Set<() => void>();

function readStoredNativeNumerals(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(NATIVE_NUMERALS_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

useNativeNumeralsEnabled = readStoredNativeNumerals();

export function getActiveFormatLanguage(): LanguageCode {
  return activeLanguageCode;
}

export function getUseNativeNumerals(): boolean {
  return useNativeNumeralsEnabled;
}

export function setActiveFormatLanguage(code: string | null | undefined): void {
  const next = normalizeLanguageCode(code);
  if (next === activeLanguageCode) return;
  activeLanguageCode = next;
  listeners.forEach((fn) => fn());
}

export function setUseNativeNumerals(enabled: boolean): void {
  const next = Boolean(enabled);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(NATIVE_NUMERALS_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  if (next === useNativeNumeralsEnabled) return;
  useNativeNumeralsEnabled = next;
  listeners.forEach((fn) => fn());
}

export function subscribeFormatSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getFormatSnapshot(): string {
  return `${activeLanguageCode}:${useNativeNumeralsEnabled ? '1' : '0'}`;
}

/**
 * React hook that subscribes a component to language and native-numeral preference changes
 * so formatted currency, numbers, and dates update live without reloading.
 */
export function useFormatSettings(): {
  language: LanguageCode;
  useNativeNumerals: boolean;
} {
  useSyncExternalStore(subscribeFormatSettings, getFormatSnapshot, getFormatSnapshot);
  return {
    language: activeLanguageCode,
    useNativeNumerals: useNativeNumeralsEnabled,
  };
}

/**
 * Resolves a valid Intl locale tag for number/currency formatting.
 * Adds `-u-nu-latn` by default so digits stay Latin unless `useNativeNumerals` is enabled.
 * Falls back to `en-IN` if Intl does not support the locale or fails Indian grouping.
 */
function resolveNumberLocale(
  languageOverride?: string,
  nativeNumeralsOverride?: boolean
): string {
  const lang = getLanguageConfig(languageOverride ?? activeLanguageCode);
  const useNative = nativeNumeralsOverride ?? useNativeNumeralsEnabled;
  const candidateBase = lang.intlLocale;

  let supportedBase = 'en-IN';
  try {
    const supported = Intl.NumberFormat.supportedLocalesOf([candidateBase]);
    if (supported.length > 0) {
      supportedBase = supported[0];
    }
  } catch {
    supportedBase = 'en-IN';
  }

  const localeTag = useNative ? supportedBase : `${supportedBase}-u-nu-latn`;

  // Verify Indian grouping (5,00,000 has two grouping separators for 500000)
  try {
    const probe = new Intl.NumberFormat(localeTag, {
      maximumFractionDigits: 0,
    }).format(500000);
    // In Latin digits, Indian grouping produces 2 commas ("5,00,000"); Western produces 1 ("500,000").
    // If supportedBase doesn't group in lakhs, fall back to en-IN (keeping native numerals only if supported).
    if (!useNative && probe !== '5,00,000') {
      return 'en-IN-u-nu-latn';
    }
    return localeTag;
  } catch {
    return useNative ? 'en-IN' : 'en-IN-u-nu-latn';
  }
}

function resolveDateLocale(
  languageOverride?: string,
  nativeNumeralsOverride?: boolean
): string {
  const lang = getLanguageConfig(languageOverride ?? activeLanguageCode);
  const useNative = nativeNumeralsOverride ?? useNativeNumeralsEnabled;
  const candidateBase = lang.intlLocale;

  let supportedBase = 'en-IN';
  try {
    const supported = Intl.DateTimeFormat.supportedLocalesOf([candidateBase]);
    if (supported.length > 0) {
      supportedBase = supported[0];
    }
  } catch {
    supportedBase = 'en-IN';
  }

  return useNative ? supportedBase : `${supportedBase}-u-nu-latn`;
}

export interface FormatNumberOptions {
  locale?: string;
  useNativeNumerals?: boolean;
  maximumFractionDigits?: number;
  minimumFractionDigits?: number;
}

export function formatNumber(
  value: number,
  options: FormatNumberOptions = {}
): string {
  const safeValue = Number.isFinite(value) ? value : 0;
  const locale = resolveNumberLocale(options.locale, options.useNativeNumerals);
  const maxFrac = options.maximumFractionDigits ?? 0;
  const minFrac = options.minimumFractionDigits ?? 0;

  try {
    return new Intl.NumberFormat(locale, {
      maximumFractionDigits: maxFrac,
      minimumFractionDigits: minFrac,
    }).format(maxFrac === 0 ? Math.round(safeValue) : safeValue);
  } catch {
    return new Intl.NumberFormat('en-IN-u-nu-latn', {
      maximumFractionDigits: maxFrac,
      minimumFractionDigits: minFrac,
    }).format(maxFrac === 0 ? Math.round(safeValue) : safeValue);
  }
}

export function formatCurrency(
  value: number,
  options: FormatNumberOptions = {}
): string {
  const safeValue = Number.isFinite(value) ? value : 0;
  const isNegative = safeValue < 0;
  const formattedAbs = formatNumber(Math.abs(safeValue), options);
  return `${isNegative ? '-' : ''}₹${formattedAbs}`;
}

export function formatIndianNumber(value: number): string {
  return formatNumber(value, { maximumFractionDigits: 0 });
}

export function formatIndianCurrency(value: number): string {
  return formatCurrency(value, { maximumFractionDigits: 0 });
}

export function formatDate(
  value: string | Date | null | undefined,
  options: { locale?: string; useNativeNumerals?: boolean } = {}
): string {
  if (!value) return '—';
  let date: Date;
  if (value instanceof Date) {
    date = value;
  } else {
    const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value;
    date = new Date(normalized);
  }
  if (Number.isNaN(date.getTime())) {
    return typeof value === 'string' ? value : '—';
  }

  const locale = resolveDateLocale(options.locale, options.useNativeNumerals);
  try {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-IN-u-nu-latn', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(date);
  }
}

export function formatDateTime(
  value: string | Date | null | undefined,
  options: { locale?: string; useNativeNumerals?: boolean } = {}
): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return typeof value === 'string' ? value : '—';
  }

  const locale = resolveDateLocale(options.locale, options.useNativeNumerals);
  try {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-IN-u-nu-latn', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  }
}

export function formatChatTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const locale = resolveDateLocale();
  try {
    return new Intl.DateTimeFormat(locale, {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-IN-u-nu-latn', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  }
}

export function formatSessionDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const locale = resolveDateLocale();
  try {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-IN-u-nu-latn', {
      day: 'numeric',
      month: 'short',
    }).format(date);
  }
}
