import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { streetMatches } from './candidates.js';
import type { Candidate, Coord } from './types.js';

/**
 * Paradas lejos de las esquinas.
 *
 * Uber no usa la coordenada exacta que le pasamos: busca el comercio o la dirección más
 * cercana en su propio mapa y pone la parada en la puerta de ese lugar. Cerca de una esquina,
 * ese lugar suele ser el local de la esquina, con la puerta sobre la otra calle: la parada
 * "San Juan 1423" (a 36 m de Corrientes) terminaba sobre Corrientes, y "San Juan 1439"
 * (a 55 m) quedaba bien.
 *
 * Por eso cada parada se corre sobre su misma calle y su misma cuadra hasta quedar a
 * CORNER_CLEAR_M de los cruces (o a mitad de cuadra, si la cuadra es más corta).
 * El trazado de las calles sale de los tiles vectoriales de OpenFreeMap (los que dibuja el mapa).
 *
 * Esquinas ("San Juan y Francia", parar sobre San Juan): la parada queda sobre San Juan **antes**
 * del cruce, del lado desde el que llega el auto si la calle es mano única. Nunca del otro lado:
 * el auto no tiene que cruzar Francia para dejarte. Las avenidas con dos manos separadas
 * (bulevares) cuentan como un solo cruce. Si la calle es doble mano, se ofrecen los dos lados (cada uno
 * antes del cruce) y el optimizador elige el lado por el que llega la ruta.
 */

/** Distancia mínima entre una parada y el cruce más cercano sobre su calle. */
export const CORNER_CLEAR_M = 55;
/** Nunca se corre una parada más que esto. */
export const MAX_SHIFT_M = 60;
/** Más lejos que esto de su calle, no se confía en el trazado y la parada no se toca. */
const MAX_OFF_STREET_M = 25;
/** Cruces que se tienen en cuenta alrededor de la parada. */
const SEARCH_M = 250;
/** Tolerancia para cruces en T (la calle transversal termina justo antes de la línea). */
const T_TOLERANCE_M = 6;
/** Un punto a menos de esto de un cruce de su calle es una esquina. */
export const AT_CROSSING_M = 15;
/** Cruces con la misma calle a menos de esto son uno solo (las dos manos de un bulevar). */
const SAME_CROSSING_M = 45;
/** En una esquina, nunca se corre la parada más que esto. */
const MAX_CORNER_SHIFT_M = 150;

export interface StreetLine {
  name: string;
  pts: Coord[];
  /**
   * Tramo de mano única (capa `transportation`, sin nombre): `pts` va en el sentido del tránsito.
   * Solo se usa para saber hacia dónde circula la calle de la parada.
   */
  oneway?: boolean;
}

/** Devuelve las calles con nombre alrededor de los lugares pedidos. */
export type StreetSource = (around: Coord[]) => Promise<StreetLine[]>;

type V = [number, number];

const R = 6_371_008.8;
const rad = (d: number) => (d * Math.PI) / 180;

function frame(origin: Coord) {
  const kx = rad(1) * R * Math.cos(rad(origin.lat));
  const ky = rad(1) * R;
  return {
    to: (p: Coord): V => [(p.lng - origin.lng) * kx, (p.lat - origin.lat) * ky],
    from: ([x, y]: V): Coord => ({ lat: origin.lat + y / ky, lng: origin.lng + x / kx }),
  };
}

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1];
const cross = (a: V, b: V) => a[0] * b[1] - a[1] * b[0];
const len = (a: V) => Math.hypot(a[0], a[1]);

/** Punto más cercano a `p` sobre el segmento ab, y a qué distancia. */
function closestOnSegment(p: V, a: V, b: V): { at: V; d: number } {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0;
  const at: V = [a[0] + t * ab[0], a[1] + t * ab[1]];
  return { at, d: len(sub(p, at)) };
}

/** Cruce de los segmentos ab y cd, con tolerancia en metros en los extremos (cruces en T). */
function segmentCross(a: V, b: V, c: V, d: V): V | null {
  const r = sub(b, a);
  const s = sub(d, c);
  const den = cross(r, s);
  if (Math.abs(den) < 1e-9) return null;
  const t = cross(sub(c, a), s) / den;
  const u = cross(sub(c, a), r) / den;
  const tolT = T_TOLERANCE_M / (len(r) || 1);
  const tolU = T_TOLERANCE_M / (len(s) || 1);
  if (t < -tolT || t > 1 + tolT || u < -tolU || u > 1 + tolU) return null;
  return [a[0] + t * r[0], a[1] + t * r[1]];
}

/**
 * Corre una parada sobre su calle para que quede a CORNER_CLEAR_M de los cruces (o a mitad
 * de cuadra si la cuadra es más corta). Si no se puede saber dónde están los cruces, no la toca.
 * En una esquina doble mano devuelve el lado más cercano (ver `cornerCandidates`).
 */
export function moveFromCorners(c: Candidate, streets: StreetLine[], origin?: Coord): Candidate {
  return cornerCandidates(c, streets, origin)[0]!;
}

/**
 * Como `moveFromCorners`, pero en una esquina de calle doble mano devuelve los dos lados del
 * cruce (primero el más cercano a `c`; el otro, marcado `alt`).
 */
export function cornerCandidates(c: Candidate, streets: StreetLine[], origin?: Coord): Candidate[] {
  if (!c.street) return [c];
  const f = frame(c);
  const near = (l: V[]) => l.some((p) => len(p) <= SEARCH_M + 100);
  const own: V[][] = [];
  const others: { name: string; line: V[] }[] = [];
  const oneways: V[][] = [];
  for (const s of streets) {
    const line = s.pts.map(f.to);
    if (line.length < 2 || !near(line)) continue;
    if (s.oneway) oneways.push(line);
    else if (streetMatches(s.name, c.street)) own.push(line);
    else others.push({ name: s.name, line });
  }
  if (!own.length) return [c];

  // Dirección de la calle en la parada: el tramo más cercano.
  let best: { d: number; dir: V } | null = null;
  for (const line of own) {
    for (let i = 0; i < line.length - 1; i++) {
      const { d } = closestOnSegment([0, 0], line[i]!, line[i + 1]!);
      const seg = sub(line[i + 1]!, line[i]!);
      if (len(seg) > 0.5 && (!best || d < best.d)) best = { d, dir: [seg[0] / len(seg), seg[1] / len(seg)] };
    }
  }
  if (!best || best.d > MAX_OFF_STREET_M) return [c];
  const u = best.dir;

  // Cruces de la calle con otras calles, medidos a lo largo de la calle desde la parada.
  const crossings: { name: string; along: number }[] = [];
  for (const a of own) {
    for (let i = 0; i < a.length - 1; i++) {
      for (const b of others) {
        for (let j = 0; j < b.line.length - 1; j++) {
          const x = segmentCross(a[i]!, a[i + 1]!, b.line[j]!, b.line[j + 1]!);
          if (!x || len(x) > SEARCH_M || Math.abs(cross(u, x)) > MAX_OFF_STREET_M) continue;
          crossings.push({ name: b.name, along: dot(x, u) });
        }
      }
    }
  }

  const sides = cornerShift(crossings, u, oneways, origin ? f.to(origin) : null);
  let shifts: number[];
  if (sides) {
    // El lado más cercano primero (en doble mano, el otro queda como alternativa).
    shifts = [...sides].sort((a, b) => Math.abs(a) - Math.abs(b));
  } else {
    let behind = Infinity;
    let ahead = Infinity;
    for (const { along } of crossings) {
      if (along >= 0) ahead = Math.min(ahead, along);
      else behind = Math.min(behind, -along);
    }
    // Corrimiento mínimo que deja la parada a CORNER_CLEAR_M de los dos cruces.
    const lo = CORNER_CLEAR_M - behind;
    const hi = ahead - CORNER_CLEAR_M;
    // Si la cuadra alcanza, lo justo (0 si ya está bien); si es corta, a mitad de cuadra.
    const t = lo <= hi ? Math.max(lo, Math.min(0, hi)) : (ahead - behind) / 2;
    shifts = [Math.max(-MAX_SHIFT_M, Math.min(MAX_SHIFT_M, t))];
  }

  return shifts.map((t, i) => {
    const alt = i > 0 ? { alt: true as const } : {};
    if (Math.abs(t) < 1) return { ...c, ...alt };
    // El lugar nuevo, apoyado sobre el trazado de la calle.
    const target: V = [t * u[0], t * u[1]];
    let on: { at: V; d: number } | null = null;
    for (const line of own) {
      for (let k = 0; k < line.length - 1; k++) {
        const p = closestOnSegment(target, line[k]!, line[k + 1]!);
        if (!on || p.d < on.d) on = p;
      }
    }
    const moved = f.from(on && on.d <= MAX_OFF_STREET_M ? on.at : target);
    return { ...c, ...alt, lat: Number(moved.lat.toFixed(6)), lng: Number(moved.lng.toFixed(6)) };
  });
}

/** Sentido del tránsito sobre la calle (+1 = hacia `u`, -1 = al revés), o null si es doble mano o no se sabe. */
function trafficSign(u: V, oneways: V[][]): 1 | -1 | null {
  let best: { d: number; sign: 1 | -1 } | null = null;
  for (const line of oneways) {
    for (let i = 0; i < line.length - 1; i++) {
      const seg = sub(line[i + 1]!, line[i]!);
      const l = len(seg);
      if (l < 0.5) continue;
      const cos = dot(seg, u) / l;
      if (Math.abs(cos) < 0.9) continue; // otra calle (la que cruza)
      const { d } = closestOnSegment([0, 0], line[i]!, line[i + 1]!);
      if (d <= MAX_OFF_STREET_M && (!best || d < best.d)) best = { d, sign: cos > 0 ? 1 : -1 };
    }
  }
  return best?.sign ?? null;
}

/**
 * En una esquina: cuánto correr la parada (a lo largo de `u`) para que quede CORNER_CLEAR_M
 * antes del cruce. Mano única: un solo lado, desde el que llega el auto. Doble mano: los dos
 * lados. Null si no es una esquina (entonces vale la regla general).
 */
function cornerShift(crossings: { name: string; along: number }[], u: V, oneways: V[][], origin: V | null): number[] | null {
  if (!origin) return null;
  const o = dot(origin, u);
  const here = crossings.filter((x) => Math.abs(x.along - o) <= AT_CROSSING_M);
  if (!here.length) return null;
  const sign = trafficSign(u, oneways);
  // El cruce de la esquina, con las dos manos si es un bulevar.
  const names = new Set(here.map((x) => x.name));
  const span = crossings.filter((x) => names.has(x.name) && Math.abs(x.along - o) <= SAME_CROSSING_M).map((x) => x.along);
  const lo = Math.min(...span);
  const hi = Math.max(...span);
  return sign ? [approachShift(crossings, lo, hi, sign)] : [approachShift(crossings, lo, hi, 1), approachShift(crossings, lo, hi, -1)];
}

/** Corrimiento para quedar antes del cruce [lo, hi] llegando en el sentido `sign` (+1 = hacia `u`). */
function approachShift(crossings: { name: string; along: number }[], lo: number, hi: number, sign: 1 | -1): number {
  // Visto en el sentido del tránsito: el auto llega a `entry` (el primer cruce) y la parada va antes.
  const entry = sign > 0 ? lo : hi;
  const prev = crossings
    .map((x) => x.along)
    .filter((a) => (sign > 0 ? a < lo - 1 : a > hi + 1))
    .reduce((best, a) => (sign > 0 ? Math.max(best, a) : Math.min(best, a)), sign > 0 ? -Infinity : Infinity);
  const block = Math.abs(entry - prev);
  const back = block >= 2 * CORNER_CLEAR_M ? CORNER_CLEAR_M : block / 2;
  const t = entry - sign * back;
  return Math.max(-MAX_CORNER_SHIFT_M, Math.min(MAX_CORNER_SHIFT_M, t));
}

/** Corre todas las paradas que hagan falta. Si no se pueden cargar las calles, quedan como estaban. */
export async function clearCorners(perPoint: Candidate[][], load: StreetSource, points?: Coord[]): Promise<Candidate[][]> {
  const all = perPoint.flat().filter((c) => c.street);
  if (!all.length) return perPoint;
  let streets: StreetLine[];
  try {
    streets = await load(all);
  } catch {
    return perPoint;
  }
  // El punto original solo cuenta si el usuario eligió la calle (una esquina con "Parar sobre").
  return perPoint.map((cs) => cs.flatMap((c) => cornerCandidates(c, streets, points?.[c.point]?.via ? points[c.point] : undefined)));
}

// ── Calles de OpenFreeMap ──

const TILEJSON_URL = 'https://tiles.openfreemap.org/planet';
const FALLBACK_TEMPLATE = 'https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf';
/** En zoom 14 están todas las calles con nombre. Un tile ≈ 2 km. */
const Z = 14;
const TIMEOUT_MS = 5000;
const MAX_TILES_CACHED = 24;
/** Calles por las que pasan autos (no peatonales, ni senderos). */
const ROAD_CLASSES = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']);

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function tileOf(p: Coord): { x: number; y: number; fx: number; fy: number } {
  const n = 2 ** Z;
  const r = rad(p.lat);
  const fx = ((p.lng + 180) / 360) * n;
  const fy = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n;
  return { x: Math.floor(fx), y: Math.floor(fy), fx, fy };
}

function tileToCoord(x: number, y: number, extent: number, px: number, py: number): Coord {
  const n = 2 ** Z;
  const lng = ((x + px / extent) / n) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + py / extent)) / n))) * 180) / Math.PI;
  return { lat, lng };
}

/** Tiles que cubren cada lugar y, si está cerca de un borde, también el vecino. */
export function tilesAround(points: Coord[]): string[] {
  const out = new Set<string>();
  const margin = 0.15; // ~300 m en zoom 14
  for (const p of points) {
    const t = tileOf(p);
    const dxs = [0, ...(t.fx - t.x < margin ? [-1] : []), ...(t.x + 1 - t.fx < margin ? [1] : [])];
    const dys = [0, ...(t.fy - t.y < margin ? [-1] : []), ...(t.y + 1 - t.fy < margin ? [1] : [])];
    for (const dx of dxs) for (const dy of dys) out.add(`${t.x + dx}/${t.y + dy}`);
  }
  return [...out];
}

export function decodeStreets(buf: Uint8Array, x: number, y: number): StreetLine[] {
  const vt = new VectorTile(new PbfReader(buf));
  const layer = vt.layers.transportation_name;
  const out: StreetLine[] = [];
  // Sentido de las calles de mano única (la capa con nombres no lo trae).
  const roads = vt.layers.transportation;
  for (let i = 0; i < (roads?.length ?? 0); i++) {
    const f = roads!.feature(i);
    const ow = f.properties.oneway;
    const cls = f.properties.class;
    if ((ow !== 1 && ow !== -1) || f.type !== 2 || typeof cls !== 'string' || !ROAD_CLASSES.has(cls)) continue;
    for (const line of f.loadGeometry()) {
      const pts = line.map((pt) => tileToCoord(x, y, roads!.extent, pt.x, pt.y));
      out.push({ name: '', pts: ow === -1 ? pts.reverse() : pts, oneway: true });
    }
  }
  for (let i = 0; i < (layer?.length ?? 0); i++) {
    const f = layer!.feature(i);
    const name = f.properties.name;
    const cls = f.properties.class;
    if (typeof name !== 'string' || !name || f.type !== 2) continue;
    if (typeof cls === 'string' && !ROAD_CLASSES.has(cls)) continue;
    for (const line of f.loadGeometry()) {
      out.push({ name, pts: line.map((pt) => tileToCoord(x, y, layer!.extent, pt.x, pt.y)) });
    }
  }
  return out;
}

/** Calles con nombre de OpenFreeMap (sin key). Los tiles quedan en memoria mientras la función siga viva. */
export function openFreeMapStreets(fetchImpl: FetchLike = fetch): StreetSource {
  let template: Promise<string> | null = null;
  const tiles = new Map<string, Promise<StreetLine[]>>();

  const getTemplate = (signal: AbortSignal) =>
    (template ??= fetchImpl(TILEJSON_URL, { signal })
      .then((r) => r.json() as Promise<{ tiles?: string[] }>)
      .then((j) => j.tiles?.[0] ?? FALLBACK_TEMPLATE)
      .catch(() => {
        template = null;
        return FALLBACK_TEMPLATE;
      }));

  const getTile = (key: string, signal: AbortSignal) => {
    let p = tiles.get(key);
    if (!p) {
      const [x, y] = key.split('/').map(Number) as [number, number];
      p = (async () => {
        const url = (await getTemplate(signal)).replace('{z}', String(Z)).replace('{x}', String(x)).replace('{y}', String(y));
        const res = await fetchImpl(url, { signal });
        if (!res.ok) throw new Error(`tile ${res.status}`);
        return decodeStreets(new Uint8Array(await res.arrayBuffer()), x, y);
      })();
      p.catch(() => tiles.delete(key));
      tiles.set(key, p);
      while (tiles.size > MAX_TILES_CACHED) tiles.delete(tiles.keys().next().value!);
    }
    return p;
  };

  return async (around) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const lists = await Promise.all(tilesAround(around).map((k) => getTile(k, ctrl.signal)));
      return lists.flat();
    } finally {
      clearTimeout(timer);
    }
  };
}
