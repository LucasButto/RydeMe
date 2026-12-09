import { describe, expect, it } from 'vitest';
import {
  CLEAR_M,
  distanceM,
  pickCandidates,
  probeLocations,
  PROBES_PER_POINT,
  streetMatches,
  VIA_RADIUS_M,
} from './candidates.js';

// Esquina de Corrientes y San Juan (Rosario), con datos reales del snap de ORS.
const corner = { lat: -32.9497, lng: -60.6434 };
const snapped = [
  { lng: -60.643319, lat: -32.949714, name: 'Corrientes' },
  { lng: -60.643309, lat: -32.949673, name: 'Corrientes' },
  { lng: -60.643329, lat: -32.949755, name: 'Corrientes' },
  { lng: -60.643382, lat: -32.949378, name: 'San Juan' },
  { lng: -60.643377, lat: -32.949954, name: 'Corrientes' },
  { lng: -60.643142, lat: -32.949422, name: 'San Juan' },
  { lng: -60.643367, lat: -32.949913, name: 'Corrientes' },
  { lng: -60.643622, lat: -32.949337, name: 'San Juan' },
  { lng: -60.643388, lat: -32.949995, name: 'Corrientes' },
];

describe('calles candidatas', () => {
  it('sondea el centro y 8 posiciones alrededor', () => {
    const probes = probeLocations(corner);
    expect(probes).toHaveLength(PROBES_PER_POINT);
    expect(probes[0]).toEqual(corner);
    for (const p of probes.slice(1)) expect(distanceM(corner, p)).toBeGreaterThan(15);
  });

  it('en una esquina devuelve las dos calles', () => {
    const c = pickCandidates(corner, 3, snapped);
    expect(c.map((x) => x.street).sort()).toEqual(['Corrientes', 'San Juan']);
    expect(c.every((x) => x.point === 3)).toBe(true);
    // Cada parada se corre lo justo para quedar despejada del cruce, dentro del radio de búsqueda.
    for (const x of c) expect(distanceM(corner, x)).toBeLessThanOrEqual(VIA_RADIUS_M);
    const sanJuan = c.find((x) => x.street === 'San Juan')!;
    expect(sanJuan.lng).toBeLessThan(-60.6435); // al oeste de Corrientes, no pegada al cruce
  });

  it('respeta la calle elegida por el usuario', () => {
    const c = pickCandidates({ ...corner, via: 'san juan' }, 0, snapped);
    expect(c.map((x) => x.street)).toEqual(['San Juan']);
  });

  it('si la calle elegida no aparece, vuelve a la elección automática', () => {
    const c = pickCandidates({ ...corner, via: 'Mendoza' }, 0, snapped);
    expect(c.map((x) => x.street).sort()).toEqual(['Corrientes', 'San Juan']);
  });

  it('sin calles cerca usa el punto tal cual', () => {
    expect(pickCandidates(corner, 1, [null, null])).toEqual([{ point: 1, ...corner, street: '' }]);
  });

  it('compara nombres sin tildes ni mayúsculas', () => {
    expect(streetMatches('Bulevar Nicasio Oroño', 'nicasio orono')).toBe(true);
    expect(streetMatches('San Juan', 'Mendoza')).toBe(false);
  });
});

describe('calle por defecto', () => {
  it('siempre incluye la calle a la que se engancharía el punto, aunque esté más lejos', () => {
    const p = { lat: -32.95, lng: -60.64 };
    const far = { lat: -32.95055, lng: -60.64, name: 'Avenida Carlos Pellegrini' }; // ~61 m
    const near1 = { lat: -32.95, lng: -60.64035, name: 'Entre Ríos' }; // ~33 m
    const c = pickCandidates(p, 0, [far, near1, null]);
    expect(c.map((x) => x.street).sort()).toEqual(['Avenida Carlos Pellegrini', 'Entre Ríos']);
  });
});

// Sondeos reales del snap de ORS (2026-12-09) alrededor de la esquina Corrientes y San Juan:
// el punto en la esquina y a 10, 20, 30 y 60 m hacia el oeste por San Juan.
const SJ_CORRIENTES: Record<number, { point: { lat: number; lng: number }; snapped: { lat: number; lng: number; name: string }[] }> = {
  0: {
    point: { lat: -32.9494026, lng: -60.6432423 },
    snapped: [
      { lat: -32.949403, lng: -60.643243, name: 'San Juan' },
      { lat: -32.949213, lng: -60.643196, name: 'Corrientes' },
      { lat: -32.949592, lng: -60.643289, name: 'Corrientes' },
      { lat: -32.949446, lng: -60.643019, name: 'San Juan' },
      { lat: -32.949364, lng: -60.643468, name: 'San Juan' },
      { lat: -32.949242, lng: -60.643203, name: 'Corrientes' },
      { lat: -32.94937, lng: -60.643433, name: 'San Juan' },
      { lat: -32.949441, lng: -60.643048, name: 'San Juan' },
      { lat: -32.949562, lng: -60.643282, name: 'Corrientes' },
    ],
  },
  10: {
    point: { lat: -32.9493826, lng: -60.6433467 },
    snapped: [
      { lat: -32.949385, lng: -60.643347, name: 'San Juan' },
      { lat: -32.949211, lng: -60.643196, name: 'Corrientes' },
      { lat: -32.94959, lng: -60.643289, name: 'Corrientes' },
      { lat: -32.949425, lng: -60.643124, name: 'San Juan' },
      { lat: -32.949345, lng: -60.643573, name: 'San Juan' },
      { lat: -32.949241, lng: -60.643203, name: 'Corrientes' },
      { lat: -32.949352, lng: -60.643538, name: 'San Juan' },
      { lat: -32.949506, lng: -60.643268, name: 'Corrientes' },
      { lat: -32.949363, lng: -60.643473, name: 'San Juan' },
    ],
  },
  20: {
    point: { lat: -32.9493626, lng: -60.643451 },
    snapped: [
      { lat: -32.949366, lng: -60.643452, name: 'San Juan' },
      { lat: -32.949358, lng: -60.643499, name: 'San Juan' },
      { lat: -32.949588, lng: -60.643288, name: 'Corrientes' },
      { lat: -32.94936, lng: -60.643232, name: 'Corrientes' },
      { lat: -32.949327, lng: -60.643678, name: 'San Juan' },
      { lat: -32.949239, lng: -60.643203, name: 'Corrientes' },
      { lat: -32.949333, lng: -60.643643, name: 'San Juan' },
      { lat: -32.949504, lng: -60.643268, name: 'Corrientes' },
      { lat: -32.949345, lng: -60.643577, name: 'San Juan' },
    ],
  },
  30: {
    point: { lat: -32.9493425, lng: -60.6435554 },
    snapped: [
      { lat: -32.949348, lng: -60.643557, name: 'San Juan' },
      { lat: -32.94934, lng: -60.643603, name: 'San Juan' },
      { lat: -32.949356, lng: -60.64351, name: 'San Juan' },
      { lat: -32.949387, lng: -60.643331, name: 'San Juan' },
      { lat: -32.949309, lng: -60.643783, name: 'San Juan' },
      { lat: -32.949237, lng: -60.643202, name: 'Corrientes' },
      { lat: -32.949315, lng: -60.643748, name: 'San Juan' },
      { lat: -32.949381, lng: -60.643366, name: 'San Juan' },
      { lat: -32.949327, lng: -60.643682, name: 'San Juan' },
    ],
  },
  60: {
    point: { lat: -32.9492824, lng: -60.6438684 },
    snapped: [
      { lat: -32.949294, lng: -60.643871, name: 'San Juan' },
      { lat: -32.949286, lng: -60.643918, name: 'San Juan' },
      { lat: -32.949302, lng: -60.643825, name: 'San Juan' },
      { lat: -32.949333, lng: -60.643645, name: 'San Juan' },
      { lat: -32.949255, lng: -60.644097, name: 'San Juan' },
      { lat: -32.949316, lng: -60.643746, name: 'San Juan' },
      { lat: -32.949261, lng: -60.644062, name: 'San Juan' },
      { lat: -32.949327, lng: -60.64368, name: 'San Juan' },
      { lat: -32.949272, lng: -60.643997, name: 'San Juan' },
    ],
  },
};

// Geometría real de la esquina (tiles de OpenFreeMap): punto de cruce y dirección de cada calle.
const CROSS = { lat: -32.949402645207904, lng: -60.64324231678769 };
const WEST_ON_SAN_JUAN = { e: -0.9748, n: 0.2231 };
const ALONG_CORRIENTES = { e: 0.2019, n: 0.9794 };
const M_LAT = 111_320;
const M_LNG = 111_320 * Math.cos((CROSS.lat * Math.PI) / 180);
const local = (p: { lat: number; lng: number }) => ({ x: (p.lng - CROSS.lng) * M_LNG, y: (p.lat - CROSS.lat) * M_LAT });
/** Distancia a la línea de una calle que pasa por el cruce. */
const offLine = (p: { lat: number; lng: number }, d: { e: number; n: number }) => {
  const { x, y } = local(p);
  return Math.abs(x * d.n - y * d.e);
};
const lineOf = (street: string) => (street === 'San Juan' ? WEST_ON_SAN_JUAN : ALONG_CORRIENTES);
const otherLine = (street: string) => (street === 'San Juan' ? ALONG_CORRIENTES : WEST_ON_SAN_JUAN);

describe('paradas despejadas del cruce (datos reales de Corrientes y San Juan)', () => {
  it('ninguna parada queda pegada a la otra calle: cada app la engancha a la misma', () => {
    for (const [m, v] of Object.entries(SJ_CORRIENTES)) {
      for (const via of [undefined, 'San Juan']) {
        for (const c of pickCandidates({ ...v.point, ...(via ? { via } : {}) }, 0, v.snapped)) {
          expect(offLine(c, lineOf(c.street)), `${m} m: ${c.street} sobre su calle`).toBeLessThan(3);
          expect(offLine(c, otherLine(c.street)), `${m} m: ${c.street} lejos de la otra`).toBeGreaterThanOrEqual(CLEAR_M - 1);
        }
      }
    }
  });

  it('en la esquina ofrece las dos calles, cada una a unos 20 m del cruce', () => {
    const c = pickCandidates(SJ_CORRIENTES[0]!.point, 0, SJ_CORRIENTES[0]!.snapped);
    expect(c.map((x) => x.street).sort()).toEqual(['Corrientes', 'San Juan']);
    for (const x of c) expect(distanceM(CROSS, x)).toBeLessThan(30);
  });

  it('a mitad de cuadra deja la parada donde la puso el usuario', () => {
    for (const m of [30, 60]) {
      const v = SJ_CORRIENTES[m]!;
      const c = pickCandidates(v.point, 0, v.snapped);
      expect(c.map((x) => x.street)).toEqual(['San Juan']);
      expect(distanceM(v.point, c[0]!)).toBeLessThan(2);
    }
  });

  it('cerca del cruce la corre lo justo, sin cambiarla de lado', () => {
    for (const m of [10, 20]) {
      const v = SJ_CORRIENTES[m]!;
      const sj = pickCandidates({ ...v.point, via: 'San Juan' }, 0, v.snapped)[0]!;
      expect(sj.street).toBe('San Juan');
      expect(distanceM(v.point, sj)).toBeLessThan(CLEAR_M);
      const { x, y } = local(sj);
      expect(x * WEST_ON_SAN_JUAN.e + y * WEST_ON_SAN_JUAN.n).toBeGreaterThan(0); // sigue al oeste de Corrientes
    }
  });

  it('si el usuario elige una calle pegada al cruce, se la respeta igual', () => {
    const v = SJ_CORRIENTES[30]!;
    const c = pickCandidates({ ...v.point, via: 'Corrientes' }, 0, v.snapped);
    expect(c.map((x) => x.street)).toEqual(['Corrientes']);
  });
});
