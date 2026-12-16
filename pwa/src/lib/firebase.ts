import { initializeApp, getApps, getApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { 
  connectFirestoreEmulator,
  initializeFirestore, 
  getFirestore, 
  persistentLocalCache, 
  persistentMultipleTabManager 
} from 'firebase/firestore';
import { connectStorageEmulator, getStorage } from 'firebase/storage';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyAfMYwWD0JskbvaFAXIG03lOxX1F5EBR8Q",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "haqooq-a3e91.firebaseapp.com",
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL || "https://haqooq-a3e91-default-rtdb.firebaseio.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "haqooq-a3e91",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "haqooq-a3e91.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "99158635959",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:99158635959:web:3cc560b4cb2130d574e432"
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

export const auth = getAuth(app);

let db: ReturnType<typeof getFirestore>;
try {
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager()
    }),
    ignoreUndefinedProperties: true
  });
} catch (e) {
  db = getFirestore(app);
}

export { db };
export const storage = getStorage(app);
export const functions = getFunctions(app);
if (import.meta.env.DEV && firebaseConfig.projectId === 'demo-haqooq') {
  connectAuthEmulator(auth, 'http://127.0.0.1:19099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 18085);
  connectFunctionsEmulator(functions, '127.0.0.1', 15001);
  connectStorageEmulator(storage, '127.0.0.1', 19199);
}
export default app;
