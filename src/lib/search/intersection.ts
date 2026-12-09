import { haversine } from '../geo';
import { fold } from '../text';
import type { LatLng } from '../types';

/**
 * Esquinas: "Corrientes y San Juan", "Oroño e Ituzaingó", "Pellegrini & Mitre",
 * "Corrientes esquina San Juan", "Corrientes / San Juan". Lo que va después de una coma
 * (la ciudad) se ignora: se busca cerca de tu ubicación.
 */
const SEPARATOR = /\s+(?:y|e|esq\.?|esquina|and)\s+|\s*[&/]\s*/i;

export function parseIntersection(query: string): [string, string] | null {
  const main = query.split(',')[0]!.trim();
  const parts = main.split(SEPARATOR).map((s) => s.trim());
  if (parts.length !== 2) return null;
  const [a, b] = parts as [string, string];
  if (a.length < 3 || b.length < 3) return null;
  // "Laprida 873 y …" no es una esquina: tiene altura.
  if (/\d{2,}\s*$/.test(a)) return null;
  return [a, b];
}

/** ¿El nombre de una calle corresponde a lo que escribió el usuario? 0 = exacto, 1 = empieza o palabra, 2 = contiene. */
export function streetNameScore(name: string, typed: string): number | null {
  const n = fold(name);
  const t = fold(typed);
  if (!n || !t) return null;
  if (n === t) return 0;
  if (n.startsWith(t) || n.split(' ').some((_, i, ws) => ws.slice(i).join(' ').startsWith(t))) return 1;
  if (n.includes(t)) return 2;
  return null;
}

export type Pt = [number, number];

/** Punto de cruce de dos segmentos (con tolerancia, para extremos que se tocan). */
function segmentIntersection(p1: Pt, p2: Pt, q1: Pt, q2: Pt, tol: number): Pt | null {
  // Descarte rápido por caja.
  if (
    Math.max(p1[0], p2[0]) + tol < Math.min(q1[0], q2[0]) ||
    Math.max(q1[0], q2[0]) + tol < Math.min(p1[0], p2[0]) ||
    Math.max(p1[1], p2[1]) + tol < Math.min(q1[1], q2[1]) ||
    Math.max(q1[1], q2[1]) + tol < Math.min(p1[1], p2[1])
  ) {
    return null;
  }
  const r: Pt = [p2[0] - p1[0], p2[1] - p1[1]];
  const s: Pt = [q2[0] - q1[0], q2[1] - q1[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (den !== 0) {
    const t = ((q1[0] - p1[0]) * s[1] - (q1[1] - p1[1]) * s[0]) / den;
    const u = ((q1[0] - p1[0]) * r[1] - (q1[1] - p1[1]) * r[0]) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return [p1[0] + t * r[0], p1[1] + t * r[1]];
  }
  // Extremos casi pegados (calles que se tocan en un nodo sin cruzarse).
  for (const a of [p1, p2]) {
    for (const b of [q1, q2]) {
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol) return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    }
  }
  return null;
}

/** Todos los cruces entre dos conjuntos de líneas. */
export function lineIntersections(a: Pt[][], b: Pt[][], tol: number): Pt[] {
  const out: Pt[] = [];
  for (const la of a) {
    for (let i = 0; i < la.length - 1; i++) {
      for (const lb of b) {
        for (let j = 0; j < lb.length - 1; j++) {
          const p = segmentIntersection(la[i]!, la[i + 1]!, lb[j]!, lb[j + 1]!, tol);
          if (p) out.push(p);
        }
      }
    }
  }
  return out;
}

/**
 * Agrupa cruces cercanos (un bulevar con dos manos da 2 a 4 cruces con la misma calle)
 * y devuelve el centro de cada grupo.
 */
export function clusterPoints(points: LatLng[], radiusM: number): LatLng[] {
  const groups: LatLng[][] = [];
  for (const p of points) {
    const g = groups.find((gr) => haversine(gr[0]!, p) <= radiusM);
    if (g) g.push(p);
    else groups.push([p]);
  }
  return groups.map((g) => ({
    lat: g.reduce((s, p) => s + p.lat, 0) / g.length,
    lng: g.reduce((s, p) => s + p.lng, 0) / g.length,
  }));
}
