import type { Coord, DirectionsResult, MatrixResult, ServerRouting } from './types.js';

const R = 6_371_008.8;
const rad = (d: number) => (d * Math.PI) / 180;

function haversine(a: Coord, b: Coord): number {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Factor de rodeo sobre la línea recta. */
export const MOCK_DETOUR = 1.3;
/** 30 km/h en m/s. */
export const MOCK_SPEED_MS = 30_000 / 3600;

const dist = (a: Coord, b: Coord) => Math.round(haversine(a, b) * MOCK_DETOUR);
const dur = (m: number) => Math.round(m / MOCK_SPEED_MS);

/** Ruteo simulado para desarrollar sin ORS_API_KEY: haversine × 1,3 a 30 km/h, en línea recta. */
export function createMockRouting(): ServerRouting {
  return {
    name: 'mock',
    async matrix(points): Promise<MatrixResult> {
      const distances = points.map((a) => points.map((b) => dist(a, b)));
      return { distances, durations: distances.map((r) => r.map(dur)) };
    },
    async directions(points): Promise<DirectionsResult> {
      let distance = 0;
      for (let i = 1; i < points.length; i++) distance += dist(points[i - 1]!, points[i]!);
      return {
        coordinates: points.map((p) => [p.lng, p.lat]),
        distance,
        duration: dur(distance),
      };
    },
  };
}
