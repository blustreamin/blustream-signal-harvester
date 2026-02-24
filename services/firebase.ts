
import { initializeApp } from 'firebase/app';
import { getFirestore, doc, getDoc, Firestore } from 'firebase/firestore';
import { logger } from './logger';

const firebaseConfig = {
  apiKey: "AIzaSyDNlpQRWVWsKhkQwnu1MYYy4FgogogSlwI",
  authDomain: "dev-mens-care-india.firebaseapp.com",
  projectId: "dev-mens-care-india",
  storageBucket: "dev-mens-care-india.firebasestorage.app",
  messagingSenderId: "631746929602",
  appId: "1:631746929602:web:de7098fb5ff02b2411ac5b"
};

let app;
let firestore: Firestore;
let isInitialized = false;

try {
  app = initializeApp(firebaseConfig);
  firestore = getFirestore(app);
  isInitialized = true;
} catch (e) {
  logger.log('ERROR', 'Firebase initialization failed', e);
}

export { firestore };
export const isFirebaseReady = isInitialized;

export async function testFirestoreConnection(): Promise<{ ok: boolean; message?: string }> {
  if (!isInitialized) return { ok: false, message: 'Firebase not initialized' };
  try {
    // Probe a valid document path to verify connectivity
    await getDoc(doc(firestore, "_meta", "connection_probe"));
    return { ok: true };
  } catch (e: any) {
    logger.log('WARN', 'Firestore connection probe failed', e);
    return { ok: false, message: e.message || String(e) };
  }
}
