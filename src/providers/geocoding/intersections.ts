import { haversine } from '../../lib/geo';
import { clusterPoints, lineIntersections, streetNameScore, type Pt } from '../../lib/search/intersection';
import type { RemoteResult } from '../../lib/search/rankSuggestions';
import type { LatLng } from '../../lib/types';

/**
 * Búsqueda de esquinas ("Corrientes y San Juan") con los mismos datos del mapa.
 *
 * Ni Photon, ni Nominatim, ni el geocodificador de ORS entienden intersecciones, y Overpass
 * es demasiado lento para autocompletar. Los tiles vectoriales de OpenFreeMap (los que ya
 * dibuja el mapa) traen el trazado de cada calle con su nombre (capa `transportation_name`):
 * se buscan las dos calles cerca tuyo y se calcula dónde se cruzan.
 */

const TILEJSON_URL = 'https://tiles.openfreemap.org/planet';
const FALLBACK_TEMPLATE = 'https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf';
/** En zoom 14 están todas las calles con nombre (en 13 solo las principales). Un tile ≈ 2 km. */
const Z = 14;
const TOLERANCE_UNITS = 8; // ~4 m en zoom 14 (extent 4096)
const CLUSTER_M = 60;
const MAX_RESULTS = 5;

interface StreetLine {
  name: string;
  line: Pt[]; // en unidades del tile
}
interface DecodedTile {
  x: number;
  y: number;
  extent: number;
  streets: StreetLine[];
}

let templatePromise: Promise<string> | null = null;
const tiles = new Map<string, Promise<DecodedTile>>();

function tileTemplate(signal?: AbortSignal): Promise<string> {
  templatePromise ??= fetch(TILEJSON_URL, { signal })
    .then((r) => r.json() as Promise<{ tiles?: string[] }>)
    .then((j) => j.tiles?.[0] ?? FALLBACK_TEMPLATE)
    .catch(() => {
      templatePromise = null;
      return FALLBACK_TEMPLATE;
    });
  return templatePromise;
}

function tileOf(p: LatLng): { x: number; y: number } {
  const n = 2 ** Z;
  const rad = (p.lat * Math.PI) / 180;
  return {
    x: Math.floor(((p.lng + 180) / 360) * n),
    y: Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n),
  };
}

function toLatLng(t: DecodedTile, [px, py]: Pt): LatLng {
  const n = 2 ** Z;
  const lng = ((t.x + px / t.extent) / n) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (t.y + py / t.extent)) / n))) * 180) / Math.PI;
  return { lat, lng };
}

async function loadTile(x: number, y: number): Promise<DecodedTile> {
  const key = `${x}/${y}`;
  let p = tiles.get(key);
  if (!p) {
    p = (async () => {
      const [{ VectorTile }, { PbfReader }, template] = await Promise.all([
        import('@mapbox/vector-tile'),
        import('pbf'),
        tileTemplate(),
      ]);
      const url = template.replace('{z}', String(Z)).replace('{x}', String(x)).replace('{y}', String(y));
      const res = await fetch(url);
      if (!res.ok) throw new Error('No pudimos cargar las calles.');
      const vt = new VectorTile(new PbfReader(new Uint8Array(await res.arrayBuffer())));
      const layer = vt.layers.transportation_name;
      const streets: StreetLine[] = [];
      for (let i = 0; i < (layer?.length ?? 0); i++) {
        const f = layer!.feature(i);
        const name = f.properties.name;
        if (typeof name !== 'string' || !name || f.type !== 2) continue;
        for (const line of f.loadGeometry()) streets.push({ name, line: line.map((pt) => [pt.x, pt.y] as Pt) });
      }
      return { x, y, extent: layer?.extent ?? 4096, streets };
    })();
    p.catch(() => tiles.delete(key));
    tiles.set(key, p);
  }
  return p;
}

function intersectTile(t: DecodedTile, a: string, b: string) {
  const out: { at: LatLng; names: [string, string]; score: number }[] = [];
  const byName = new Map<string, Pt[][]>();
  for (const s of t.streets) byName.set(s.name, [...(byName.get(s.name) ?? []), s.line]);
  const matchA = [...byName.keys()].map((n) => ({ n, s: streetNameScore(n, a) })).filter((m) => m.s !== null);
  const matchB = [...byName.keys()].map((n) => ({ n, s: streetNameScore(n, b) })).filter((m) => m.s !== null);
  for (const ma of matchA) {
    for (const mb of matchB) {
      if (ma.n === mb.n) continue;
      for (const p of lineIntersections(byName.get(ma.n)!, byName.get(mb.n)!, TOLERANCE_UNITS)) {
        out.push({ at: toLatLng(t, p), names: [ma.n, mb.n], score: ma.s! + mb.s! });
      }
    }
  }
  return out;
}

/** Busca la esquina de `a` y `b` cerca de `near`: primero en tu zona (~2 km) y, si no está, alrededor (~6 km). */
export async function searchIntersection(a: string, b: string, near: LatLng, signal?: AbortSignal): Promise<RemoteResult[]> {
  const center = tileOf(near);
  const rings = [
    [[0, 0]],
    [
      [-1, -1],
      [0, -1],
      [1, -1],
      [-1, 0],
      [1, 0],
      [-1, 1],
      [0, 1],
      [1, 1],
    ],
  ];
  let found: ReturnType<typeof intersectTile> = [];
  for (const ring of rings) {
    const loaded = await Promise.allSettled(ring.map(([dx, dy]) => loadTile(center.x + dx!, center.y + dy!)));
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    for (const r of loaded) if (r.status === 'fulfilled') found.push(...intersectTile(r.value, a, b));
    if (found.length) break;
    if (loaded.every((r) => r.status === 'rejected')) throw new Error('No pudimos cargar las calles.');
  }
  // Mejor coincidencia de nombres primero; dentro de cada par de calles, agrupar cruces cercanos.
  const best = Math.min(...found.map((f) => f.score));
  found = found.filter((f) => f.score === best);
  const byPair = new Map<string, { names: [string, string]; pts: LatLng[] }>();
  for (const f of found) {
    const k = f.names.join('|');
    byPair.set(k, { names: f.names, pts: [...(byPair.get(k)?.pts ?? []), f.at] });
  }
  const results: RemoteResult[] = [];
  for (const { names, pts } of byPair.values()) {
    for (const at of clusterPoints(pts, CLUSTER_M)) {
      results.push({
        id: `x:${names.join('|')}@${at.lat.toFixed(4)},${at.lng.toFixed(4)}`,
        lat: at.lat,
        lng: at.lng,
        name: `${names[0]} y ${names[1]}`,
        address: 'Esquina',
        streets: [...names],
      });
    }
  }
  return results.sort((p, q) => haversine(p, near) - haversine(q, near)).slice(0, MAX_RESULTS);
}
