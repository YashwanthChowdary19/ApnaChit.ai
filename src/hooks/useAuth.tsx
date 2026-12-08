import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { mapUserDoc } from '../lib/dashboardApi';
import {
  auth,
  clearGmailAccessToken as clearStoredGmailToken,
  createGmailConsentProvider,
  db,
  getGmailAccessToken,
  googleProvider,
  handleFirestoreError,
  isVerifiedGoogleBootstrapAdmin,
  OperationType,
  setGmailAccessToken as storeGmailToken,
  syncUserProfile,
} from '../lib/firebase';
import { setUseNativeNumerals } from '../lib/format';
import i18n, { changeAppLanguage } from '../lib/i18n';
import type { KycStatus, Role, UserProfile } from '../types/dashboard';

export interface AuthContextValue {
  user: User | null;
  userProfile: UserProfile | null;
  role: Role;
  kycStatus: KycStatus;
  isKycApproved: boolean;
  disabled: boolean;
  loading: boolean;
  authReady: boolean;
  isSigningIn: boolean;
  authError: string | null;
  gmailAccessToken: string | null;
  hasGmailAccess: boolean;
  googleAccessToken: string | null;
  hasGoogleSheetsAccess: boolean;
  signIn: () => Promise<{ user: User; role: Role } | null>;
  signInWithGoogle: () => Promise<{ user: User; role: Role } | null>;
  signInWithEmail: (
    email: string,
    password: string
  ) => Promise<{ user: User; role: Role } | null>;
  signUpWithEmail: (params: {
    fullName: string;
    email: string;
    password: string;
  }) => Promise<{ user: User; role: Role } | null>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  connectGmail: () => Promise<string | null>;
  connectGoogleSheets: () => Promise<string | null>;
  clearGmailAccessToken: () => void;
  clearGoogleAccessToken: () => void;
  signOut: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapFirebaseAuthError(error: unknown): string {
  const code =
    typeof (error as { code?: unknown })?.code === 'string'
      ? (error as { code: string }).code
      : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return '';
    case 'auth/popup-blocked':
      return i18n.t('auth:firebaseErrors.popupBlocked');
    case 'auth/network-request-failed':
      return i18n.t('auth:firebaseErrors.networkFailed');
    case 'auth/unauthorized-domain':
      return i18n.t('auth:firebaseErrors.unauthorizedDomain');
    case 'auth/operation-not-allowed':
      return i18n.t('auth:firebaseErrors.operationNotAllowed');
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return i18n.t('auth:firebaseErrors.invalidCredential');
    case 'auth/invalid-email':
      return i18n.t('auth:firebaseErrors.invalidEmail');
    case 'auth/email-already-in-use':
      return i18n.t('auth:firebaseErrors.emailInUse');
    case 'auth/weak-password':
      return i18n.t('auth:firebaseErrors.weakPassword');
    case 'auth/too-many-requests':
      return i18n.t('auth:firebaseErrors.tooManyRequests');
    case 'auth/user-disabled':
      return i18n.t('auth:firebaseErrors.userDisabled');
    default:
      return error instanceof Error
        ? error.message
        : i18n.t('auth:firebaseErrors.generic');
  }
}

/**
 * Provides Firebase Auth user state plus real-time Firestore role/profile synchronization
 * and in-memory Google Workspace Gmail OAuth token management.
 * Verified Google accounts matching ADMIN_EMAILS are promoted to admin with approved KYC on login.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [gmailAccessToken, setGmailAccessTokenState] = useState<string | null>(() =>
    getGmailAccessToken()
  );

  const updateGmailToken = useCallback((token: string | null) => {
    storeGmailToken(token);
    setGmailAccessTokenState(getGmailAccessToken());
  }, []);

  const clearGmailAccessToken = useCallback(() => {
    clearStoredGmailToken();
    setGmailAccessTokenState(null);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setUserProfile(null);
        setProfileReady(true);
        clearStoredGmailToken();
        setGmailAccessTokenState(null);
        return;
      }

      setProfileReady(false);
      void syncUserProfile(nextUser, false).catch((err) => {
        console.error('Profile sync failed:', err);
      });
    });

    return unsubscribe;
  }, []);

  const syncedPrefsUidRef = useRef<string | null>(null);

  // Real-time listener on users/{uid} so role changes and disable flags take effect immediately
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid) {
      syncedPrefsUidRef.current = null;
      return;
    }

    const userDocRef = doc(db, 'users', uid);
    const unsubscribe = onSnapshot(
      userDocRef,
      (snapshot) => {
        if (snapshot.exists()) {
          const mapped = mapUserDoc(snapshot.id, snapshot.data());
          setUserProfile(mapped);
          if (syncedPrefsUidRef.current !== uid) {
            syncedPrefsUidRef.current = uid;
            if (mapped.preferredLanguage) {
              void changeAppLanguage(mapped.preferredLanguage);
            }
            setUseNativeNumerals(mapped.useNativeNumerals);
          }
        } else {
          setUserProfile(null);
        }
        setProfileReady(true);
      },
      (error) => {
        setProfileReady(true);
        try {
          handleFirestoreError(error, OperationType.GET, `users/${uid}`);
        } catch (err) {
          console.error('Failed to watch user profile:', err);
        }
      }
    );

    return unsubscribe;
  }, [authReady, uid]);

  const signInWithGoogle = useCallback(async (): Promise<{
    user: User;
    role: Role;
  } | null> => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const credential = await signInWithPopup(auth, googleProvider);
      const oauthCred = GoogleAuthProvider.credentialFromResult(credential);
      if (oauthCred?.accessToken) {
        updateGmailToken(oauthCred.accessToken);
      }
      const resolvedRole = await syncUserProfile(credential.user, true);
      return { user: credential.user, role: resolvedRole };
    } catch (error) {
      const friendly = mapFirebaseAuthError(error);
      if (friendly) {
        setAuthError(friendly);
      }
      return null;
    } finally {
      setIsSigningIn(false);
    }
  }, [updateGmailToken]);

  const signInWithEmail = useCallback(
    async (
      email: string,
      password: string
    ): Promise<{ user: User; role: Role } | null> => {
      setAuthError(null);
      setIsSigningIn(true);
      try {
        const credential = await signInWithEmailAndPassword(
          auth,
          email.trim(),
          password
        );
        const resolvedRole = await syncUserProfile(credential.user, true);
        return { user: credential.user, role: resolvedRole };
      } catch (error) {
        const friendly = mapFirebaseAuthError(error);
        if (friendly) {
          setAuthError(friendly);
        }
        return null;
      } finally {
        setIsSigningIn(false);
      }
    },
    []
  );

  const signUpWithEmail = useCallback(
    async (params: {
      fullName: string;
      email: string;
      password: string;
    }): Promise<{ user: User; role: Role } | null> => {
      setAuthError(null);
      setIsSigningIn(true);
      try {
        const trimmedName = params.fullName.trim();
        const credential = await createUserWithEmailAndPassword(
          auth,
          params.email.trim(),
          params.password
        );

        if (trimmedName) {
          try {
            await updateProfile(credential.user, { displayName: trimmedName });
          } catch (profileErr) {
            console.error('Failed to update Firebase Auth displayName:', profileErr);
          }
        }

        const resolvedRole = await syncUserProfile(
          credential.user,
          true,
          trimmedName || undefined
        );

        // Send verification email in the background without blocking onboarding
        void sendEmailVerification(credential.user).catch((verifyErr) => {
          console.error('Failed to send verification email:', verifyErr);
        });

        return { user: credential.user, role: resolvedRole };
      } catch (error) {
        const friendly = mapFirebaseAuthError(error);
        if (friendly) {
          setAuthError(friendly);
        }
        return null;
      } finally {
        setIsSigningIn(false);
      }
    },
    []
  );

  const sendPasswordReset = useCallback(async (email: string): Promise<boolean> => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return true;
    } catch (error) {
      const friendly = mapFirebaseAuthError(error);
      if (friendly) {
        setAuthError(friendly);
      }
      return false;
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const connectGmail = useCallback(async (): Promise<string | null> => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const provider = createGmailConsentProvider(auth.currentUser?.email);
      const credential = await signInWithPopup(auth, provider);
      const oauthCred = GoogleAuthProvider.credentialFromResult(credential);
      const token = oauthCred?.accessToken ?? null;
      updateGmailToken(token);
      await syncUserProfile(credential.user, true);
      return token;
    } catch (error) {
      const friendly = mapFirebaseAuthError(error);
      if (friendly) {
        setAuthError(friendly);
      }
      return null;
    } finally {
      setIsSigningIn(false);
    }
  }, [updateGmailToken]);

  const signOut = useCallback(async (): Promise<void> => {
    setAuthError(null);
    clearGmailAccessToken();
    await firebaseSignOut(auth);
  }, [clearGmailAccessToken]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const isBootstrapAdmin = isVerifiedGoogleBootstrapAdmin(user);
  const role: Role = isBootstrapAdmin ? 'admin' : (userProfile?.role ?? 'member');
  const kycStatus: KycStatus = isBootstrapAdmin
    ? 'approved'
    : (userProfile?.kycStatus ?? 'not_submitted');
  const isKycApproved = role === 'admin' || kycStatus === 'approved';
  const disabled = !isBootstrapAdmin && userProfile?.disabled === true;
  const loading = !authReady || (Boolean(user) && !profileReady) || isSigningIn;

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      userProfile,
      role,
      kycStatus,
      isKycApproved,
      disabled,
      loading,
      authReady,
      isSigningIn,
      authError,
      gmailAccessToken,
      hasGmailAccess: Boolean(gmailAccessToken),
      googleAccessToken: gmailAccessToken,
      hasGoogleSheetsAccess: Boolean(gmailAccessToken),
      signIn: signInWithGoogle,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      connectGmail,
      connectGoogleSheets: connectGmail,
      clearGmailAccessToken,
      clearGoogleAccessToken: clearGmailAccessToken,
      signOut,
      clearAuthError,
    }),
    [
      user,
      userProfile,
      role,
      kycStatus,
      isKycApproved,
      disabled,
      loading,
      authReady,
      isSigningIn,
      authError,
      gmailAccessToken,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      connectGmail,
      clearGmailAccessToken,
      signOut,
      clearAuthError,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return ctx;
}
