import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Calculator,
  CalendarClock,
  Compass,
  EyeOff,
  FileClock,
  Info,
  Lock,
  MessageSquareText,
  Scale,
  Target,
  UserCheck,
  Users,
} from 'lucide-react';
import { Accordion } from '../components/Accordion';
import { getButtonClassName } from '../components/Button';
import { Card } from '../components/Card';
import { ErrorState } from '../components/ErrorState';
import { RevealOnScroll } from '../components/RevealOnScroll';
import { SectionHeading } from '../components/SectionHeading';
import { Skeleton } from '../components/Skeleton';
import { StatCard } from '../components/StatCard';
import { TeamCard } from '../components/TeamCard';
import { TrustBadge } from '../components/TrustBadge';
import { ValueCard } from '../components/ValueCard';
import { useAuth } from '../hooks/useAuth';
import { useStats } from '../hooks/useStats';
import { useFormatSettings } from '../lib/format';
import { subscribeAboutContent } from '../lib/siteContent';
import {
  EMPTY_SITE_ABOUT_CONTENT,
  type SiteAboutContent,
  type ValueIconKey,
} from '../types/siteContent';

function upsertMetaTag(
  selector: string,
  attrName: 'name' | 'property',
  attrValue: string,
  content: string
): () => void {
  const existing = document.head.querySelector<HTMLMetaElement>(selector);
  if (existing) {
    const previousContent = existing.getAttribute('content') ?? '';
    existing.setAttribute('content', content);
    return () => {
      existing.setAttribute('content', previousContent);
    };
  }
  const tag = document.createElement('meta');
  tag.setAttribute(attrName, attrValue);
  tag.setAttribute('content', content);
  document.head.appendChild(tag);
  return () => {
    tag.remove();
  };
}

/**
 * Public About ApnaChit page (/about).
 * Reads live content from Firestore siteContent/about with translated fallbacks,
 * hides empty optional sections, and renders live platform counts only from stats/summary.
 */
export function AboutPage() {
  const { t } = useTranslation(['about', 'home', 'common']);
  useFormatSettings();
  const { user, role } = useAuth();
  const { stats, isLoading: statsLoading } = useStats();

  const [content, setContent] = useState<SiteAboutContent>(EMPTY_SITE_ABOUT_CONTENT);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState<number>(0);

  const handleRetry = useCallback(() => {
    setRetryToken((prev) => prev + 1);
  }, []);

  useEffect(() => {
    setIsLoading(true);
    setLoadError(null);

    const unsubscribe = subscribeAboutContent(
      (nextContent) => {
        setContent(nextContent);
        setLoadError(null);
        setIsLoading(false);
      },
      (err) => {
        setLoadError(err.message || t('about:states.loadErrorMessage'));
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [retryToken, t]);

  // Dynamic SEO metadata + Organization JSON-LD
  useEffect(() => {
    const previousTitle = document.title;
    const seoTitle = t('about:seo.title');
    const seoDescription = t('about:seo.description');

    document.title = seoTitle;

    const cleanups: Array<() => void> = [
      upsertMetaTag('meta[name="description"]', 'name', 'description', seoDescription),
      upsertMetaTag('meta[property="og:title"]', 'property', 'og:title', seoTitle),
      upsertMetaTag(
        'meta[property="og:description"]',
        'property',
        'og:description',
        seoDescription
      ),
      upsertMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', seoTitle),
      upsertMetaTag(
        'meta[name="twitter:description"]',
        'name',
        'twitter:description',
        seoDescription
      ),
    ];

    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const jsonLd: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'ApnaChit',
      url: origin || undefined,
      logo: origin ? `${origin}/favicon.svg` : undefined,
    };

    const registeredAddress = content.trust.registeredAddress.trim();
    if (registeredAddress.length > 0) {
      jsonLd.address = {
        '@type': 'PostalAddress',
        streetAddress: registeredAddress,
      };
    }

    const scriptId = 'apnachit-organization-jsonld';
    const existingScript = document.getElementById(scriptId);
    if (existingScript) {
      existingScript.remove();
    }
    const script = document.createElement('script');
    script.id = scriptId;
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(jsonLd);
    document.head.appendChild(script);

    return () => {
      document.title = previousTitle;
      cleanups.forEach((fn) => fn());
      script.remove();
    };
  }, [t, content.trust.registeredAddress]);

  const storyText = content.story.trim() || t('about:story.defaultBody');
  const isCustomStory = content.story.trim().length > 0;

  const missionText = content.mission.trim() || t('about:missionVision.defaultMission');
  const isCustomMission = content.mission.trim().length > 0;

  const visionText = content.vision.trim() || t('about:missionVision.defaultVision');
  const isCustomVision = content.vision.trim().length > 0;

  const hasCustomValues = content.values.length > 0;
  const displayValues = useMemo(() => {
    if (hasCustomValues) {
      return content.values.map((item, idx) => ({
        key: `custom-${idx}`,
        icon: item.icon,
        title: item.title,
        description: item.description,
        tone: (idx % 2 === 0 ? 'navy' : 'emerald') as 'navy' | 'emerald',
        autoDirection: true,
      }));
    }
    return [
      {
        key: 'transparency',
        icon: 'eye' as ValueIconKey,
        title: t('about:values.defaults.transparency.title'),
        description: t('about:values.defaults.transparency.description'),
        tone: 'navy' as const,
        autoDirection: false,
      },
      {
        key: 'security',
        icon: 'shield' as ValueIconKey,
        title: t('about:values.defaults.security.title'),
        description: t('about:values.defaults.security.description'),
        tone: 'emerald' as const,
        autoDirection: false,
      },
      {
        key: 'simplicity',
        icon: 'sparkles' as ValueIconKey,
        title: t('about:values.defaults.simplicity.title'),
        description: t('about:values.defaults.simplicity.description'),
        tone: 'navy' as const,
        autoDirection: false,
      },
      {
        key: 'accountability',
        icon: 'clipboard' as ValueIconKey,
        title: t('about:values.defaults.accountability.title'),
        description: t('about:values.defaults.accountability.description'),
        tone: 'emerald' as const,
        autoDirection: false,
      },
    ];
  }, [content.values, hasCustomValues, t]);

  const groupFeatureLink = !user
    ? '/signin'
    : role === 'admin'
      ? '/admin/groups'
      : role === 'organizer'
        ? '/organizer/groups'
        : '/member/browse';

  const calculatorFeatureLink =
    user && (role === 'organizer' || role === 'admin')
      ? '/organizer/auctions'
      : '/assistant';

  const paymentsFeatureLink = !user
    ? '/signin'
    : role === 'admin'
      ? '/admin/groups'
      : role === 'organizer'
        ? '/organizer/collections'
        : '/member/payments';

  const offerCards = [
    {
      key: 'groupManagement',
      title: t('about:offer.groupManagement.title'),
      description: t('about:offer.groupManagement.description'),
      cta: t('about:offer.groupManagement.cta'),
      to: groupFeatureLink,
      icon: Users,
      tone: 'navy' as const,
    },
    {
      key: 'auctionCalculator',
      title: t('about:offer.auctionCalculator.title'),
      description: t('about:offer.auctionCalculator.description'),
      cta: t('about:offer.auctionCalculator.cta'),
      to: calculatorFeatureLink,
      icon: Calculator,
      tone: 'emerald' as const,
    },
    {
      key: 'paymentTracking',
      title: t('about:offer.paymentTracking.title'),
      description: t('about:offer.paymentTracking.description'),
      cta: t('about:offer.paymentTracking.cta'),
      to: paymentsFeatureLink,
      icon: CalendarClock,
      tone: 'navy' as const,
    },
    {
      key: 'aiAssistant',
      title: t('about:offer.aiAssistant.title'),
      description: t('about:offer.aiAssistant.description'),
      cta: t('about:offer.aiAssistant.cta'),
      to: '/assistant',
      icon: MessageSquareText,
      tone: 'emerald' as const,
    },
  ];

  const safetyStatements = [
    {
      key: 'kyc',
      icon: UserCheck,
      title: t('about:safety.kyc.title'),
      description: t('about:safety.kyc.description'),
    },
    {
      key: 'aadhaarMasked',
      icon: EyeOff,
      title: t('about:safety.aadhaarMasked.title'),
      description: t('about:safety.aadhaarMasked.description'),
    },
    {
      key: 'auditLogs',
      icon: FileClock,
      title: t('about:safety.auditLogs.title'),
      description: t('about:safety.auditLogs.description'),
    },
    {
      key: 'restrictedDocs',
      icon: Lock,
      title: t('about:safety.restrictedDocs.title'),
      description: t('about:safety.restrictedDocs.description'),
    },
  ];

  const hasRegistrationNumber = content.trust.registrationNumber.trim().length > 0;
  const hasRegisteredAddress = content.trust.registeredAddress.trim().length > 0;
  const hasCertifications = content.trust.certifications.length > 0;
  const hasPartners = content.trust.partners.length > 0;
  const hasTeam = content.team.length > 0;
  const hasFaqs = content.faqs.length > 0;

  return (
    <div>
      {/* 1. Hero Section */}
      <section
        aria-labelledby="about-hero-heading"
        className="bg-surface-canvas pt-12 pb-12 sm:pt-16 sm:pb-16 lg:pt-20 lg:pb-20 border-b border-slate-200"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl text-start">
            <p className="text-sm font-semibold text-accent-700 mb-3 tracking-tight">
              {t('about:hero.eyebrow')}
            </p>
            <h1
              id="about-hero-heading"
              className="font-display text-[clamp(2rem,4vw,3.5rem)] font-bold tracking-tight text-slate-950 leading-[1.15]"
            >
              {t('about:title')}
            </h1>
            <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
              {t('about:hero.subtitle')}
            </p>
          </div>

          {/* Live platform counts from stats/summary only (renders "—" when unavailable) */}
          <div className="mt-10 sm:mt-12" aria-labelledby="about-stats-heading">
            <h2 id="about-stats-heading" className="sr-only">
              {t('about:stats.heading')}
            </h2>
            <div className="rounded-xl border border-slate-200 bg-white shadow-card overflow-hidden">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                <StatCard
                  label={t('home:stats.activeGroups')}
                  value={stats?.activeGroups ?? null}
                  isLoading={statsLoading}
                />
                <StatCard
                  label={t('home:stats.totalSaved')}
                  value={stats?.totalSaved ?? null}
                  isCurrency
                  isLoading={statsLoading}
                />
                <StatCard
                  label={t('home:stats.members')}
                  value={stats?.members ?? null}
                  isLoading={statsLoading}
                />
                <StatCard
                  label={t('home:stats.payoutsCompleted')}
                  value={stats?.payoutsCompleted ?? null}
                  isLoading={statsLoading}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Content Loading / Error Banner */}
      {isLoading ? (
        <section
          aria-label={t('about:states.loading')}
          className="bg-surface-canvas py-14 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="max-w-3xl space-y-3">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-8 w-64" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
            </div>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <Skeleton variant="block" className="h-44" />
              <Skeleton variant="block" className="h-44" />
            </div>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              <Skeleton variant="block" className="h-40" />
              <Skeleton variant="block" className="h-40" />
              <Skeleton variant="block" className="h-40" />
              <Skeleton variant="block" className="h-40" />
            </div>
          </div>
        </section>
      ) : (
        <>
          {loadError && (
            <div className="bg-surface-canvas pt-8">
              <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
                <ErrorState
                  compact
                  title={t('about:states.loadErrorTitle')}
                  message={t('about:states.loadErrorMessage')}
                  details={loadError}
                  onRetry={handleRetry}
                />
              </div>
            </div>
          )}

          {/* 2. Our Story */}
          <section
            aria-labelledby="about-story-heading"
            className="bg-surface-canvas py-section-sm sm:py-section-md lg:py-section-lg"
          >
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
              <RevealOnScroll>
                <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-12 items-start">
                  <div className="lg:col-span-5">
                    <SectionHeading
                      id="about-story-heading"
                      eyebrow={t('about:story.eyebrow')}
                      title={t('about:story.title')}
                    />
                  </div>
                  <div className="lg:col-span-7">
                    <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 shadow-card">
                      <p
                        dir={isCustomStory ? 'auto' : undefined}
                        className="text-base sm:text-[17px] text-slate-700 leading-relaxed whitespace-pre-line text-start"
                      >
                        {storyText}
                      </p>
                    </div>
                  </div>
                </div>
              </RevealOnScroll>
            </div>
          </section>

          {/* 3. Mission and Vision */}
          <section
            aria-labelledby="about-mission-vision-heading"
            className="border-y border-slate-200 bg-surface-subtle py-section-sm sm:py-section-md lg:py-section-lg"
          >
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
              <SectionHeading
                id="about-mission-vision-heading"
                eyebrow={t('about:missionVision.eyebrow')}
                title={t('about:missionVision.title')}
              />

              <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
                <RevealOnScroll className="h-full">
                  <Card padding="lg" className="h-full flex flex-col">
                    <div
                      className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl border border-brand-100 bg-brand-50 text-brand-700"
                      aria-hidden="true"
                    >
                      <Target className="h-5 w-5" />
                    </div>
                    <h3 className="font-display text-xl font-semibold tracking-tight text-slate-900 text-start">
                      {t('about:missionVision.missionTitle')}
                    </h3>
                    <p
                      dir={isCustomMission ? 'auto' : undefined}
                      className="mt-3 text-base text-slate-600 leading-relaxed whitespace-pre-line text-start"
                    >
                      {missionText}
                    </p>
                  </Card>
                </RevealOnScroll>

                <RevealOnScroll delayMs={80} className="h-full">
                  <Card padding="lg" className="h-full flex flex-col">
                    <div
                      className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl border border-accent-100 bg-accent-50 text-accent-700"
                      aria-hidden="true"
                    >
                      <Compass className="h-5 w-5" />
                    </div>
                    <h3 className="font-display text-xl font-semibold tracking-tight text-slate-900 text-start">
                      {t('about:missionVision.visionTitle')}
                    </h3>
                    <p
                      dir={isCustomVision ? 'auto' : undefined}
                      className="mt-3 text-base text-slate-600 leading-relaxed whitespace-pre-line text-start"
                    >
                      {visionText}
                    </p>
                  </Card>
                </RevealOnScroll>
              </div>
            </div>
          </section>

          {/* 4. Our Values */}
          <section
            aria-labelledby="about-values-heading"
            className="bg-surface-canvas py-section-sm sm:py-section-md lg:py-section-lg"
          >
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
              <SectionHeading
                id="about-values-heading"
                eyebrow={t('about:values.eyebrow')}
                title={t('about:values.title')}
                subtitle={t('about:values.subtitle')}
              />

              <div className="mt-10 sm:mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
                {displayValues.map((valueItem, index) => (
                  <RevealOnScroll key={valueItem.key} delayMs={(index % 4) * 60}>
                    <ValueCard
                      icon={valueItem.icon}
                      title={valueItem.title}
                      description={valueItem.description}
                      tone={valueItem.tone}
                      autoDirection={valueItem.autoDirection}
                    />
                  </RevealOnScroll>
                ))}
              </div>
            </div>
          </section>

          {/* 5. What We Offer */}
          <section
            aria-labelledby="about-offer-heading"
            className="border-y border-slate-200 bg-surface-subtle py-section-sm sm:py-section-md lg:py-section-lg"
          >
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
              <SectionHeading
                id="about-offer-heading"
                eyebrow={t('about:offer.eyebrow')}
                title={t('about:offer.title')}
                subtitle={t('about:offer.subtitle')}
              />

              <div className="mt-10 sm:mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
                {offerCards.map((item, index) => {
                  const Icon = item.icon;
                  return (
                    <RevealOnScroll key={item.key} delayMs={(index % 2) * 70}>
                      <Link
                        to={item.to}
                        className="group block h-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
                      >
                        <Card padding="lg" interactive className="h-full flex flex-col">
                          <div className="flex items-start gap-4">
                            <div
                              className={[
                                'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border',
                                item.tone === 'emerald'
                                  ? 'bg-accent-50 text-accent-700 border-accent-100'
                                  : 'bg-brand-50 text-brand-700 border-brand-100',
                              ].join(' ')}
                              aria-hidden="true"
                            >
                              <Icon className="h-5 w-5" />
                            </div>
                            <div className="min-w-0 flex-1 text-start">
                              <h3 className="font-display text-lg font-semibold tracking-tight text-slate-900 group-hover:text-brand-800 transition-colors">
                                {item.title}
                              </h3>
                              <p className="mt-2 text-sm sm:text-[15px] text-slate-600 leading-relaxed">
                                {item.description}
                              </p>
                              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 group-hover:text-brand-800">
                                <span>{item.cta}</span>
                                <ArrowRight
                                  className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
                                  aria-hidden="true"
                                />
                              </span>
                            </div>
                          </div>
                        </Card>
                      </Link>
                    </RevealOnScroll>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 6. How We Keep You Safe */}
          <section
            aria-labelledby="about-safety-heading"
            className="bg-surface-canvas py-section-sm sm:py-section-md lg:py-section-lg"
          >
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
              <SectionHeading
                id="about-safety-heading"
                eyebrow={t('about:safety.eyebrow')}
                title={t('about:safety.title')}
                subtitle={t('about:safety.subtitle')}
              />

              <div className="mt-10 sm:mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
                {safetyStatements.map((item, index) => {
                  const Icon = item.icon;
                  return (
                    <RevealOnScroll key={item.key} delayMs={(index % 2) * 70}>
                      <Card padding="lg" className="h-full">
                        <div className="flex items-start gap-4">
                          <div
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-accent-100 bg-accent-50 text-accent-700"
                            aria-hidden="true"
                          >
                            <Icon className="h-5 w-5" />
                          </div>
                          <div className="min-w-0 flex-1 text-start">
                            <h3 className="font-display text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                              {item.title}
                            </h3>
                            <p className="mt-1.5 text-sm sm:text-[15px] text-slate-600 leading-relaxed">
                              {item.description}
                            </p>
                          </div>
                        </div>
                      </Card>
                    </RevealOnScroll>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 7. Trust and Compliance */}
          <section
            aria-labelledby="about-trust-heading"
            className="border-y border-slate-200 bg-surface-subtle py-section-sm sm:py-section-md lg:py-section-lg"
          >
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
              <SectionHeading
                id="about-trust-heading"
                eyebrow={t('about:trust.eyebrow')}
                title={t('about:trust.title')}
              />

              <div className="mt-8 space-y-8">
                {/* Registration number & address — shown ONLY when present in siteContent */}
                {(hasRegistrationNumber || hasRegisteredAddress) && (
                  <RevealOnScroll>
                    <Card padding="lg">
                      <dl className="grid grid-cols-1 gap-6 md:grid-cols-2 text-start">
                        {hasRegistrationNumber && (
                          <div>
                            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                              {t('about:trust.registrationNumberLabel')}
                            </dt>
                            <dd
                              dir="auto"
                              className="mt-1.5 font-mono text-base font-semibold text-slate-900"
                            >
                              {content.trust.registrationNumber}
                            </dd>
                          </div>
                        )}
                        {hasRegisteredAddress && (
                          <div>
                            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                              {t('about:trust.registeredAddressLabel')}
                            </dt>
                            <dd
                              dir="auto"
                              className="mt-1.5 text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line"
                            >
                              {content.trust.registeredAddress}
                            </dd>
                          </div>
                        )}
                      </dl>
                    </Card>
                  </RevealOnScroll>
                )}

                {/* Certifications — hidden completely when empty */}
                {hasCertifications && (
                  <RevealOnScroll>
                    <div>
                      <h3 className="font-display text-lg font-semibold tracking-tight text-slate-900 mb-4 text-start">
                        {t('about:trust.certificationsHeading')}
                      </h3>
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {content.trust.certifications.map((cert, idx) => (
                          <TrustBadge
                            key={`cert-${idx}-${cert.name}`}
                            variant="certification"
                            title={cert.name}
                            subtitle={cert.issuer || undefined}
                            imagePath={cert.imagePath || undefined}
                            imageAlt={t('about:trust.certAlt', { name: cert.name })}
                          />
                        ))}
                      </div>
                    </div>
                  </RevealOnScroll>
                )}

                {/* Partners — hidden completely when empty */}
                {hasPartners && (
                  <RevealOnScroll>
                    <div>
                      <h3 className="font-display text-lg font-semibold tracking-tight text-slate-900 mb-4 text-start">
                        {t('about:trust.partnersHeading')}
                      </h3>
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {content.trust.partners.map((partner, idx) => (
                          <TrustBadge
                            key={`partner-${idx}-${partner.name}`}
                            variant="partner"
                            title={partner.name}
                            imagePath={partner.logoPath || undefined}
                            url={partner.url || undefined}
                            visitLabel={t('about:trust.visitWebsite')}
                            imageAlt={t('about:trust.partnerAlt', { name: partner.name })}
                          />
                        ))}
                      </div>
                    </div>
                  </RevealOnScroll>
                )}

                {/* Always-present compliance disclaimer */}
                <RevealOnScroll>
                  <div
                    role="note"
                    aria-label={t('about:trust.disclaimerLabel')}
                    className="rounded-xl border border-slate-300 bg-white p-5 sm:p-6"
                  >
                    <div className="flex items-start gap-3.5 text-start">
                      <div
                        className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 border border-brand-100"
                        aria-hidden="true"
                      >
                        <Scale className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900">
                          {t('about:trust.disclaimerLabel')}
                        </p>
                        <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                          {t('about:trust.disclaimer')}
                        </p>
                      </div>
                    </div>
                  </div>
                </RevealOnScroll>
              </div>
            </div>
          </section>

          {/* 8. Meet the Team — Hidden completely if empty */}
          {hasTeam && (
            <section
              aria-labelledby="about-team-heading"
              className="bg-surface-canvas py-section-sm sm:py-section-md lg:py-section-lg border-b border-slate-200"
            >
              <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
                <SectionHeading
                  id="about-team-heading"
                  eyebrow={t('about:team.eyebrow')}
                  title={t('about:team.title')}
                  subtitle={t('about:team.subtitle')}
                />

                <div className="mt-10 sm:mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {content.team.map((member, index) => (
                    <RevealOnScroll
                      key={`team-${index}-${member.name}`}
                      delayMs={(index % 3) * 60}
                    >
                      <TeamCard
                        name={member.name}
                        role={member.role}
                        bio={member.bio}
                        photoPath={member.photoPath}
                        linkedinUrl={member.linkedinUrl}
                        linkedinLabel={t('about:team.linkedinLabel')}
                        photoAltText={t('about:team.photoAlt', { name: member.name })}
                      />
                    </RevealOnScroll>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* 9. FAQ — Hidden completely if empty */}
          {hasFaqs && (
            <section
              aria-labelledby="about-faq-heading"
              className="bg-surface-subtle py-section-sm sm:py-section-md lg:py-section-lg border-b border-slate-200"
            >
              <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
                <SectionHeading
                  id="about-faq-heading"
                  eyebrow={t('about:faq.eyebrow')}
                  title={t('about:faq.title')}
                  subtitle={t('about:faq.subtitle')}
                />

                <RevealOnScroll className="mt-10">
                  <Accordion items={content.faqs} autoDirection />
                </RevealOnScroll>
              </div>
            </section>
          )}
        </>
      )}

      {/* 10. Call to Action */}
      <section
        aria-labelledby="about-cta-heading"
        className="bg-surface-canvas py-section-sm sm:py-section-md lg:py-section-lg"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <RevealOnScroll>
            <div className="relative overflow-hidden rounded-xl bg-brand-800 px-6 py-12 sm:px-12 sm:py-14 text-white">
              <svg
                className="pointer-events-none absolute -end-16 -top-16 h-64 w-64 text-white/10"
                viewBox="0 0 200 200"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="100" cy="100" r="88" stroke="currentColor" strokeWidth="1.5" />
                <circle
                  cx="100"
                  cy="100"
                  r="60"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeDasharray="6 6"
                />
                <circle
                  cx="100"
                  cy="100"
                  r="32"
                  stroke="#34D399"
                  strokeOpacity="0.4"
                  strokeWidth="2"
                />
              </svg>

              <div className="relative flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
                <div className="max-w-2xl text-start">
                  <h2
                    id="about-cta-heading"
                    className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white"
                  >
                    {t('about:cta.title')}
                  </h2>
                  <p className="mt-3 text-base text-brand-100 leading-relaxed">
                    {t('about:cta.subtitle')}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                  <Link
                    to="/contact"
                    className={getButtonClassName({
                      variant: 'secondary',
                      size: 'lg',
                      className:
                        'border-white/25 bg-white text-brand-900 hover:bg-brand-50 focus-visible:ring-white focus-visible:ring-offset-brand-800',
                    })}
                  >
                    <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t('about:cta.contactButton')}</span>
                  </Link>
                  <Link
                    to="/assistant"
                    className={[
                      'inline-flex items-center justify-center gap-2 rounded-xl font-medium text-center leading-snug',
                      'min-h-12 px-6 py-3 text-base bg-accent-600 text-white hover:bg-accent-500 active:scale-[0.98]',
                      'transition-[background-color,transform] duration-150',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-brand-800',
                    ].join(' ')}
                  >
                    <span>{t('about:cta.assistantButton')}</span>
                    <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </RevealOnScroll>
        </div>
      </section>
    </div>
  );
}
