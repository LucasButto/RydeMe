import type { GeoFix } from '../hooks/useGeolocation';
import { newId } from '../lib/id';
import type { Suggestion } from '../lib/search/rankSuggestions';
import type { LatLng, RoutePoint } from '../lib/types';
import type { ReverseResult } from '../providers/geocoding';

export function pointFromSuggestion(s: Suggestion): RoutePoint {
  return {
    id: newId(),
    lat: s.lat,
    lng: s.lng,
    name: s.name,
    address: s.address,
    source: s.kind === 'saved' ? 'saved' : s.kind === 'recent' ? 'recent' : 'search',
    icon: s.kind === 'saved' ? s.icon : s.streets ? '🚦' : undefined,
    // Una esquina para sobre la primera calle que escribiste: "San Juan y Francia" → San Juan,
    // "Francia y San Juan" → Francia. Después se puede cambiar con "Parar sobre".
    ...(s.streets ? { streets: s.streets, ...(s.streets[0] ? { via: s.streets[0] } : {}) } : {}),
    // Una dirección ("San Juan 1405") se para sobre su calle, aunque la esquina quede cerca.
    ...(!s.streets && s.street ? { via: s.street } : {}),
  };
}

/** "Mi ubicación" congelada en el momento de uso. */
export function pointFromFix(fix: GeoFix, place: ReverseResult | null, owner?: string | null): RoutePoint {
  const coords = `${fix.lat.toFixed(5)}, ${fix.lng.toFixed(5)}`;
  return {
    id: newId(),
    lat: fix.lat,
    lng: fix.lng,
    name: place?.name ?? coords,
    address: place?.address ?? coords,
    source: 'geo',
    icon: '📍',
    capturedAt: Date.now(),
    owner: owner ?? undefined,
    accuracy: Math.round(fix.accuracy),
    // Se para sobre la calle de la dirección (si estás sobre San Juan, no sobre la que cruza).
    ...(place?.street ? { via: place.street } : {}),
  };
}

export function pointFromPin(p: LatLng): RoutePoint {
  const coords = `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;
  return { id: newId(), lat: p.lat, lng: p.lng, name: 'Punto en el mapa', address: coords, source: 'pin', icon: '📌' };
}
