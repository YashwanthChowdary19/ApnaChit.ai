import i18n, { type BackendModule } from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { initReactI18next } from 'react-i18next';
import enResources from '../../locales/en.json';
import { setActiveFormatLanguage } from './format';
import {
  applyLanguageDocumentSettings,
  DEFAULT_LANGUAGE_CODE,
  LANGUAGE_STORAGE_KEY,
  matchSupportedLanguage,
  normalizeLanguageCode,
  SUPPORTED_LANGUAGE_CODES,
  type SupportedLanguageCode,
} from './languages';

export const I18N_NAMESPACES = [
  'common',
  'home',
  'assistant',
  'auth',
  'contact',
  'about',
  'kyc',
  'dashboard',
  'errors',
] as const;

export type I18nNamespace = (typeof I18N_NAMESPACES)[number];

type LocaleBundle = Record<string, Record<string, unknown>>;

/**
 * Vite glob import generates one lazy-loaded chunk per language JSON file under /locales/*.json.
 * A language bundle is fetched only when that language is selected (or needed as fallback).
 */
const localeModules = import.meta.glob<{ default: LocaleBundle }>('../../locales/*.json');
const bundleCache = new Map<string, Promise<LocaleBundle>>();

function loadLanguageBundle(code: SupportedLanguageCode): Promise<LocaleBundle> {
  if (code === 'en') {
    return Promise.resolve(enResources as unknown as LocaleBundle);
  }

  const cached = bundleCache.get(code);
  if (cached) {
    return cached;
  }

  const loaderKey = `../../locales/${code}.json`;
  const loader = localeModules[loaderKey];

  if (!loader) {
    return Promise.resolve({});
  }

  const promise = loader()
    .then((mod) => mod.default ?? (mod as unknown as LocaleBundle))
    .catch((error) => {
      console.error(`[i18n] Failed to load locale bundle for "${code}":`, error);
      bundleCache.delete(code);
      return {};
    });

  bundleCache.set(code, promise);
  return promise;
}

const lazyLocaleBackend: BackendModule = {
  type: 'backend',
  init() {
    // No runtime configuration required.
  },
  read(language, namespace, callback) {
    const code = normalizeLanguageCode(language);
    if (code === 'en') {
      const nsData = (enResources as unknown as LocaleBundle)[namespace] ?? {};
      callback(null, nsData);
      return;
    }

    void loadLanguageBundle(code)
      .then((bundle) => {
        const nsData = bundle[namespace] ?? {};
        callback(null, nsData);
      })
      .catch((error) => {
        callback(error as Error, null);
      });
  },
};

/**
 * Fallback chain:
 * - Selected language
 * - Hindi ('hi') for other Indic languages
 * - English ('en')
 */
function buildFallbackConfig(): Record<string, string[]> {
  const map: Record<string, string[]> = {
    default: ['en'],
    en: ['en'],
    hi: ['en'],
  };

  for (const code of SUPPORTED_LANGUAGE_CODES) {
    if (code !== 'en' && code !== 'hi') {
      map[code] = ['hi', 'en'];
    }
  }

  return map;
}

function syncSideEffectsForLanguage(rawLang: string): void {
  const code = normalizeLanguageCode(rawLang);
  applyLanguageDocumentSettings(code);
  setActiveFormatLanguage(code);

  if (typeof document !== 'undefined') {
    const translatedTitle = i18n.t('common:appTitle', {
      defaultValue: 'ApnaChit — Your Chit Fund Assistant',
    });
    if (translatedTitle && translatedTitle !== 'common:appTitle') {
      document.title = translatedTitle;
    }
  }
}

function resolveInitialLanguage(): SupportedLanguageCode {
  if (typeof window === 'undefined') {
    return DEFAULT_LANGUAGE_CODE;
  }

  try {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    const matchedSaved = matchSupportedLanguage(saved);
    if (matchedSaved) {
      return matchedSaved;
    }
  } catch {
    // Ignore storage read errors.
  }

  const browserCandidates: string[] = [];
  if (Array.isArray(navigator.languages)) {
    browserCandidates.push(...navigator.languages);
  }
  if (navigator.language) {
    browserCandidates.push(navigator.language);
  }

  for (const candidate of browserCandidates) {
    const matched = matchSupportedLanguage(candidate);
    if (matched) {
      return matched;
    }
  }

  return DEFAULT_LANGUAGE_CODE;
}

const initialLanguage = resolveInitialLanguage();

void i18n
  .use(lazyLocaleBackend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    lng: initialLanguage,
    supportedLngs: [...SUPPORTED_LANGUAGE_CODES],
    nonExplicitSupportedLngs: true,
    load: 'languageOnly',
    fallbackLng: buildFallbackConfig(),
    ns: [...I18N_NAMESPACES],
    defaultNS: 'common',
    partialBundledLanguages: true,
    resources: {
      en: enResources as unknown as LocaleBundle,
    },
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: LANGUAGE_STORAGE_KEY,
      caches: ['localStorage'],
      convertDetectedLanguage: (lng) =>
        normalizeLanguageCode(lng) ?? DEFAULT_LANGUAGE_CODE,
    },
    interpolation: {
      escapeValue: false,
    },
    react: {
      useSuspense: false,
    },
    returnEmptyString: false,
    returnNull: false,
  })
  .then(() => {
    syncSideEffectsForLanguage(i18n.resolvedLanguage || i18n.language || initialLanguage);
  });

// Ensure document direction/font/format syncs immediately before async load completes
applyLanguageDocumentSettings(initialLanguage);
setActiveFormatLanguage(initialLanguage);

i18n.on('languageChanged', (lng) => {
  const code = normalizeLanguageCode(lng) ?? DEFAULT_LANGUAGE_CODE;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, code);
    }
  } catch {
    // Ignore storage write errors.
  }
  syncSideEffectsForLanguage(code);
});

i18n.on('loaded', () => {
  syncSideEffectsForLanguage(i18n.resolvedLanguage || i18n.language || DEFAULT_LANGUAGE_CODE);
});

/**
 * Programmatically changes the active UI language, ensuring the locale bundle
 * is loaded before notifying listeners and updating document attributes.
 */
export async function changeAppLanguage(
  targetCode: string
): Promise<SupportedLanguageCode> {
  const normalized = normalizeLanguageCode(targetCode) ?? DEFAULT_LANGUAGE_CODE;
  await i18n.changeLanguage(normalized);
  syncSideEffectsForLanguage(normalized);
  return normalized;
}

export default i18n;
