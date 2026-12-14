import { CheckCircle2, ShieldCheck, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Draw, DrawAttendance } from '../../types/draws';
import { Button } from '../Button';

export interface QuorumMeterProps {
  draw: Draw;
  attendance: DrawAttendance[];
  currentUserId?: string;
  canCheckIn: boolean;
  isCheckingIn?: boolean;
  onConfirmAttendance?: () => void;
}

/**
 * Shows live witness quorum progress, checked-in witnesses, and statutory Chit Funds Act note.
 */
export function QuorumMeter({
  draw,
  attendance,
  currentUserId,
  canCheckIn,
  isCheckingIn = false,
  onConfirmAttendance,
}: QuorumMeterProps) {
  const { t } = useTranslation('dashboard');

  const witnesses = attendance.filter((a) => a.isWitness);
  const witnessCount = Math.max(draw.witnessIds.length, witnesses.length);
  const required = Math.max(1, draw.quorumRequired);
  const pct = Math.min(100, Math.round((witnessCount / required) * 100));
  const quorumMet = draw.quorumMet || witnessCount >= required;

  const alreadyCheckedIn = Boolean(
    currentUserId &&
      (draw.witnessIds.includes(currentUserId) ||
        attendance.some((a) => a.memberId === currentUserId))
  );

  return (
    <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary-text">
            <Users className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-text">
              {t('draws.quorum.title')}
            </h4>
            <p className="text-xs text-text-muted">
              {t('draws.quorum.progress', {
                present: witnessCount,
                required,
              })}
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold ${
            quorumMet
              ? 'border-success-border bg-success-soft text-success-text'
              : 'border-warning-border bg-warning-soft text-warning-text'
          }`}
        >
          {quorumMet ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('draws.quorum.met')}</span>
            </>
          ) : (
            <span>{t('draws.quorum.waiting')}</span>
          )}
        </span>
      </div>

      {/* Progress bar */}
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-surface-muted"
        role="progressbar"
        aria-valuenow={witnessCount}
        aria-valuemin={0}
        aria-valuemax={required}
        aria-label={t('draws.quorum.title')}
      >
        <div
          className={`h-full transition-all duration-300 ${
            quorumMet ? 'bg-success' : 'bg-warning'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Witness names list */}
      {witnesses.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {witnesses.map((w) => (
            <span
              key={w.id}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-muted px-2 py-0.5 text-xs text-text"
            >
              <ShieldCheck className="h-3 w-3 text-success-text" aria-hidden="true" />
              <span>{w.memberName}</span>
            </span>
          ))}
        </div>
      )}

      {/* Check-in action */}
      {canCheckIn && onConfirmAttendance && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {alreadyCheckedIn ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-success-text">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {t('draws.quorum.checkedIn')}
            </span>
          ) : (
            <Button
              variant="primary"
              size="sm"
              onClick={onConfirmAttendance}
              isLoading={isCheckingIn}
            >
              {t('draws.quorum.confirmButton')}
            </Button>
          )}
        </div>
      )}

      <p className="text-xs leading-relaxed text-text-muted">
        {t('draws.quorum.legalNote')}
      </p>
    </div>
  );
}
