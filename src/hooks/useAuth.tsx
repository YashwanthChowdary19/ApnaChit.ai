import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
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
  OperationType,
  setGmailAccessToken as storeGmailToken,
  syncUserProfile,
} from '../lib/firebase';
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
  signIn: () => Promise<{ user: User; role: Role } | null>;
  signInWithGoogle: () => Promise<{ user: User; role: Role } | null>;
  connectGmail: () => Promise<string | null>;
  clearGmailAccessToken: () => void;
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
      return 'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.';
    case 'auth/network-request-failed':
      return 'Network error while connecting to Google sign-in. Please check your connection and retry.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Google sign-in yet. Please check your Firebase Auth authorized domains.';
    case 'auth/operation-not-allowed':
      return 'Google sign-in is not enabled in the Firebase project settings.';
    default:
      return error instanceof Error
        ? error.message
        : 'Unable to complete Google sign-in right now. Please try again.';
  }
}

/**
 * Provides Firebase Auth user state plus real-time Firestore role/profile synchronization
 * and in-memory Google Workspace Gmail OAuth token management.
 * Note: The first admin is set manually in the Firebase console by editing users/{uid}.role to "admin".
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

  // Real-time listener on users/{uid} so role changes and disable flags take effect immediately
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid) {
      return;
    }

    const userDocRef = doc(db, 'users', uid);
    const unsubscribe = onSnapshot(
      userDocRef,
      (snapshot) => {
        if (snapshot.exists()) {
          setUserProfile(mapUserDoc(snapshot.id, snapshot.data()));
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

  const role: Role = userProfile?.role ?? 'member';
  const kycStatus: KycStatus = userProfile?.kycStatus ?? 'not_submitted';
  const isKycApproved = role === 'admin' || kycStatus === 'approved';
  const disabled = userProfile?.disabled === true;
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
      signIn: signInWithGoogle,
      signInWithGoogle,
      connectGmail,
      clearGmailAccessToken,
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
