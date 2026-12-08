import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, Clock } from 'lucide-react';
import { getButtonClassName } from '../components/Button';
import { Card } from '../components/Card';
import { GoogleSignInButton } from '../components/GoogleSignInButton';

export interface ComingSoonPageProps {
  /** Page heading. */
  title: string;
  /** Short honest note describing what is coming. */
  description: string;
  /** Optionally display the GoogleSignInButton preview on auth routes. */
  showGoogleAuth?: boolean;
}

/**
 * Clean placeholder page for informational or not-found routes.
 */
export function ComingSoonPage({
  title,
  description,
  showGoogleAuth = false,
}: ComingSoonPageProps) {
  const { t } = useTranslation('about');

  return (
    <section
      aria-labelledby="coming-soon-heading"
      className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 py-16 sm:py-24"
    >
      <Card padding="lg" className="text-center">
        <div
          className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-soft text-primary border border-primary-soft-border"
          aria-hidden="true"
        >
          <Clock className="h-5 w-5" />
        </div>

        <h1
          id="coming-soon-heading"
          className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-text"
        >
          {title}
        </h1>
        <p className="mt-3 mx-auto max-w-md text-sm sm:text-base text-text-muted leading-relaxed">
          {description}
        </p>

        {showGoogleAuth && (
          <div className="mt-7 flex justify-center">
            <GoogleSignInButton size="md" />
          </div>
        )}

        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            to="/"
            className={getButtonClassName({
              variant: 'secondary',
              size: 'md',
            })}
          >
            <ArrowLeft className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
            <span>{t('returnHome')}</span>
          </Link>
          <Link
            to="/assistant"
            className={getButtonClassName({
              variant: 'primary',
              size: 'md',
            })}
          >
            <span>{t('openAssistant')}</span>
            <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
          </Link>
        </div>
      </Card>
    </section>
  );
}
