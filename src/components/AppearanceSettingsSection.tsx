import { useTranslation } from 'react-i18next';
import {
  Check,
  CreditCard,
  MessageSquareText,
  Monitor,
  Palette,
  Users,
} from 'lucide-react';
import { useTheme } from '../hooks/useTheme';
import { THEMES, type ThemePreference } from '../lib/theme';
import { Card } from './Card';
import { StatusBadge } from './StatusBadge';

/**
 * Profile "Appearance" section with Modern Blue, Dark Gold, Minimal White, and Auto (match device),
 * paired with a live preview card rendered with active theme tokens.
 */
export function AppearanceSettingsSection() {
  const { t } = useTranslation(['common', 'dashboard']);
  const { theme, resolvedTheme, setTheme } = useTheme();

  const options: Array<{
    id: ThemePreference;
    name: string;
    tagline: string;
    swatchClass: string;
    isAuto?: boolean;
  }> = [
    ...THEMES.map((item) => ({
      id: item.id as ThemePreference,
      name: t(item.nameKey),
      tagline: t(item.taglineKey),
      swatchClass: item.swatchClass,
    })),
    {
      id: 'auto',
      name: t('common:theme.auto.name'),
      tagline: t('common:theme.auto.tagline'),
      swatchClass: 'theme-swatch-auto',
      isAuto: true,
    },
  ];

  return (
    <Card padding="lg">
      <div className="flex items-start gap-3 border-b border-border pb-4">
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary border border-primary-soft-border"
          aria-hidden="true"
        >
          <Palette className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold text-text">
            {t('common:theme.appearanceHeading')}
          </h2>
          <p className="mt-0.5 text-sm text-text-muted leading-relaxed">
            {t('common:theme.appearanceSubtitle')}
          </p>
        </div>
      </div>

      {/* Theme radio options */}
      <div
        role="radiogroup"
        aria-label={t('common:theme.changeTheme')}
        className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2"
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
                'flex items-center gap-3.5 rounded-2xl border p-3.5 text-start transition-colors cursor-pointer',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
                isSelected
                  ? 'border-primary bg-primary-soft shadow-card'
                  : 'border-border bg-surface hover:bg-surface-muted hover:border-border-strong',
              ].join(' ')}
            >
              <span
                className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${opt.swatchClass}`}
                aria-hidden="true"
              >
                {opt.isAuto && (
                  <Monitor className="h-4 w-4 text-text bg-surface/85 rounded-full p-0.5" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-text leading-tight">
                  {opt.name}
                </span>
                <span className="block text-xs text-text-muted mt-0.5 leading-snug">
                  {opt.tagline}
                </span>
              </span>
              {isSelected && (
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-contrast">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Live Preview Card */}
      <div className="mt-6">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <p className="text-xs font-semibold text-text-muted">
            {t('common:theme.livePreview')}
          </p>
          <p className="text-xs text-text-muted">
            {t('common:theme.activeLabel', {
              name:
                resolvedTheme === 'dark-gold'
                  ? t('common:theme.darkGold.name')
                  : resolvedTheme === 'minimal-white'
                    ? t('common:theme.minimalWhite.name')
                    : t('common:theme.modernBlue.name'),
            })}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-background p-4 space-y-3">
          <div className="theme-hero-card rounded-xl p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs opacity-85">{t('common:heroCard.title')}</p>
              <p className="mt-1 font-display text-lg font-bold font-mono tabular-nums">
                {t('common:notAvailable')}
              </p>
            </div>
            <span className="inline-flex items-center rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-contrast">
              {t('common:actions.open')}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {[
              { icon: MessageSquareText, label: t('common:nav.assistant') },
              { icon: Users, label: t('common:mobileNav.groups') },
              { icon: CreditCard, label: t('dashboard:nav.payments') },
            ].map(({ icon: Icon, label }) => (
              <div
                key={label}
                className="flex items-center gap-2 rounded-xl border border-border bg-surface px-2.5 py-2"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="text-xs font-medium text-text truncate">
                  {label}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <StatusBadge status="approved" />
            <StatusBadge status="pending" />
            <StatusBadge status="needs_more_info" />
            <StatusBadge status="rejected" />
          </div>
        </div>
      </div>
    </Card>
  );
}
