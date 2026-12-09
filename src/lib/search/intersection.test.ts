import { describe, expect, it } from 'vitest';
import { clusterPoints, lineIntersections, parseIntersection, streetNameScore } from './intersection';

describe('parseIntersection', () => {
  it('reconoce las formas habituales de escribir una esquina', () => {
    expect(parseIntersection('Corrientes y San Juan')).toEqual(['Corrientes', 'San Juan']);
    expect(parseIntersection('oroño e ituzaingo')).toEqual(['oroño', 'ituzaingo']);
    expect(parseIntersection('Pellegrini & Mitre')).toEqual(['Pellegrini', 'Mitre']);
    expect(parseIntersection('Corrientes esquina San Juan')).toEqual(['Corrientes', 'San Juan']);
    expect(parseIntersection('Corrientes / San Juan, Rosario')).toEqual(['Corrientes', 'San Juan']);
  });

  it('no confunde direcciones comunes con esquinas', () => {
    expect(parseIntersection('Laprida 873')).toBeNull();
    expect(parseIntersection('Entre Ríos 1200')).toBeNull();
    expect(parseIntersection('Laprida 873 y San Juan')).toBeNull();
    expect(parseIntersection('Co y S')).toBeNull();
  });
});

describe('streetNameScore', () => {
  it('acepta nombres parciales y sin tildes', () => {
    expect(streetNameScore('San Juan', 'san juan')).toBe(0);
    expect(streetNameScore('Bulevar Nicasio Oroño', 'orono')).toBe(1);
    expect(streetNameScore('Avenida Carlos Pellegrini', 'pellegrini')).toBe(1);
    expect(streetNameScore('Mendoza', 'san juan')).toBeNull();
  });
});

describe('lineIntersections', () => {
  it('encuentra el cruce de dos calles y el de calles que se tocan en un extremo', () => {
    const a = [
      [
        [0, 50],
        [100, 50],
      ] as [number, number][],
    ];
    const b = [
      [
        [40, 0],
        [40, 100],
      ] as [number, number][],
    ];
    expect(lineIntersections(a, b, 2)).toEqual([[40, 50]]);
    const t = [
      [
        [100, 50],
        [100, 0],
      ] as [number, number][],
    ];
    expect(lineIntersections(a, t, 2)).toEqual([[100, 50]]);
    expect(lineIntersections(a, [[[0, 60], [100, 60]]], 2)).toEqual([]);
  });
});

describe('clusterPoints', () => {
  it('junta los cruces de un bulevar de doble mano en uno solo', () => {
    const pts = [
      { lat: -32.9494, lng: -60.6433 },
      { lat: -32.94945, lng: -60.64335 },
      { lat: -32.96, lng: -60.65 },
    ];
    expect(clusterPoints(pts, 60)).toHaveLength(2);
  });
});
