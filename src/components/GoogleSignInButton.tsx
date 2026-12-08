import type { ButtonHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import type { User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import type { Role } from '../types/dashboard';

export interface GoogleSignInResult {
  user: User;
  role: Role;
}

export interface GoogleSignInButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** Controlled loading state; combines with Firebase auth loading state. */
  isLoading?: boolean;
  /** Stretches button to full container width. */
  fullWidth?: boolean;
  /** Visual size preset matching Button. */
  size?: 'md' | 'lg';
  /** Optional custom button label. */
  label?: string;
  /** Optional loading label. */
  busyLabel?: string;
  /** Optional custom async action (overrides default signInWithGoogle when provided). */
  onAction?: () => Promise<unknown>;
  /** Optional callback invoked after successful Google Sign-In/Sign-Up. */
  onSuccess?: (result: GoogleSignInResult) => void;
}

function GoogleLogoSvg() {
  return (
    <svg
      className="h-[18px] w-[18px] shrink-0"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="var(--google-blue)"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="var(--google-green)"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="var(--google-yellow)"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="var(--google-red)"
      />
    </svg>
  );
}

/**
 * Official Google-styled sign-in/sign-up button wired to Firebase Google Authentication.
 */
export function GoogleSignInButton({
  isLoading = false,
  disabled = false,
  fullWidth = false,
  size = 'md',
  label,
  busyLabel,
  onAction,
  className = '',
  onClick,
  onSuccess,
  ...props
}: GoogleSignInButtonProps) {
  const { t } = useTranslation('auth');
  const { isSigningIn, signInWithGoogle } = useAuth();
  const busy = isLoading || isSigningIn;
  const resolvedLabel = label ?? t('continueWithGoogle');
  const resolvedBusyLabel = busyLabel ?? t('signingIn');

  const handleClick: ButtonHTMLAttributes<HTMLButtonElement>['onClick'] = async (
    event
  ) => {
    onClick?.(event);
    if (event.defaultPrevented || disabled || busy) {
      return;
    }

    if (onAction) {
      await onAction();
      return;
    }

    const signedInUser = await signInWithGoogle();
    if (signedInUser) {
      onSuccess?.(signedInUser);
    }
  };

  return (
    <button
      type="button"
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      onClick={(event) => void handleClick(event)}
      className={[
        'inline-flex items-center justify-center gap-2.5 rounded-xl font-medium text-center leading-snug',
        'bg-surface text-text border border-border-strong shadow-xs',
        'hover:bg-surface-muted hover:border-border-strong active:scale-[0.98]',
        'transition-[background-color,border-color,transform,box-shadow] duration-150 ease-out',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
        'disabled:opacity-55 disabled:pointer-events-none cursor-pointer select-none',
        size === 'lg' ? 'min-h-12 px-6 py-3 text-base' : 'min-h-11 px-5 py-2.5 text-sm',
        fullWidth ? 'w-full' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {busy ? (
        <Loader2
          className="h-[18px] w-[18px] animate-spin text-text-muted shrink-0"
          aria-hidden="true"
        />
      ) : (
        <GoogleLogoSvg />
      )}
      <span>{busy ? resolvedBusyLabel : resolvedLabel}</span>
    </button>
  );
}
