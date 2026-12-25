import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyDpiWnzlVhssMnrPWTlthPoAr7d5HNcxHc',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'care-sni-app.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'care-sni-app',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'care-sni-app.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '113722442883',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:113722442883:web:72958a039d1b0e3c5387b6',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
});
