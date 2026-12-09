import { RoutingError, type Coord } from './types.js';

export const MAX_API_POINTS = 10;

/** Valida `{ points: [{lat, lng}, …] }` con 2 a 10 coordenadas válidas. */
export function parsePoints(body: unknown): Coord[] {
  const points = (body as { points?: unknown } | null)?.points;
  if (!Array.isArray(points)) {
    throw new RoutingError('INVALID_INPUT', 'Falta la lista de puntos.', 400);
  }
  if (points.length < 2) {
    throw new RoutingError('INVALID_INPUT', 'Hacen falta al menos 2 puntos.', 400);
  }
  if (points.length > MAX_API_POINTS) {
    throw new RoutingError('INVALID_INPUT', `Se admiten como máximo ${MAX_API_POINTS} puntos.`, 400);
  }
  return points.map((p, i) => {
    const { lat, lng } = (p ?? {}) as Record<string, unknown>;
    const ok =
      typeof lat === 'number' &&
      typeof lng === 'number' &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180;
    if (!ok) throw new RoutingError('INVALID_INPUT', `La coordenada del punto ${i + 1} no es válida.`, 400);
    const via = (p as Record<string, unknown>).via;
    if (via !== undefined && (typeof via !== 'string' || via.length > 120)) {
      throw new RoutingError('INVALID_INPUT', `La calle elegida para el punto ${i + 1} no es válida.`, 400);
    }
    return via ? { lat: lat as number, lng: lng as number, via } : { lat: lat as number, lng: lng as number };
  });
}

export function coordsKey(points: Coord[]): string {
  return points.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}${p.via ? `@${p.via}` : ''}`).join(';');
}
