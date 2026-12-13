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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [dbUser, setDbUser] = useState<DbUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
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
      unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
        if (!active) return;
        setUser(firebaseUser);
        if (firebaseUser) {
          await fetchBackendProfile();
        } else {
          setDbUser(null);
        }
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

  const signInWithGoogle = async (lang: 'tr' | 'en' = 'tr') => {
    const auth = await requireAuthInstance();
    auth.languageCode = lang;
    await signInWithPopup(auth, googleAuthProvider);
  };

  const signInWithEmail = async (email: string, password: string) => {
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
    const auth = getFirebaseAuthOrNull();
    if (auth) {
      await firebaseSignOut(auth);
    }
    setDbUser(null);
  };

  const refreshProfile = async () => {
    const auth = getFirebaseAuthOrNull();
    if (auth?.currentUser) {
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
