import { gzipSync } from 'node:zlib';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader, PbfWriter } from 'pbf';
import { PMTiles, type RangeResponse, type Source } from 'pmtiles';

/**
 * Edificios de Overture Maps (OSM + Google Open Buildings + Microsoft ML Buildings),
 * que cubren toda la ciudad, a diferencia de OSM solo. Licencia ODbL; atribución en el mapa.
 * https://docs.overturemaps.org/examples/overture-tiles/
 *
 * Los tiles originales pesan ~700 KB comprimidos porque traen muchos atributos.
 * Acá se dejan solo los polígonos (~130 KB) y se cachean en la CDN.
 */

/** Solo se sirve el zoom 14 (el máximo del archivo); el mapa lo agranda en zooms mayores. */
export const BUILDINGS_ZOOM = 14;
export const OVERTURE_CATALOG_URL = 'https://stac.overturemaps.org/catalog.json';
export const OVERTURE_TILES_BASE = 'https://overturemaps-extras-us-west-2.s3.amazonaws.com/tiles';
/** Se usa si no se puede leer el catálogo. Cada release se borra a los ~60 días. */
export const FALLBACK_RELEASE = '2026-11-18.0';
const RELEASE_TTL_MS = 6 * 60 * 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 12_000;
const RELEASE_RE = /^\d{4}-\d{2}-\d{2}\.\d+$/;

export interface TileRequest {
  z: number;
  x: number;
  y: number;
}

export interface BinaryResponse {
  status: number;
  body: Uint8Array | null;
  headers: Record<string, string>;
}

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export interface BuildingsDeps {
  fetch?: FetchFn;
  now?: () => number;
  /** Devuelve el tile crudo (MVT sin comprimir) o undefined si está vacío. */
  getTile?: (release: string, tile: TileRequest) => Promise<Uint8Array | undefined>;
}

/** Lee `?z=&x=&y=` y valida que sea un tile de zoom 14 dentro del mundo. */
export function parseTileQuery(url: string): TileRequest | null {
  let params: URLSearchParams;
  try {
    params = new URL(url, 'http://localhost').searchParams;
  } catch {
    return null;
  }
  const read = (k: string) => {
    const raw = params.get(k);
    return raw !== null && /^\d{1,6}$/.test(raw) ? Number(raw) : NaN;
  };
  const z = read('z');
  const x = read('x');
  const y = read('y');
  if (z !== BUILDINGS_ZOOM) return null;
  const n = 2 ** z;
  if (!Number.isInteger(x) || !Number.isInteger(y) || x >= n || y >= n) return null;
  return { z, x, y };
}

/** Saca la release más nueva del catálogo STAC de Overture. */
export function latestReleaseFrom(catalog: unknown): string | null {
  if (!catalog || typeof catalog !== 'object') return null;
  const c = catalog as { latest?: unknown; links?: unknown };
  if (typeof c.latest === 'string' && RELEASE_RE.test(c.latest)) return c.latest;
  if (Array.isArray(c.links)) {
    const marked = c.links.find((l) => l && typeof l === 'object' && (l as { latest?: unknown }).latest === true) as
      | { href?: unknown }
      | undefined;
    const m = typeof marked?.href === 'string' ? /\/(\d{4}-\d{2}-\d{2}\.\d+)\//.exec(marked.href) : null;
    if (m?.[1]) return m[1];
  }
  return null;
}

const zigzag = (n: number) => (n << 1) ^ (n >> 31);

type Ring = { x: number; y: number }[];

/** Codifica anillos de polígono como comandos de geometría MVT (MoveTo, LineTo, ClosePath). */
export function encodePolygon(rings: Ring[]): number[] {
  const out: number[] = [];
  let cx = 0;
  let cy = 0;
  for (const original of rings) {
    let ring = original;
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (ring.length > 1 && first && last && first.x === last.x && first.y === last.y) ring = ring.slice(0, -1);
    const start = ring[0];
    if (!start || ring.length < 3) continue;
    out.push(1 | (1 << 3), zigzag(start.x - cx), zigzag(start.y - cy));
    cx = start.x;
    cy = start.y;
    out.push(2 | ((ring.length - 1) << 3));
    for (let i = 1; i < ring.length; i++) {
      const p = ring[i]!;
      out.push(zigzag(p.x - cx), zigzag(p.y - cy));
      cx = p.x;
      cy = p.y;
    }
    out.push(7 | (1 << 3));
  }
  return out;
}

/**
 * Deja solo los polígonos de la capa `building`, sin atributos.
 * Devuelve null si el tile no tiene edificios.
 */
export function slimBuildingsTile(raw: Uint8Array): Uint8Array | null {
  const layer = new VectorTile(new PbfReader(raw)).layers.building;
  if (!layer || layer.length === 0) return null;
  const features: number[][] = [];
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i);
    if (f.type !== 3) continue;
    const geom = encodePolygon(f.loadGeometry());
    if (geom.length) features.push(geom);
  }
  if (!features.length) return null;
  const w = new PbfWriter();
  const writeFeature = (geom: number[], fw: PbfWriter) => {
    fw.writeVarintField(3, 3);
    fw.writePackedVarint(4, geom);
  };
  const writeLayer = (geoms: number[][], lw: PbfWriter) => {
    lw.writeVarintField(15, 2);
    lw.writeStringField(1, 'building');
    for (const geom of geoms) lw.writeMessage(2, writeFeature, geom);
    lw.writeVarintField(5, layer.extent);
  };
  w.writeMessage(3, writeLayer, features);
  return w.finish();
}

/** Fuente de rangos HTTP para PMTiles, con timeout y fetch inyectable. */
function httpSource(url: string, fetchFn: FetchFn): Source {
  return {
    getKey: () => url,
    async getBytes(offset, length, signal): Promise<RangeResponse> {
      const res = await fetchFn(url, {
        headers: { Range: `bytes=${offset}-${offset + length - 1}` },
        signal: signal ?? AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
      if (res.status !== 206 && res.status !== 200) throw new Error(`Overture respondió ${res.status}`);
      return { data: await res.arrayBuffer(), etag: res.headers.get('ETag') ?? undefined };
    },
  };
}

const archives = new Map<string, PMTiles>();
let releaseCache: { release: string; at: number } | null = null;

/** Solo para tests. */
export function resetBuildingsState(): void {
  archives.clear();
  releaseCache = null;
}

async function currentRelease(fetchFn: FetchFn, now: number): Promise<string> {
  if (releaseCache && now - releaseCache.at < RELEASE_TTL_MS) return releaseCache.release;
  let release = releaseCache?.release ?? FALLBACK_RELEASE;
  try {
    const res = await fetchFn(OVERTURE_CATALOG_URL, { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
    if (res.ok) release = latestReleaseFrom(await res.json()) ?? release;
  } catch {
    /* se sigue con la release conocida */
  }
  releaseCache = { release, at: now };
  return release;
}

function overtureTile(fetchFn: FetchFn) {
  return async (release: string, t: TileRequest): Promise<Uint8Array | undefined> => {
    const url = `${OVERTURE_TILES_BASE}/${release}/buildings.pmtiles`;
    let archive = archives.get(url);
    if (!archive) {
      archive = new PMTiles(httpSource(url, fetchFn));
      archives.clear();
      archives.set(url, archive);
    }
    const res = await archive.getZxy(t.z, t.x, t.y);
    return res ? new Uint8Array(res.data) : undefined;
  };
}

const CACHE_OK = 'public, max-age=604800, s-maxage=2592000, stale-while-revalidate=604800';

export async function handleBuildings(method: string, url: string, deps: BuildingsDeps = {}): Promise<BinaryResponse> {
  const text = (status: number, msg: string, extra: Record<string, string> = {}): BinaryResponse => ({
    status,
    body: new TextEncoder().encode(msg),
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  });
  if (method !== 'GET' && method !== 'HEAD') return text(405, 'Usá GET.', { Allow: 'GET' });
  const tile = parseTileQuery(url);
  if (!tile) return text(400, `Tile inválido: se espera ?z=${BUILDINGS_ZOOM}&x=…&y=…`);
  const fetchFn = deps.fetch ?? fetch;
  try {
    const release = await currentRelease(fetchFn, (deps.now ?? Date.now)());
    const raw = await (deps.getTile ?? overtureTile(fetchFn))(release, tile);
    const slim = raw ? slimBuildingsTile(raw) : null;
    if (!slim) return { status: 204, body: null, headers: { 'Cache-Control': CACHE_OK } };
    return {
      status: 200,
      body: gzipSync(slim),
      headers: {
        'Content-Type': 'application/x-protobuf',
        'Content-Encoding': 'gzip',
        'Cache-Control': CACHE_OK,
        'X-Overture-Release': release,
      },
    };
  } catch {
    return text(502, 'No se pudieron traer los edificios.');
  }
}
