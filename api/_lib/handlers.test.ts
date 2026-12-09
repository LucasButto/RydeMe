import { describe, expect, it, vi } from 'vitest';
import { MemoryCache } from './cache.js';
import { fitCandidates, handleDirections, handleMatrix, toWebResponse } from './handlers.js';
import { MOCK_DETOUR, MOCK_SPEED_MS } from './mock.js';

const pts = (n: number) => Array.from({ length: n }, (_, i) => ({ lat: -32.94 - i * 0.01, lng: -60.64 }));
const deps = (over: Partial<Parameters<typeof handleMatrix>[2]> = {}) => ({ cache: new MemoryCache<unknown>(), ...over });

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('validación de entrada', () => {
  it('rechaza más de 10 puntos', async () => {
    const res = await handleMatrix('POST', { points: pts(11) }, deps());
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: { code: 'INVALID_INPUT', message: expect.stringMatching(/10 puntos/) } });
  });

  it('rechaza menos de 2 puntos y cuerpos sin puntos', async () => {
    expect((await handleMatrix('POST', { points: pts(1) }, deps())).status).toBe(400);
    expect((await handleMatrix('POST', null, deps())).status).toBe(400);
    expect((await handleMatrix('POST', { points: 'x' }, deps())).status).toBe(400);
  });

  it('rechaza coordenadas inválidas', async () => {
    for (const bad of [{ lat: 91, lng: 0 }, { lat: 0, lng: -181 }, { lat: '1', lng: 2 }, { lat: NaN, lng: 1 }, null]) {
      const res = await handleDirections('POST', { points: [pts(1)[0], bad] }, deps());
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: { message: expect.stringMatching(/punto 2/) } });
    }
  });

  it('solo acepta POST', async () => {
    expect((await handleMatrix('GET', null, deps())).status).toBe(405);
  });
});

describe('sin ORS_API_KEY usa el ruteo simulado', () => {
  it('matriz haversine × 1,3 a 30 km/h', async () => {
    const res = await handleMatrix('POST', { points: pts(3) }, deps({ apiKey: '' }));
    expect(res.status).toBe(200);
    const body = res.body as { distances: number[][]; durations: number[][]; provider: string };
    expect(body.provider).toBe('mock');
    expect(body.distances[0]![0]).toBe(0);
    // 0,01° de latitud ≈ 1112 m
    expect(body.distances[0]![1]).toBeCloseTo(1112 * MOCK_DETOUR, -1);
    expect(body.durations[0]![1]).toBe(Math.round(body.distances[0]![1]! / MOCK_SPEED_MS));
  });

  it('directions devuelve una polilínea con los puntos', async () => {
    const res = await handleDirections('POST', { points: pts(3) }, deps());
    const body = res.body as { coordinates: number[][]; provider: string; distance: number };
    expect(body.provider).toBe('mock');
    expect(body.coordinates).toHaveLength(3);
    expect(body.coordinates[0]).toEqual([-60.64, -32.94]);
    expect(body.distance).toBeGreaterThan(0);
  });
});

describe('con ORS (simulado)', () => {
  it('llama a ORS con la key en el header y lng,lat', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(200, { distances: [[0, 10], [12, 0]], durations: [[0, 5], [6, 0]] }),
    );
    const res = await handleMatrix('POST', { points: pts(2) }, deps({ apiKey: 'secreta', fetch: fetchMock }));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ distances: [[0, 10], [12, 0]], durations: [[0, 5], [6, 0]], provider: 'ors' });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.heigit.org/openrouteservice/v2/matrix/driving-car');
    expect((init.headers as Record<string, string>).Authorization).toBe('secreta');
    expect(JSON.parse(init.body as string).locations[0]).toEqual([-60.64, -32.94]);
  });

  it('directions lee el GeoJSON de ORS', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(200, {
        features: [{ geometry: { coordinates: [[1, 2], [3, 4]] }, properties: { summary: { distance: 100, duration: 20 } } }],
      }),
    );
    const res = await handleDirections('POST', { points: pts(2) }, deps({ apiKey: 'k', fetch: fetchMock }));
    expect(res.body).toEqual({ coordinates: [[1, 2], [3, 4]], distance: 100, duration: 20, provider: 'ors' });
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toContain('/v2/directions/driving-car/geojson');
  });

  it('cachea por combinación de coordenadas', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { distances: [[0, 1], [1, 0]], durations: [[0, 1], [1, 0]] }));
    const d = deps({ apiKey: 'k', fetch: fetchMock });
    const a = await handleMatrix('POST', { points: pts(2) }, d);
    const b = await handleMatrix('POST', { points: pts(2) }, d);
    expect(a.headers?.['X-Cache']).toBe('MISS');
    expect(b.headers?.['X-Cache']).toBe('HIT');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await handleMatrix('POST', { points: pts(3).slice(1) }, d);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    [429, {}, 'RATE_LIMIT', /límite de uso/],
    [401, {}, 'AUTH', /key/],
    [403, { error: 'Access to this API has been disallowed' }, 'AUTH', /key/],
    [404, { error: { code: 2010, message: 'Could not find routable point within a radius of 350.0 meters' } }, 'UNROUTABLE', /calle/],
    [400, { error: { code: 6004, message: 'Request parameters exceed the server configuration limits.' } }, 'TOO_FAR', /demasiado larga/],
    [500, {}, 'UPSTREAM', /no responde/],
  ])('traduce el error %i de ORS a un mensaje claro', async (status, payload, code, msg) => {
    const fetchMock = vi.fn(async () => jsonResponse(status, payload));
    const res = await handleMatrix('POST', { points: pts(2) }, deps({ apiKey: 'k', fetch: fetchMock }));
    expect(res.body).toMatchObject({ error: { code, message: expect.stringMatching(msg) } });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('error de red → mensaje claro', async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const res = await handleMatrix('POST', { points: pts(2) }, deps({ apiKey: 'k', fetch: fetchMock }));
    expect(res.status).toBe(502);
    expect(res.body).toMatchObject({ error: { message: expect.stringMatching(/No pudimos conectarnos/) } });
  });

  it('matriz con nulls (punto sin ruta) → UNROUTABLE', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { distances: [[0, null], [1, 0]], durations: [[0, null], [1, 0]] }));
    const res = await handleMatrix('POST', { points: pts(2) }, deps({ apiKey: 'k', fetch: fetchMock }));
    expect(res.body).toMatchObject({ error: { code: 'UNROUTABLE' } });
  });
});

describe('adaptador web', () => {
  it('convierte Request/Response', async () => {
    const req = new Request('http://x/api/matrix', { method: 'POST', body: JSON.stringify({ points: pts(2) }) });
    const res = await toWebResponse(handleMatrix, req, deps());
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect((await res.json()).provider).toBe('mock');
  });
});

describe('matriz con calles candidatas (snap)', () => {
  const snapResponse = (n: number) => ({
    locations: Array.from({ length: n * 9 }, (_, i) => {
      const p = Math.floor(i / 9);
      // El punto 0 tiene dos calles cerca; el 1, una sola.
      const name = p === 0 && i % 2 ? 'San Juan' : p === 0 ? 'Corrientes' : 'Mendoza';
      return { location: [-60.64 + (i % 9) * 0.00005, -32.94 - p * 0.01], name };
    }),
  });

  it('pide el snap, arma la matriz entre candidatas y devuelve a qué punto corresponde cada una', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/snap/')) return jsonResponse(200, snapResponse(2));
      const n = JSON.parse(init!.body as string).locations.length;
      const m = Array.from({ length: n }, () => Array.from({ length: n }, () => 1));
      return jsonResponse(200, { distances: m, durations: m });
    });
    const res = await handleMatrix('POST', { points: pts(2), snap: true }, deps({ apiKey: 'k', fetch: fetchMock }));
    expect(res.status).toBe(200);
    const body = res.body as { candidates: { point: number; street: string }[]; distances: number[][] };
    expect(fetchMock.mock.calls[0]![0]).toContain('/v2/snap/driving-car');
    expect(body.candidates.map((c) => c.point)).toEqual([0, 0, 1]);
    expect(body.distances).toHaveLength(3);
  });

  it('si hay demasiadas candidatas, primero descarta los segundos lados de las esquinas', () => {
    const c = (point: number, alt?: true) => ({ point, lat: 0, lng: 0, street: 'San Juan', ...(alt ? { alt } : {}) });
    const base = Array.from({ length: 28 }, (_, i) => c(i % 10));
    expect(fitCandidates([...base, c(0, true)])).toHaveLength(29);
    const many = [...base, c(0, true), c(1, true), c(2, true)];
    expect(fitCandidates(many)).toEqual(base);
    expect(fitCandidates(Array.from({ length: 31 }, (_, i) => c(i % 10)))).toBeNull();
  });

  it('si el snap falla, sigue con la matriz común', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.includes('/snap/') ? jsonResponse(500, {}) : jsonResponse(200, { distances: [[0, 1], [1, 0]], durations: [[0, 1], [1, 0]] }),
    );
    const res = await handleMatrix('POST', { points: pts(2), snap: true }, deps({ apiKey: 'k', fetch: fetchMock }));
    expect(res.status).toBe(200);
    expect(res.body).not.toHaveProperty('candidates');
  });

  it('acepta la calle elegida (via) y rechaza valores inválidos', async () => {
    const ok = await handleMatrix('POST', { points: [{ ...pts(1)[0], via: 'San Juan' }, pts(2)[1]] }, deps());
    expect(ok.status).toBe(200);
    const bad = await handleMatrix('POST', { points: [{ ...pts(1)[0], via: 3 }, pts(2)[1]] }, deps());
    expect(bad.status).toBe(400);
  });
});
