/**
 * Catalog of all 23 supported languages in ApnaChit:
 * English (source language) + all 22 languages of the Eighth Schedule of the Constitution of India.
 */

export type LanguageCode =
  | 'en'
  | 'as'
  | 'bn'
  | 'brx'
  | 'doi'
  | 'gu'
  | 'hi'
  | 'kn'
  | 'ks'
  | 'kok'
  | 'mai'
  | 'ml'
  | 'mni'
  | 'mr'
  | 'ne'
  | 'or'
  | 'pa'
  | 'sa'
  | 'sat'
  | 'sd'
  | 'ta'
  | 'te'
  | 'ur';

export type TextDirection = 'ltr' | 'rtl';
export type ReviewStatus = 'reviewed' | 'machine';

export type ScriptKey =
  | 'latin'
  | 'devanagari'
  | 'bengali'
  | 'gujarati'
  | 'gurmukhi'
  | 'kannada'
  | 'malayalam'
  | 'oriya'
  | 'tamil'
  | 'telugu'
  | 'ol-chiki'
  | 'meetei-mayek'
  | 'nastaliq'
  | 'arabic';

export interface LanguageConfig {
  code: LanguageCode;
  nativeName: string;
  englishName: string;
  dir: TextDirection;
  intlLocale: string;
  script: ScriptKey;
  googleFontsHref: string | null;
  fontFamily: string;
  displayFontFamily: string;
  reviewStatus: ReviewStatus;
}

const LATIN_SANS = '"DM Sans", system-ui, -apple-system, sans-serif';
const LATIN_DISPLAY = '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';

const SCRIPT_FONTS: Record<
  ScriptKey,
  { href: string | null; sans: string; display: string }
> = {
  latin: {
    href: null,
    sans: LATIN_SANS,
    display: LATIN_DISPLAY,
  },
  devanagari: {
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;500;600;700&display=swap',
    sans: `"Noto Sans Devanagari", ${LATIN_SANS}`,
    display: `"Noto Sans Devanagari", ${LATIN_DISPLAY}`,
  },
  bengali: {
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;500;600;700&display=swap',
    sans: `"Noto Sans Bengali", ${LATIN_SANS}`,
    display: `"Noto Sans Bengali", ${LATIN_DISPLAY}`,
  },
  gujarati: {
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Gujarati:wght@400;500;600;700&display=swap',
    sans: `"Noto Sans Gujarati", ${LATIN_SANS}`,
    display: `"Noto Sans Gujarati", ${LATIN_DISPLAY}`,
  },
  gurmukhi: {
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Gurmukhi:wght@400;500;600;700&display=swap',
    sans: `"Noto Sans Gurmukhi", ${LATIN_SANS}`,
    display: `"Noto Sans Gurmukhi", ${LATIN_DISPLAY}`,
  },
  kannada: {
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Kannada:wght@400;500;600;700&display=swap',
    sans: `"Noto Sans Kannada", ${LATIN_SANS}`,
    display: `"Noto Sans Kannada", ${LATIN_DISPLAY}`,
  },
  malayalam: {
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Malayalam:wght@400;500;600;700&display=swap',
    sans: `"Noto Sans Malayalam", ${LATIN_SANS}`,
    display: `"Noto Sans Malayalam", ${LATIN_DISPLAY}`,
  },
  oriya: {
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Oriya:wght@400;500;600;700&display=swap',
    sans: `"Noto Sans Oriya", ${LATIN_SANS}`,
    display: `"Noto Sans Oriya", ${LATIN_DISPLAY}`,
  },
  tamil: {
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Tamil:wght@400;500;600;700&display=swap',
    sans: `"Noto Sans Tamil", ${LATIN_SANS}`,
    display: `"Noto Sans Tamil", ${LATIN_DISPLAY}`,
  },
  telugu: {
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Telugu:wght@400;500;600;700&display=swap',
    sans: `"Noto Sans Telugu", ${LATIN_SANS}`,
    display: `"Noto Sans Telugu", ${LATIN_DISPLAY}`,
  },
  'ol-chiki': {
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Ol+Chiki:wght@400;500;600;700&display=swap',
    sans: `"Noto Sans Ol Chiki", ${LATIN_SANS}`,
    display: `"Noto Sans Ol Chiki", ${LATIN_DISPLAY}`,
  },
  'meetei-mayek': {
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Meetei+Mayek:wght@400;500;600;700&family=Noto+Sans+Bengali:wght@400;500;600;700&display=swap',
    sans: `"Noto Sans Meetei Mayek", "Noto Sans Bengali", ${LATIN_SANS}`,
    display: `"Noto Sans Meetei Mayek", "Noto Sans Bengali", ${LATIN_DISPLAY}`,
  },
  nastaliq: {
    href: 'https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;500;600;700&family=Noto+Naskh+Arabic:wght@400;500;600;700&display=swap',
    sans: `"Noto Nastaliq Urdu", "Noto Naskh Arabic", ${LATIN_SANS}`,
    display: `"Noto Nastaliq Urdu", "Noto Naskh Arabic", ${LATIN_DISPLAY}`,
  },
  arabic: {
    href: 'https://fonts.googleapis.com/css2?family=Noto+Naskh+Arabic:wght@400;500;600;700&family=Noto+Sans+Devanagari:wght@400;500;600;700&display=swap',
    sans: `"Noto Naskh Arabic", "Noto Sans Devanagari", ${LATIN_SANS}`,
    display: `"Noto Naskh Arabic", "Noto Sans Devanagari", ${LATIN_DISPLAY}`,
  },
};

function makeLang(
  code: LanguageCode,
  nativeName: string,
  englishName: string,
  script: ScriptKey,
  options: { dir?: TextDirection; intlLocale?: string; reviewStatus?: ReviewStatus } = {}
): LanguageConfig {
  const font = SCRIPT_FONTS[script];
  return {
    code,
    nativeName,
    englishName,
    dir: options.dir ?? 'ltr',
    intlLocale: options.intlLocale ?? `${code}-IN`,
    script,
    googleFontsHref: font.href,
    fontFamily: font.sans,
    displayFontFamily: font.display,
    reviewStatus: options.reviewStatus ?? 'machine',
  };
}

export const SUPPORTED_LANGUAGES: readonly LanguageConfig[] = [
  makeLang('en', 'English', 'English', 'latin', {
    dir: 'ltr',
    intlLocale: 'en-IN',
    reviewStatus: 'reviewed',
  }),
  makeLang('hi', 'हिन्दी', 'Hindi', 'devanagari'),
  makeLang('te', 'తెలుగు', 'Telugu', 'telugu'),
  makeLang('ta', 'தமிழ்', 'Tamil', 'tamil'),
  makeLang('bn', 'বাংলা', 'Bengali', 'bengali'),
  makeLang('mr', 'मराठी', 'Marathi', 'devanagari'),
  makeLang('gu', 'ગુજરાતી', 'Gujarati', 'gujarati'),
  makeLang('kn', 'ಕನ್ನಡ', 'Kannada', 'kannada'),
  makeLang('ml', 'മലയാളം', 'Malayalam', 'malayalam'),
  makeLang('pa', 'ਪੰਜਾਬੀ', 'Punjabi', 'gurmukhi'),
  makeLang('or', 'ଓଡ଼ିଆ', 'Odia', 'oriya'),
  makeLang('as', 'অসমীয়া', 'Assamese', 'bengali'),
  makeLang('ur', 'اردو', 'Urdu', 'nastaliq', { dir: 'rtl' }),
  makeLang('ks', 'कॉशुर / کٲشُر', 'Kashmiri', 'arabic', { dir: 'rtl' }),
  makeLang('sd', 'سنڌي', 'Sindhi', 'arabic', { dir: 'rtl' }),
  makeLang('kok', 'कोंकणी', 'Konkani', 'devanagari'),
  makeLang('mai', 'मैथिली', 'Maithili', 'devanagari'),
  makeLang('ne', 'नेपाली', 'Nepali', 'devanagari'),
  makeLang('doi', 'डोगरी', 'Dogri', 'devanagari'),
  makeLang('brx', 'बड़ो', 'Bodo', 'devanagari'),
  makeLang('mni', 'মৈতৈলোন্', 'Manipuri', 'meetei-mayek'),
  makeLang('sa', 'संस्कृतम्', 'Sanskrit', 'devanagari'),
  makeLang('sat', 'ᱥᱟᱱᱛᱟᱲᱤ', 'Santali', 'ol-chiki'),
] as const;

export type SupportedLanguageCode = LanguageCode;

export const DEFAULT_LANGUAGE_CODE: LanguageCode = 'en';
export const LANGUAGE_STORAGE_KEY = 'apnachit_language';

export const SUPPORTED_LANGUAGE_CODES: readonly LanguageCode[] =
  SUPPORTED_LANGUAGES.map((l) => l.code);

export const RTL_LANGUAGE_CODES: ReadonlySet<LanguageCode> = new Set([
  'ur',
  'ks',
  'sd',
]);

const LANGUAGE_MAP: Record<LanguageCode, LanguageConfig> = Object.fromEntries(
  SUPPORTED_LANGUAGES.map((lang) => [lang.code, lang])
) as Record<LanguageCode, LanguageConfig>;

export function isSupportedLanguage(code: string | null | undefined): code is LanguageCode {
  if (!code) return false;
  return code in LANGUAGE_MAP;
}

/**
 * Matches a BCP-47 tag (e.g. "te-IN", "hi", "ur-PK") to a supported LanguageCode,
 * or returns null when unsupported.
 */
export function matchSupportedLanguage(
  raw: string | null | undefined
): LanguageCode | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase().replace(/_/g, '-');
  if (!cleaned) return null;
  if (isSupportedLanguage(cleaned)) {
    return cleaned;
  }
  const base = cleaned.split('-')[0];
  if (base === 'ory') return 'or';
  if (base === 'pan') return 'pa';
  if (base === 'san') return 'sa';
  if (base === 'snd') return 'sd';
  if (base === 'kas') return 'ks';
  if (isSupportedLanguage(base)) {
    return base;
  }
  return null;
}

/**
 * Normalizes any BCP-47 tag (e.g. "te-IN", "hi", "ur-PK", "bn-BD") to a supported LanguageCode.
 * Falls back to "en" if unsupported.
 */
export function normalizeLanguageCode(raw: string | null | undefined): LanguageCode {
  return matchSupportedLanguage(raw) ?? DEFAULT_LANGUAGE_CODE;
}

export function getLanguageConfig(code: string | null | undefined): LanguageConfig {
  return LANGUAGE_MAP[normalizeLanguageCode(code)];
}

export function isRtlLanguage(code: string | null | undefined): boolean {
  return RTL_LANGUAGE_CODES.has(normalizeLanguageCode(code));
}

const SCRIPT_FONT_LINK_ID = 'apnachit-script-font';

/**
 * Dynamically updates <html lang>, <html dir>, active script CSS font variables,
 * and loads only the Google Font needed for the active language (with font-display: swap).
 */
export function applyLanguageDocumentSettings(code: string | null | undefined): LanguageConfig {
  const lang = getLanguageConfig(code);

  if (typeof document !== 'undefined') {
    const html = document.documentElement;
    html.lang = lang.code;
    html.dir = lang.dir;
    html.dataset.script = lang.script;
    html.dataset.indic = lang.code === 'en' ? 'false' : 'true';
    html.style.setProperty('--font-sans-active', lang.fontFamily);
    html.style.setProperty('--font-display-active', lang.displayFontFamily);

    const existingLink = document.getElementById(SCRIPT_FONT_LINK_ID) as HTMLLinkElement | null;
    if (lang.googleFontsHref) {
      if (existingLink) {
        if (existingLink.href !== lang.googleFontsHref) {
          existingLink.href = lang.googleFontsHref;
        }
      } else {
        const link = document.createElement('link');
        link.id = SCRIPT_FONT_LINK_ID;
        link.rel = 'stylesheet';
        link.href = lang.googleFontsHref;
        document.head.appendChild(link);
      }
    } else if (existingLink) {
      existingLink.remove();
    }
  }

  return lang;
}
