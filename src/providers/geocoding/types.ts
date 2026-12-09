import type { RemoteResult } from '../../lib/search/rankSuggestions';
import type { LatLng } from '../../lib/types';

export interface ReverseResult {
  /** Nombre corto ("Córdoba 1200"). */
  name: string;
  /** Dirección completa. */
  address: string;
  /** Calle de la dirección: la parada se hace sobre ella (no sobre la que cruza). */
  street?: string;
}

/**
 * Geocodificación detrás de una interfaz (Photon/Nominatim hoy; Google en el futuro
 * solo si el mapa pasa a ser de Google, por sus términos).
 */
export interface GeocodingProvider {
  search(query: string, opts: { near: LatLng; signal?: AbortSignal; limit?: number }): Promise<RemoteResult[]>;
  reverse(p: LatLng, opts?: { signal?: AbortSignal }): Promise<ReverseResult | null>;
}
