// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GEO_OPTIONS, useGeolocation } from './useGeolocation';

type Success = (p: GeolocationPosition) => void;
type Failure = (e: GeolocationPositionError) => void;

function position(accuracy: number): GeolocationPosition {
  return {
    coords: { latitude: -32.95, longitude: -60.64, accuracy } as GeolocationCoordinates,
    timestamp: 1000,
  } as GeolocationPosition;
}

let behavior: (ok: Success, fail: Failure) => void;
let permissionState: PermissionState = 'prompt';
const watchPosition = vi.fn();
const clearWatch = vi.fn();
const getCurrentPosition = vi.fn((ok: Success, fail: Failure, opts?: PositionOptions) => {
  expect(opts).toEqual(GEO_OPTIONS);
  behavior(ok, fail);
});

beforeEach(() => {
  permissionState = 'prompt';
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
  Object.defineProperty(navigator, 'geolocation', {
    value: { getCurrentPosition, watchPosition, clearWatch },
    configurable: true,
  });
  Object.defineProperty(navigator, 'permissions', {
    value: { query: vi.fn(async () => ({ state: permissionState, addEventListener: vi.fn(), removeEventListener: vi.fn() })) },
    configurable: true,
  });
});
afterEach(() => vi.clearAllMocks());

describe('useGeolocation', () => {
  it('éxito: devuelve la ubicación con buena precisión', async () => {
    behavior = (ok) => ok(position(20));
    const { result } = renderHook(() => useGeolocation());
    let fix;
    await act(async () => {
      fix = await result.current.locate();
    });
    expect(fix).toMatchObject({ lat: -32.95, lng: -60.64, lowAccuracy: false });
    expect(result.current.status).toBe('ready');
    expect(result.current.permission).toBe('granted');
  });

  it('baja precisión: marca lowAccuracy si es peor que 100 m', async () => {
    behavior = (ok) => ok(position(450));
    const { result } = renderHook(() => useGeolocation());
    await act(async () => {
      await result.current.locate();
    });
    expect(result.current.fix?.lowAccuracy).toBe(true);
  });

  it('permiso denegado: error con instrucciones', async () => {
    behavior = (_ok, fail) => fail({ code: 1, message: 'denied' } as GeolocationPositionError);
    const { result } = renderHook(() => useGeolocation());
    await act(async () => {
      await expect(result.current.locate()).rejects.toMatchObject({ code: 'denied' });
    });
    expect(result.current.status).toBe('error');
    expect(result.current.permission).toBe('denied');
    expect(result.current.error?.message).toMatch(/escribir la dirección|escribí la dirección/);
  });

  it('tiempo agotado', async () => {
    behavior = (_ok, fail) => fail({ code: 3, message: 'timeout' } as GeolocationPositionError);
    const { result } = renderHook(() => useGeolocation());
    await act(async () => {
      await expect(result.current.locate()).rejects.toMatchObject({ code: 'timeout' });
    });
    expect(result.current.error?.message).toMatch(/Tardó demasiado/);
  });

  it('posición no disponible', async () => {
    behavior = (_ok, fail) => fail({ code: 2, message: 'x' } as GeolocationPositionError);
    const { result } = renderHook(() => useGeolocation());
    await act(async () => {
      await expect(result.current.locate()).rejects.toMatchObject({ code: 'unavailable' });
    });
  });

  it('no pide permiso al montar; consulta la Permissions API', async () => {
    permissionState = 'granted';
    const { result } = renderHook(() => useGeolocation());
    await waitFor(() => expect(result.current.permission).toBe('granted'));
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('con watch y permiso concedido sigue la posición y corta al pasar a segundo plano', async () => {
    permissionState = 'granted';
    watchPosition.mockReturnValue(7);
    const { result, unmount } = renderHook(() => useGeolocation({ watch: true }));
    await waitFor(() => expect(watchPosition).toHaveBeenCalledTimes(1));
    act(() => {
      (watchPosition.mock.calls[0]![0] as Success)(position(15));
    });
    expect(result.current.fix?.accuracy).toBe(15);

    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(clearWatch).toHaveBeenCalledWith(7);

    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(watchPosition).toHaveBeenCalledTimes(2);
    unmount();
  });
});
