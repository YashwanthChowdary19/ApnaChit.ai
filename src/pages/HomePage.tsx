import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Calculator,
  CalendarClock,
  Gavel,
  MessageSquareText,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { getButtonClassName } from '../components/Button';
import { ErrorState } from '../components/ErrorState';
import { FeatureCard } from '../components/FeatureCard';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { GreetingHeader } from '../components/GreetingHeader';
import { HeroIllustration } from '../components/HeroIllustration';
import { MemberHeroCard } from '../components/MemberHeroCard';
import { QuickActionTiles } from '../components/QuickActionTiles';
import { RecentActivityList } from '../components/RecentActivityList';
import { RevealOnScroll } from '../components/RevealOnScroll';
import { SectionHeading } from '../components/SectionHeading';
import { StatCard } from '../components/StatCard';
import { useAuth } from '../hooks/useAuth';
import { useMemberDashboardData } from '../hooks/useMemberDashboardData';
import { useStats } from '../hooks/useStats';
import { getDashboardPathForRole } from '../lib/firebase';
import { formatNumber, useFormatSettings } from '../lib/format';

function SignedInMemberHomeSection() {
  const { role } = useAuth();
  const { t } = useTranslation(['home', 'dashboard']);
  const {
    loading,
    error,
    refresh,
    activeGroups,
    installments,
    payouts,
    upcomingDues,
    totalContributed,
    totalPayoutsReceived,
  } = useMemberDashboardData();

  const nextDue = upcomingDues[0] ?? null;

  return (
    <section
      aria-label={t('dashboard:workspaces.memberOverview')}
      className="pt-6 pb-8 sm:pt-8 sm:pb-10"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-5">
        <GreetingHeader upcomingDues={upcomingDues} />

        {error && (
          <ErrorState compact message={error} onRetry={refresh} />
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-5">
            <MemberHeroCard
              loading={loading}
              groupsJoined={activeGroups.length}
              totalContributed={totalContributed}
              totalPayoutsReceived={totalPayoutsReceived}
              nextDue={nextDue}
              ctaTo={getDashboardPathForRole(role)}
              ctaLabel={t('home:openDashboard')}
            />
            <QuickActionTiles />
          </div>
          <div className="lg:col-span-5">
            <RecentActivityList
              loading={loading}
              installments={installments}
              payouts={payouts}
              seeAllTo="/member/payments"
              maxItems={5}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * ApnaChit Homepage: Signed-in member overview (when authenticated), Hero,
 * live stats strip, 6 key features, 3-step How It Works sequence, and final CTA banner.
 */
export function HomePage() {
  const { t } = useTranslation(['home', 'common', 'auth']);
  useFormatSettings();
  const { stats, isLoading, error, retry } = useStats();
  const { user, role, authError, clearAuthError } = useAuth();
  const navigate = useNavigate();

  const keyFeatures = [
    {
      key: 'groupManagement',
      title: t('home:features.groupManagement.title'),
      description: t('home:features.groupManagement.description'),
      icon: Users,
      tone: 'navy' as const,
    },
    {
      key: 'auctionCalculator',
      title: t('home:features.auctionCalculator.title'),
      description: t('home:features.auctionCalculator.description'),
      icon: Gavel,
      tone: 'emerald' as const,
    },
    {
      key: 'payoutSchedule',
      title: t('home:features.payoutSchedule.title'),
      description: t('home:features.payoutSchedule.description'),
      icon: CalendarClock,
      tone: 'navy' as const,
    },
    {
      key: 'dividendCalc',
      title: t('home:features.dividendCalc.title'),
      description: t('home:features.dividendCalc.description'),
      icon: Calculator,
      tone: 'emerald' as const,
    },
    {
      key: 'aiAssistant',
      title: t('home:features.aiAssistant.title'),
      description: t('home:features.aiAssistant.description'),
      icon: MessageSquareText,
      tone: 'navy' as const,
    },
    {
      key: 'transparentRecords',
      title: t('home:features.transparentRecords.title'),
      description: t('home:features.transparentRecords.description'),
      icon: ShieldCheck,
      tone: 'emerald' as const,
    },
  ];

  const howItWorksSteps = [
    {
      num: 1,
      title: t('home:howItWorks.step1.title'),
      description: t('home:howItWorks.step1.description'),
    },
    {
      num: 2,
      title: t('home:howItWorks.step2.title'),
      description: t('home:howItWorks.step2.description'),
    },
    {
      num: 3,
      title: t('home:howItWorks.step3.title'),
      description: t('home:howItWorks.step3.description'),
    },
  ];

  return (
    <div>
      {/* Signed-in Reference Member Overview (real Firestore data only) */}
      {user && <SignedInMemberHomeSection />}

      {/* 1. Hero Section */}
      <section
        aria-labelledby="hero-heading"
        className="pt-10 pb-14 sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Hero text */}
            <div className="lg:col-span-6">
              <p className="text-sm font-semibold text-primary mb-3 tracking-tight">
                {t('home:eyebrow')}
              </p>
              <h1
                id="hero-heading"
                className="font-display text-[clamp(2rem,3.8vw,3.25rem)] font-bold tracking-tight text-text leading-[1.2]"
              >
                {t('home:heroTitle')}
              </h1>
              <p className="mt-5 text-base sm:text-lg text-text-muted leading-relaxed max-w-xl">
                {t('home:heroSubtitle')}
              </p>

              <div className="mt-8 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3.5">
                <Link
                  to="/assistant"
                  className={getButtonClassName({
                    variant: 'primary',
                    size: 'lg',
                  })}
                >
                  <span>{t('home:chatWithAssistant')}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
                </Link>
                {user ? (
                  <Link
                    to={getDashboardPathForRole(role)}
                    className={getButtonClassName({
                      variant: 'secondary',
                      size: 'lg',
                    })}
                  >
                    <span>{t('home:openDashboard')}</span>
                  </Link>
                ) : (
                  <GoogleSignInButton
                    size="lg"
                    onSuccess={({ role: nextRole }) =>
                      navigate(getDashboardPathForRole(nextRole))
                    }
                  />
                )}
              </div>

              {authError && (
                <div className="mt-4 max-w-lg">
                  <ErrorState
                    compact
                    title={t('auth:signInFailed')}
                    message={authError}
                    onRetry={clearAuthError}
                    retryLabel={t('common:actions.dismiss')}
                  />
                </div>
              )}
            </div>

            {/* Abstract architectural CSS/SVG visual */}
            <div className="lg:col-span-6">
              <HeroIllustration />
            </div>
          </div>
        </div>
      </section>

      {/* 2. Quick Stats Strip */}
      <section
        aria-labelledby="stats-heading"
        className="border-y border-border bg-surface-muted/45"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
          <h2 id="stats-heading" className="sr-only">
            {t('home:statsHeading')}
          </h2>

          <div className="rounded-2xl border border-border bg-surface shadow-card overflow-hidden">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse divide-border">
              <StatCard
                label={t('home:stats.activeGroups')}
                value={stats?.activeGroups ?? null}
                isLoading={isLoading}
              />
              <StatCard
                label={t('home:stats.totalSaved')}
                value={stats?.totalSaved ?? null}
                isCurrency
                isLoading={isLoading}
              />
              <StatCard
                label={t('home:stats.members')}
                value={stats?.members ?? null}
                isLoading={isLoading}
              />
              <StatCard
                label={t('home:stats.payoutsCompleted')}
                value={stats?.payoutsCompleted ?? null}
                isLoading={isLoading}
              />
            </div>
          </div>

          {!isLoading && error && (
            <div
              role="status"
              className="mt-3.5 flex flex-wrap items-center justify-between gap-3 px-1 text-xs sm:text-sm text-text-muted"
            >
              <span>{t('home:stats.unavailable', { error })}</span>
              <button
                type="button"
                onClick={retry}
                className="inline-flex items-center gap-1.5 font-medium text-primary hover:text-primary-hover underline underline-offset-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring rounded-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('common:actions.retry')}</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 3. Key Features (6 cards) */}
      <section
        aria-labelledby="features-heading"
        className="py-section-sm sm:py-section-md lg:py-section-lg"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            id="features-heading"
            eyebrow={t('home:features.eyebrow')}
            title={t('home:features.title')}
            subtitle={t('home:features.subtitle')}
          />

          <div className="mt-10 sm:mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {keyFeatures.map((feature, index) => {
              const Icon = feature.icon;
              return (
                <RevealOnScroll key={feature.key} delayMs={(index % 3) * 70}>
                  <FeatureCard
                    icon={<Icon className="h-5 w-5" />}
                    title={feature.title}
                    description={feature.description}
                    tone={feature.tone}
                  />
                </RevealOnScroll>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. How It Works (3 steps) */}
      <section
        aria-labelledby="how-it-works-heading"
        className="border-y border-border bg-surface-muted/45 py-section-sm sm:py-section-md lg:py-section-lg"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            id="how-it-works-heading"
            eyebrow={t('home:howItWorks.eyebrow')}
            title={t('home:howItWorks.title')}
            subtitle={t('home:howItWorks.subtitle')}
          />

          <ol className="mt-10 sm:mt-12 grid grid-cols-1 gap-8 md:grid-cols-3">
            {howItWorksSteps.map((item, index) => (
              <li key={item.num}>
                <RevealOnScroll delayMs={index * 80} className="h-full">
                  <div className="h-full border-t border-border-strong pt-6">
                    <span className="font-mono tabular-nums text-sm font-semibold text-primary">
                      0{formatNumber(item.num)}
                    </span>
                    <h3 className="mt-3 font-display text-xl font-semibold tracking-tight text-text">
                      {item.title}
                    </h3>
                    <p className="mt-2.5 text-sm sm:text-[15px] text-text-muted leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </RevealOnScroll>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 5. Final Call-to-Action Banner */}
      <section
        aria-labelledby="cta-heading"
        className="py-section-sm sm:py-section-md lg:py-section-lg"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <RevealOnScroll>
            <div className="theme-hero-card relative overflow-hidden rounded-2xl px-6 py-12 sm:px-12 sm:py-14">
              {/* Subtle architectural ring motif in corner */}
              <svg
                className="pointer-events-none absolute -end-16 -top-16 h-64 w-64 opacity-15"
                viewBox="0 0 200 200"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="100" cy="100" r="88" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="100" cy="100" r="60" stroke="currentColor" strokeWidth="1.5" strokeDasharray="6 6" />
                <circle cx="100" cy="100" r="32" stroke="var(--primary)" strokeOpacity="0.6" strokeWidth="2" />
              </svg>

              <div className="relative flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
                <div className="max-w-2xl">
                  <h2
                    id="cta-heading"
                    className="font-display text-2xl sm:text-3xl font-bold tracking-tight"
                  >
                    {t('home:cta.title')}
                  </h2>
                  <p className="mt-3 text-base opacity-85 leading-relaxed tracking-[0.005em]">
                    {t('home:cta.subtitle')}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                  <Link
                    to="/assistant"
                    className={[
                      'inline-flex items-center justify-center gap-2 rounded-xl font-medium text-center leading-snug',
                      'min-h-12 px-6 py-3 text-base bg-primary text-primary-contrast hover:bg-primary-hover active:scale-[0.98]',
                      'border border-current/15 transition-[background-color,transform] duration-150',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
                    ].join(' ')}
                  >
                    <span>{t('home:chatWithAssistant')}</span>
                    <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
                  </Link>
                  {!user && (
                    <GoogleSignInButton
                      size="lg"
                      onSuccess={({ role: nextRole }) =>
                        navigate(getDashboardPathForRole(nextRole))
                      }
                    />
                  )}
                </div>
              </div>
            </div>
          </RevealOnScroll>
        </div>
      </section>
    </div>
  );
}
