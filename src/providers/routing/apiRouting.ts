import type { LatLng, Matrix } from '../../lib/types';
import { RoutingRequestError, type RouteGeometry, type RoutingErrorCode, type RoutingProvider } from './types';

type RoutingPoint = LatLng & { via?: string };

const key = (points: RoutingPoint[]) =>
  points.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}${p.via ? `@${p.via}` : ''}`).join(';');

async function post<T>(path: string, points: RoutingPoint[], signal?: AbortSignal, extra?: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ points: points.map(({ lat, lng, via }) => (via ? { lat, lng, via } : { lat, lng })), ...extra }),
      signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    const offline = typeof navigator !== 'undefined' && !navigator.onLine;
    throw new RoutingRequestError(
      offline ? 'OFFLINE' : 'UPSTREAM',
      offline ? 'Estás sin conexión. Conectate para calcular la ruta.' : 'No pudimos calcular la ruta. Probá de nuevo.',
    );
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: { code: RoutingErrorCode; message: string } }) | null;
  if (!res.ok || !data) {
    throw new RoutingRequestError(
      data?.error?.code ?? 'UPSTREAM',
      data?.error?.message ?? 'No pudimos calcular la ruta. Probá de nuevo.',
    );
  }
  return data;
}

/** Ruteo vía las funciones de /api, con caché por sesión. */
export function createApiRouting(): RoutingProvider {
  const matrices = new Map<string, Promise<Matrix>>();
  const routes = new Map<string, Promise<RouteGeometry>>();
  const cached = <T,>(map: Map<string, Promise<T>>, k: string, make: () => Promise<T>) => {
    const hit = map.get(k);
    if (hit) return hit;
    const p = make();
    map.set(k, p);
    p.catch(() => map.delete(k));
    return p;
  };
  return {
    matrix: (points, signal) =>
      cached(matrices, key(points), () =>
        // snap: el servidor busca las calles candidatas de cada punto (esquinas).
        post<Matrix>('/api/matrix', points, signal, { snap: true }).then(({ distances, durations, provider, candidates }) => ({
          distances,
          durations,
          provider,
          candidates,
        })),
      ),
    directions: (points, signal) =>
      cached(routes, key(points), () =>
        post<RouteGeometry>('/api/directions', points, signal).then(({ coordinates, distance, duration }) => ({
          coordinates,
          distance,
          duration,
        })),
      ),
  };
}

export const routing: RoutingProvider = createApiRouting();
