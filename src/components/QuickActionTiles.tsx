import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Compass,
  CreditCard,
  Grid2x2,
  MessageSquareText,
  ShieldCheck,
  User,
  Users,
  Wallet,
} from 'lucide-react';

export interface QuickActionTilesProps {
  className?: string;
}

/**
 * Four reference-style quick-action icon tiles:
 * Chat with Assistant, My Groups, Pay Installments, and More.
 */
export function QuickActionTiles({ className = '' }: QuickActionTilesProps) {
  const { t } = useTranslation(['common', 'dashboard']);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(event.target as Node)) {
        setMoreOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [moreOpen]);

  const tileClasses =
    'group flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-border bg-surface p-4 text-center shadow-card transition-[border-color,box-shadow,transform,background-color] duration-150 hover:border-primary/40 hover:shadow-card-hover hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer';

  const circleClasses =
    'flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft border border-primary-soft-border text-primary transition-transform duration-150 group-hover:scale-105';

  return (
    <section
      aria-label={t('common:quickActions.sectionAria')}
      className={`grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 ${className}`}
    >
      <Link to="/assistant" className={tileClasses}>
        <span className={circleClasses} aria-hidden="true">
          <MessageSquareText className="h-5 w-5" />
        </span>
        <span className="text-xs sm:text-sm font-medium text-text leading-snug">
          {t('common:quickActions.chatAssistant')}
        </span>
      </Link>

      <Link to="/member/groups" className={tileClasses}>
        <span className={circleClasses} aria-hidden="true">
          <Users className="h-5 w-5" />
        </span>
        <span className="text-xs sm:text-sm font-medium text-text leading-snug">
          {t('common:quickActions.myGroups')}
        </span>
      </Link>

      <Link to="/member/payments" className={tileClasses}>
        <span className={circleClasses} aria-hidden="true">
          <CreditCard className="h-5 w-5" />
        </span>
        <span className="text-xs sm:text-sm font-medium text-text leading-snug">
          {t('common:quickActions.payInstallments')}
        </span>
      </Link>

      <div ref={moreRef} className="relative">
        <button
          type="button"
          onClick={() => setMoreOpen((prev) => !prev)}
          aria-expanded={moreOpen}
          aria-haspopup="menu"
          className={`w-full h-full ${tileClasses}`}
        >
          <span className={circleClasses} aria-hidden="true">
            <Grid2x2 className="h-5 w-5" />
          </span>
          <span className="text-xs sm:text-sm font-medium text-text leading-snug">
            {t('common:quickActions.more')}
          </span>
        </button>

        {moreOpen && (
          <div
            role="menu"
            className="absolute end-0 top-full mt-2 z-40 w-56 rounded-2xl border border-border bg-surface-raised p-1.5 shadow-card-hover"
          >
            <Link
              to="/member/browse"
              role="menuitem"
              onClick={() => setMoreOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-text hover:bg-surface-muted transition-colors"
            >
              <Compass className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              <span>{t('dashboard:nav.browseGroups')}</span>
            </Link>
            <Link
              to="/member/payouts"
              role="menuitem"
              onClick={() => setMoreOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-text hover:bg-surface-muted transition-colors"
            >
              <Wallet className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              <span>{t('dashboard:nav.payouts')}</span>
            </Link>
            <Link
              to="/kyc"
              role="menuitem"
              onClick={() => setMoreOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-text hover:bg-surface-muted transition-colors"
            >
              <ShieldCheck className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              <span>{t('dashboard:nav.kycVerification')}</span>
            </Link>
            <Link
              to="/member/profile"
              role="menuitem"
              onClick={() => setMoreOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-text hover:bg-surface-muted transition-colors"
            >
              <User className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              <span>{t('dashboard:nav.profile')}</span>
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
