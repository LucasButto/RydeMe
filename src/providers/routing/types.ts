import type { LatLng, Matrix } from '../../lib/types';

export interface RouteGeometry {
  /** [lng, lat] */
  coordinates: [number, number][];
  distance: number;
  duration: number;
}

/**
 * Ruteo detrás de una interfaz para poder cambiar de proveedor (por ejemplo, Google) en el futuro.
 * Hoy la implementación habla con /api, que usa OpenRouteService o el simulado.
 */
export interface RoutingProvider {
  /** `via`: calle sobre la que se quiere parar en ese punto (opcional). */
  matrix(points: (LatLng & { via?: string })[], signal?: AbortSignal): Promise<Matrix>;
  directions(points: LatLng[], signal?: AbortSignal): Promise<RouteGeometry>;
}

export type RoutingErrorCode = 'INVALID_INPUT' | 'RATE_LIMIT' | 'AUTH' | 'UNROUTABLE' | 'TOO_FAR' | 'UPSTREAM' | 'OFFLINE';

export class RoutingRequestError extends Error {
  constructor(
    public code: RoutingErrorCode,
    message: string,
  ) {
    super(message);
  }
}
