import type { Firestore } from 'firebase/firestore';
import { MAX_RECENTS, type RecentPlace, type SavedPlace, type SavedRoute } from '../lib/userData';
import type { RoutePoint } from '../lib/types';
import { emptyUserData, type UserData, type UserDataRepository } from './repository';

type FS = typeof import('firebase/firestore');

/** Saca `undefined` y deja solo los campos que aceptan las reglas. */
function cleanPoint(p: RoutePoint): Record<string, unknown> {
  return Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined));
}

export function placeDoc(p: SavedPlace) {
  return {
    label: p.label,
    type: p.type,
    icon: p.icon,
    color: p.color,
    lat: p.lat,
    lng: p.lng,
    address: p.address,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export function routeDoc(r: SavedRoute) {
  return {
    name: r.name,
    points: r.points.map(cleanPoint),
    destinationMode: r.destinationMode,
    returnToStart: r.returnToStart,
    criterion: r.criterion,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

export function recentDoc(r: RecentPlace) {
  return { lat: r.lat, lng: r.lng, address: r.address, usedAt: r.usedAt };
}

/** Datos bajo users/{uid}: places, routes y recents. */
export function createFirestoreRepository(fs: FS, db: Firestore, uid: string): UserDataRepository {
  const col = (name: string) => fs.collection(db, 'users', uid, name);
  const d = (name: string, id: string) => fs.doc(db, 'users', uid, name, id);
  let recentsCache: RecentPlace[] = [];

  return {
    kind: 'cloud',
    subscribe(cb) {
      let data: UserData = emptyUserData;
      const emit = (patch: Partial<UserData>) => {
        data = { ...data, ...patch };
        cb(data);
      };
      const unsubs = [
        fs.onSnapshot(col('places'), (snap) =>
          emit({ places: snap.docs.map((x) => ({ id: x.id, ...(x.data() as Omit<SavedPlace, 'id'>) })) }),
        ),
        fs.onSnapshot(fs.query(col('routes'), fs.orderBy('updatedAt', 'desc')), (snap) =>
          emit({ routes: snap.docs.map((x) => ({ id: x.id, ...(x.data() as Omit<SavedRoute, 'id'>) })) }),
        ),
        fs.onSnapshot(fs.query(col('recents'), fs.orderBy('usedAt', 'desc'), fs.limit(MAX_RECENTS)), (snap) => {
          recentsCache = snap.docs.map((x) => ({ id: x.id, ...(x.data() as Omit<RecentPlace, 'id'>) }));
          emit({ recents: recentsCache });
        }),
      ];
      cb(data);
      return () => unsubs.forEach((u) => u());
    },
    savePlace: (p) => fs.setDoc(d('places', p.id), placeDoc(p)),
    deletePlace: (id) => fs.deleteDoc(d('places', id)),
    saveRoute: (r) => fs.setDoc(d('routes', r.id), routeDoc(r)),
    deleteRoute: (id) => fs.deleteDoc(d('routes', id)),
    async addRecent(r) {
      const near = recentsCache.filter(
        (x) => x.id !== r.id && Math.abs(x.lat - r.lat) < 0.0002 && Math.abs(x.lng - r.lng) < 0.0002,
      );
      await Promise.all(near.map((x) => fs.deleteDoc(d('recents', x.id))));
      await fs.setDoc(d('recents', r.id), recentDoc(r));
      // Deja solo los últimos 10.
      const extra = [r, ...recentsCache.filter((x) => !near.includes(x) && x.id !== r.id)].slice(MAX_RECENTS);
      await Promise.all(extra.map((x) => fs.deleteDoc(d('recents', x.id))));
    },
  };
}

/** Crea users/{uid} si no existe. */
export async function ensureUserDoc(
  fs: FS,
  db: Firestore,
  user: { uid: string; displayName: string | null; photoURL: string | null },
) {
  const ref = fs.doc(db, 'users', user.uid);
  const snap = await fs.getDoc(ref);
  if (!snap.exists()) {
    await fs.setDoc(ref, {
      displayName: user.displayName?.slice(0, 100) ?? null,
      photoURL: user.photoURL?.slice(0, 500) ?? null,
      createdAt: Date.now(),
    });
  }
}

/** Pasa los datos locales a la cuenta. */
export async function migrateToCloud(repo: UserDataRepository, local: UserData): Promise<void> {
  await Promise.all([...local.places.map((p) => repo.savePlace(p)), ...local.routes.map((r) => repo.saveRoute(r))]);
  for (const r of [...local.recents].reverse()) await repo.addRecent(r);
}
