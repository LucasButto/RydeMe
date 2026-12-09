/// <reference lib="webworker" />
import { optimizeRoute, type OptimizeOptions } from './optimizeRoute';
import type { Matrix } from '../types';

interface Req {
  id: number;
  matrix: Matrix;
  options: OptimizeOptions;
}

self.onmessage = (e: MessageEvent<Req>) => {
  const { id, matrix, options } = e.data;
  try {
    postMessage({ id, result: optimizeRoute(matrix, options) });
  } catch (err) {
    postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
