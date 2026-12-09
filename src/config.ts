import { parseLatLng } from './lib/geo';
import type { LatLng } from './lib/types';

/** Rosario, Argentina. */
export const FALLBACK_CENTER: LatLng = { lat: -32.9468, lng: -60.6393 };

export const DEFAULT_CENTER: LatLng = parseLatLng(import.meta.env.VITE_DEFAULT_CENTER) ?? FALLBACK_CENTER;

export const UBER_CLIENT_ID: string | undefined = import.meta.env.VITE_UBER_CLIENT_ID || undefined;
