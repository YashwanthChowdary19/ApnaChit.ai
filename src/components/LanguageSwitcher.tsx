import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, Globe, Info, Search } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { updateOwnLanguagePreference } from '../lib/firebase';
import { changeAppLanguage } from '../lib/i18n';
import {
  SUPPORTED_LANGUAGES,
  getLanguageConfig,
  type LanguageCode,
} from '../lib/languages';

export interface LanguageSwitcherProps {
  /** Layout preset for navbar, compact dashboard header, mobile drawer, or footer. */
  variant?: 'navbar' | 'compact' | 'mobile' | 'footer';
  /** Whether to show the subtle machine-translation notice beneath the button when active. */
  showInlineNotice?: boolean;
  /** Additional classes for outer container. */
  className?: string;
}

/**
 * Accessible searchable language switcher supporting English + all 22 Eighth Schedule
 * Indian languages with full keyboard navigation, native script labels, lang attributes,
 * Firestore persistence for signed-in users, and machine-translation notice.
 */
export function LanguageSwitcher({
  variant = 'navbar',
  showInlineNotice,
  className = '',
}: LanguageSwitcherProps) {
  const { t, i18n } = useTranslation('common');
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [switching, setSwitching] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Array<HTMLLIElement | null>>([]);
  const listboxId = useId();

  const currentLang = getLanguageConfig(i18n.language);
  const isMachineTranslated = currentLang.reviewStatus === 'machine';
  const shouldShowInlineNotice =
    showInlineNotice ?? (variant === 'mobile' || variant === 'footer');

  const filteredLanguages = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (lang) =>
        lang.nativeName.toLowerCase().includes(q) ||
        lang.englishName.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q)
    );
  }, [search]);

  // Reset active index to currently selected language when menu opens or search changes
  useEffect(() => {
    if (!open) return;
    const selectedIdx = filteredLanguages.findIndex(
      (lang) => lang.code === currentLang.code
    );
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
  }, [open, filteredLanguages, currentLang.code]);

  // Focus search input when opening
  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  // Scroll active option into view during keyboard navigation
  useEffect(() => {
    if (!open) return;
    optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
        setSearch('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const closeMenu = (restoreFocus = false) => {
    setOpen(false);
    setSearch('');
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  };

  const handleSelectLanguage = async (code: LanguageCode) => {
    setSwitching(true);
    try {
      await changeAppLanguage(code);
      closeMenu(true);
      if (user?.uid) {
        try {
          await updateOwnLanguagePreference(user.uid, code);
        } catch (err) {
          console.error('[ApnaChit] Failed to sync preferredLanguage:', err);
        }
      }
    } finally {
      setSwitching(false);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (!open) {
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }

    const total = filteredLanguages.length;

    if (event.key === 'Escape') {
      event.preventDefault();
      closeMenu(true);
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (total > 0) {
        setActiveIndex((prev) => (prev + 1) % total);
      }
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (total > 0) {
        setActiveIndex((prev) => (prev - 1 + total) % total);
      }
      return;
    }

    if (event.key === 'Home') {
      event.preventDefault();
      if (total > 0) setActiveIndex(0);
      return;
    }

    if (event.key === 'End') {
      event.preventDefault();
      if (total > 0) setActiveIndex(total - 1);
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const target = filteredLanguages[activeIndex];
      if (target) {
        void handleSelectLanguage(target.code);
      }
      return;
    }

    // Type-to-search if focus is not currently on the search input
    if (
      document.activeElement !== searchInputRef.current &&
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      searchInputRef.current?.focus();
    }
  };

  const triggerClasses =
    variant === 'mobile'
      ? 'flex w-full min-h-11 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700'
      : variant === 'footer'
        ? 'inline-flex w-full sm:w-auto min-h-10 items-center justify-between gap-2.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 hover:border-slate-400 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700'
        : variant === 'compact'
          ? 'inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-950 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700'
          : 'inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:border-slate-300 hover:text-slate-950 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700';

  const popoverPositionClasses =
    variant === 'footer'
      ? 'bottom-full mb-2 start-0 w-72 max-w-[calc(100vw-2rem)]'
      : variant === 'mobile'
        ? 'top-full mt-1.5 inset-x-0 w-full'
        : 'top-full mt-2 end-0 w-72 max-w-[calc(100vw-2rem)]';

  const activeOption = filteredLanguages[activeIndex];
  const activeOptionId = activeOption
    ? `${listboxId}-opt-${activeOption.code}`
    : undefined;

  return (
    <div
      ref={containerRef}
      className={`relative ${variant === 'mobile' ? 'w-full' : 'inline-block'} ${className}`}
      onKeyDown={handleKeyDown}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        disabled={switching}
        aria-label={t('language.changeLanguage')}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        title={t('language.currentLanguage', { name: currentLang.nativeName })}
        className={triggerClasses}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <Globe className="h-4 w-4 shrink-0 text-brand-700" aria-hidden="true" />
          <span
            lang={currentLang.code}
            dir={currentLang.dir}
            className="truncate max-w-28"
          >
            {currentLang.nativeName}
          </span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          className={`absolute z-50 rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden ${popoverPositionClasses}`}
        >
          {/* Search input */}
          <div className="border-b border-slate-100 p-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setActiveIndex(0);
                }}
                placeholder={t('language.searchPlaceholder')}
                aria-label={t('language.searchPlaceholder')}
                aria-controls={listboxId}
                aria-activedescendant={activeOptionId}
                className="w-full rounded-lg border border-slate-200 bg-surface-subtle py-1.5 ps-8 pe-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-700/20"
              />
            </div>
          </div>

          {/* Searchable listbox */}
          <ul
            id={listboxId}
            role="listbox"
            aria-label={t('language.selectLanguage')}
            className="max-h-64 overflow-y-auto p-1.5 space-y-0.5"
          >
            {filteredLanguages.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-slate-500">
                {t('language.noResults')}
              </li>
            ) : (
              filteredLanguages.map((lang, idx) => {
                const isSelected = lang.code === currentLang.code;
                const isActive = idx === activeIndex;
                return (
                  <li
                    key={lang.code}
                    id={`${listboxId}-opt-${lang.code}`}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    role="option"
                    aria-selected={isSelected}
                    lang={lang.code}
                    dir={lang.dir}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => void handleSelectLanguage(lang.code)}
                    className={[
                      'flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 cursor-pointer transition-colors',
                      isSelected
                        ? 'bg-brand-50 text-brand-900'
                        : isActive
                          ? 'bg-slate-100 text-slate-950'
                          : 'text-slate-800 hover:bg-slate-50',
                    ].join(' ')}
                  >
                    <div className="min-w-0 text-start">
                      <p className="text-sm font-medium leading-snug">
                        {lang.nativeName}
                      </p>
                      <p
                        lang="en"
                        dir="ltr"
                        className="text-[11px] text-slate-500 leading-tight"
                      >
                        {lang.englishName}
                      </p>
                    </div>
                    {isSelected && (
                      <Check
                        className="h-4 w-4 shrink-0 text-brand-700"
                        aria-hidden="true"
                      />
                    )}
                  </li>
                );
              })
            )}
          </ul>

          {/* Machine-translation notice inside switcher popover */}
          {isMachineTranslated && (
            <div className="border-t border-slate-100 bg-amber-50/80 px-3 py-2 flex items-start gap-2">
              <Info
                className="h-3.5 w-3.5 shrink-0 text-amber-700 mt-0.5"
                aria-hidden="true"
              />
              <p className="text-[11px] text-amber-900 leading-snug">
                {t('language.machineNotice')}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Subtle notice directly beneath the switcher when a machine-translated language is active */}
      {isMachineTranslated && shouldShowInlineNotice && (
        <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-slate-500 leading-snug">
          <Info className="h-3.5 w-3.5 shrink-0 text-amber-600 mt-0.5" aria-hidden="true" />
          <span>{t('language.machineNotice')}</span>
        </p>
      )}
    </div>
  );
}
