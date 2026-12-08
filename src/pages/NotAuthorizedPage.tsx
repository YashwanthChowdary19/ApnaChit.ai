import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Home, ShieldAlert } from 'lucide-react';
import { getButtonClassName } from '../components/Button';
import { Card } from '../components/Card';
import { useAuth } from '../hooks/useAuth';
import { getDashboardPathForRole } from '../lib/firebase';

export interface NotAuthorizedPageProps {
  requiredLabel?: string;
}

/**
 * Displayed when a signed-in user attempts to visit a dashboard route
 * that their current role does not permit.
 */
export function NotAuthorizedPage({ requiredLabel }: NotAuthorizedPageProps) {
  const { t } = useTranslation('auth');
  const { role } = useAuth();
  const dashboardPath = getDashboardPathForRole(role);

  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-subtle px-4 py-12">
      <Card padding="lg" className="w-full max-w-md text-center">
        <div
          className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-danger-soft text-danger-text border border-danger-border"
          aria-hidden="true"
        >
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-text">
          {t('notAuthorized.title')}
        </h1>
        <p className="mt-2.5 text-sm text-text-muted leading-relaxed">
          {requiredLabel
            ? t('notAuthorized.descriptionWithLabel', { label: requiredLabel })
            : t('notAuthorized.descriptionGeneric')}
        </p>

        <div className="mt-7 flex flex-col gap-2.5">
          <Link
            to={dashboardPath}
            className={getButtonClassName({
              variant: 'primary',
              size: 'md',
              fullWidth: true,
            })}
          >
            <span>{t('notAuthorized.goToMyDashboard')}</span>
            <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
          </Link>
          <Link
            to="/"
            className={getButtonClassName({
              variant: 'secondary',
              size: 'md',
              fullWidth: true,
            })}
          >
            <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('notAuthorized.backToHome')}</span>
          </Link>
        </div>
      </Card>
    </div>
  );
}
