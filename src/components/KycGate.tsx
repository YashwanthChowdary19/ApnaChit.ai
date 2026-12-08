import { useEffect, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ShieldAlert } from 'lucide-react';
import { getKycGateMessage, useKycGuard } from '../hooks/useKycGuard';
import { Skeleton } from './Skeleton';
import { StatusBadge } from './StatusBadge';

export interface KycGateProps {
  /** Human-readable phrase describing the gated capability. */
  actionLabel: string;
  /** Optional custom message shown when KYC is not approved. */
  redirectMessage?: string;
  /** When true, automatically redirects unverified users to /kyc with state message. */
  autoRedirect?: boolean;
  /** Optional compact variant for inline action panels. */
  compact?: boolean;
  children: ReactNode;
}

/**
 * Wraps KYC-restricted UI sections or actions. Admins pass automatically;
 * non-admin users without approved KYC see a clear verification prompt
 * (or are redirected to /kyc when autoRedirect is enabled).
 */
export function KycGate({
  actionLabel,
  redirectMessage,
  autoRedirect = false,
  compact = false,
  children,
}: KycGateProps) {
  const { t } = useTranslation('kyc');
  const { isApproved, kycStatus, loading } = useKycGuard();
  const navigate = useNavigate();
  const location = useLocation();

  const message = redirectMessage ?? getKycGateMessage(kycStatus, actionLabel);

  useEffect(() => {
    if (!loading && !isApproved && autoRedirect) {
      navigate('/kyc', {
        replace: true,
        state: {
          redirectMessage: message,
          from: location.pathname,
        },
      });
    }
  }, [autoRedirect, isApproved, loading, location.pathname, message, navigate]);

  if (loading) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-6">
        <Skeleton variant="block" className="h-24 w-full" />
      </div>
    );
  }

  if (isApproved) {
    return <>{children}</>;
  }

  if (autoRedirect) {
    return null;
  }

  const ctaLabel =
    kycStatus === 'pending'
      ? t('banner.viewKycStatus')
      : kycStatus === 'needs_more_info'
        ? t('banner.updateKycDocs')
        : kycStatus === 'rejected'
          ? t('banner.resubmitKyc')
          : t('banner.completeVerification');

  return (
    <section
      aria-label={t('gate.heading')}
      className={[
        'rounded-2xl border border-warning-border bg-warning-soft',
        compact ? 'p-4' : 'p-6 sm:p-8',
      ].join(' ')}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface text-warning-text border border-warning-border">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold text-text">
                {t('gate.heading')}
              </h2>
              <StatusBadge status={kycStatus} />
            </div>
            <p className="mt-1.5 text-sm text-text-muted max-w-2xl leading-relaxed">
              {message}
            </p>
          </div>
        </div>

        <Link
          to="/kyc"
          state={{ redirectMessage: message, from: location.pathname }}
          className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-contrast hover:bg-primary-hover active:scale-[0.99] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          <span>{ctaLabel}</span>
          <ArrowRight className="h-4 w-4 rtl:rotate-180 shrink-0" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
