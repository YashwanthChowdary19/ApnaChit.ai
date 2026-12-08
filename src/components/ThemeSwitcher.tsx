import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, Monitor, Palette } from 'lucide-react';
import { useTheme } from '../hooks/useTheme';
import { THEMES, type ThemePreference } from '../lib/theme';

export interface ThemeSwitcherProps {
  variant?: 'navbar' | 'compact' | 'mobile' | 'footer';
  className?: string;
}

interface ThemeOption {
  id: ThemePreference;
  label: string;
  tagline: string;
  swatchClass: string;
  isAuto?: boolean;
}

/**
 * Accessible theme switcher supporting Modern Blue, Dark Gold, Minimal White, and Auto.
 * Supports full keyboard navigation (ArrowUp/ArrowDown/Home/End/Enter/Space/Escape),
 * aria-label="Change theme", aria-checked on selected options, and RTL mirroring.
 */
export function ThemeSwitcher({
  variant = 'navbar',
  className = '',
}: ThemeSwitcherProps) {
  const { t } = useTranslation('common');
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const menuId = useId();

  const options: ThemeOption[] = [
    ...THEMES.map((item) => ({
      id: item.id as ThemePreference,
      label: t(item.nameKey),
      tagline: t(item.taglineKey),
      swatchClass: item.swatchClass,
    })),
    {
      id: 'auto',
      label: t('theme.auto.name'),
      tagline: t('theme.auto.tagline'),
      swatchClass: 'theme-swatch-auto',
      isAuto: true,
    },
  ];

  const activeIndex = Math.max(
    0,
    options.findIndex((opt) => opt.id === theme)
  );
  const currentOption = options[activeIndex] ?? options[0];

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const idx = Math.max(
      0,
      options.findIndex((opt) => opt.id === theme)
    );
    setFocusedIndex(idx);
    const raf = window.requestAnimationFrame(() => {
      optionRefs.current[idx]?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, theme]);

  const handleSelect = (next: ThemePreference) => {
    setTheme(next);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = (focusedIndex + 1) % options.length;
      setFocusedIndex(next);
      optionRefs.current[next]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const next = (focusedIndex - 1 + options.length) % options.length;
      setFocusedIndex(next);
      optionRefs.current[next]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      setFocusedIndex(0);
      optionRefs.current[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      const last = options.length - 1;
      setFocusedIndex(last);
      optionRefs.current[last]?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    }
  };

  // Inline radio group for mobile navigation drawer
  if (variant === 'mobile') {
    return (
      <div
        role="radiogroup"
        aria-label={t('theme.changeTheme')}
        className={`grid grid-cols-1 gap-2 ${className}`}
      >
        {options.map((opt) => {
          const isSelected = theme === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => setTheme(opt.id)}
              className={[
                'flex items-center gap-3 rounded-xl border px-3 py-2.5 text-start transition-colors cursor-pointer',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring',
                isSelected
                  ? 'border-primary bg-primary-soft text-text'
                  : 'border-border bg-surface text-text hover:bg-surface-muted',
              ].join(' ')}
            >
              <span
                className={`h-6 w-6 shrink-0 rounded-full ${opt.swatchClass}`}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-text leading-tight">
                  {opt.label}
                </span>
                <span className="block text-xs text-text-muted truncate mt-0.5">
                  {opt.tagline}
                </span>
              </span>
              {isSelected && (
                <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>
    );
  }

  const resolvedSwatchClass =
    resolvedTheme === 'dark-gold'
      ? 'theme-swatch-dark-gold'
      : resolvedTheme === 'minimal-white'
        ? 'theme-swatch-minimal-white'
        : 'theme-swatch-modern-blue';

  const dropdownPosition =
    variant === 'footer'
      ? 'bottom-full mb-2 start-0'
      : 'top-full mt-2 end-0';

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={t('theme.changeTheme')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        className={[
          'inline-flex items-center justify-between gap-2 rounded-xl border border-border bg-surface text-text',
          'hover:bg-surface-muted hover:border-border-strong transition-colors cursor-pointer',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          variant === 'compact'
            ? 'min-h-9 px-2.5 py-1.5 text-xs font-medium'
            : variant === 'footer'
              ? 'min-h-10 w-full px-3 py-2 text-sm font-medium'
              : 'min-h-10 px-2.5 py-1.5 text-sm font-medium',
        ].join(' ')}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          {variant === 'compact' ? (
            <Palette className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
          ) : (
            <span
              className={`h-4 w-4 shrink-0 rounded-full ${
                theme === 'auto' ? 'theme-swatch-auto' : resolvedSwatchClass
              }`}
              aria-hidden="true"
            />
          )}
          <span
            className={
              variant === 'compact'
                ? 'hidden xl:inline truncate max-w-28'
                : 'truncate max-w-36'
            }
          >
            {currentOption.label}
          </span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-text-muted shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={t('theme.changeTheme')}
          onKeyDown={handleMenuKeyDown}
          className={[
            'absolute z-50 w-72 rounded-2xl border border-border bg-surface-raised p-1.5 shadow-card-hover',
            dropdownPosition,
          ].join(' ')}
        >
          <div className="px-2.5 py-1.5 text-xs font-medium text-text-muted border-b border-border mb-1">
            {t('theme.appearanceHeading')}
          </div>
          {options.map((opt, idx) => {
            const isSelected = theme === opt.id;
            return (
              <button
                key={opt.id}
                ref={(el) => {
                  optionRefs.current[idx] = el;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={isSelected}
                tabIndex={focusedIndex === idx ? 0 : -1}
                onClick={() => handleSelect(opt.id)}
                className={[
                  'flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-start transition-colors cursor-pointer',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring',
                  isSelected
                    ? 'bg-primary-soft text-text'
                    : 'text-text hover:bg-surface-muted',
                ].join(' ')}
              >
                <span
                  className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${opt.swatchClass}`}
                  aria-hidden="true"
                >
                  {opt.isAuto && (
                    <Monitor className="h-3.5 w-3.5 text-text bg-surface/80 rounded-full p-0.5" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-text leading-tight">
                    {opt.label}
                  </span>
                  <span className="block text-xs text-text-muted mt-0.5 leading-snug">
                    {opt.tagline}
                  </span>
                </span>
                {isSelected && (
                  <Check
                    className="h-4 w-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
