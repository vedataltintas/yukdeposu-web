import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type ConfirmationResult,
  type RecaptchaVerifier,
  type User,
} from 'firebase/auth';
import { apiFetch } from '@/lib/api';
import {
  ensureFirebaseReady,
  getFirebaseAuth,
  getFirebaseAuthOrNull,
  googleAuthProvider,
} from '@/lib/firebase';
import { setPendingSignupProfile } from '@/lib/firestore-api';
import { buildDemoSignupPayload } from '@/lib/demo-signup';
import {
  clearStoredDemoSession,
  createDemoSession,
  createSyntheticDemoFirebaseUser,
  getStoredDemoSession,
  type DemoPersona,
  type DemoSessionRecord,
} from '@/lib/demo-session';

export type AppRole = 'musteri' | 'customer' | 'tasiyici' | 'company' | 'surucu' | 'driver' | 'admin';
export type SelectableRole = 'musteri' | 'tasiyici' | 'surucu';
export type AdminDepartment = string;

export interface DbUserProfile {
  id: string;
  uid: string;
  email: string;
  role: AppRole;
  companyId?: string | null;
  rating?: number | null;
  department: AdminDepartment | null;
  fullName: string | null;
  phone: string | null;
  companyName: string | null;
  taxNo: string | null;
  taxOffice: string | null;
  address: string | null;
  driverCode?: string | null;
  linkedDriverId?: string | null;
  pairedDeviceId?: string | null;
  fcmToken?: string | null;
  documentsVerified?: boolean;
  srcApproved?: boolean;
  psikoteknikApproved?: boolean;
  ruhsatK1K2Approved?: boolean;
  isCorporateVerified?: boolean;
  taxCertificateFileName?: string | null;
  taxCertificateUploadedAt?: string | null;
  bankAccountHolder?: string | null;
  bankName?: string | null;
  iban?: string | null;
}

interface AuthContextValue {
  user: User | null;
  dbUser: DbUserProfile | null;
  role: AppRole | null;
  department: AdminDepartment | null;
  fullName: string | null;
  loading: boolean;
  firebaseConfigured: boolean;
  isDemo: boolean;
  demoPersona: DemoPersona | null;
  demoBalanceTry: number | null;
  enterDemoMode: (persona: DemoPersona) => Promise<void>;
  exitDemoMode: () => Promise<void>;
  signInWithGoogle: (lang?: 'tr' | 'en') => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (params: {
    email: string;
    password: string;
    fullName: string;
    role: SelectableRole;
    lang?: 'tr' | 'en';
  }) => Promise<void>;
  sendPasswordReset: (email: string, lang?: 'tr' | 'en') => Promise<void>;
  sendPhoneOtp: (
    phoneE164: string,
    verifier: RecaptchaVerifier,
    lang?: 'tr' | 'en'
  ) => Promise<ConfirmationResult>;
  verifyPhoneOtp: (params: {
    confirmationResult: ConfirmationResult;
    code: string;
    fullName?: string;
    role?: SelectableRole;
    phoneE164?: string;
  }) => Promise<void>;
  signUpDemoAccount: (params: {
    role: SelectableRole;
    fullName?: string;
  }) => Promise<{ email: string; fullName: string; role: SelectableRole }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function trySilentAnonymousAuth(): void {
  void ensureFirebaseReady()
    .then((ready) => {
      if (!ready) return;
      const auth = getFirebaseAuthOrNull();
      if (auth && !auth.currentUser) {
        void signInAnonymously(auth).catch(() => {
          // Silent fallback: if Anonymous Auth is disabled in Firebase Console, Demo Mode still runs smoothly via sandbox
        });
      }
    })
    .catch(() => {});
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const initialDemo = getStoredDemoSession();
  const [demoSession, setDemoSession] = useState<DemoSessionRecord | null>(initialDemo);
  const [user, setUser] = useState<User | null>(() =>
    initialDemo ? createSyntheticDemoFirebaseUser(initialDemo.profile) : null
  );
  const [dbUser, setDbUser] = useState<DbUserProfile | null>(() =>
    initialDemo ? initialDemo.profile : null
  );
  const [loading, setLoading] = useState(!initialDemo);
  const [firebaseConfigured, setFirebaseConfigured] = useState(true);

  const fetchBackendProfile = useCallback(async () => {
    try {
      const profile = await apiFetch<DbUserProfile>('/api/auth/me');
      setDbUser(profile);
    } catch (err) {
      console.error('Failed to sync profile:', err);
      setDbUser(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    (async () => {
      const ready = await ensureFirebaseReady();
      if (!active) return;

      setFirebaseConfigured(ready);
      if (!ready) {
        setLoading(false);
        return;
      }

      const auth = getFirebaseAuth();
      if (getStoredDemoSession() && !auth.currentUser) {
        trySilentAnonymousAuth();
      }

      unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
        if (!active) return;

        // If a real (non-anonymous) user signs in, clear Demo Mode and load real profile
        if (firebaseUser && !firebaseUser.isAnonymous) {
          clearStoredDemoSession();
          setDemoSession(null);
          setUser(firebaseUser);
          await fetchBackendProfile();
          if (active) setLoading(false);
          return;
        }

        // If Demo Mode is active, preserve synthetic session and NEVER write to Firestore users collection
        const storedDemo = getStoredDemoSession();
        if (storedDemo) {
          setDemoSession(storedDemo);
          setUser(createSyntheticDemoFirebaseUser(storedDemo.profile));
          setDbUser(storedDemo.profile);
          if (active) setLoading(false);
          return;
        }

        // No demo session & no real user (ignore leftover anonymous token)
        if (firebaseUser?.isAnonymous) {
          void firebaseSignOut(auth).catch(() => {});
        }
        setUser(null);
        setDbUser(null);
        if (active) setLoading(false);
      });
    })();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [fetchBackendProfile]);

  const requireAuthInstance = async () => {
    const ready = await ensureFirebaseReady();
    setFirebaseConfigured(ready);
    if (!ready) {
      throw new Error(
        'Firebase API anahtarı bulunamadı. Lütfen ortam değişkeni olarak FIREBASE_API_KEY veya VITE_FIREBASE_API_KEY ekleyin.'
      );
    }
    return getFirebaseAuth();
  };

  const enterDemoMode = async (persona: DemoPersona) => {
    const auth = getFirebaseAuthOrNull();
    // If a real non-anonymous user was signed in, sign them out before entering demo sandbox
    if (auth?.currentUser && !auth.currentUser.isAnonymous) {
      await firebaseSignOut(auth).catch(() => {});
    }
    const record = createDemoSession(persona);
    setDemoSession(record);
    setUser(createSyntheticDemoFirebaseUser(record.profile));
    setDbUser(record.profile);
    setLoading(false);
    // Silently authenticate anonymously in background for read-only Firestore open load access
    trySilentAnonymousAuth();
  };

  const exitDemoMode = async () => {
    clearStoredDemoSession();
    setDemoSession(null);
    setUser(null);
    setDbUser(null);
    const auth = getFirebaseAuthOrNull();
    if (auth?.currentUser?.isAnonymous) {
      await firebaseSignOut(auth).catch(() => {});
    }
  };

  const signInWithGoogle = async (lang: 'tr' | 'en' = 'tr') => {
    clearStoredDemoSession();
    setDemoSession(null);
    const auth = await requireAuthInstance();
    auth.languageCode = lang;
    await signInWithPopup(auth, googleAuthProvider);
  };

  const signInWithEmail = async (email: string, password: string) => {
    clearStoredDemoSession();
    setDemoSession(null);
    const auth = await requireAuthInstance();
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const signUpWithEmail = async (params: {
    email: string;
    password: string;
    fullName: string;
    role: SelectableRole;
    lang?: 'tr' | 'en';
  }) => {
    clearStoredDemoSession();
    setDemoSession(null);
    const auth = await requireAuthInstance();
    if (params.lang) auth.languageCode = params.lang;
    const cleanName = params.fullName.trim();
    setPendingSignupProfile({
      fullName: cleanName,
      role: params.role,
    });
    try {
      const cred = await createUserWithEmailAndPassword(
        auth,
        params.email.trim(),
        params.password
      );
      if (cleanName) {
        await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
      }
      await fetchBackendProfile();
    } catch (err) {
      setPendingSignupProfile(null);
      throw err;
    }
  };

  const sendPasswordReset = async (email: string, lang: 'tr' | 'en' = 'tr') => {
    const auth = await requireAuthInstance();
    auth.languageCode = lang;
    await sendPasswordResetEmail(auth, email.trim());
  };

  const sendPhoneOtp = async (
    phoneE164: string,
    verifier: RecaptchaVerifier,
    lang: 'tr' | 'en' = 'tr'
  ) => {
    const auth = await requireAuthInstance();
    auth.languageCode = lang;
    return signInWithPhoneNumber(auth, phoneE164, verifier);
  };

  const verifyPhoneOtp = async (params: {
    confirmationResult: ConfirmationResult;
    code: string;
    fullName?: string;
    role?: SelectableRole;
    phoneE164?: string;
  }) => {
    clearStoredDemoSession();
    setDemoSession(null);
    const cleanName = params.fullName?.trim() || undefined;
    if (cleanName || params.role || params.phoneE164) {
      setPendingSignupProfile({
        fullName: cleanName,
        role: params.role,
        phone: params.phoneE164,
      });
    }
    try {
      const cred = await params.confirmationResult.confirm(params.code.trim());
      if (cleanName && !cred.user.displayName) {
        await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
      }
      await fetchBackendProfile();
    } catch (err) {
      setPendingSignupProfile(null);
      throw err;
    }
  };

  const signUpDemoAccount = async (params: {
    role: SelectableRole;
    fullName?: string;
  }) => {
    const payload = buildDemoSignupPayload(params.role, params.fullName);
    await signUpWithEmail(payload);
    return {
      email: payload.email,
      fullName: payload.fullName,
      role: payload.role,
    };
  };

  const signOut = async () => {
    clearStoredDemoSession();
    setDemoSession(null);
    const auth = getFirebaseAuthOrNull();
    if (auth?.currentUser) {
      await firebaseSignOut(auth).catch(() => {});
    }
    setUser(null);
    setDbUser(null);
  };

  const refreshProfile = async () => {
    const storedDemo = getStoredDemoSession();
    if (storedDemo) {
      setDemoSession(storedDemo);
      setDbUser(storedDemo.profile);
      return;
    }
    const auth = getFirebaseAuthOrNull();
    if (auth?.currentUser && !auth.currentUser.isAnonymous) {
      await fetchBackendProfile();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        dbUser,
        role: dbUser?.role ?? null,
        department: dbUser?.department ?? null,
        fullName: dbUser?.fullName ?? user?.displayName ?? null,
        loading,
        firebaseConfigured,
        isDemo: Boolean(demoSession?.isDemo),
        demoPersona: demoSession?.persona ?? null,
        demoBalanceTry: demoSession?.demoBalanceTry ?? null,
        enterDemoMode,
        exitDemoMode,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        sendPhoneOtp,
        verifyPhoneOtp,
        signUpDemoAccount,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
