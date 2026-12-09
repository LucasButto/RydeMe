import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import { firebaseConfig, useEmulators } from './config';

export interface FirebaseServices {
  auth: Auth;
  db: Firestore;
}

let promise: Promise<FirebaseServices> | null = null;

/** Carga Firebase bajo demanda (no pesa en la carga inicial). */
export function getFirebase(): Promise<FirebaseServices> {
  promise ??= (async () => {
    const [{ initializeApp }, authMod, fsMod] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
      import('firebase/firestore'),
    ]);
    const app = initializeApp(firebaseConfig);
    const auth = authMod.getAuth(app);
    const db = fsMod.initializeFirestore(app, { ignoreUndefinedProperties: true });
    if (useEmulators) {
      authMod.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      fsMod.connectFirestoreEmulator(db, '127.0.0.1', 8080);
    }
    return { auth, db };
  })();
  return promise;
}
