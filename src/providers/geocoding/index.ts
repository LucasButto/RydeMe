import { parseIntersection } from '../../lib/search/intersection';
import { sortByProximity } from '../../lib/search/proximity';
import type { RemoteResult } from '../../lib/search/rankSuggestions';
import { searchIntersection } from './intersections';
import { createPhoton } from './photon';
import { nominatimReverse, nominatimSearch } from './nominatim';
import type { GeocodingProvider } from './types';

export type { GeocodingProvider, ReverseResult } from './types';

/** Después de que Photon falla, se va directo a Nominatim durante este tiempo. */
const PHOTON_COOLDOWN_MS = 60_000;

function isAbort(err: unknown, signal?: AbortSignal): boolean {
  return (err as Error)?.name === 'AbortError' && !!signal?.aborted;
}

/**
 * Photon para buscar y para geocodificación inversa; Nominatim como respaldo de las dos.
 * Los resultados se ordenan por cercanía a tu ubicación (tu ciudad primero).
 */
export function createGeocoding(
  photon: GeocodingProvider = createPhoton(),
  fallback: Pick<GeocodingProvider, 'search'> = { search: (q, o) => nominatimSearch(q, o.near, o.signal, o.limit) },
  now: () => number = () => Date.now(),
  corners: typeof searchIntersection = searchIntersection,
): GeocodingProvider {
  let photonDownUntil = 0;
  const addresses: GeocodingProvider['search'] = async (query, opts) => {
    let results: RemoteResult[] | undefined;
    if (now() >= photonDownUntil) {
      try {
        results = await photon.search(query, opts);
      } catch (err) {
        if (isAbort(err, opts.signal)) throw err;
        photonDownUntil = now() + PHOTON_COOLDOWN_MS;
      }
    }
    results ??= await fallback.search(query, opts);
    return sortByProximity(results, opts.near);
  };
  return {
    async search(query, opts) {
      const pair = parseIntersection(query);
      if (!pair) return addresses(query, opts);
      // "Corrientes y San Juan": esquinas primero; las direcciones comunes, por si acaso.
      const [x, plain] = await Promise.allSettled([corners(pair[0], pair[1], opts.near, opts.signal), addresses(query, opts)]);
      if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      if (x.status === 'rejected' && plain.status === 'rejected') throw plain.reason;
      return [...(x.status === 'fulfilled' ? x.value : []), ...(plain.status === 'fulfilled' ? plain.value : [])];
    },
    async reverse(p, opts) {
      if (now() >= photonDownUntil) {
        try {
          const r = await photon.reverse(p, opts);
          if (r) return r;
        } catch (err) {
          if (isAbort(err, opts?.signal)) throw err;
          photonDownUntil = now() + PHOTON_COOLDOWN_MS;
        }
      }
      try {
        return await nominatimReverse(p.lat, p.lng, opts?.signal);
      } catch {
        return null;
      }
    },
  };
}

export const geocoding: GeocodingProvider = createGeocoding();
