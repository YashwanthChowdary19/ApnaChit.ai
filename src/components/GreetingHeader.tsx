import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Bell, CalendarClock, ShieldAlert } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import { formatCurrency, useFormatSettings } from '../lib/format';
import type { UpcomingDueItem } from '../hooks/useMemberDashboardData';

export interface GreetingHeaderProps {
  upcomingDues?: UpcomingDueItem[];
  className?: string;
}

/**
 * Reference-style greeting header with user avatar, "Hello, {firstName}",
 * welcome line, theme-aware wave/sheen/wash backdrop, and interactive notification bell.
 */
export function GreetingHeader({
  upcomingDues = [],
  className = '',
}: GreetingHeaderProps) {
  const { t } = useTranslation(['common', 'dashboard', 'kyc']);
  useFormatSettings();
  const { user, userProfile, role, kycStatus, isKycApproved } = useAuth();
  const { resolvedTheme } = useTheme();
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!notifOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotifOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [notifOpen]);

  const fullName =
    userProfile?.displayName?.trim() ||
    user?.displayName?.trim() ||
    user?.email?.split('@')[0] ||
    t('common:memberFallback');

  const firstName = fullName.split(/\s+/)[0] || fullName;
  const photoURL = userProfile?.photoURL || user?.photoURL || '';
  const initials = fullName
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const needsKycAction = role !== 'admin' && !isKycApproved;
  const notificationCount = upcomingDues.length + (needsKycAction ? 1 : 0);
  const isModernBlue = resolvedTheme === 'modern-blue';
  const isMinimalWhite = resolvedTheme === 'minimal-white';

  return (
    <section
      aria-label={t('common:greeting.sectionAria')}
      className={`theme-greeting-header rounded-2xl px-5 py-5 sm:px-7 sm:py-6 ${className}`}
    >
      {/* Soft wave motif for Modern Blue theme */}
      {isModernBlue && (
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 120"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-12 w-full opacity-20"
        >
          <path
            d="M0,64 C240,120 480,8 760,72 C960,116 1100,48 1200,64 L1200,120 L0,120 Z"
            fill="currentColor"
          />
          <path
            d="M0,88 C300,32 620,120 900,68 C1060,38 1140,78 1200,82 L1200,120 L0,120 Z"
            fill="currentColor"
            fillOpacity="0.55"
          />
        </svg>
      )}

      <div className="relative z-10 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
          {photoURL ? (
            <img
              src={photoURL}
              alt=""
              referrerPolicy="no-referrer"
              className={[
                'h-12 w-12 sm:h-14 sm:w-14 rounded-full object-cover shrink-0 border-2',
                isMinimalWhite ? 'border-primary/25' : 'border-current/25',
              ].join(' ')}
            />
          ) : (
            <span
              aria-hidden="true"
              className={[
                'flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-full font-display text-base sm:text-lg font-bold border',
                isMinimalWhite
                  ? 'bg-primary-soft text-primary border-primary-soft-border'
                  : 'bg-surface/15 text-current border-current/25',
              ].join(' ')}
            >
              {initials}
            </span>
          )}

          <div className="min-w-0">
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight truncate">
              {t('common:greeting.hello', { name: firstName })}
            </h2>
            <p
              className={[
                'mt-0.5 text-sm leading-snug truncate',
                isMinimalWhite ? 'text-text-muted' : 'opacity-85',
              ].join(' ')}
            >
              {t('common:greeting.welcomeLine')}
            </p>
          </div>
        </div>

        {/* Interactive notification bell */}
        <div ref={notifRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setNotifOpen((prev) => !prev)}
            aria-label={t('common:greeting.notificationsAria')}
            aria-expanded={notifOpen}
            aria-haspopup="dialog"
            className={[
              'relative inline-flex h-11 w-11 items-center justify-center rounded-full border transition-colors cursor-pointer',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2',
              isMinimalWhite
                ? 'border-border bg-surface text-text hover:bg-surface-muted focus-visible:ring-offset-surface'
                : 'border-current/20 bg-surface/10 text-current hover:bg-surface/20 focus-visible:ring-offset-transparent',
            ].join(' ')}
          >
            <Bell className="h-5 w-5" aria-hidden="true" />
            {notificationCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute top-2.5 end-2.5 h-2.5 w-2.5 rounded-full bg-danger ring-2 ring-surface"
              />
            )}
          </button>

          {notifOpen && (
            <div
              role="dialog"
              aria-label={t('common:greeting.notificationsHeading')}
              className="absolute end-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-surface-raised p-3 text-text shadow-card-hover z-40"
            >
              <div className="flex items-center justify-between border-b border-border pb-2 mb-2 px-1">
                <span className="text-sm font-semibold text-text">
                  {t('common:greeting.notificationsHeading')}
                </span>
                <span className="text-xs font-mono tabular-nums text-text-muted">
                  {notificationCount}
                </span>
              </div>

              {notificationCount === 0 ? (
                <p className="px-2 py-4 text-center text-xs text-text-muted">
                  {t('common:greeting.noNotifications')}
                </p>
              ) : (
                <ul className="space-y-1.5 max-h-64 overflow-y-auto">
                  {needsKycAction && (
                    <li>
                      <Link
                        to="/kyc"
                        onClick={() => setNotifOpen(false)}
                        className="flex items-start gap-2.5 rounded-xl p-2 hover:bg-surface-muted transition-colors"
                      >
                        <ShieldAlert
                          className="h-4 w-4 shrink-0 text-warning mt-0.5"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-text">
                            {kycStatus === 'pending'
                              ? t('kyc:banner.pendingTitle')
                              : t('kyc:banner.defaultTitle')}
                          </p>
                          <p className="text-[11px] text-text-muted line-clamp-2 mt-0.5">
                            {kycStatus === 'pending'
                              ? t('kyc:banner.pendingDesc')
                              : t('kyc:banner.defaultDesc')}
                          </p>
                        </div>
                      </Link>
                    </li>
                  )}
                  {upcomingDues.slice(0, 4).map((due) => (
                    <li key={`${due.groupId}-${due.month}`}>
                      <Link
                        to={`/member/groups/${due.groupId}`}
                        onClick={() => setNotifOpen(false)}
                        className="flex items-start justify-between gap-2 rounded-xl p-2 hover:bg-surface-muted transition-colors"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <CalendarClock
                            className="h-4 w-4 shrink-0 text-primary mt-0.5"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-text truncate">
                              {due.groupName}
                            </p>
                            <p className="text-[11px] text-text-muted font-mono tabular-nums mt-0.5">
                              {due.dueDate}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-mono tabular-nums font-semibold text-text shrink-0">
                          {formatCurrency(due.amount)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
