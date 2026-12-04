import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';

export const TARGET_FIREBASE_PROJECT_ID = 'gen-lang-client-0309774494';
export const TARGET_FIRESTORE_DATABASE_ID =
  'ai-studio-android-ykdeposu-f8545bca-2c96-4f73-a259-36f9e29e0b31';

const BASE_FIREBASE_CONFIG = {
  authDomain: 'gen-lang-client-0309774494.firebaseapp.com',
  projectId: TARGET_FIREBASE_PROJECT_ID,
  storageBucket: 'gen-lang-client-0309774494.firebasestorage.app',
  messagingSenderId: '171186845993',
  appId: '1:171186845993:web:34196fb59aee53abc05f38',
};

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let readyPromise: Promise<boolean> | null = null;
let connectionTested = false;

export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

function initWithApiKey(apiKey: string): boolean {
  const trimmed = apiKey.trim();
  if (!trimmed) return false;

  if (!appInstance) {
    const existing = getApps().find((a) => a.name === '[DEFAULT]');
    appInstance =
      existing ??
      initializeApp({
        ...BASE_FIREBASE_CONFIG,
        apiKey: trimmed,
      });
    authInstance = getAuth(appInstance);
    dbInstance = getFirestore(appInstance, TARGET_FIRESTORE_DATABASE_ID);
  }

  if (!connectionTested && dbInstance) {
    connectionTested = true;
    void testConnection(dbInstance);
  }
  return true;
}

async function testConnection(db: Firestore) {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error(
        'Please check your Firebase configuration for project gen-lang-client-0309774494 / database ai-studio-android-ykdeposu-f8545bca-2c96-4f73-a259-36f9e29e0b31.'
      );
    }
  }
}

// Attempt eager initialization when VITE_FIREBASE_API_KEY is available at build/dev time
const buildTimeApiKey = (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined)?.trim() ?? '';
if (buildTimeApiKey) {
  initWithApiKey(buildTimeApiKey);
}

/**
 * Ensures Firebase SDK is initialized using either build-time VITE_FIREBASE_API_KEY
 * or runtime server environment variable FIREBASE_API_KEY (/api/public/firebase-config).
 */
export async function ensureFirebaseReady(): Promise<boolean> {
  if (appInstance && authInstance && dbInstance) return true;
  if (readyPromise) return readyPromise;

  readyPromise = (async () => {
    if (buildTimeApiKey) {
      return initWithApiKey(buildTimeApiKey);
    }
    try {
      const res = await fetch('/api/public/firebase-config');
      if (!res.ok) return false;
      const data = (await res.json()) as { apiKey?: string };
      if (data.apiKey) {
        return initWithApiKey(data.apiKey);
      }
      return false;
    } catch {
      return false;
    }
  })();

  const ok = await readyPromise;
  if (!ok) {
    readyPromise = null;
  }
  return ok;
}

export function isFirebaseConfigured(): boolean {
  return Boolean(appInstance && authInstance && dbInstance);
}

export function getFirebaseAuth(): Auth {
  if (!authInstance) {
    throw new Error(
      'Firebase API anahtarı tanımlı değil. Lütfen FIREBASE_API_KEY veya VITE_FIREBASE_API_KEY gizli değişkenini ekleyin.'
    );
  }
  return authInstance;
}

export function getFirestoreDb(): Firestore {
  if (!dbInstance) {
    throw new Error(
      'Firestore bağlantısı hazır değil. Lütfen FIREBASE_API_KEY veya VITE_FIREBASE_API_KEY gizli değişkenini ekleyin.'
    );
  }
  return dbInstance;
}

export function getFirebaseAuthOrNull(): Auth | null {
  return authInstance;
}

export function getFirestoreDbOrNull(): Firestore | null {
  return dbInstance;
}
