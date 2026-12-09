import { optimizeRoute, type OptimizeOptions, type RouteOption } from './optimizeRoute';
import type { Matrix } from '../types';

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (r: RouteOption[]) => void; reject: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!worker) {
    try {
      worker = new Worker(new URL('./optimizer.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<{ id: number; result?: RouteOption[]; error?: string }>) => {
        const p = pending.get(e.data.id);
        if (!p) return;
        pending.delete(e.data.id);
        if (e.data.error) p.reject(new Error(e.data.error));
        else p.resolve(e.data.result ?? []);
      };
      worker.onerror = () => {
        for (const p of pending.values()) p.reject(new Error('Falló el cálculo de la ruta.'));
        pending.clear();
        worker = null;
      };
    } catch {
      return null;
    }
  }
  return worker;
}

/** Corre `optimizeRoute` en un Web Worker (o en el hilo principal si no hay soporte). */
export function runOptimizer(matrix: Matrix, options: OptimizeOptions): Promise<RouteOption[]> {
  const w = getWorker();
  if (!w) return Promise.resolve().then(() => optimizeRoute(matrix, options));
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ id, matrix, options });
  });
}
