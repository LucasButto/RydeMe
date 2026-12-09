import type { LatLng } from './types';

const EARTH_RADIUS_M = 6_371_008.8;
const toRad = (d: number) => (d * Math.PI) / 180;

/** Distancia en línea recta entre dos puntos, en metros. */
export function haversine(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function isValidLatLng(p: unknown): p is LatLng {
  if (!p || typeof p !== 'object') return false;
  const { lat, lng } = p as Record<string, unknown>;
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/** Coordenada con hasta 6 decimales y sin ceros sobrantes ("-32.9468"). */
export function fmtCoord(n: number): string {
  return String(Number(n.toFixed(6)));
}

export function latLngParam(p: LatLng): string {
  return `${fmtCoord(p.lat)},${fmtCoord(p.lng)}`;
}

/** Polígono aproximado de un círculo (para el círculo de precisión). */
export function circlePolygon(center: LatLng, radiusM: number, steps = 48): [number, number][] {
  const coords: [number, number][] = [];
  const latR = radiusM / 111_320;
  const lngR = radiusM / (111_320 * Math.cos(toRad(center.lat)));
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * 2 * Math.PI;
    coords.push([center.lng + lngR * Math.cos(t), center.lat + latR * Math.sin(t)]);
  }
  return coords;
}

/** "-32.9468,-60.6393" → LatLng, o null. */
export function parseLatLng(s: string | undefined | null): LatLng | null {
  if (!s) return null;
  const [a, b] = s.split(',').map((x) => Number(x.trim()));
  const p = { lat: a as number, lng: b as number };
  return isValidLatLng(p) ? p : null;
}
