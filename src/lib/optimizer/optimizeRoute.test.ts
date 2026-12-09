import { describe, expect, it } from 'vitest';
import { evaluateOrder, optimizeRoute, routeSequence } from './optimizeRoute';
import type { Matrix } from '../types';

/** Matriz a partir de puntos sobre una recta (distancia = |a-b| km, duración = distancia * k). */
function lineMatrix(xs: number[], durationFactor = 60): Matrix {
  const distances = xs.map((a) => xs.map((b) => Math.abs(a - b) * 1000));
  const durations = distances.map((row) => row.map((d) => (d / 1000) * durationFactor));
  return { distances, durations };
}

function brute(matrix: Matrix, stopCount: number, endMode: 'fixed' | 'free' | 'return', key: 'distances' | 'durations') {
  const perms: number[][] = [];
  const rec = (rest: number[], acc: number[]) => {
    if (!rest.length) perms.push(acc);
    rest.forEach((x, i) => rec([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, x]));
  };
  rec(Array.from({ length: stopCount }, (_, i) => i), []);
  return Math.min(
    ...perms.map((p) => {
      const seq = routeSequence(p, { stopCount, endMode });
      return seq.slice(1).reduce((s, v, i) => s + matrix[key][seq[i]!]![v]!, 0);
    }),
  );
}

describe('optimizeRoute', () => {
  it('destino fijo: recorre las paradas en orden sobre una recta', () => {
    // inicio 0, paradas en 3, 1, 2; destino en 4
    const m = lineMatrix([0, 3, 1, 2, 4]);
    const [best] = optimizeRoute(m, { stopCount: 3, endMode: 'fixed', criterion: 'distance' });
    expect(best!.order).toEqual([1, 2, 0]);
    expect(best!.sequence).toEqual([0, 2, 3, 1, 4]);
    expect(best!.distance).toBe(4000);
  });

  it('destino libre: deja para el final la parada más lejana', () => {
    const m = lineMatrix([0, 5, 1, 3]);
    const [best] = optimizeRoute(m, { stopCount: 3, endMode: 'free', criterion: 'distance' });
    expect(best!.order).toEqual([1, 2, 0]);
    expect(best!.sequence).toEqual([0, 2, 3, 1]);
    expect(best!.distance).toBe(5000);
  });

  it('volver al inicio: la secuencia termina en el índice 0 y suma la vuelta', () => {
    const m = lineMatrix([0, 2, 4]);
    const [best] = optimizeRoute(m, { stopCount: 2, endMode: 'return', criterion: 'distance' });
    expect(best!.sequence[0]).toBe(0);
    expect(best!.sequence.at(-1)).toBe(0);
    expect(best!.distance).toBe(8000);
  });

  it('una sola parada', () => {
    const m = lineMatrix([0, 7, 10]);
    const res = optimizeRoute(m, { stopCount: 1, endMode: 'fixed', criterion: 'duration' });
    expect(res).toHaveLength(1);
    expect(res[0]!.sequence).toEqual([0, 1, 2]);
  });

  it('8 paradas: encuentra el óptimo exacto y devuelve 3 opciones ordenadas', () => {
    // matriz asimétrica pseudoaleatoria y determinística
    let seed = 42;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const size = 10;
    const distances = Array.from({ length: size }, (_, i) =>
      Array.from({ length: size }, (_, j) => (i === j ? 0 : Math.round(500 + rnd() * 9500))),
    );
    const durations = distances.map((r) => r.map((d) => Math.round(d / 8 + rnd() * 60)));
    const m = { distances, durations };
    const t0 = performance.now();
    const res = optimizeRoute(m, { stopCount: 8, endMode: 'fixed', criterion: 'distance' });
    expect(performance.now() - t0).toBeLessThan(2000);
    expect(res).toHaveLength(3);
    expect(res[0]!.distance).toBe(brute(m, 8, 'fixed', 'distances'));
    expect(res[0]!.distance).toBeLessThanOrEqual(res[1]!.distance);
    expect(res[1]!.distance).toBeLessThanOrEqual(res[2]!.distance);
    expect(new Set(res[0]!.order)).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7]));

    const byTime = optimizeRoute(m, { stopCount: 8, endMode: 'fixed', criterion: 'duration' });
    expect(byTime[0]!.duration).toBe(brute(m, 8, 'fixed', 'durations'));
  });

  it('empates: desempata por el otro criterio y después por el orden, de forma estable', () => {
    // Todas las distancias iguales: gana la de menor duración.
    const distances = [
      [0, 1, 1, 1],
      [1, 0, 1, 1],
      [1, 1, 0, 1],
      [1, 1, 1, 0],
    ];
    const durations = [
      [0, 10, 5, 9],
      [10, 0, 10, 1],
      [5, 10, 0, 10],
      [9, 1, 10, 0],
    ];
    const res = optimizeRoute({ distances, durations }, { stopCount: 2, endMode: 'fixed', criterion: 'distance' });
    expect(res[0]!.order).toEqual([1, 0]);
    // Empate total → menor orden lexicográfico primero.
    const flat = [
      [0, 1, 1],
      [1, 0, 1],
      [1, 1, 0],
    ];
    const tie = optimizeRoute({ distances: flat, durations: flat }, { stopCount: 2, endMode: 'free', criterion: 'duration' });
    expect(tie.map((o) => o.order)).toEqual([
      [0, 1],
      [1, 0],
    ]);
  });

  it('rechaza matrices del tamaño incorrecto y más de 8 paradas', () => {
    const m = lineMatrix([0, 1, 2]);
    expect(() => optimizeRoute(m, { stopCount: 2, endMode: 'fixed', criterion: 'distance' })).toThrow();
    expect(() => optimizeRoute(lineMatrix(Array.from({ length: 11 }, (_, i) => i)), { stopCount: 9, endMode: 'fixed', criterion: 'distance' })).toThrow();
  });

  it('evaluateOrder calcula los totales de un orden manual', () => {
    const m = lineMatrix([0, 3, 1, 2, 4]);
    const manual = evaluateOrder(m, [0, 1, 2], { stopCount: 3, endMode: 'fixed' });
    expect(manual.distance).toBe(3000 + 2000 + 1000 + 2000);
  });
});

describe('calles candidatas (esquinas)', () => {
  // Inicio (0) → parada en la esquina de Corrientes y San Juan (1) → destino (2).
  // Índices de la matriz: 0 = inicio, 1 = parada sobre Corrientes, 2 = parada sobre San Juan, 3 = destino.
  // Entrar por Corrientes (mano única) obliga a dar la vuelta a la manzana: 1672 m contra 1170 m.
  const candidates = [
    { point: 0, lat: 0, lng: 0, street: 'Laprida' },
    { point: 1, lat: 0, lng: 0, street: 'Corrientes' },
    { point: 1, lat: 0, lng: 0, street: 'San Juan' },
    { point: 2, lat: 0, lng: 0, street: 'Paraguay' },
  ];
  const distances = [
    [0, 1672, 1170, 3000],
    [9999, 0, 400, 900],
    [9999, 500, 0, 950],
    [9999, 9999, 9999, 0],
  ];
  const matrix = { distances, durations: distances.map((r) => r.map((v) => v / 10)), candidates };

  it('elige la calle que da el mejor recorrido y para ahí al llegar y al salir', () => {
    const [best] = optimizeRoute(matrix, { stopCount: 1, endMode: 'fixed', criterion: 'distance' });
    expect(best!.sequence).toEqual([0, 1, 2]);
    expect(best!.stopsAt).toEqual([0, 2, 3]);
    expect(best!.distance).toBe(1170 + 950);
  });

  it('con una sola calle por punto, stopsAt coincide con la secuencia', () => {
    const plain = { distances: [[0, 1], [1, 0]], durations: [[0, 1], [1, 0]] };
    const [o] = optimizeRoute(plain, { stopCount: 1, endMode: 'free', criterion: 'distance' });
    expect(o!.stopsAt).toEqual(o!.sequence);
  });

  it('en una esquina doble mano, pasando derecho, para del lado al que llega (antes del cruce)', () => {
    // Inicio (x = 0) → esquina de San Juan y Francia (x = 500) → destino (x = 1000), por San Juan.
    // Candidatas de la esquina: antes del cruce (x = 445) y después (x = 555). Recorrido total igual.
    const xs = [0, 555, 445, 1000];
    const side = [
      { point: 0, lat: 0, lng: 0, street: 'San Juan' },
      { point: 1, lat: 0, lng: 0, street: 'San Juan' },
      { point: 1, lat: 0, lng: 0, street: 'San Juan' },
      { point: 2, lat: 0, lng: 0, street: 'San Juan' },
    ];
    const d = xs.map((a) => xs.map((b) => Math.abs(a - b)));
    const m = { distances: d, durations: d.map((r) => r.map((v) => v / 10)), candidates: side };
    for (const criterion of ['distance', 'duration'] as const) {
      const [best] = optimizeRoute(m, { stopCount: 1, endMode: 'fixed', criterion });
      expect(best!.stopsAt).toEqual([0, 2, 3]);
      expect(best!.distance).toBe(1000);
    }
    // Llegando desde el otro lado (inicio en x = 1000, destino en x = 0), para en x = 555.
    const back = [1000, 555, 445, 0];
    const d2 = back.map((a) => back.map((b) => Math.abs(a - b)));
    const [rev] = optimizeRoute({ distances: d2, durations: d2, candidates: side }, { stopCount: 1, endMode: 'fixed', criterion: 'distance' });
    expect(rev!.stopsAt).toEqual([0, 1, 3]);
  });

  it('el lado de llegada no se elige si el recorrido empeora de verdad', () => {
    // Parar antes del cruce obligaría a volver 400 m: se queda el lado más barato.
    const side = [
      { point: 0, lat: 0, lng: 0, street: 'San Juan' },
      { point: 1, lat: 0, lng: 0, street: 'San Juan' },
      { point: 1, lat: 0, lng: 0, street: 'San Juan' },
      { point: 2, lat: 0, lng: 0, street: 'Paraguay' },
    ];
    const d = [
      [0, 600, 500, 2000],
      [9999, 0, 110, 300],
      [9999, 110, 0, 700],
      [9999, 9999, 9999, 0],
    ];
    const [best] = optimizeRoute({ distances: d, durations: d, candidates: side }, { stopCount: 1, endMode: 'fixed', criterion: 'distance' });
    expect(best!.stopsAt).toEqual([0, 1, 3]);
  });

  it('rechaza una matriz con candidatas si a un punto le falta calle', () => {
    const bad = { ...matrix, candidates: candidates.map((c) => ({ ...c, point: c.point === 2 ? 1 : c.point })) };
    expect(() => optimizeRoute(bad, { stopCount: 1, endMode: 'fixed', criterion: 'distance' })).toThrow(/candidata/);
  });
});
