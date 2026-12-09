import { describe, expect, it } from 'vitest';
import { sortByProximity, withTimeout } from './proximity';

const ROSARIO = { lat: -32.9468, lng: -60.6393 };
const VENADO = { lat: -33.7456, lng: -61.9688 };

const results = [
  { id: 'ros', lat: -32.9482, lng: -60.6341 }, // Laprida 800, Rosario
  { id: 'bsas', lat: -34.6037, lng: -58.3816 }, // otra en Buenos Aires
  { id: 'vt', lat: -33.7461, lng: -61.9672 }, // Laprida 800, Venado Tuerto
];

describe('sortByProximity', () => {
  it('pone primero el resultado de la ciudad en la que estás', () => {
    expect(sortByProximity(results, ROSARIO).map((r) => r.id)).toEqual(['ros', 'vt', 'bsas']);
    expect(sortByProximity(results, VENADO).map((r) => r.id)[0]).toBe('vt');
  });

  it('dentro de la misma franja respeta el orden del proveedor', () => {
    const near = [
      { id: 'a', lat: -32.95, lng: -60.66 },
      { id: 'b', lat: -32.94, lng: -60.64 },
    ];
    expect(sortByProximity(near, ROSARIO).map((r) => r.id)).toEqual(['a', 'b']);
  });
});

describe('withTimeout', () => {
  it('aborta cuando vence el tiempo', async () => {
    const t = withTimeout(undefined, 10);
    await new Promise((r) => setTimeout(r, 30));
    expect(t.signal.aborted).toBe(true);
    expect((t.signal.reason as DOMException).name).toBe('TimeoutError');
  });

  it('propaga la cancelación externa', () => {
    const ctrl = new AbortController();
    const t = withTimeout(ctrl.signal, 10_000);
    ctrl.abort();
    expect(t.signal.aborted).toBe(true);
    t.cancel();
  });
});
