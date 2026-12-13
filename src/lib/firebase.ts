import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

export const TARGET_FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const TARGET_FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let storageInstance: FirebaseStorage | null = null;
let connectionTested = false;

export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

function initFirebaseApp(): boolean {
  if (appInstance && authInstance && dbInstance) return true;
  const apiKey = firebaseConfig.apiKey?.trim();
  if (!apiKey) return false;

  const existing = getApps().find((a) => a.name === '[DEFAULT]');
  appInstance = existing ?? initializeApp(firebaseConfig);
  authInstance = getAuth(appInstance);
  dbInstance = getFirestore(appInstance, firebaseConfig.firestoreDatabaseId);
  try {
    storageInstance = getStorage(appInstance);
  } catch {
    storageInstance = null;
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
        `Please check your Firebase configuration for project ${firebaseConfig.projectId} / database ${firebaseConfig.firestoreDatabaseId}.`
      );
    }
  }
}

// Initialize immediately using the provisioned firebase-applet-config.json
initFirebaseApp();

export async function ensureFirebaseReady(): Promise<boolean> {
  return initFirebaseApp();
}

export function isFirebaseConfigured(): boolean {
  return Boolean(appInstance && authInstance && dbInstance);
}

export function getFirebaseAuth(): Auth {
  if (!authInstance) {
    initFirebaseApp();
  }
  if (!authInstance) {
    throw new Error('Firebase Auth yapılandırması bulunamadı.');
  }
  return authInstance;
}

export function getFirestoreDb(): Firestore {
  if (!dbInstance) {
    initFirebaseApp();
  }
  if (!dbInstance) {
    throw new Error('Firestore bağlantısı hazır değil.');
  }
  return dbInstance;
}

export function getFirebaseStorageOrNull(): FirebaseStorage | null {
  if (!storageInstance) {
    initFirebaseApp();
  }
  return storageInstance;
}

export function getFirebaseAuthOrNull(): Auth | null {
  return authInstance;
}

export function getFirestoreDbOrNull(): Firestore | null {
  return dbInstance;
}
