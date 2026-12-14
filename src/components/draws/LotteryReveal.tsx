import { useEffect, useState } from 'react';
import { Award, ShieldCheck, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatAnonymousMemberLabel } from '../../../shared/chitMath';
import type { Draw } from '../../types/draws';

export interface LotteryRevealProps {
  draw: Draw;
  onVerifyClick?: () => void;
}

/**
 * Suspenseful lottery reveal display with automatic static fallback
 * when the user prefers reduced motion (`prefers-reduced-motion: reduce`).
 */
export function LotteryReveal({ draw, onVerifyClick }: LotteryRevealProps) {
  const { t } = useTranslation('dashboard');
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [phase, setPhase] = useState<'rolling' | 'revealed'>('revealed');
  const [rollingIndex, setRollingIndex] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const handler = (event: MediaQueryListEvent) => setPrefersReducedMotion(event.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  useEffect(() => {
    if (!draw.winnerId) return;
    if (prefersReducedMotion || draw.eligibleMemberIds.length <= 1) {
      setPhase('revealed');
      return;
    }

    // Play a short 1.8s suspense cycle when a fresh draw reveal mounts
    setPhase('rolling');
    let ticks = 0;
    const interval = window.setInterval(() => {
      ticks += 1;
      setRollingIndex((prev) => (prev + 1) % Math.max(1, draw.eligibleMemberIds.length));
      if (ticks >= 12) {
        window.clearInterval(interval);
        setPhase('revealed');
      }
    }, 150);

    return () => window.clearInterval(interval);
  }, [draw.winnerId, draw.month, prefersReducedMotion, draw.eligibleMemberIds.length]);

  if (!draw.winnerId) return null;

  const isRevealed = phase === 'revealed';

  return (
    <div
      className="rounded-2xl border border-primary/25 bg-primary-soft/40 p-5 text-center space-y-3"
      role="region"
      aria-live="polite"
      aria-label={t('draws.lottery.revealAriaLabel')}
    >
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-contrast shadow-sm">
        {isRevealed ? (
          <Award className="h-6 w-6" aria-hidden="true" />
        ) : (
          <Sparkles className="h-6 w-6 motion-safe:animate-spin" aria-hidden="true" />
        )}
      </div>

      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-primary-text">
          {isRevealed
            ? t('draws.lottery.winnerSelected')
            : t('draws.lottery.drawingInProgress')}
        </p>
        <p className="text-xl font-bold text-text">
          {isRevealed
            ? draw.winnerName || '—'
            : formatAnonymousMemberLabel(rollingIndex + 1)}
        </p>
        <p className="text-xs text-text-muted">
          {t('draws.lottery.candidateSummary', {
            count: draw.eligibleMemberIds.length,
            method: draw.methodUsed ? t(`draws.method.${draw.methodUsed}`) : '—',
          })}
        </p>
      </div>

      {isRevealed && draw.commitHash && onVerifyClick && (
        <div className="pt-1">
          <button
            type="button"
            onClick={onVerifyClick}
            className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-surface px-3 py-1.5 text-xs font-semibold text-primary-text transition hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>{t('draws.verify.button')}</span>
          </button>
        </div>
      )}
    </div>
  );
}
