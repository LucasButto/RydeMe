import { latLngParam } from '../geo';
import type { LatLng } from '../types';

/** Waze solo navega a un destino. */
export function wazeNavigateUrl(p: LatLng): string {
  return `https://waze.com/ul?ll=${latLngParam(p)}&navigate=yes`;
}
