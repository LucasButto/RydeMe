import { createUberProvider } from './uber';
import type { RideProvider } from './types';

export type { RideProvider, RideRequest, RidePlace, RideLinkResult } from './types';

/**
 * Proveedores de viaje disponibles. DiDi y Cabify no tienen deep links públicos documentados
 * con paradas: cuando los tengan, se agregan acá implementando `RideProvider`.
 */
export function getRideProviders(env: { uberClientId?: string } = {}): RideProvider[] {
  return [createUberProvider({ clientId: env.uberClientId || undefined })];
}
