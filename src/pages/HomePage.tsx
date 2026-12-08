import { Link, useNavigate } from 'react-router-dom';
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
import { HeroIllustration } from '../components/HeroIllustration';
import { RevealOnScroll } from '../components/RevealOnScroll';
import { SectionHeading } from '../components/SectionHeading';
import { StatCard } from '../components/StatCard';
import { useAuth } from '../hooks/useAuth';
import { useStats } from '../hooks/useStats';
import { getDashboardPathForRole } from '../lib/firebase';

const KEY_FEATURES = [
  {
    title: 'Group management',
    description:
      'Organize member rosters, chit pool values, tenure lengths, and monthly contribution rules in one clear workspace.',
    icon: Users,
    tone: 'navy' as const,
  },
  {
    title: 'Auction and bid calculator',
    description:
      'Estimate reverse-auction discounts, foreman commission, and net prize money before placing or recording a bid.',
    icon: Gavel,
    tone: 'emerald' as const,
  },
  {
    title: 'Payout schedule tracking',
    description:
      'Follow draw dates, prized subscribers, and remaining installment cycles across the entire term of your chit group.',
    icon: CalendarClock,
    tone: 'navy' as const,
  },
  {
    title: 'Loan and dividend calculations',
    description:
      'Break down monthly surplus dividends per subscriber and compare effective borrowing cost with savings return.',
    icon: Calculator,
    tone: 'emerald' as const,
  },
  {
    title: 'AI assistant',
    description:
      'Ask plain-language questions about chit fund rules, auction bidding, dividend math, and risks whenever you need clarity.',
    icon: MessageSquareText,
    tone: 'navy' as const,
  },
  {
    title: 'Secure and transparent records',
    description:
      'Maintain a consistent ledger of contributions, winning bids, and disbursements so every participant follows the same numbers.',
    icon: ShieldCheck,
    tone: 'emerald' as const,
  },
];

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    title: 'Learn the mechanics',
    description:
      'Start a conversation with the Chit Fund Assistant to understand auctions, foreman commissions, dividend splits, and key risks before committing.',
  },
  {
    step: '02',
    title: 'Structure your group',
    description:
      'Document the chit value, number of members, tenure, and monthly contribution schedule so every rule is clear from the first cycle.',
  },
  {
    step: '03',
    title: 'Track every cycle transparently',
    description:
      'Log winning auction bids, calculate monthly member dividends, and keep payout schedules organized through final settlement.',
  },
];

/**
 * ApnaChit Homepage: Hero, live GET /api/stats strip, 6 key features,
 * 3-step How It Works sequence, and final CTA banner.
 */
export function HomePage() {
  const { stats, isLoading, error, retry } = useStats();
  const { user, role, authError, clearAuthError } = useAuth();
  const navigate = useNavigate();

  return (
    <div>
      {/* 1. Hero Section */}
      <section
        aria-labelledby="hero-heading"
        className="bg-surface-canvas pt-10 pb-14 sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Hero text */}
            <div className="lg:col-span-6">
              <p className="text-sm font-semibold text-accent-700 mb-3 tracking-tight">
                Clarity for rotating savings groups
              </p>
              <h1
                id="hero-heading"
                className="font-display text-[clamp(2.25rem,4vw,3.35rem)] font-bold tracking-tight text-slate-950 leading-[1.1]"
              >
                ApnaChit: Your Chit Fund Assistant
              </h1>
              <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                Learn how Indian chit funds work, break down auction bids and
                monthly dividends, and keep rotating savings group records clear
                for every member.
              </p>

              <div className="mt-8 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3.5">
                <Link
                  to="/assistant"
                  className={getButtonClassName({
                    variant: 'primary',
                    size: 'lg',
                  })}
                >
                  <span>Chat with Assistant</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
                {user ? (
                  <Link
                    to={getDashboardPathForRole(role)}
                    className={getButtonClassName({
                      variant: 'secondary',
                      size: 'lg',
                    })}
                  >
                    <span>Open dashboard</span>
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
                    title="Sign-in failed"
                    message={authError}
                    onRetry={clearAuthError}
                    retryLabel="Dismiss"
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

      {/* 2. Quick Stats Strip (GET /api/stats) */}
      <section
        aria-labelledby="stats-heading"
        className="border-y border-slate-200 bg-surface-subtle"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
          <h2 id="stats-heading" className="sr-only">
            Platform statistics
          </h2>

          <div className="rounded-xl border border-slate-200 bg-white shadow-card overflow-hidden">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
              <StatCard
                label="Active Groups"
                value={stats?.activeGroups ?? null}
                isLoading={isLoading}
              />
              <StatCard
                label="Total Saved (₹)"
                value={stats?.totalSaved ?? null}
                isCurrency
                isLoading={isLoading}
              />
              <StatCard
                label="Members"
                value={stats?.members ?? null}
                isLoading={isLoading}
              />
              <StatCard
                label="Payouts Completed"
                value={stats?.payoutsCompleted ?? null}
                isLoading={isLoading}
              />
            </div>
          </div>

          {!isLoading && error && (
            <div
              role="status"
              className="mt-3.5 flex flex-wrap items-center justify-between gap-3 px-1 text-xs sm:text-sm text-slate-600"
            >
              <span>
                Live platform figures are currently unavailable ({error})
              </span>
              <button
                type="button"
                onClick={retry}
                className="inline-flex items-center gap-1.5 font-medium text-brand-700 hover:text-brand-800 underline underline-offset-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 rounded-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 3. Key Features (6 cards) */}
      <section
        aria-labelledby="features-heading"
        className="bg-surface-canvas py-section-sm sm:py-section-md lg:py-section-lg"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            id="features-heading"
            eyebrow="Key features"
            title="Practical tools built around chit fund mechanics"
            subtitle="Designed to remove guesswork from auctions, dividends, schedules, and group record-keeping."
          />

          <div className="mt-10 sm:mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {KEY_FEATURES.map((feature, index) => {
              const Icon = feature.icon;
              return (
                <RevealOnScroll key={feature.title} delayMs={(index % 3) * 70}>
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
        className="border-y border-slate-200 bg-surface-subtle py-section-sm sm:py-section-md lg:py-section-lg"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            id="how-it-works-heading"
            eyebrow="How it works"
            title="A clear workflow from first question to final payout"
            subtitle="Whether you are evaluating a chit fund for the first time or coordinating an established group, ApnaChit keeps every step transparent."
          />

          <ol className="mt-10 sm:mt-12 grid grid-cols-1 gap-8 md:grid-cols-3">
            {HOW_IT_WORKS_STEPS.map((item, index) => (
              <li key={item.step}>
                <RevealOnScroll delayMs={index * 80} className="h-full">
                  <div className="h-full border-t border-slate-300 pt-6">
                    <span className="font-mono tabular-nums text-sm font-semibold text-accent-700">
                      {item.step}
                    </span>
                    <h3 className="mt-3 font-display text-xl font-semibold tracking-tight text-slate-900">
                      {item.title}
                    </h3>
                    <p className="mt-2.5 text-sm sm:text-[15px] text-slate-600 leading-relaxed">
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
        className="bg-surface-canvas py-section-sm sm:py-section-md lg:py-section-lg"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <RevealOnScroll>
            <div className="relative overflow-hidden rounded-xl bg-brand-800 px-6 py-12 sm:px-12 sm:py-14 text-white">
              {/* Subtle architectural ring motif in corner */}
              <svg
                className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 text-white/10"
                viewBox="0 0 200 200"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="100" cy="100" r="88" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="100" cy="100" r="60" stroke="currentColor" strokeWidth="1.5" strokeDasharray="6 6" />
                <circle cx="100" cy="100" r="32" stroke="#34D399" strokeOpacity="0.4" strokeWidth="2" />
              </svg>

              <div className="relative flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
                <div className="max-w-2xl">
                  <h2
                    id="cta-heading"
                    className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white"
                  >
                    Have a question about chit fund auctions or dividends?
                  </h2>
                  <p className="mt-3 text-base text-brand-100 leading-relaxed tracking-[0.005em]">
                    Open the ApnaChit Assistant to walk through calculations,
                    review common risks, or map out a rotating savings group
                    schedule.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                  <Link
                    to="/assistant"
                    className={[
                      'inline-flex items-center justify-center gap-2 rounded-xl font-medium whitespace-nowrap shrink-0',
                      'min-h-12 px-6 py-3 text-base bg-accent-600 text-white hover:bg-accent-500 active:scale-[0.98]',
                      'transition-[background-color,transform] duration-150',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-brand-800',
                    ].join(' ')}
                  >
                    <span>Chat with Assistant</span>
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                  {!user && (
                    <GoogleSignInButton
                      size="lg"
                      onSuccess={({ role: nextRole }) =>
                        navigate(getDashboardPathForRole(nextRole))
                      }
                      className="border-white/20 focus-visible:ring-white focus-visible:ring-offset-brand-800"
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
