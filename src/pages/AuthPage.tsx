import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, LayoutDashboard, LogOut, ShieldCheck } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { Button, getButtonClassName } from '../components/Button';
import { Card } from '../components/Card';
import { ErrorState } from '../components/ErrorState';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { Skeleton } from '../components/Skeleton';
import { useAuth } from '../hooks/useAuth';
import { getDashboardPathForRole } from '../lib/firebase';

export interface AuthPageProps {
  mode: 'signin' | 'signup';
}

/**
 * Real Google Sign-In and Sign-Up page powered by Firebase Authentication.
 */
export function AuthPage({ mode }: AuthPageProps) {
  const { user, role, authReady, authError, clearAuthError, signOut } = useAuth();
  const navigate = useNavigate();

  const dashboardPath = getDashboardPathForRole(role);
  const isSignUp = mode === 'signup';
  const heading = isSignUp ? 'Create your ApnaChit account' : 'Sign in to ApnaChit';
  const subtitle = isSignUp
    ? 'Use your Google account to create your ApnaChit profile, access your dashboard, and sync your Chit Fund Assistant conversations.'
    : 'Sign in with your Google account to access your ApnaChit dashboard and saved Chit Fund Assistant conversations.';

  const userInitials = (user?.displayName || user?.email || 'A')
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <section
      aria-labelledby="auth-page-heading"
      className="mx-auto max-w-lg px-4 sm:px-6 py-14 sm:py-20"
    >
      <Card padding="lg">
        {!authReady ? (
          <div className="space-y-4 py-4">
            <Skeleton variant="circle" className="mx-auto" />
            <Skeleton variant="text" className="mx-auto w-2/3 h-6" />
            <Skeleton variant="text" className="mx-auto w-4/5" />
            <Skeleton variant="block" className="h-12 mt-6" />
          </div>
        ) : user ? (
          <div className="text-center">
            <div className="mx-auto mb-5 flex justify-center">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName ?? 'Signed-in user avatar'}
                  referrerPolicy="no-referrer"
                  className="h-16 w-16 rounded-full border border-slate-200 object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-700 text-lg font-display font-bold text-white">
                  {userInitials}
                </div>
              )}
            </div>

            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-700 mb-2">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Signed in with Google</span>
            </div>

            <h1
              id="auth-page-heading"
              className="font-display text-2xl font-bold tracking-tight text-slate-950"
            >
              {user.displayName || 'ApnaChit Member'}
            </h1>
            <p className="mt-1 text-sm text-slate-600">{user.email}</p>

            <p className="mt-4 text-sm text-slate-600 leading-relaxed">
              Your dashboard and Chit Fund Assistant conversations are synced securely to your
              account.
            </p>

            <div className="mt-7 flex flex-col gap-3">
              <Link
                to={dashboardPath}
                className={getButtonClassName({
                  variant: 'primary',
                  size: 'lg',
                  fullWidth: true,
                })}
              >
                <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Open my dashboard</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
              <Link
                to="/assistant"
                className={getButtonClassName({
                  variant: 'secondary',
                  size: 'md',
                  fullWidth: true,
                })}
              >
                <span>Open Chit Fund Assistant</span>
              </Link>
              <Button
                variant="ghost"
                size="md"
                fullWidth
                leftIcon={<LogOut className="h-4 w-4" />}
                onClick={() => void signOut()}
              >
                Sign out
              </Button>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex justify-center mb-5">
              <BrandMark size={40} />
            </div>

            <div className="text-center">
              <h1
                id="auth-page-heading"
                className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950"
              >
                {heading}
              </h1>
              <p className="mt-2.5 text-sm sm:text-[15px] text-slate-600 leading-relaxed">
                {subtitle}
              </p>
            </div>

            {authError && (
              <div className="mt-6">
                <ErrorState
                  compact
                  title="Sign-in failed"
                  message={authError}
                  onRetry={clearAuthError}
                  retryLabel="Dismiss"
                />
              </div>
            )}

            <div className="mt-7">
              <GoogleSignInButton
                fullWidth
                size="lg"
                onSuccess={({ role: nextRole }) =>
                  navigate(getDashboardPathForRole(nextRole))
                }
              />
            </div>

            <div className="mt-6 flex items-start gap-2.5 rounded-xl bg-surface-subtle border border-slate-200 px-4 py-3 text-xs text-slate-600 leading-relaxed">
              <ShieldCheck
                className="h-4 w-4 text-accent-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p>
                Authentication is handled directly through Google. Your account
                profile and saved chat history remain private to your verified
                account.
              </p>
            </div>

            <div className="mt-6 border-t border-slate-200 pt-5 text-center text-sm text-slate-600">
              {isSignUp ? (
                <>
                  Already have an account?{' '}
                  <Link
                    to="/signin"
                    className="font-medium text-brand-700 hover:text-brand-800 underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 rounded-xs"
                  >
                    Sign in
                  </Link>
                </>
              ) : (
                <>
                  New to ApnaChit?{' '}
                  <Link
                    to="/signup"
                    className="font-medium text-brand-700 hover:text-brand-800 underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 rounded-xs"
                  >
                    Create an account
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </Card>
    </section>
  );
}
