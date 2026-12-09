import { formatTime } from './format';
import type { RoutePoint } from './types';

/** Título visible de un punto. Los puntos "Mi ubicación" muestran de quién y a qué hora. */
export function pointTitle(p: RoutePoint): string {
  if (p.source !== 'geo') return p.name;
  const at = p.capturedAt ? formatTime(p.capturedAt) : '';
  if (p.foreign) {
    return p.owner ? `Ubicación de ${p.owner} a las ${at}` : `Ubicación compartida a las ${at}`;
  }
  return `Tu ubicación · ${p.name}`;
}

/** Segunda línea sin repetir el nombre ("Bv. Oroño 1500, Rosario" → "Rosario"). */
export function pointSubtitle(p: RoutePoint): string {
  const prefix = `${p.name}, `;
  return p.address.startsWith(prefix) ? p.address.slice(prefix.length) : p.address;
}
