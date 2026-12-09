import type { Candidate, Coord } from './types.js';

/**
 * Elección de "dónde parar" para cada punto.
 *
 * El servicio de rutas engancha cada punto a la calle más cercana. En una esquina eso puede
 * ser la calle "equivocada": si la parada queda a 9 m de Corrientes (mano única) y a 33 m de
 * San Juan, el auto tiene que dar la vuelta a la manzana para entrar por Corrientes, aunque
 * podría dejar al pasajero en la esquina yendo derecho por San Juan.
 *
 * Por eso, para cada punto se sondean posiciones alrededor (centro + 8 direcciones), se
 * enganchan a la red de calles y se arma una lista de calles candidatas. El optimizador
 * después elige, junto con el orden, sobre qué calle conviene parar.
 */

/** Distancia de las posiciones de sondeo alrededor del punto. */
export const PROBE_OFFSET_M = 22;
/** Radio para considerar una calle "en la esquina" del punto (elección automática): ~1/3 de una cuadra. */
export const AUTO_RADIUS_M = 45;
/** Radio cuando el usuario eligió la calle: se la busca un poco más lejos. */
export const VIA_RADIUS_M = 70;
/**
 * Distancia mínima entre la parada y cualquier otra calle. Pegada a un cruce, la parada podría
 * quedar enganchada a cualquiera de las dos calles (en RydeMe, en Uber o en Google Maps), y
 * cada app elegiría distinto. A 20 m del cruce no hay duda de sobre qué calle está.
 */
export const CLEAR_M = 20;
export const MAX_CANDIDATES = 3;
export const PROBES_PER_POINT = 9;

const R = 6_371_008.8;
const rad = (d: number) => (d * Math.PI) / 180;

export function distanceM(a: Coord, b: Coord): number {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function foldStreet(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** ¿El nombre de la calle corresponde a la elegida? ("San Juan" ≈ "Calle San Juan"). */
export function streetMatches(street: string, via: string): boolean {
  const a = foldStreet(street);
  const b = foldStreet(via);
  return !!a && !!b && (a === b || a.includes(b) || b.includes(a));
}

/** Centro + 8 posiciones alrededor, a PROBE_OFFSET_M. */
export function probeLocations(p: Coord): Coord[] {
  const dLat = PROBE_OFFSET_M / 111_320;
  const dLng = PROBE_OFFSET_M / (111_320 * Math.cos(rad(p.lat)));
  const out: Coord[] = [{ lat: p.lat, lng: p.lng }];
  for (const [y, x] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [0.7, 0.7],
    [0.7, -0.7],
    [-0.7, 0.7],
    [-0.7, -0.7],
  ] as const) {
    out.push({ lat: p.lat + y * dLat, lng: p.lng + x * dLng });
  }
  return out;
}

export interface Snapped {
  lat: number;
  lng: number;
  name: string;
}

interface Local {
  x: number;
  y: number;
}

/** Coordenadas planas en metros alrededor de un origen (alcanza para unas decenas de metros). */
function toLocal(origin: Coord, p: Coord): Local {
  return {
    x: rad(p.lng - origin.lng) * R * Math.cos(rad(origin.lat)),
    y: rad(p.lat - origin.lat) * R,
  };
}

/**
 * Distancia de un lugar a otra calle, estimada con los puntos enganchados a esa calle: a la
 * recta que pasa por los dos más separados (si están a 8 m o más) o, si no, al punto más cercano.
 */
function distanceToStreet(origin: Coord, c: Coord, street: Coord[]): number {
  const q = toLocal(origin, c);
  const pts = street.map((s) => toLocal(origin, s));
  let a: Local | null = null;
  let b: Local | null = null;
  let span = 0;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const d = Math.hypot(pts[i]!.x - pts[j]!.x, pts[i]!.y - pts[j]!.y);
      if (d > span) [a, b, span] = [pts[i]!, pts[j]!, d];
    }
  }
  if (a && b && span >= 8) {
    return Math.abs((b.x - a.x) * (a.y - q.y) - (a.x - q.x) * (b.y - a.y)) / span;
  }
  return Math.min(...pts.map((p) => Math.hypot(p.x - q.x, p.y - q.y)));
}

interface StreetOption {
  c: Candidate;
  /** Distancia del punto a la calle (al lugar enganchado más cercano). */
  near: number;
  /** El lugar elegido queda pegado a otra calle (no se encontró uno despejado). */
  ambiguous: boolean;
}

/**
 * Arma las calles candidatas de un punto a partir de las posiciones enganchadas.
 *
 * Para cada calle se elige el lugar enganchado más cercano al punto que esté a CLEAR_M o más de
 * las otras calles. Así, un punto a mitad de cuadra queda donde lo puso el usuario, y uno en una
 * esquina se corre lo justo sobre cada calle para que no haya dudas de dónde para.
 */
export function pickCandidates(point: Coord, index: number, snapped: (Snapped | null)[]): Candidate[] {
  const groups = new Map<string, { name: string; snaps: { s: Snapped; d: number }[] }>();
  for (const s of snapped) {
    if (!s) continue;
    const d = distanceM(point, s);
    if (d > VIA_RADIUS_M) continue;
    const key = foldStreet(s.name);
    const g = groups.get(key) ?? { name: s.name, snaps: [] };
    g.snaps.push({ s, d });
    groups.set(key, g);
  }
  // Calles sin nombre (estacionamientos, pasajes internos) solo si no hay otra cosa.
  let keys = [...groups.keys()];
  if (keys.some((k) => k)) keys = keys.filter((k) => k);

  const options: StreetOption[] = keys.map((key) => {
    const g = groups.get(key)!;
    const others = keys.filter((k) => k !== key).map((k) => groups.get(k)!.snaps.map((x) => x.s));
    const scored = g.snaps.map((x) => ({
      ...x,
      clear: others.length ? Math.min(...others.map((o) => distanceToStreet(point, x.s, o))) : Infinity,
    }));
    const clearOnes = scored.filter((x) => x.clear >= CLEAR_M);
    const pick = clearOnes.length
      ? clearOnes.reduce((best, x) => (x.d < best.d ? x : best))
      : scored.reduce((best, x) => (x.clear > best.clear ? x : best));
    return {
      c: { point: index, lat: pick.s.lat, lng: pick.s.lng, street: g.name },
      near: Math.min(...g.snaps.map((x) => x.d)),
      ambiguous: !clearOnes.length,
    };
  });
  options.sort((a, b) => a.near - b.near);

  const chosen = point.via ? options.filter((x) => streetMatches(x.c.street, point.via!)) : [];
  // Sin calle elegida (o si no se encontró): las calles de la esquina, por cercanía, más la
  // calle a la que el servicio de rutas engancharía el punto (así nunca queda peor que antes).
  const center = snapped[0];
  const defaultKey = center && distanceM(point, center) <= VIA_RADIUS_M ? foldStreet(center.name) : null;
  let list = chosen.length
    ? chosen
    : options.filter((x) => x.near <= AUTO_RADIUS_M || foldStreet(x.c.street) === defaultKey);
  // Una parada pegada al cruce no se ofrece si hay otra calle con un lugar despejado.
  if (!chosen.length && list.some((x) => !x.ambiguous)) list = list.filter((x) => !x.ambiguous);
  const out = list.slice(0, MAX_CANDIDATES).map((x) => x.c);
  return out.length ? out : [{ point: index, lat: point.lat, lng: point.lng, street: '' }];
}
