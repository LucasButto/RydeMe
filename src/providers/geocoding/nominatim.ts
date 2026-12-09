import { withTimeout } from '../../lib/search/proximity';
import type { RemoteResult } from '../../lib/search/rankSuggestions';
import type { LatLng } from '../../lib/types';
import type { ReverseResult } from './types';

/**
 * Respaldo de geocodificación inversa con Nominatim, respetando su política de uso:
 * como máximo 1 pedido por segundo. El navegador no permite cambiar el User-Agent;
 * la app se identifica con el header Referer (lo que la política acepta para apps web)
 * y con el parámetro `email` si se configura.
 */
let last = 0;
let queue: Promise<unknown> = Promise.resolve();

function throttle<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  const run = queue.then(async () => {
    const wait = Math.max(0, last + 1000 - Date.now());
    if (wait) await new Promise((r) => setTimeout(r, wait));
    // Un pedido cancelado mientras esperaba turno no gasta el cupo.
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    last = Date.now();
    return fn();
  });
  queue = run.catch(() => undefined);
  return run;
}

export async function nominatimReverse(lat: number, lng: number, signal?: AbortSignal): Promise<ReverseResult | null> {
  return throttle(async () => {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&accept-language=es`;
    const res = await fetch(url, { signal, referrerPolicy: 'strict-origin-when-cross-origin' });
    if (!res.ok) return null;
    const d = (await res.json()) as {
      name?: string;
      display_name?: string;
      address?: { road?: string; house_number?: string; city?: string; town?: string; village?: string; state?: string };
    };
    if (!d.display_name) return null;
    const a = d.address ?? {};
    const street = a.road ? [a.road, a.house_number].filter(Boolean).join(' ') : undefined;
    const name = d.name || street || d.display_name.split(',')[0]!;
    const city = a.city || a.town || a.village;
    const address = [name, street !== name ? street : undefined, city, a.state].filter(Boolean).join(', ');
    return { name, address, ...(a.road ? { street: a.road } : {}) };
  }, signal);
}

interface NominatimItem {
  osm_type?: string;
  osm_id?: number;
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
  address?: {
    road?: string;
    house_number?: string;
    city?: string;
    town?: string;
    village?: string;
    state?: string;
  };
}

export const NOMINATIM_TIMEOUT_MS = 6000;
/** Medio lado (en grados, ~55 km) de la caja que se usa para preferir resultados cercanos. */
const VIEWBOX_DEG = 0.5;

export function formatNominatim(d: NominatimItem, i = 0): RemoteResult {
  const a = d.address ?? {};
  const street = a.road ? [a.road, a.house_number].filter(Boolean).join(' ') : undefined;
  const name = d.name || street || d.display_name.split(',')[0]!.trim();
  const city = a.city || a.town || a.village;
  const address = [name, street !== name ? street : undefined, city, a.state]
    .filter((x, j, arr): x is string => !!x && arr.indexOf(x) === j)
    .join(', ');
  const road = a.road?.trim();
  return {
    id: `n${d.osm_type ?? ''}${d.osm_id ?? i}`,
    lat: Number(d.lat),
    lng: Number(d.lon),
    name,
    address,
    city,
    ...(road ? { street: road } : {}),
  };
}

/**
 * Respaldo de búsqueda con Nominatim (si Photon no responde). Prefiere resultados dentro de
 * una caja alrededor de tu ubicación sin excluir el resto (bounded=0). Respeta 1 pedido/s.
 */
export async function nominatimSearch(
  query: string,
  near: LatLng,
  signal?: AbortSignal,
  limit = 10,
): Promise<RemoteResult[]> {
  return throttle(async () => {
    const vb = [near.lng - VIEWBOX_DEG, near.lat + VIEWBOX_DEG, near.lng + VIEWBOX_DEG, near.lat - VIEWBOX_DEG]
      .map((n) => n.toFixed(4))
      .join(',');
    const url =
      `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&accept-language=es` +
      `&limit=${limit}&viewbox=${vb}&bounded=0&q=${encodeURIComponent(query)}`;
    const t = withTimeout(signal, NOMINATIM_TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: t.signal, referrerPolicy: 'strict-origin-when-cross-origin' });
      if (!res.ok) throw new Error('No pudimos buscar la dirección.');
      const data = (await res.json()) as NominatimItem[];
      return data.map(formatNominatim);
    } finally {
      t.cancel();
    }
  }, signal);
}
