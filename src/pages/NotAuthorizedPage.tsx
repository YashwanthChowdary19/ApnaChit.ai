import { Link } from 'react-router-dom';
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
  const { role } = useAuth();
  const dashboardPath = getDashboardPathForRole(role);

  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-subtle px-4 py-12">
      <Card padding="lg" className="w-full max-w-md text-center">
        <div
          className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-700 border border-red-200"
          aria-hidden="true"
        >
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950">
          Not authorized
        </h1>
        <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
          Your current account role (<span className="font-semibold text-slate-800 capitalize">{role}</span>) does not have access to this workspace
          {requiredLabel ? ` (${requiredLabel})` : ''}.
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
            <span>Go to my dashboard</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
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
            <span>Back to home</span>
          </Link>
        </div>
      </Card>
    </div>
  );
}
