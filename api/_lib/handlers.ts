import { MemoryCache } from './cache.js';
import { clearCorners, openFreeMapStreets, type StreetSource } from './corners.js';
import { createMockRouting } from './mock.js';
import { createOrsRouting } from './ors.js';
import { RoutingError, type ApiResponse, type Candidate, type ServerRouting } from './types.js';
import { coordsKey, parsePoints } from './validate.js';

export interface HandlerDeps {
  /** Key de ORS. Si falta, se usa el ruteo simulado. */
  apiKey?: string;
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  cache?: MemoryCache<unknown>;
  /**
   * Trazado de las calles, para alejar las paradas de las esquinas (ver corners.ts).
   * Por defecto, OpenFreeMap; con `fetch` inyectado (tests) y sin esto, no se corre nada.
   */
  streets?: StreetSource | null;
}

const sharedCache = new MemoryCache<unknown>();
const sharedStreets = openFreeMapStreets();

export function selectRouting(deps: HandlerDeps): ServerRouting {
  const key = deps.apiKey?.trim();
  return key ? createOrsRouting(key, deps.fetch ?? fetch) : createMockRouting();
}

function errorResponse(err: unknown): ApiResponse {
  if (err instanceof RoutingError) {
    return { status: err.status, body: { error: { code: err.code, message: err.message } } };
  }
  return {
    status: 500,
    body: { error: { code: 'UPSTREAM', message: 'Algo salió mal al calcular la ruta. Probá de nuevo.' } },
  };
}

async function run(
  kind: 'matrix' | 'directions',
  method: string,
  body: unknown,
  deps: HandlerDeps,
): Promise<ApiResponse> {
  if (method !== 'POST') {
    return {
      status: 405,
      body: { error: { code: 'METHOD', message: 'Usá POST.' } },
      headers: { Allow: 'POST' },
    };
  }
  try {
    const points = parsePoints(body);
    const routing = selectRouting(deps);
    const cache = deps.cache ?? sharedCache;
    const withStreets = kind === 'matrix' && (body as { snap?: unknown }).snap === true && !!routing.candidates;
    const key = `${routing.name}:${kind}${withStreets ? '+snap' : ''}:${coordsKey(points)}`;
    const cached = cache.get(key);
    if (cached) return { status: 200, body: cached, headers: { 'X-Cache': 'HIT' } };
    let out: Record<string, unknown>;
    if (kind === 'directions') {
      out = { ...(await routing.directions(points)), provider: routing.name };
    } else if (withStreets) {
      const streets = deps.streets !== undefined ? deps.streets : deps.fetch ? null : sharedStreets;
      out = await matrixWithStreets(routing, points, streets);
    } else {
      out = { ...(await routing.matrix(points)), provider: routing.name };
    }
    cache.set(key, out);
    return { status: 200, body: out, headers: { 'X-Cache': 'MISS' } };
  } catch (err) {
    return errorResponse(err);
  }
}

/** Límite de lugares en una matriz de ORS con calles candidatas (10 puntos × 3 calles). */
const MAX_MATRIX_LOCATIONS = 30;

/**
 * Candidatas que entran en una matriz de ORS, o null si no entran. Si sobran, primero se
 * descartan los segundos lados de las esquinas doble mano.
 */
export function fitCandidates(flat: Candidate[]): Candidate[] | null {
  if (flat.length <= MAX_MATRIX_LOCATIONS) return flat;
  const main = flat.filter((c) => !c.alt);
  return main.length <= MAX_MATRIX_LOCATIONS ? main : null;
}

/**
 * Matriz entre las calles candidatas de cada punto (ver candidates.ts). Si el servicio de
 * calles falla, se sigue con la matriz común: mejor una ruta que ninguna.
 */
async function matrixWithStreets(
  routing: ServerRouting,
  points: Parameters<ServerRouting['matrix']>[0],
  streets: StreetSource | null,
) {
  let candidates: Candidate[] | null = null;
  try {
    let perPoint = await routing.candidates!(points);
    // Lejos de las esquinas, para que Uber no mueva la parada a la otra calle.
    if (streets) perPoint = await clearCorners(perPoint, streets, points);
    candidates = fitCandidates(perPoint.flat());
  } catch (err) {
    if (err instanceof RoutingError && (err.code === 'AUTH' || err.code === 'RATE_LIMIT')) throw err;
  }
  if (!candidates) return { ...(await routing.matrix(points)), provider: routing.name };
  const m = await routing.matrix(candidates);
  return { ...m, candidates, provider: routing.name };
}

/**
 * POST /api/matrix — `{ points: [{lat,lng,via?}], snap? }` → `{ distances, durations, provider, candidates? }`.
 * Con `snap: true`, la matriz es entre calles candidatas (`candidates[k].point` = punto original).
 */
export function handleMatrix(method: string, body: unknown, deps: HandlerDeps = {}): Promise<ApiResponse> {
  return run('matrix', method, body, deps);
}

/** POST /api/directions — `{ points }` → `{ coordinates, distance, duration, provider }`. */
export function handleDirections(method: string, body: unknown, deps: HandlerDeps = {}): Promise<ApiResponse> {
  return run('directions', method, body, deps);
}

/** Adaptador a la firma web estándar (Request → Response), usado por Vercel y por el plugin de Vite. */
export async function toWebResponse(
  handler: typeof handleMatrix,
  request: Request,
  deps: HandlerDeps,
): Promise<Response> {
  let body: unknown = null;
  if (request.method === 'POST') {
    body = await request.json().catch(() => null);
  }
  const res = await handler(request.method, body, deps);
  return new Response(JSON.stringify(res.body), {
    status: res.status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...res.headers },
  });
}
