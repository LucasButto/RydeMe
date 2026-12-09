import { describe, expect, it } from 'vitest';
import { pointSubtitle, pointTitle } from './pointLabel';
import type { RoutePoint } from './types';

const base: RoutePoint = { id: '1', lat: 0, lng: 0, name: 'Córdoba 1200', address: 'Córdoba 1200, Rosario', source: 'geo', capturedAt: new Date(2026, 0, 1, 15, 42).getTime() };

describe('pointTitle', () => {
  it('ubicación propia', () => expect(pointTitle(base)).toBe('Tu ubicación · Córdoba 1200'));
  it('ubicación de otra persona', () =>
    expect(pointTitle({ ...base, foreign: true, owner: 'Lucas' })).toBe('Ubicación de Lucas a las 15:42'));
  it('ubicación compartida sin nombre', () =>
    expect(pointTitle({ ...base, foreign: true })).toBe('Ubicación compartida a las 15:42'));
  it('otros puntos usan su nombre', () => expect(pointTitle({ ...base, source: 'search' })).toBe('Córdoba 1200'));
});

describe('pointSubtitle', () => {
  it('no repite el nombre', () =>
    expect(pointSubtitle({ ...base, source: 'search', name: 'Córdoba 1200' })).toBe('Rosario'));
  it('deja la dirección si no empieza con el nombre', () =>
    expect(pointSubtitle({ ...base, name: 'Casa' })).toBe('Córdoba 1200, Rosario'));
});
