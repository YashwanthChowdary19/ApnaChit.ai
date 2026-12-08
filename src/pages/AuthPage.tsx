import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  LayoutDashboard,
  LogOut,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { Button, getButtonClassName } from '../components/Button';
import { Card } from '../components/Card';
import { ErrorState } from '../components/ErrorState';
import { FormField, INPUT_CLASS } from '../components/FormField';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { Skeleton } from '../components/Skeleton';
import { useAuth } from '../hooks/useAuth';
import { getDashboardPathForRole } from '../lib/firebase';

export interface AuthPageProps {
  mode: 'signin' | 'signup';
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface FormErrors {
  fullName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

/**
 * Email/Password and Google Sign-In / Sign-Up page powered by Firebase Authentication
 * with Firestore profile persistence.
 */
export function AuthPage({ mode }: AuthPageProps) {
  const {
    user,
    role,
    authReady,
    isSigningIn,
    authError,
    clearAuthError,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    signOut,
  } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [resetMode, setResetMode] = useState(false);
  const [resetSentTo, setResetSentTo] = useState<string | null>(null);

  const dashboardPath = getDashboardPathForRole(role);
  const isSignUp = mode === 'signup';

  // Reset transient form errors/reset banner when switching between /signin and /signup
  useEffect(() => {
    setFieldErrors({});
    setResetMode(false);
    setResetSentTo(null);
    clearAuthError();
  }, [mode, clearAuthError]);

  const heading = resetMode
    ? 'Reset your password'
    : isSignUp
      ? 'Create your ApnaChit account'
      : 'Sign in to ApnaChit';

  const subtitle = resetMode
    ? 'Enter your account email and we will send you a Firebase password reset link.'
    : isSignUp
      ? 'Sign up with email and password or your Google account to access your dashboard and sync your Chit Fund Assistant conversations.'
      : 'Sign in with your email and password or Google account to access your ApnaChit dashboard and saved conversations.';

  const userInitials = (user?.displayName || user?.email || 'A')
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const signedInWithGoogle = Boolean(
    user?.providerData?.some((provider) => provider.providerId === 'google.com')
  );

  const validateForm = (): boolean => {
    const errors: FormErrors = {};

    if (!resetMode && isSignUp) {
      const trimmedName = fullName.trim();
      if (!trimmedName) {
        errors.fullName = 'Please enter your full name.';
      } else if (trimmedName.length < 2) {
        errors.fullName = 'Full name must be at least 2 characters.';
      }
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      errors.email = 'Please enter your email address.';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    if (!resetMode) {
      if (!password) {
        errors.password = 'Please enter your password.';
      } else if (isSignUp && password.length < 6) {
        errors.password = 'Password must be at least 6 characters.';
      }

      if (isSignUp) {
        if (!confirmPassword) {
          errors.confirmPassword = 'Please confirm your password.';
        } else if (confirmPassword !== password) {
          errors.confirmPassword = 'Passwords do not match.';
        }
      }
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    clearAuthError();
    setResetSentTo(null);

    if (!validateForm() || isSigningIn) {
      return;
    }

    if (resetMode) {
      const sent = await sendPasswordReset(email);
      if (sent) {
        setResetSentTo(email.trim());
      }
      return;
    }

    if (isSignUp) {
      const result = await signUpWithEmail({ fullName, email, password });
      if (result) {
        navigate(getDashboardPathForRole(result.role));
      }
      return;
    }

    const result = await signInWithEmail(email, password);
    if (result) {
      navigate(getDashboardPathForRole(result.role));
    }
  };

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
              <span>
                {signedInWithGoogle ? 'Signed in with Google' : 'Signed in with Email'}
              </span>
            </div>

            <h1
              id="auth-page-heading"
              className="font-display text-2xl font-bold tracking-tight text-slate-950"
            >
              {user.displayName || 'ApnaChit Member'}
            </h1>
            <p className="mt-1 text-sm text-slate-600">{user.email}</p>

            <p className="mt-4 text-sm text-slate-600 leading-relaxed">
              Your dashboard and Chit Fund Assistant conversations are synced securely to
              your account.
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
                  title={
                    resetMode
                      ? 'Password reset failed'
                      : isSignUp
                        ? 'Sign-up failed'
                        : 'Sign-in failed'
                  }
                  message={authError}
                  onRetry={clearAuthError}
                  retryLabel="Dismiss"
                />
              </div>
            )}

            {resetSentTo && (
              <div
                role="status"
                className="mt-6 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
              >
                <Mail className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Password reset link sent to{' '}
                  <strong className="font-semibold">{resetSentTo}</strong>. Check your
                  inbox and spam folder.
                </span>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-7 space-y-4">
              {!resetMode && isSignUp && (
                <FormField
                  id="auth-full-name"
                  label="Full name"
                  required
                  error={fieldErrors.fullName}
                >
                  <input
                    id="auth-full-name"
                    type="text"
                    autoComplete="name"
                    maxLength={120}
                    disabled={isSigningIn}
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      if (fieldErrors.fullName) {
                        setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                      }
                    }}
                    placeholder="Enter your full name"
                    className={INPUT_CLASS}
                  />
                </FormField>
              )}

              <FormField
                id="auth-email"
                label="Email address"
                required
                error={fieldErrors.email}
              >
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  disabled={isSigningIn}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) {
                      setFieldErrors((prev) => ({ ...prev, email: undefined }));
                    }
                  }}
                  placeholder="you@example.com"
                  className={INPUT_CLASS}
                />
              </FormField>

              {!resetMode && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="auth-password"
                      className="block text-sm font-medium text-slate-800"
                    >
                      Password
                      <span className="ml-0.5 text-red-600" aria-hidden="true">
                        *
                      </span>
                    </label>
                    {!isSignUp && (
                      <button
                        type="button"
                        onClick={() => {
                          setResetMode(true);
                          setFieldErrors({});
                          setResetSentTo(null);
                          clearAuthError();
                        }}
                        className="text-xs font-medium text-brand-700 hover:text-brand-800 underline underline-offset-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 rounded-xs"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={isSignUp ? 'new-password' : 'current-password'}
                      disabled={isSigningIn}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (fieldErrors.password) {
                          setFieldErrors((prev) => ({ ...prev, password: undefined }));
                        }
                      }}
                      placeholder={
                        isSignUp ? 'At least 6 characters' : 'Enter your password'
                      }
                      className={`${INPUT_CLASS} pr-11`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {fieldErrors.password ? (
                    <p role="alert" className="mt-1.5 text-xs font-medium text-red-700">
                      {fieldErrors.password}
                    </p>
                  ) : (
                    isSignUp && (
                      <p className="mt-1.5 text-xs text-slate-500">
                        Use at least 6 characters.
                      </p>
                    )
                  )}
                </div>
              )}

              {!resetMode && isSignUp && (
                <FormField
                  id="auth-confirm-password"
                  label="Confirm password"
                  required
                  error={fieldErrors.confirmPassword}
                >
                  <div className="relative">
                    <input
                      id="auth-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      disabled={isSigningIn}
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (fieldErrors.confirmPassword) {
                          setFieldErrors((prev) => ({
                            ...prev,
                            confirmPassword: undefined,
                          }));
                        }
                      }}
                      placeholder="Re-enter your password"
                      className={`${INPUT_CLASS} pr-11`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={
                        showConfirmPassword
                          ? 'Hide confirm password'
                          : 'Show confirm password'
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </FormField>
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                isLoading={isSigningIn}
              >
                {resetMode
                  ? 'Send reset link'
                  : isSignUp
                    ? 'Create account'
                    : 'Sign in'}
              </Button>

              {resetMode && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setResetMode(false);
                      setResetSentTo(null);
                      setFieldErrors({});
                      clearAuthError();
                    }}
                    className="text-sm font-medium text-brand-700 hover:text-brand-800 underline underline-offset-4 cursor-pointer"
                  >
                    Back to sign in
                  </button>
                </div>
              )}
            </form>

            {!resetMode && (
              <>
                <div className="relative my-6" role="separator">
                  <div className="absolute inset-0 flex items-center" aria-hidden="true">
                    <div className="w-full border-t border-slate-200" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase tracking-wider">
                    <span className="bg-white px-3 text-slate-500">or continue with</span>
                  </div>
                </div>

                <GoogleSignInButton
                  fullWidth
                  size="lg"
                  onSuccess={({ role: nextRole }) =>
                    navigate(getDashboardPathForRole(nextRole))
                  }
                />
              </>
            )}

            <div className="mt-6 flex items-start gap-2.5 rounded-xl bg-surface-subtle border border-slate-200 px-4 py-3 text-xs text-slate-600 leading-relaxed">
              <ShieldCheck
                className="h-4 w-4 text-accent-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p>
                Authentication is secured by Firebase Authentication. Passwords are never
                stored in the database, and your profile and chat history remain private
                to your account.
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
