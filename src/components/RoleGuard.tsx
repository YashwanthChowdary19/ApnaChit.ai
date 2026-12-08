import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LogOut, Slash } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { NotAuthorizedPage } from '../pages/NotAuthorizedPage';
import type { Role } from '../types/dashboard';
import { Button } from './Button';
import { Card } from './Card';
import { Skeleton } from './Skeleton';

export interface RoleGuardProps {
  allowedRoles: Role[];
  requiredLabel?: string;
  children: ReactNode;
}

/**
 * Protects dashboard routes by verifying Firebase auth state, disabled flag,
 * and Firestore users/{uid}.role.
 */
export function RoleGuard({
  allowedRoles,
  requiredLabel,
  children,
}: RoleGuardProps) {
  const { t } = useTranslation(['auth', 'common']);
  const { user, role, disabled, loading, signOut } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-background p-6 sm:p-10">
        <div className="mx-auto max-w-6xl space-y-6">
          <div className="flex items-center justify-between">
            <Skeleton variant="text" className="h-7 w-48" />
            <Skeleton variant="circle" className="h-10 w-10" />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton variant="block" className="h-28" />
            <Skeleton variant="block" className="h-28" />
            <Skeleton variant="block" className="h-28" />
            <Skeleton variant="block" className="h-28" />
          </div>
          <Skeleton variant="block" className="h-72" />
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/signin" replace state={{ from: location.pathname }} />;
  }

  if (disabled) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4 py-12">
        <Card padding="lg" className="w-full max-w-md text-center">
          <div
            className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-danger-soft text-danger-text border border-danger-border"
            aria-hidden="true"
          >
            <Slash className="h-6 w-6" />
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-text">
            {t('auth:disabled.title')}
          </h1>
          <p className="mt-2.5 text-sm text-text-muted leading-relaxed">
            {t('auth:disabled.description')}
          </p>
          <div className="mt-6">
            <Button
              variant="secondary"
              fullWidth
              leftIcon={<LogOut className="h-4 w-4" />}
              onClick={() => void signOut()}
            >
              {t('common:nav.signOut')}
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (!allowedRoles.includes(role)) {
    return <NotAuthorizedPage requiredLabel={requiredLabel} />;
  }

  return <>{children}</>;
}
