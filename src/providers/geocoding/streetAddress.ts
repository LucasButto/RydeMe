import { withTimeout } from '../../lib/search/proximity';
import { haversine } from '../../lib/geo';
import type { LatLng } from '../../lib/types';

/**
 * Calle y altura ("San Juan 1426") del punto exacto donde se para.
 * Se usa como nombre de cada parada en Uber: el conductor ve la dirección, no un comercio cercano.
 * Photon reverse filtrado a direcciones (`layer=house`); si se sabe la calle de la parada,
 * solo vale una dirección sobre esa calle (en una esquina no se cruza a la otra).
 */
const BASE = 'https://photon.komoot.io';
const RADIUS_KM = 0.12;
const TIMEOUT_MS = 4000;

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** "Bv. Nicasio Oroño" y "Bulevar Nicasio Oroño" son la misma calle; "San Juan" y "Juan" no. */
export function sameStreet(a: string, b: string): boolean {
  const fa = fold(a);
  const fb = fold(b);
  if (!fa || !fb) return false;
  if (fa === fb) return true;
  const strip = (s: string) => s.replace(/^(bv|bulevar|boulevard|av|avenida|calle|pasaje|pje) /, '');
  const sa = strip(fa);
  const sb = strip(fb);
  return sa === sb || sa.endsWith(` ${sb}`) || sb.endsWith(` ${sa}`);
}

interface Feature {
  geometry?: { coordinates?: [number, number] };
  properties: { street?: string; housenumber?: string; city?: string; locality?: string; district?: string; state?: string };
}

/** Solo la altura: "1515  n" → "1515"; "1426 bis" y "1426 A" se mantienen. */
function houseNumber(raw: string | undefined): string | undefined {
  return /^\d+(\s?bis(?![a-z])|\s?[a-z](?![a-z]))?/i.exec(raw?.trim() ?? '')?.[0];
}

export interface NearestAddress extends LatLng {
  /** "San Juan 1439" */
  name: string;
  /** "San Juan 1439, Rosario, Santa Fe" */
  address: string;
  street: string;
}

/** La dirección con altura más cercana (Photon devuelve primero la más cercana). */
export function pickNearestAddress(features: Feature[]): NearestAddress | null {
  for (const f of features) {
    const street = f.properties.street?.trim();
    const n = houseNumber(f.properties.housenumber);
    const c = f.geometry?.coordinates;
    if (!street || !n || !c) continue;
    const name = `${street} ${n}`;
    const city = f.properties.city || f.properties.locality || f.properties.district;
    const address = [name, city, f.properties.state].filter(Boolean).join(', ');
    return { name, address, street, lat: c[1], lng: c[0] };
  }
  return null;
}

/** Más lejos que esto, el punto no se mueve a la dirección (solo toma su nombre y calle). */
export const MAX_SNAP_M = 60;

/** La dirección más cercana, solo si está a menos de MAX_SNAP_M del punto. */
export async function addressToSnap(p: LatLng, fetchImpl?: typeof fetch): Promise<NearestAddress | null> {
  const a = await nearestAddress(p, fetchImpl);
  return a && haversine(p, a) <= MAX_SNAP_M ? a : null;
}

/**
 * "Mi ubicación" y los pines se convierten en la dirección más cercana ("San Juan 1439"),
 * con sus coordenadas: quedan igual que si la dirección se hubiera escrito.
 */
export async function nearestAddress(
  p: LatLng,
  fetchImpl: typeof fetch = (...a) => fetch(...a),
): Promise<NearestAddress | null> {
  const t = withTimeout(undefined, TIMEOUT_MS);
  try {
    const url = `${BASE}/reverse?lat=${p.lat}&lon=${p.lng}&layer=house&radius=${RADIUS_KM}&limit=10`;
    const res = await fetchImpl(url, { signal: t.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as { features?: Feature[] };
    return pickNearestAddress(data.features ?? []);
  } catch {
    return null;
  } finally {
    t.cancel();
  }
}

export function pickStreetAddress(features: Feature[], street?: string): string | null {
  for (const f of features) {
    const s = f.properties.street?.trim();
    const n = houseNumber(f.properties.housenumber);
    if (!s || !n) continue;
    if (street && !sameStreet(s, street)) continue;
    return `${street || s} ${n}`;
  }
  return null;
}

const cache = new Map<string, Promise<string | null>>();

export function streetAddress(
  p: LatLng,
  street?: string,
  fetchImpl: typeof fetch = (...a) => fetch(...a),
): Promise<string | null> {
  const key = `${p.lat.toFixed(5)},${p.lng.toFixed(5)}|${street ?? ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const run = (async () => {
    const t = withTimeout(undefined, TIMEOUT_MS);
    try {
      const url = `${BASE}/reverse?lat=${p.lat}&lon=${p.lng}&layer=house&radius=${RADIUS_KM}&limit=15`;
      const res = await fetchImpl(url, { signal: t.signal });
      if (!res.ok) return null;
      const data = (await res.json()) as { features?: Feature[] };
      return pickStreetAddress(data.features ?? [], street);
    } catch {
      return null;
    } finally {
      t.cancel();
    }
  })();
  cache.set(key, run);
  // Si falla, que se pueda reintentar más tarde.
  void run.then((v) => v === null && cache.delete(key));
  return run;
}
