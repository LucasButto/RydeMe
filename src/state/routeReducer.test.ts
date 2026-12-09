import { describe, expect, it } from 'vitest';
import { emptyDraft, isReady, pointsSignature, routeReducer } from './routeReducer';
import type { RouteDraft, RoutePoint } from '../lib/types';

const p = (id: string, lat = -32.9): RoutePoint => ({ id, lat, lng: -60.6, name: id, address: id, source: 'search' });

describe('routeReducer', () => {
  it('agrega hasta 8 paradas', () => {
    let s = emptyDraft;
    for (let i = 0; i < 10; i++) s = routeReducer(s, { type: 'setPoint', slot: { kind: 'stop' }, point: p(`s${i}`) });
    expect(s.stops).toHaveLength(8);
  });

  it('reordena paradas y la firma no cambia por el orden', () => {
    let s: RouteDraft = { ...emptyDraft, start: p('a'), stops: [p('b'), p('c'), p('d')], destination: p('e') };
    const sig = pointsSignature(s);
    s = routeReducer(s, { type: 'moveStop', from: 0, to: 2 });
    expect(s.stops.map((x) => x.id)).toEqual(['c', 'd', 'b']);
    expect(pointsSignature(s)).toBe(sig);
    s = routeReducer(s, { type: 'updatePoint', id: 'c', patch: { lat: -33 } });
    expect(pointsSignature(s)).not.toBe(sig);
  });

  it('isReady según el modo de destino', () => {
    const s = { ...emptyDraft, destinationMode: 'fixed' as const, start: p('a'), stops: [p('b')] };
    expect(isReady(s)).toBe(false);
    expect(isReady({ ...s, destinationMode: 'lastStop' })).toBe(true);
    expect(isReady({ ...s, returnToStart: true })).toBe(true);
    expect(isReady({ ...s, destination: p('z') })).toBe(true);
  });

  it('elimina cualquier punto por id', () => {
    const s = { ...emptyDraft, start: p('a'), stops: [p('b')], destination: p('c') };
    expect(routeReducer(s, { type: 'removePoint', id: 'a' }).start).toBeNull();
    expect(routeReducer(s, { type: 'removePoint', id: 'b' }).stops).toHaveLength(0);
  });
});
