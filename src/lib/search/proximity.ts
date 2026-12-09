import { haversine } from '../geo';
import type { LatLng } from '../types';

/** Radio (en metros) de "tu ciudad". */
export const CITY_RADIUS_M = 25_000;

/**
 * Reordena resultados de búsqueda para que primero aparezcan los de tu ciudad (respetando
 * el orden del proveedor, que ya viene por relevancia) y después el resto, del más cercano
 * al más lejano. Así "Laprida 800" en Venado Tuerto da primero la de Venado Tuerto y en
 * Rosario, la de Rosario.
 */
export function sortByProximity<T extends LatLng>(results: T[], near: LatLng): T[] {
  return results
    .map((r, i) => {
      const d = haversine(r, near);
      return { r, i, d, inCity: d <= CITY_RADIUS_M };
    })
    .sort((a, b) => {
      if (a.inCity !== b.inCity) return a.inCity ? -1 : 1;
      return a.inCity ? a.i - b.i : a.d - b.d;
    })
    .map((x) => x.r);
}

/** Combina una señal externa con un timeout (sin depender de AbortSignal.any). */
export function withTimeout(signal: AbortSignal | undefined, ms: number): { signal: AbortSignal; cancel(): void } {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new DOMException('Timeout', 'TimeoutError')), ms);
  const onAbort = () => ctrl.abort(signal?.reason);
  if (signal?.aborted) ctrl.abort(signal.reason);
  else signal?.addEventListener('abort', onAbort, { once: true });
  return {
    signal: ctrl.signal,
    cancel() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    },
  };
}
