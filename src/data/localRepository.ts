import { readJson, writeJson } from '../lib/storage';
import { pushRecent, type RecentPlace, type SavedPlace, type SavedRoute } from '../lib/userData';
import { emptyUserData, type UserData, type UserDataRepository } from './repository';

const KEYS = { places: 'rydeme:places', routes: 'rydeme:routes', recents: 'rydeme:recents' } as const;

export function readLocalData(): UserData {
  return {
    places: readJson<SavedPlace[]>(KEYS.places, []),
    routes: readJson<SavedRoute[]>(KEYS.routes, []),
    recents: readJson<RecentPlace[]>(KEYS.recents, []),
  };
}

export function hasLocalData(): boolean {
  const d = readLocalData();
  return d.places.length + d.routes.length + d.recents.length > 0;
}

export function clearLocalData(): void {
  for (const k of Object.values(KEYS)) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* nada */
    }
  }
}

export function createLocalRepository(): UserDataRepository {
  const listeners = new Set<(d: UserData) => void>();
  let data: UserData = typeof localStorage === 'undefined' ? emptyUserData : readLocalData();
  const commit = (next: UserData) => {
    data = next;
    writeJson(KEYS.places, next.places);
    writeJson(KEYS.routes, next.routes);
    writeJson(KEYS.recents, next.recents);
    listeners.forEach((l) => l(data));
  };
  const upsert = <T extends { id: string }>(list: T[], item: T) =>
    list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];

  return {
    kind: 'local',
    subscribe(cb) {
      listeners.add(cb);
      cb(data);
      return () => listeners.delete(cb);
    },
    async savePlace(p) {
      commit({ ...data, places: upsert(data.places, p) });
    },
    async deletePlace(id) {
      commit({ ...data, places: data.places.filter((p) => p.id !== id) });
    },
    async saveRoute(r) {
      commit({ ...data, routes: upsert(data.routes, r) });
    },
    async deleteRoute(id) {
      commit({ ...data, routes: data.routes.filter((r) => r.id !== id) });
    },
    async addRecent(r) {
      commit({ ...data, recents: pushRecent(data.recents, r) });
    },
  };
}
