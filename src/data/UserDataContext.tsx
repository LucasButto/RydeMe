import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Auth } from 'firebase/auth';
import { firebaseEnabled } from '../firebase/config';
import { getFirebase } from '../firebase';
import type { RecentPlace, SavedPlace, SavedRoute } from '../lib/userData';
import { clearLocalData, createLocalRepository, hasLocalData, readLocalData } from './localRepository';
import { emptyUserData, type UserData, type UserDataRepository } from './repository';

export interface AppUser {
  uid: string;
  displayName: string | null;
  photoURL: string | null;
}

interface Ctx extends UserData {
  firebaseEnabled: boolean;
  user: AppUser | null;
  authReady: boolean;
  storage: 'local' | 'cloud';
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  savePlace(p: SavedPlace): Promise<void>;
  deletePlace(id: string): Promise<void>;
  saveRoute(r: SavedRoute): Promise<void>;
  deleteRoute(id: string): Promise<void>;
  addRecent(r: RecentPlace): Promise<void>;
  /** Hay datos locales para pasar a la cuenta recién iniciada. */
  migrationPending: boolean;
  migrate(): Promise<void>;
  dismissMigration(): void;
}

const UserDataCtx = createContext<Ctx | null>(null);

export function UserDataProvider({ children }: { children: ReactNode }) {
  const localRepo = useMemo(() => createLocalRepository(), []);
  const [repo, setRepo] = useState<UserDataRepository>(localRepo);
  const [data, setData] = useState<UserData>(emptyUserData);
  const [user, setUser] = useState<AppUser | null>(null);
  const [authReady, setAuthReady] = useState(!firebaseEnabled);
  const [migrationPending, setMigrationPending] = useState(false);
  const cloudRepo = useRef<UserDataRepository | null>(null);

  useEffect(() => repo.subscribe(setData), [repo]);

  // Escucha el estado de login solo si Firebase está habilitado (carga diferida).
  useEffect(() => {
    if (!firebaseEnabled) return;
    let unsub: (() => void) | undefined;
    let cancelled = false;
    const start = async () => {
      try {
        const [{ auth, db }, authMod, fs, repoMod] = await Promise.all([
          getFirebase(),
          import('firebase/auth'),
          import('firebase/firestore'),
          import('./firestoreRepository'),
        ]);
        if (cancelled) return;
        unsub = authMod.onAuthStateChanged(auth, (u) => {
          setAuthReady(true);
          if (!u) {
            setUser(null);
            cloudRepo.current = null;
            setRepo(localRepo);
            setMigrationPending(false);
            return;
          }
          const appUser = { uid: u.uid, displayName: u.displayName, photoURL: u.photoURL };
          setUser(appUser);
          const r = repoMod.createFirestoreRepository(fs, db, u.uid);
          cloudRepo.current = r;
          setRepo(r);
          repoMod.ensureUserDoc(fs, db, appUser).catch(() => undefined);
          setMigrationPending(hasLocalData());
        });
      } catch {
        setAuthReady(true);
      }
    };
    // No bloquea la primera pintura.
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
    if (idle) idle(() => void start());
    else setTimeout(() => void start(), 300);
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [localRepo]);

  // Firebase Auth ya cargado antes del clic: la ventana de Google tiene que abrirse en el mismo
  // clic. Si antes se espera una carga, el navegador la trata como un popup no pedido y la bloquea.
  const authLoaded = useRef<{ auth: Auth; mod: typeof import('firebase/auth') } | null>(null);
  useEffect(() => {
    if (!firebaseEnabled) return;
    void Promise.all([getFirebase(), import('firebase/auth')])
      .then(([{ auth }, mod]) => {
        authLoaded.current = { auth, mod };
      })
      .catch(() => undefined);
  }, []);

  const signIn = useCallback(async () => {
    // Sin ningún `await` antes del popup (ver arriba).
    let ready = authLoaded.current;
    if (!ready) {
      const [{ auth }, mod] = await Promise.all([getFirebase(), import('firebase/auth')]);
      ready = { auth, mod };
    }
    const provider = new ready.mod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await ready.mod.signInWithPopup(ready.auth, provider);
    } catch (err) {
      // Si igual se bloquea el popup, se inicia sesión en la misma pestaña.
      if ((err as { code?: string }).code === 'auth/popup-blocked') {
        await ready.mod.signInWithRedirect(ready.auth, provider);
        return;
      }
      throw err;
    }
  }, []);

  const signOut = useCallback(async () => {
    const [{ auth }, authMod] = await Promise.all([getFirebase(), import('firebase/auth')]);
    await authMod.signOut(auth);
  }, []);

  const migrate = useCallback(async () => {
    const target = cloudRepo.current;
    if (!target) return;
    const { migrateToCloud } = await import('./firestoreRepository');
    await migrateToCloud(target, readLocalData());
    clearLocalData();
    setMigrationPending(false);
  }, []);

  const value: Ctx = {
    ...data,
    firebaseEnabled,
    user,
    authReady,
    storage: repo.kind,
    signIn,
    signOut,
    savePlace: (p) => repo.savePlace(p),
    deletePlace: (id) => repo.deletePlace(id),
    saveRoute: (r) => repo.saveRoute(r),
    deleteRoute: (id) => repo.deleteRoute(id),
    addRecent: (r) => repo.addRecent(r),
    migrationPending,
    migrate,
    dismissMigration: () => setMigrationPending(false),
  };
  return <UserDataCtx.Provider value={value}>{children}</UserDataCtx.Provider>;
}

export function useUserData(): Ctx {
  const c = useContext(UserDataCtx);
  if (!c) throw new Error('useUserData fuera de UserDataProvider');
  return c;
}
