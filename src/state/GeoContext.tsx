import { createContext, useCallback, useContext, type ReactNode } from 'react';
import { useToast } from '../components/Toast';
import { useUserData } from '../data/UserDataContext';
import { GeoError, useGeolocation, type UseGeolocation } from '../hooks/useGeolocation';
import type { RoutePoint } from '../lib/types';
import { geocoding } from '../providers/geocoding';
import { addressToSnap } from '../providers/geocoding/streetAddress';
import { pointFromFix } from './pointFactory';

interface Ctx extends UseGeolocation {
  /** Pide la ubicación y la convierte en un punto "Mi ubicación" (o null si falla). */
  locatePoint(): Promise<RoutePoint | null>;
}

const GeoCtx = createContext<Ctx | null>(null);

export function GeoProvider({ children }: { children: ReactNode }) {
  const geo = useGeolocation({ watch: true });
  const { user } = useUserData();
  const toast = useToast();
  const { locate } = geo;
  const displayName = user?.displayName;

  const locatePoint = useCallback(async () => {
    try {
      const fix = await locate();
      // Se fija en la dirección más cercana ("San Juan 1439"), como si se hubiera escrito:
      // Uber y el ruteo reciben ese punto exacto, no el del GPS.
      const addr = await addressToSnap(fix);
      const place = addr
        ? { name: addr.name, address: addr.address, street: addr.street }
        : await geocoding.reverse(fix).catch(() => null);
      if (fix.lowAccuracy) toast('Ubicación aproximada: podés arrastrar el pin para ajustarla.');
      const point = pointFromFix(fix, place, displayName);
      return addr ? { ...point, lat: addr.lat, lng: addr.lng } : point;
    } catch (err) {
      toast(err instanceof GeoError ? err.message : 'No pudimos obtener tu ubicación. Escribí la dirección.', 'error');
      return null;
    }
  }, [locate, toast, displayName]);

  return <GeoCtx.Provider value={{ ...geo, locatePoint }}>{children}</GeoCtx.Provider>;
}

export function useGeo(): Ctx {
  const c = useContext(GeoCtx);
  if (!c) throw new Error('useGeo fuera de GeoProvider');
  return c;
}
