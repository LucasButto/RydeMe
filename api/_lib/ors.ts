import { pickCandidates, probeLocations, PROBES_PER_POINT, VIA_RADIUS_M, type Snapped } from './candidates.js';
import { RoutingError, type Candidate, type Coord, type DirectionsResult, type MatrixResult, type ServerRouting } from './types.js';

// api.openrouteservice.org dejó de funcionar el 24/11/2026 (410 Gone): ORS ahora vive en api.heigit.org.
// https://ask.openrouteservice.org/t/deprecating-api-openrouteservice-org-in-favour-of-api-heigit-org/7912
const BASE = 'https://api.heigit.org/openrouteservice';

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Traduce una respuesta de error de ORS a un mensaje claro en español. */
export function translateOrsError(status: number, payload: unknown): RoutingError {
  const err = (payload as { error?: { code?: number; message?: string } | string } | null)?.error;
  const code = typeof err === 'object' && err ? err.code : undefined;
  const msg = (typeof err === 'object' && err ? err.message : typeof err === 'string' ? err : '') ?? '';

  if (status === 401 || status === 403) {
    return new RoutingError('AUTH', 'La key de OpenRouteService no es válida o no tiene permisos.', 502);
  }
  if (status === 429) {
    return new RoutingError(
      'RATE_LIMIT',
      'Llegamos al límite de uso del servicio de rutas. Probá de nuevo en unos minutos.',
      429,
    );
  }
  if (code === 2010 || code === 6010 || /routable point/i.test(msg)) {
    return new RoutingError(
      'UNROUTABLE',
      'Uno de los puntos no está cerca de una calle. Mové el pin a una calle y probá de nuevo.',
      422,
    );
  }
  if (code === 2004 || code === 6004 || /exceed|limit/i.test(msg)) {
    return new RoutingError('TOO_FAR', 'La ruta es demasiado larga para calcularla. Acercá los puntos.', 422);
  }
  if (status >= 400 && status < 500) {
    return new RoutingError('UPSTREAM', 'El servicio de rutas rechazó el pedido. Revisá los puntos.', 502);
  }
  return new RoutingError('UPSTREAM', 'El servicio de rutas no responde. Probá de nuevo en un rato.', 502);
}

async function post(fetchImpl: FetchLike, apiKey: string, path: string, body: unknown): Promise<unknown> {
  let res: Response;
  try {
    res = await fetchImpl(`${BASE}${path}`, {
      method: 'POST',
      headers: {
        Authorization: apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json, application/geo+json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new RoutingError('UPSTREAM', 'No pudimos conectarnos con el servicio de rutas. Probá de nuevo.', 502);
  }
  const payload: unknown = await res.json().catch(() => null);
  if (!res.ok) throw translateOrsError(res.status, payload);
  return payload;
}

const toLngLat = (p: Coord) => [p.lng, p.lat];

/** Ruteo real con OpenRouteService (solo del lado del servidor). */
export function createOrsRouting(apiKey: string, fetchImpl: FetchLike = fetch): ServerRouting {
  return {
    name: 'ors',
    async matrix(points): Promise<MatrixResult> {
      const data = (await post(fetchImpl, apiKey, '/v2/matrix/driving-car', {
        locations: points.map(toLngLat),
        metrics: ['distance', 'duration'],
        units: 'm',
      })) as { distances?: (number | null)[][]; durations?: (number | null)[][] };
      const ok = (m: unknown): m is number[][] =>
        Array.isArray(m) && m.every((r) => Array.isArray(r) && r.every((v) => typeof v === 'number'));
      if (!ok(data.distances) || !ok(data.durations)) {
        throw new RoutingError(
          'UNROUTABLE',
          'No encontramos un camino entre algunos puntos. Revisá que estén sobre calles.',
          422,
        );
      }
      return { distances: data.distances, durations: data.durations };
    },
    async candidates(points): Promise<Candidate[][]> {
      const probes = points.flatMap(probeLocations);
      const data = (await post(fetchImpl, apiKey, '/v2/snap/driving-car/json', {
        locations: probes.map(toLngLat),
        radius: VIA_RADIUS_M,
      })) as { locations?: ({ location?: [number, number]; name?: string } | null)[] };
      const locs = data.locations;
      if (!Array.isArray(locs) || locs.length !== probes.length) {
        throw new RoutingError('UPSTREAM', 'El servicio de rutas devolvió una respuesta inesperada.', 502);
      }
      const snapped: (Snapped | null)[] = locs.map((l) =>
        l?.location ? { lng: l.location[0], lat: l.location[1], name: l.name ?? '' } : null,
      );
      return points.map((p, i) => pickCandidates(p, i, snapped.slice(i * PROBES_PER_POINT, (i + 1) * PROBES_PER_POINT)));
    },
    async directions(points): Promise<DirectionsResult> {
      const data = (await post(fetchImpl, apiKey, '/v2/directions/driving-car/geojson', {
        coordinates: points.map(toLngLat),
      })) as {
        features?: { geometry?: { coordinates?: [number, number][] }; properties?: { summary?: { distance?: number; duration?: number } } }[];
      };
      const f = data.features?.[0];
      if (!f?.geometry?.coordinates) {
        throw new RoutingError('UPSTREAM', 'El servicio de rutas devolvió una respuesta inesperada.', 502);
      }
      return {
        coordinates: f.geometry.coordinates,
        distance: f.properties?.summary?.distance ?? 0,
        duration: f.properties?.summary?.duration ?? 0,
      };
    },
  };
}
