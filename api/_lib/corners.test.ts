import { describe, expect, it } from 'vitest';
import { distanceM } from './candidates';
import { CORNER_CLEAR_M, clearCorners, cornerCandidates, moveFromCorners, tilesAround, type StreetLine } from './corners';
import type { Candidate } from './types';

// Cuadrícula alrededor de San Juan y Corrientes (Rosario), en metros desde la esquina.
const O = { lat: -32.949413, lng: -60.64324 };
const at = (x: number, y: number) => ({
  lat: O.lat + y / 111_195,
  lng: O.lng + x / (111_195 * Math.cos((O.lat * Math.PI) / 180)),
});
const line = (name: string, ...pts: [number, number][]): StreetLine => ({ name, pts: pts.map(([x, y]) => at(x, y)) });

// San Juan corre de este a oeste; Corrientes cruza en x = 0, Paraguay en x = -136, Entre Ríos en x = 130.
const grid: StreetLine[] = [
  line('San Juan', [300, 0], [-300, 0]),
  line('Corrientes', [0, 200], [0, -200]),
  line('Paraguay', [-136, 200], [-136, -200]),
  line('Entre Ríos', [130, 200], [130, -200]),
  line('Mendoza', [300, -130], [-300, -130]),
];
const cand = (x: number, y = 0, street = 'San Juan'): Candidate => ({ point: 0, ...at(x, y), street });
const xOf = (c: { lat: number; lng: number }) => (c.lng - O.lng) * 111_195 * Math.cos((O.lat * Math.PI) / 180);

describe('paradas lejos de las esquinas', () => {
  it(`corre sobre su calle una parada a 36 m del cruce hasta ${CORNER_CLEAR_M} m`, () => {
    const c = moveFromCorners(cand(-36), grid);
    expect(xOf(c)).toBeCloseTo(-CORNER_CLEAR_M, 0);
    expect(c.street).toBe('San Juan');
    // Sigue sobre San Juan (y = 0).
    expect(Math.abs(c.lat - O.lat) * 111_195).toBeLessThan(1);
  });

  it('del otro lado del cruce, la corre hacia el otro lado', () => {
    expect(xOf(moveFromCorners(cand(20), grid))).toBeCloseTo(CORNER_CLEAR_M, 0);
  });

  it('a mitad de cuadra no la toca', () => {
    const c = cand(-68);
    expect(moveFromCorners(c, grid)).toEqual(c);
  });

  it('en una cuadra corta la deja a mitad de cuadra', () => {
    const short = [...grid.filter((s) => s.name !== 'Paraguay'), line('Pasaje Lagos', [-80, 200], [-80, -200])];
    expect(xOf(moveFromCorners(cand(-20), short))).toBeCloseTo(-40, 0);
  });

  it('cuenta los cruces en T', () => {
    const t = [line('San Juan', [300, 0], [-300, 0]), line('Pasaje', [-30, 3], [-30, 150])];
    expect(xOf(moveFromCorners(cand(-10), t))).toBeCloseTo(-30 + CORNER_CLEAR_M, 0);
  });

  it('una parada sobre Corrientes se corre sobre Corrientes', () => {
    const c = moveFromCorners(cand(0, -25, 'Corrientes'), grid);
    expect(xOf(c)).toBeCloseTo(0, 0);
    expect(distanceM(O, c)).toBeCloseTo(CORNER_CLEAR_M, 0);
  });

  it('no toca paradas sin calle, sin trazado o lejos de su calle', () => {
    expect(moveFromCorners(cand(-20, 0, ''), grid)).toEqual(cand(-20, 0, ''));
    expect(moveFromCorners(cand(-20, 0, 'Córdoba'), grid)).toEqual(cand(-20, 0, 'Córdoba'));
    expect(moveFromCorners(cand(-20, 60), grid)).toEqual(cand(-20, 60));
  });

  describe('esquina con "Parar sobre" (San Juan y Corrientes, sobre San Juan)', () => {
    // Tramos de mano única: los puntos van en el sentido del tránsito.
    const oneway = (...pts: [number, number][]): StreetLine => ({ ...line('', ...pts), oneway: true });
    const westbound = [...grid, oneway([300, 0], [-300, 0])];
    const eastbound = [...grid, oneway([-300, 0], [300, 0])];

    it('mano única hacia el oeste: queda antes del cruce, del lado este', () => {
      // El sondeo eligió un lugar pasando Corrientes (x = -22): igual vuelve antes del cruce.
      expect(xOf(moveFromCorners(cand(-22), westbound, O))).toBeCloseTo(CORNER_CLEAR_M, 0);
      expect(xOf(moveFromCorners(cand(22), westbound, O))).toBeCloseTo(CORNER_CLEAR_M, 0);
    });

    it('mano única hacia el este: queda antes del cruce, del lado oeste', () => {
      expect(xOf(moveFromCorners(cand(22), eastbound, O))).toBeCloseTo(-CORNER_CLEAR_M, 0);
    });

    it('un bulevar (dos manos de Corrientes) cuenta como un solo cruce', () => {
      const boulevard = [...westbound, line('Corrientes', [-25, 200], [-25, -200])];
      // Esquina marcada sobre la mano oeste: la parada igual queda antes de la mano este.
      const c = moveFromCorners(cand(-45), boulevard, at(-25, 0));
      expect(xOf(c)).toBeCloseTo(CORNER_CLEAR_M, 0);
    });

    it('en una cuadra corta, a mitad de cuadra del lado de llegada', () => {
      const short = [...westbound.filter((s) => s.name !== 'Entre Ríos'), line('Pasaje', [80, 200], [80, -200])];
      expect(xOf(moveFromCorners(cand(-22), short, O))).toBeCloseTo(40, 0);
    });

    it('doble mano: ofrece los dos lados, cada uno antes del cruce (el más cercano primero)', () => {
      const both = cornerCandidates(cand(-22), grid, O);
      expect(both.map((c) => Math.round(xOf(c)))).toEqual([-CORNER_CLEAR_M, CORNER_CLEAR_M]);
      expect(both.map((c) => c.alt)).toEqual([undefined, true]);
      expect(both.every((c) => c.street === 'San Juan')).toBe(true);
      expect(xOf(moveFromCorners(cand(-22), grid, O))).toBeCloseTo(-CORNER_CLEAR_M, 0);
    });

    it('un punto lejos del cruce o sin calle elegida: un solo lugar (la regla general)', () => {
      expect(cornerCandidates(cand(-36), westbound, at(-36, 0)).map((c) => Math.round(xOf(c)))).toEqual([-CORNER_CLEAR_M]);
      expect(cornerCandidates(cand(-36), grid)).toHaveLength(1);
    });

    it('clearCorners usa el punto original solo si tiene calle elegida', async () => {
      const per = [[{ ...cand(-22), point: 0 }], [{ ...cand(-22), point: 1 }]];
      const moved = await clearCorners(per, async () => westbound, [{ ...O, via: 'San Juan' }, O]);
      expect(moved.flat().map((c) => Math.round(xOf(c)))).toEqual([CORNER_CLEAR_M, -CORNER_CLEAR_M]);
    });

    it('clearCorners agrega el otro lado en una esquina doble mano', async () => {
      const moved = await clearCorners([[cand(-22)]], async () => grid, [{ ...O, via: 'San Juan' }]);
      expect(moved[0]!.map((c) => Math.round(xOf(c)))).toEqual([-CORNER_CLEAR_M, CORNER_CLEAR_M]);
    });
  });

  it('si no se pueden cargar las calles, deja todo como estaba', async () => {
    const per = [[cand(-20)], [cand(-36)]];
    expect(await clearCorners(per, async () => Promise.reject(new Error('sin red')))).toEqual(per);
    const moved = await clearCorners(per, async () => grid);
    expect(moved.flat().map((c) => Math.round(xOf(c)))).toEqual([-CORNER_CLEAR_M, -CORNER_CLEAR_M]);
  });

  it('pide el tile de cada parada y el vecino si está cerca del borde', () => {
    // La esquina queda a ~120 m del borde oeste de su tile: se pide también el de al lado.
    expect(tilesAround([O])).toEqual(['5432/9781', '5431/9781']);
    // A mitad de tile, uno solo (y sin repetir).
    expect(tilesAround([at(900, 0), at(950, 0)])).toEqual(['5432/9781']);
  });
});
