import { useCallback, useEffect, useRef, useState } from 'react';

export type GeoErrorCode = 'denied' | 'unavailable' | 'timeout' | 'unsupported';
export type GeoPermission = 'granted' | 'denied' | 'prompt' | 'unknown';

export interface GeoFix {
  lat: number;
  lng: number;
  /** Metros. */
  accuracy: number;
  timestamp: number;
  /** Precisión peor que 100 m. */
  lowAccuracy: boolean;
}

export class GeoError extends Error {
  constructor(
    public code: GeoErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export const LOW_ACCURACY_M = 100;
export const GEO_OPTIONS: PositionOptions = { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 };

function platform(): 'ios' | 'android' | 'other' {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'other';
}

export function geoErrorMessage(code: GeoErrorCode, p = platform()): string {
  switch (code) {
    case 'denied':
      if (p === 'ios')
        return 'No tenemos permiso para ver tu ubicación. En el iPhone: Ajustes → Privacidad y seguridad → Localización → Safari → “Al usar la app”, y recargá la página. También podés escribir la dirección.';
      if (p === 'android')
        return 'No tenemos permiso para ver tu ubicación. En Chrome: tocá el ícono a la izquierda de la dirección → Permisos → Ubicación → Permitir, y recargá la página. También podés escribir la dirección.';
      return 'No tenemos permiso para ver tu ubicación. Habilitala desde el ícono de la barra de direcciones del navegador, o escribí la dirección.';
    case 'unavailable':
      return 'No pudimos saber dónde estás. Revisá que la ubicación del teléfono esté activada, o escribí la dirección.';
    case 'timeout':
      return 'Tardó demasiado en encontrar tu ubicación. Probá de nuevo o escribí la dirección.';
    case 'unsupported':
      return 'Este navegador no puede darnos tu ubicación (necesita HTTPS). Escribí la dirección.';
  }
}

function toFix(pos: GeolocationPosition): GeoFix {
  return {
    lat: pos.coords.latitude,
    lng: pos.coords.longitude,
    accuracy: pos.coords.accuracy,
    timestamp: pos.timestamp,
    lowAccuracy: pos.coords.accuracy > LOW_ACCURACY_M,
  };
}

function toError(err: GeolocationPositionError): GeoError {
  const code: GeoErrorCode = err.code === 1 ? 'denied' : err.code === 3 ? 'timeout' : 'unavailable';
  return new GeoError(code, geoErrorMessage(code));
}

function supported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.geolocation && (typeof window === 'undefined' || window.isSecureContext !== false);
}

/** Pide la ubicación una vez (con las opciones de la app). */
export function getCurrentFix(): Promise<GeoFix> {
  if (!supported()) return Promise.reject(new GeoError('unsupported', geoErrorMessage('unsupported')));
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve(toFix(pos)),
      (err) => reject(toError(err)),
      GEO_OPTIONS,
    );
  });
}

export interface UseGeolocation {
  permission: GeoPermission;
  status: 'idle' | 'locating' | 'ready' | 'error';
  /** Última ubicación (de `locate` o del seguimiento). */
  fix: GeoFix | null;
  error: GeoError | null;
  /** Pide la ubicación (dispara el permiso si hace falta). */
  locate: () => Promise<GeoFix>;
}

/**
 * Ubicación del teléfono.
 * - Consulta la Permissions API sin pedir permiso.
 * - `locate()` pide la ubicación con enableHighAccuracy, timeout 10 s y maximumAge 30 s.
 * - Con `watch: true` y permiso concedido, sigue la posición (punto azul) y corta el
 *   seguimiento cuando la app pasa a segundo plano.
 */
export function useGeolocation(opts: { watch?: boolean } = {}): UseGeolocation {
  const [permission, setPermission] = useState<GeoPermission>(() => (supported() ? 'unknown' : 'denied'));
  const [status, setStatus] = useState<UseGeolocation['status']>('idle');
  const [fix, setFix] = useState<GeoFix | null>(null);
  const [error, setError] = useState<GeoError | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    let perm: PermissionStatus | null = null;
    const onChange = () => perm && setPermission(perm.state as GeoPermission);
    if (supported() && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((p) => {
          if (!mounted.current) return;
          perm = p;
          setPermission(p.state as GeoPermission);
          p.addEventListener?.('change', onChange);
        })
        .catch(() => undefined);
    }
    return () => {
      mounted.current = false;
      perm?.removeEventListener?.('change', onChange);
    };
  }, []);

  const locate = useCallback(async () => {
    setStatus('locating');
    setError(null);
    try {
      const f = await getCurrentFix();
      if (mounted.current) {
        setFix(f);
        setStatus('ready');
        setPermission('granted');
      }
      return f;
    } catch (err) {
      const e = err instanceof GeoError ? err : new GeoError('unavailable', geoErrorMessage('unavailable'));
      if (mounted.current) {
        setError(e);
        setStatus('error');
        if (e.code === 'denied') setPermission('denied');
      }
      throw e;
    }
  }, []);

  const watchEnabled = !!opts.watch && permission === 'granted';
  useEffect(() => {
    if (!watchEnabled || !supported()) return;
    let id: number | null = null;
    const start = () => {
      if (id !== null || document.visibilityState === 'hidden') return;
      id = navigator.geolocation.watchPosition(
        (pos) => setFix(toFix(pos)),
        (err) => {
          if (err.code === 1) setPermission('denied');
        },
        GEO_OPTIONS,
      );
    };
    const stop = () => {
      if (id !== null) navigator.geolocation.clearWatch(id);
      id = null;
    };
    const onVisibility = () => (document.visibilityState === 'hidden' ? stop() : start());
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, [watchEnabled]);

  return { permission, status, fix, error, locate };
}
