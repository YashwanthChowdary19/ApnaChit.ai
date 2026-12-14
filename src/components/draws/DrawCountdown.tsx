import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export interface DrawCountdownProps {
  /** ISO timestamp target (server deadline). */
  targetIso: string | null | undefined;
  /** Offset in ms: serverTimeMs - Date.now(). */
  serverOffsetMs?: number;
  label?: string;
  compact?: boolean;
  onElapsed?: () => void;
}

function formatRemaining(ms: number): string {
  if (ms <= 0) return '00:00:00';
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const hh = String(hours).padStart(2, '0');
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (days > 0) {
    return `${days}d ${hh}:${mm}:${ss}`;
  }
  return `${hh}:${mm}:${ss}`;
}

/**
 * Server-time-offset display countdown. Never enforces deadlines locally;
 * strictly reflects remaining time toward server-set timestamps.
 */
export function DrawCountdown({
  targetIso,
  serverOffsetMs = 0,
  label,
  compact = false,
  onElapsed,
}: DrawCountdownProps) {
  const { t } = useTranslation('dashboard');
  const [remainingMs, setRemainingMs] = useState<number>(() => {
    if (!targetIso) return 0;
    const targetMs = new Date(targetIso).getTime();
    if (Number.isNaN(targetMs)) return 0;
    return Math.max(0, targetMs - (Date.now() + serverOffsetMs));
  });

  useEffect(() => {
    if (!targetIso) {
      setRemainingMs(0);
      return;
    }
    const targetMs = new Date(targetIso).getTime();
    if (Number.isNaN(targetMs)) {
      setRemainingMs(0);
      return;
    }

    let firedElapsed = false;
    const tick = () => {
      const next = Math.max(0, targetMs - (Date.now() + serverOffsetMs));
      setRemainingMs(next);
      if (next === 0 && !firedElapsed) {
        firedElapsed = true;
        onElapsed?.();
      }
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [targetIso, serverOffsetMs, onElapsed]);

  if (!targetIso) {
    return <span className="text-xs text-text-muted">—</span>;
  }

  const isUrgent = remainingMs > 0 && remainingMs <= 5 * 60_000;

  if (compact) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-mono text-xs font-semibold tabular-nums ${
          isUrgent ? 'text-danger-text' : 'text-text'
        }`}
      >
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <time dateTime={targetIso}>
          {remainingMs > 0 ? formatRemaining(remainingMs) : t('draws.countdown.elapsed')}
        </time>
      </span>
    );
  }

  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
        isUrgent
          ? 'border-danger-border bg-danger-soft text-danger-text'
          : 'border-border bg-surface-muted text-text'
      }`}
    >
      <div className="flex items-center gap-2 text-xs font-medium">
        <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{label ?? t('draws.countdown.timeRemaining')}</span>
      </div>
      <time
        dateTime={targetIso}
        className="font-mono text-base font-bold tracking-tight tabular-nums"
      >
        {remainingMs > 0 ? formatRemaining(remainingMs) : t('draws.countdown.elapsed')}
      </time>
    </div>
  );
}
