import { latLngParam } from '../geo';
import type { LatLng } from '../types';

/** Google Maps admite hasta 3 paradas intermedias en navegadores móviles y hasta 9 en el resto. */
export const GMAPS_MAX_WAYPOINTS_MOBILE = 3;
export const GMAPS_MAX_WAYPOINTS_DESKTOP = 9;

export interface MapsLeg {
  url: string;
  /** "Tramo 1 de 2" (o "Ruta completa" si es uno solo). */
  label: string;
  index: number;
  total: number;
}

export function googleMapsDirUrl(origin: LatLng, destination: LatLng, waypoints: LatLng[] = []): string {
  let url =
    `https://www.google.com/maps/dir/?api=1` +
    `&origin=${latLngParam(origin)}` +
    `&destination=${latLngParam(destination)}`;
  if (waypoints.length) url += `&waypoints=${waypoints.map(latLngParam).join('%7C')}`;
  return `${url}&travelmode=driving`;
}

/**
 * Arma uno o más links de Google Maps para recorrer `sequence` (inicio … final, en orden).
 * Si hay más paradas intermedias que las permitidas, parte la ruta en tramos encadenados:
 * cada tramo empieza donde terminó el anterior.
 */
export function buildGoogleMapsLegs(sequence: LatLng[], opts: { mobile: boolean }): MapsLeg[] {
  if (sequence.length < 2) return [];
  const max = opts.mobile ? GMAPS_MAX_WAYPOINTS_MOBILE : GMAPS_MAX_WAYPOINTS_DESKTOP;
  const span = max + 1; // puntos que avanza cada tramo
  const chunks: LatLng[][] = [];
  for (let i = 0; i < sequence.length - 1; i += span) {
    chunks.push(sequence.slice(i, Math.min(i + span + 1, sequence.length)));
  }
  return chunks.map((c, i) => ({
    url: googleMapsDirUrl(c[0]!, c[c.length - 1]!, c.slice(1, -1)),
    label: chunks.length === 1 ? 'Ruta completa' : `Tramo ${i + 1} de ${chunks.length}`,
    index: i,
    total: chunks.length,
  }));
}
