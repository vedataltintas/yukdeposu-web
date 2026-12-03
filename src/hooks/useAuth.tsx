import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { apiFetch } from '@/lib/api';
import { auth, googleAuthProvider } from '@/lib/firebase';

export type AppRole = 'musteri' | 'tasiyici' | 'surucu' | 'admin';
export type AdminDepartment = string;

export interface DbUserProfile {
  id: number;
  uid: string;
  email: string;
  role: AppRole;
  department: AdminDepartment | null;
  fullName: string | null;
  phone: string | null;
  companyName: string | null;
  taxNo: string | null;
  taxOffice: string | null;
  address: string | null;
}

interface AuthContextValue {
  user: User | null;
  dbUser: DbUserProfile | null;
  role: AppRole | null;
  department: AdminDepartment | null;
  fullName: string | null;
  loading: boolean;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [dbUser, setDbUser] = useState<DbUserProfile | null>(null);
  const [loading, setLoading] = useState(true);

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
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        await fetchBackendProfile();
      } else {
        setDbUser(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [fetchBackendProfile]);

  const signInWithGoogle = async () => {
    await signInWithPopup(auth, googleAuthProvider);
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
    setDbUser(null);
  };

  const refreshProfile = async () => {
    if (auth.currentUser) {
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
        signInWithGoogle,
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
