import type { Criterion, DestinationMode, LatLng, RoutePoint } from './types';

export type PlaceType = 'home' | 'work' | 'custom';

export interface SavedPlace extends LatLng {
  id: string;
  label: string;
  type: PlaceType;
  icon: string;
  color: string;
  address: string;
  createdAt: number;
  updatedAt: number;
}

export interface SavedRoute {
  id: string;
  name: string;
  points: RoutePoint[];
  destinationMode: DestinationMode;
  returnToStart: boolean;
  criterion: Criterion;
  createdAt: number;
  updatedAt: number;
}

export interface RecentPlace extends LatLng {
  id: string;
  address: string;
  usedAt: number;
}

export const MAX_RECENTS = 10;

export const PLACE_PRESETS: Record<Exclude<PlaceType, 'custom'>, { label: string; icon: string; color: string }> = {
  home: { label: 'Casa', icon: '🏠', color: '#FF5C93' },
  work: { label: 'Trabajo', icon: '💼', color: '#8B5CF6' },
};

export const PLACE_COLORS = ['#FF5C93', '#8B5CF6', '#F59E0B', '#10B981', '#3B82F6', '#EF4444'];

/** Inserta un reciente al principio, sin duplicados cercanos, y corta en 10. */
export function pushRecent(list: RecentPlace[], item: RecentPlace): RecentPlace[] {
  const near = (a: LatLng, b: LatLng) => Math.abs(a.lat - b.lat) < 0.0002 && Math.abs(a.lng - b.lng) < 0.0002;
  return [item, ...list.filter((r) => !near(r, item))].slice(0, MAX_RECENTS);
}
