import type { LatLng } from '../types';

export interface RidePlace extends LatLng {
  /** Nombre corto. */
  name: string;
  /** Dirección completa. */
  address: string;
}

/** Ruta ya ordenada: pickup + paradas en orden + destino final (último). */
export interface RideRequest {
  pickup: RidePlace;
  /** Paradas en orden de paso, incluido el destino final como último elemento. */
  drops: RidePlace[];
}

export type RideLinkResult =
  | { ok: true; url: string }
  | { ok: false; reason: string };

/**
 * Proveedor de viajes (Uber hoy; DiDi o Cabify en el futuro).
 * Para sumar uno nuevo: implementar esta interfaz y registrarlo en `index.ts`.
 */
export interface RideProvider {
  id: string;
  name: string;
  /** Paradas intermedias máximas además del destino final. */
  maxExtraStops: number;
  /** Link principal, con todas las paradas. */
  multiStopLink(req: RideRequest): RideLinkResult;
  /** Link que abre la app nativa, solo con el destino final. */
  singleDestinationLink(req: RideRequest): RideLinkResult;
}
