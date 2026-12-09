import type { RecentPlace, SavedPlace, SavedRoute } from '../lib/userData';

export interface UserData {
  places: SavedPlace[];
  routes: SavedRoute[];
  recents: RecentPlace[];
}

export const emptyUserData: UserData = { places: [], routes: [], recents: [] };

/** Dónde se guardan los datos del usuario: localStorage (sin login) o Firestore (con login). */
export interface UserDataRepository {
  kind: 'local' | 'cloud';
  subscribe(cb: (data: UserData) => void): () => void;
  savePlace(place: SavedPlace): Promise<void>;
  deletePlace(id: string): Promise<void>;
  saveRoute(route: SavedRoute): Promise<void>;
  deleteRoute(id: string): Promise<void>;
  addRecent(recent: RecentPlace): Promise<void>;
}
