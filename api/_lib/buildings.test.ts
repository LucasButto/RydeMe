import { gunzipSync } from 'node:zlib';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader, PbfWriter } from 'pbf';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  encodePolygon,
  FALLBACK_RELEASE,
  handleBuildings,
  latestReleaseFrom,
  parseTileQuery,
  resetBuildingsState,
  slimBuildingsTile,
} from './buildings';

type Pt = { x: number; y: number };

/** Arma un tile MVT como los de Overture: capa building con atributos + building_part. */
function overtureLikeTile(polygons: Pt[][][]): Uint8Array {
  const w = new PbfWriter();
  const writeLayer = (spec: { name: string; polys: Pt[][][]; withPoint: boolean }, lw: PbfWriter) => {
    lw.writeVarintField(15, 2);
    lw.writeStringField(1, spec.name);
    spec.polys.forEach((rings, i) => {
      lw.writeMessage(
        2,
        (_: null, fw: PbfWriter) => {
          fw.writeVarintField(1, i + 1);
          fw.writePackedVarint(2, [0, 0, 1, 1]);
          fw.writeVarintField(3, 3);
          fw.writePackedVarint(4, encodePolygon(rings));
        },
        null,
      );
    });
    if (spec.withPoint) {
      lw.writeMessage(
        2,
        (_: null, fw: PbfWriter) => {
          fw.writeVarintField(3, 1);
          fw.writePackedVarint(4, [9, 50, 50]);
        },
        null,
      );
    }
    lw.writeStringField(3, 'sources');
    lw.writeStringField(3, '@geometry_source');
    lw.writeMessage(4, (_: null, vw: PbfWriter) => vw.writeStringField(1, '[{"dataset":"Google Open Buildings"}]'), null);
    lw.writeMessage(4, (_: null, vw: PbfWriter) => vw.writeStringField(1, 'Google Open Buildings'), null);
    lw.writeVarintField(5, 4096);
  };
  w.writeMessage(3, writeLayer, { name: 'building', polys: polygons, withPoint: true });
  w.writeMessage(3, writeLayer, { name: 'building_part', polys: polygons, withPoint: false });
  return w.finish();
}

const square = (x: number, y: number, s: number): Pt[] => [
  { x, y },
  { x: x + s, y },
  { x: x + s, y: y + s },
  { x, y: y + s },
  { x, y },
];

const decode = (buf: Uint8Array) => new VectorTile(new PbfReader(buf));

describe('parseTileQuery', () => {
  it('acepta solo tiles de zoom 14 dentro del mundo', () => {
    expect(parseTileQuery('/api/buildings?z=14&x=5431&y=9781')).toEqual({ z: 14, x: 5431, y: 9781 });
    expect(parseTileQuery('https://x.test/api/buildings?z=14&x=0&y=16383')).toEqual({ z: 14, x: 0, y: 16383 });
    expect(parseTileQuery('/api/buildings?z=13&x=1&y=1')).toBeNull();
    expect(parseTileQuery('/api/buildings?z=14&x=16384&y=1')).toBeNull();
    expect(parseTileQuery('/api/buildings?z=14&x=-1&y=1')).toBeNull();
    expect(parseTileQuery('/api/buildings?z=14&x=1.5&y=1')).toBeNull();
    expect(parseTileQuery('/api/buildings?z=14&x=1')).toBeNull();
  });
});

describe('latestReleaseFrom', () => {
  it('usa el campo latest del catálogo', () => {
    expect(latestReleaseFrom({ latest: '2026-12-16.0', links: [] })).toBe('2026-12-16.0');
  });

  it('si no hay latest, busca el link marcado', () => {
    const catalog = {
      links: [
        { rel: 'child', href: 'https://stac.overturemaps.org/2026-10-21.0/catalog.json' },
        { rel: 'child', href: 'https://stac.overturemaps.org/2026-11-18.0/catalog.json', latest: true },
      ],
    };
    expect(latestReleaseFrom(catalog)).toBe('2026-11-18.0');
  });

  it('rechaza valores raros', () => {
    expect(latestReleaseFrom({ latest: '../../etc' })).toBeNull();
    expect(latestReleaseFrom(null)).toBeNull();
    expect(latestReleaseFrom('2026-11-18.0')).toBeNull();
  });
});

describe('slimBuildingsTile', () => {
  it('deja solo los polígonos de building, sin atributos ni otras capas', () => {
    const polys = [[square(10, 10, 20)], [square(100, 100, 40), square(110, 110, 10)]];
    const slim = slimBuildingsTile(overtureLikeTile(polys))!;
    const vt = decode(slim);
    expect(Object.keys(vt.layers)).toEqual(['building']);
    const layer = vt.layers.building!;
    expect(layer.length).toBe(2);
    expect(layer.extent).toBe(4096);
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i);
      expect(f.type).toBe(3);
      expect(Object.keys(f.properties)).toEqual([]);
      const rings = f.loadGeometry().map((r) => r.map((p) => ({ x: p.x, y: p.y })));
      expect(rings).toEqual(polys[i]);
    }
    expect(slim.length).toBeLessThan(overtureLikeTile(polys).length / 2);
  });

  it('devuelve null si no hay edificios', () => {
    expect(slimBuildingsTile(overtureLikeTile([]))).toBeNull();
    expect(slimBuildingsTile(new PbfWriter().finish())).toBeNull();
  });
});

describe('encodePolygon', () => {
  it('ignora anillos de menos de 3 puntos', () => {
    expect(encodePolygon([[{ x: 0, y: 0 }, { x: 1, y: 1 }]])).toEqual([]);
  });
});

describe('handleBuildings', () => {
  const tile = overtureLikeTile([[square(10, 10, 20)]]);
  const catalog = (latest: string) => vi.fn(async () => new Response(JSON.stringify({ latest })));

  beforeEach(() => resetBuildingsState());

  it('devuelve el tile liviano, comprimido y cacheable, de la release más nueva', async () => {
    const getTile = vi.fn(async () => tile);
    const out = await handleBuildings('GET', '/api/buildings?z=14&x=5431&y=9781', {
      fetch: catalog('2026-12-16.0'),
      getTile,
    });
    expect(out.status).toBe(200);
    expect(getTile).toHaveBeenCalledWith('2026-12-16.0', { z: 14, x: 5431, y: 9781 });
    expect(out.headers['Content-Encoding']).toBe('gzip');
    expect(out.headers['Content-Type']).toBe('application/x-protobuf');
    expect(out.headers['Cache-Control']).toContain('s-maxage');
    const vt = decode(gunzipSync(out.body!));
    expect(vt.layers.building?.length).toBe(1);
  });

  it('consulta el catálogo una sola vez mientras dura el cache', async () => {
    const fetch = catalog('2026-12-16.0');
    let t = 0;
    const deps = { fetch, now: () => t, getTile: async () => tile };
    await handleBuildings('GET', '/api/buildings?z=14&x=1&y=1', deps);
    t = 60_000;
    await handleBuildings('GET', '/api/buildings?z=14&x=2&y=1', deps);
    expect(fetch).toHaveBeenCalledTimes(1);
    t = 7 * 60 * 60 * 1000;
    await handleBuildings('GET', '/api/buildings?z=14&x=3&y=1', deps);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('si el catálogo falla, usa la release conocida', async () => {
    const getTile = vi.fn(async () => tile);
    const fetch = vi.fn(async () => {
      throw new Error('offline');
    });
    const out = await handleBuildings('GET', '/api/buildings?z=14&x=1&y=1', { fetch, getTile });
    expect(out.status).toBe(200);
    expect(getTile).toHaveBeenCalledWith(FALLBACK_RELEASE, expect.anything());
  });

  it('responde 204 cuando el tile no tiene edificios', async () => {
    const out = await handleBuildings('GET', '/api/buildings?z=14&x=1&y=1', {
      fetch: catalog('2026-12-16.0'),
      getTile: async () => undefined,
    });
    expect(out.status).toBe(204);
    expect(out.body).toBeNull();
  });

  it('responde 502 sin cachear si Overture falla', async () => {
    const out = await handleBuildings('GET', '/api/buildings?z=14&x=1&y=1', {
      fetch: catalog('2026-12-16.0'),
      getTile: async () => {
        throw new Error('S3 caído');
      },
    });
    expect(out.status).toBe(502);
    expect(out.headers['Cache-Control']).toBe('no-store');
  });

  it('valida el método y el tile', async () => {
    const getTile = vi.fn();
    expect((await handleBuildings('POST', '/api/buildings?z=14&x=1&y=1', { getTile })).status).toBe(405);
    expect((await handleBuildings('GET', '/api/buildings?z=3&x=1&y=1', { getTile })).status).toBe(400);
    expect(getTile).not.toHaveBeenCalled();
  });
});
