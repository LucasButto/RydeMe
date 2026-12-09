import { MAX_STOPS, type Criterion, type Matrix } from '../types';

/**
 * Cómo termina la ruta:
 * - `fixed`: hay un destino fijo (último índice de la matriz).
 * - `free`: termina en la última parada; el optimizador elige cuál.
 * - `return`: vuelve al inicio (índice 0).
 */
export type EndMode = 'fixed' | 'free' | 'return';

export interface OptimizeOptions {
  /** Cantidad de paradas intermedias (índices 1..stopCount de la matriz). */
  stopCount: number;
  endMode: EndMode;
  criterion: Criterion;
  /** Cuántas opciones devolver (3 por defecto). */
  topK?: number;
}

export interface RouteOption {
  /** Orden de las paradas, como índices 0-based sobre la lista de paradas. */
  order: number[];
  /** Recorrido completo como índices de punto (incluye inicio y final). */
  sequence: number[];
  /**
   * Dónde se para en cada posición de `sequence`, como índice de la matriz. Sin calles
   * candidatas es igual a `sequence`; con candidatas, es la calle elegida para cada punto.
   */
  stopsAt: number[];
  /** Metros. */
  distance: number;
  /** Segundos. */
  duration: number;
}

/**
 * Layout de la matriz: 0 = inicio, 1..n = paradas, n+1 = destino (solo si endMode = fixed).
 */
export function expectedMatrixSize(stopCount: number, endMode: EndMode): number {
  return stopCount + 1 + (endMode === 'fixed' ? 1 : 0);
}

export function routeSequence(order: readonly number[], opts: Pick<OptimizeOptions, 'stopCount' | 'endMode'>): number[] {
  const seq = [0, ...order.map((i) => i + 1)];
  if (opts.endMode === 'fixed') seq.push(opts.stopCount + 1);
  if (opts.endMode === 'return') seq.push(0);
  return seq;
}

function sum(m: number[][], seq: readonly number[]): number {
  let total = 0;
  for (let k = 0; k < seq.length - 1; k++) {
    const v = m[seq[k]!]?.[seq[k + 1]!];
    if (typeof v !== 'number' || !Number.isFinite(v)) return Number.POSITIVE_INFINITY;
    total += v;
  }
  return total;
}

/** Índices de la matriz que corresponden a cada punto (sus calles candidatas). */
export function candidateGroups(matrix: Matrix, pointCount: number): number[][] {
  if (!matrix.candidates) return Array.from({ length: pointCount }, (_, i) => [i]);
  const groups: number[][] = Array.from({ length: pointCount }, () => []);
  matrix.candidates.forEach((c, k) => groups[c.point]?.push(k));
  return groups;
}

/**
 * Margen para considerar iguales dos recorridos que solo cambian de qué lado del cruce se para.
 * Pasando derecho por una esquina, parar antes o después del cruce cuesta lo mismo.
 */
export const SIDE_TIE_M = 30;
export const SIDE_TIE_S = 10;

interface Totals {
  distance: number;
  duration: number;
  stopsAt: number[];
}

/**
 * Mejor manera de recorrer una secuencia de puntos eligiendo en cada uno sobre qué calle parar
 * (programación dinámica: para cada posición y cada calle, el mejor camino hasta ahí).
 * Minimiza el criterio principal y desempata con el secundario.
 */
function bestStops(matrix: Matrix, groups: number[][], seq: readonly number[], criterion: Criterion): Totals {
  if (seq.every((p) => groups[p]!.length === 1)) {
    const stopsAt = seq.map((p) => groups[p]![0]!);
    return { distance: sum(matrix.distances, stopsAt), duration: sum(matrix.durations, stopsAt), stopsAt };
  }
  const P = criterion === 'distance' ? matrix.distances : matrix.durations;
  const S = criterion === 'distance' ? matrix.durations : matrix.distances;
  type Cell = { c: number; p: number; s: number; back: number };
  const layers: Cell[][] = [groups[seq[0]!]!.map((c) => ({ c, p: 0, s: 0, back: -1 }))];
  for (let k = 1; k < seq.length; k++) {
    const prev = layers[k - 1]!;
    layers.push(
      groups[seq[k]!]!.map((c) => {
        let best: Cell = { c, p: Infinity, s: Infinity, back: -1 };
        prev.forEach((e, j) => {
          const v = P[e.c]?.[c];
          const w = S[e.c]?.[c];
          if (typeof v !== 'number' || typeof w !== 'number' || !Number.isFinite(v) || !Number.isFinite(w)) return;
          const p = e.p + v;
          const s = e.s + w;
          if (p < best.p || (p === best.p && s < best.s)) best = { c, p, s, back: j };
        });
        return best;
      }),
    );
  }
  const last = layers[layers.length - 1]!;
  let end = 0;
  last.forEach((e, j) => {
    if (e.p < last[end]!.p || (e.p === last[end]!.p && e.s < last[end]!.s)) end = j;
  });
  const fin = last[end]!;
  if (!Number.isFinite(fin.p)) return { distance: Infinity, duration: Infinity, stopsAt: [] };
  const stopsAt: number[] = [];
  for (let k = layers.length - 1, j = end; k >= 0; k--) {
    const cell = layers[k]![j]!;
    stopsAt.unshift(cell.c);
    j = cell.back;
  }
  preferArrivalSide(matrix, groups, seq, stopsAt, criterion);
  return { distance: sum(matrix.distances, stopsAt), duration: sum(matrix.durations, stopsAt), stopsAt };
}

/**
 * En una esquina con los dos lados del cruce sobre la misma calle (calle doble mano): si el total
 * casi no cambia, se para del lado al que se llega primero, antes de cruzar. Sin esto, pasando
 * derecho por la esquina daría igual parar antes o después del cruce, y podría quedar después.
 */
function preferArrivalSide(matrix: Matrix, groups: number[][], seq: readonly number[], stopsAt: number[], criterion: Criterion): void {
  const cands = matrix.candidates;
  if (!cands) return;
  const P = criterion === 'distance' ? matrix.distances : matrix.durations;
  const tol = criterion === 'distance' ? SIDE_TIE_M : SIDE_TIE_S;
  // El inicio no tiene llegada: ahí manda el total.
  for (let k = 1; k < seq.length; k++) {
    const cur = stopsAt[k]!;
    const before = stopsAt[k - 1]!;
    const base = sum(P, stopsAt);
    for (const alt of groups[seq[k]!]!) {
      if (alt === cur || cands[alt]!.street !== cands[cur]!.street) continue;
      const arriveAlt = P[before]?.[alt];
      const arriveCur = P[before]?.[stopsAt[k]!];
      if (typeof arriveAlt !== 'number' || typeof arriveCur !== 'number' || arriveAlt >= arriveCur) continue;
      const trial = [...stopsAt];
      trial[k] = alt;
      if (sum(P, trial) <= base + tol) stopsAt[k] = alt;
    }
  }
}

/** Totales para un orden dado (por ejemplo, el orden manual del usuario). */
export function evaluateOrder(
  matrix: Matrix,
  order: readonly number[],
  opts: Pick<OptimizeOptions, 'stopCount' | 'endMode'> & { criterion?: Criterion },
  groups: number[][] = candidateGroups(matrix, opts.stopCount + 1 + (opts.endMode === 'fixed' ? 1 : 0)),
): RouteOption {
  const sequence = routeSequence(order, opts);
  return { order: [...order], sequence, ...bestStops(matrix, groups, sequence, opts.criterion ?? 'distance') };
}

function validate(matrix: Matrix, opts: OptimizeOptions): void {
  if (!Number.isInteger(opts.stopCount) || opts.stopCount < 0 || opts.stopCount > MAX_STOPS) {
    throw new RangeError(`stopCount debe estar entre 0 y ${MAX_STOPS}`);
  }
  const points = expectedMatrixSize(opts.stopCount, opts.endMode);
  const size = matrix.candidates ? matrix.candidates.length : points;
  for (const m of [matrix.distances, matrix.durations]) {
    if (m.length !== size || m.some((row) => row.length !== size)) {
      throw new RangeError(`La matriz debe ser de ${size}×${size}`);
    }
  }
  if (matrix.candidates && candidateGroups(matrix, points).some((g) => g.length === 0)) {
    throw new RangeError('Falta al menos una calle candidata por punto');
  }
}

/** Compara dos opciones: criterio principal, después el secundario y por último el orden (para empates estables). */
export function compareOptions(a: RouteOption, b: RouteOption, criterion: Criterion): number {
  const [p, s] = criterion === 'distance' ? (['distance', 'duration'] as const) : (['duration', 'distance'] as const);
  if (a[p] !== b[p]) return a[p] - b[p];
  if (a[s] !== b[s]) return a[s] - b[s];
  for (let i = 0; i < Math.min(a.order.length, b.order.length); i++) {
    if (a.order[i] !== b.order[i]) return a.order[i]! - b.order[i]!;
  }
  return 0;
}

/**
 * Fuerza bruta: prueba todas las permutaciones de las paradas (8! = 40.320 como máximo)
 * y devuelve las `topK` mejores según el criterio.
 */
export function optimizeRoute(matrix: Matrix, opts: OptimizeOptions): RouteOption[] {
  validate(matrix, opts);
  const topK = Math.max(1, opts.topK ?? 3);
  const n = opts.stopCount;
  const best: RouteOption[] = [];
  const groups = candidateGroups(matrix, expectedMatrixSize(n, opts.endMode));

  const consider = (order: number[]) => {
    const option = evaluateOrder(matrix, order, opts, groups);
    if (!Number.isFinite(option.distance) || !Number.isFinite(option.duration)) return;
    if (best.length === topK && compareOptions(option, best[best.length - 1]!, opts.criterion) >= 0) return;
    let i = best.length;
    while (i > 0 && compareOptions(option, best[i - 1]!, opts.criterion) < 0) i--;
    best.splice(i, 0, option);
    if (best.length > topK) best.pop();
  };

  // Algoritmo de Heap (iterativo).
  const a = Array.from({ length: n }, (_, i) => i);
  const c = new Array<number>(n).fill(0);
  consider([...a]);
  let i = 0;
  while (i < n) {
    if (c[i]! < i) {
      const j = i % 2 === 0 ? 0 : c[i]!;
      [a[j], a[i]] = [a[i]!, a[j]!];
      consider([...a]);
      c[i]! += 1;
      i = 0;
    } else {
      c[i] = 0;
      i++;
    }
  }
  return best;
}
