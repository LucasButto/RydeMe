import { describe, expect, it } from 'vitest';
import { decodeSharedRoute, encodeSharedRoute, shareUrl, type SharedRoute } from './shareCodec';
import type { RoutePoint } from '../types';

const pt = (i: number, extra: Partial<RoutePoint> = {}): RoutePoint => ({
  id: `p${i}`,
  lat: -32.9468123 + i / 100,
  lng: -60.6393456 - i / 100,
  name: `Parada ñandú ${i}`,
  address: `Córdoba ${1000 + i}, Rosario, Santa Fe`,
  source: 'search',
  ...extra,
});

const route: SharedRoute = {
  start: pt(0, { source: 'geo', capturedAt: 1_765_000_000_000, owner: 'Lucas', name: 'Mi ubicación' }),
  stops: [pt(1), pt(2, { icon: '🏠' }), pt(3), pt(4)],
  destination: pt(5),
  destinationMode: 'fixed',
  returnToStart: false,
  criterion: 'duration',
};

describe('ruta compartida', () => {
  it('codifica en base64url y vuelve a decodificar igual', async () => {
    const code = await encodeSharedRoute(route);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    const back = await decodeSharedRoute(code);
    expect(back.destinationMode).toBe('fixed');
    expect(back.criterion).toBe('duration');
    expect(back.returnToStart).toBe(false);
    expect(back.stops.map((s) => s.name)).toEqual(route.stops.map((s) => s.name));
    expect(back.stops[1]!.icon).toBe('🏠');
    expect(back.destination!.address).toBe('Córdoba 1005, Rosario, Santa Fe');
    expect(back.stops[0]!.lat).toBeCloseTo(route.stops[0]!.lat, 6);
  });

  it('conserva las coordenadas fijas y el dueño de "Mi ubicación"', async () => {
    const back = await decodeSharedRoute(await encodeSharedRoute(route));
    expect(back.start!.source).toBe('geo');
    expect(back.start!.capturedAt).toBe(1_765_000_000_000);
    expect(back.start!.owner).toBe('Lucas');
  });

  it('comprime: el link es más corto que el JSON', async () => {
    const code = await encodeSharedRoute(route);
    expect(code.length).toBeLessThan(JSON.stringify(route).length);
    expect(shareUrl('https://rydeme.app', code)).toBe(`https://rydeme.app/r?d=${code}`);
  });

  it('modo "terminar en la última parada" y volver al inicio no llevan destino', async () => {
    const back = await decodeSharedRoute(
      await encodeSharedRoute({ ...route, destinationMode: 'lastStop', returnToStart: true }),
    );
    expect(back.destination).toBeNull();
    expect(back.destinationMode).toBe('lastStop');
    expect(back.returnToStart).toBe(true);
  });

  it('rechaza links dañados', async () => {
    await expect(decodeSharedRoute('esto-no-es-una-ruta')).rejects.toThrow();
  });
});
