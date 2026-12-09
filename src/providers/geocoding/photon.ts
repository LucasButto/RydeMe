import { withTimeout } from '../../lib/search/proximity';
import type { RemoteResult } from '../../lib/search/rankSuggestions';
import type { GeocodingProvider, ReverseResult } from './types';

const BASE = 'https://photon.komoot.io';
/** Si Photon no contesta en este tiempo, se pasa al respaldo. */
export const PHOTON_TIMEOUT_MS = 4000;

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    osm_id?: number;
    osm_type?: string;
    name?: string;
    street?: string;
    housenumber?: string;
    city?: string;
    district?: string;
    locality?: string;
    state?: string;
    country?: string;
  };
}

/** Nombre corto y dirección legibles a partir de un resultado de Photon. */
export function formatPhoton(props: PhotonFeature['properties']): ReverseResult & { city?: string } {
  const streetLine = props.street ? [props.street, props.housenumber].filter(Boolean).join(' ') : undefined;
  const name = props.name || streetLine || props.city || 'Lugar sin nombre';
  const city = props.city || props.locality || props.district;
  const parts = [name, streetLine && streetLine !== name ? streetLine : undefined, city, props.state];
  const address = parts.filter((x, i, a): x is string => !!x && a.indexOf(x) === i).join(', ');
  return { name, address, city };
}

export function createPhoton(fetchImpl: typeof fetch = (...a) => fetch(...a)): GeocodingProvider {
  return {
    async search(query, { near, signal, limit = 12 }) {
      // Sesgo fuerte por cercanía: zoom 12 ≈ escala de ciudad, location_bias_scale bajo = pesa
      // más la distancia que la "fama" del lugar.
      const url =
        `${BASE}/api/?q=${encodeURIComponent(query)}&lat=${near.lat.toFixed(4)}&lon=${near.lng.toFixed(4)}` +
        `&zoom=12&location_bias_scale=0.1&limit=${limit}`;
      const t = withTimeout(signal, PHOTON_TIMEOUT_MS);
      let data: { features?: PhotonFeature[] };
      try {
        const res = await fetchImpl(url, { signal: t.signal });
        if (!res.ok) throw new Error('No pudimos buscar la dirección.');
        data = (await res.json()) as { features?: PhotonFeature[] };
      } finally {
        t.cancel();
      }
      return (data.features ?? []).map((f, i): RemoteResult => {
        const { name, address, city } = formatPhoton(f.properties);
        const [lng, lat] = f.geometry.coordinates;
        const street = f.properties.street?.trim();
        return {
          id: `${f.properties.osm_type ?? 'x'}${f.properties.osm_id ?? i}`,
          lat,
          lng,
          name,
          address,
          city,
          ...(street ? { street } : {}),
        };
      });
    },
    async reverse(p, opts) {
      const t = withTimeout(opts?.signal, PHOTON_TIMEOUT_MS);
      let data: { features?: PhotonFeature[] };
      try {
        const res = await fetchImpl(`${BASE}/reverse?lat=${p.lat}&lon=${p.lng}&limit=1`, { signal: t.signal });
        if (!res.ok) return null;
        data = (await res.json()) as { features?: PhotonFeature[] };
      } finally {
        t.cancel();
      }
      const f = data.features?.[0];
      if (!f) return null;
      const { name, address } = formatPhoton(f.properties);
      const street = f.properties.street?.trim();
      return { name, address, ...(street ? { street } : {}) };
    },
  };
}
