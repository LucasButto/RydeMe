import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppDialogs } from '../components/AppDialogs';
import { CalculateBar } from '../components/CalculateBar';
import { BottomSheet, type SheetSnap } from '../components/BottomSheet';
import { PointsPanel } from '../components/PointsPanel';
import { ResultsPanel } from '../components/ResultsPanel';
import { RouteActions } from '../components/RouteActions';
import { SheetSummary } from '../components/SheetSummary';
import { TopBar } from '../components/TopBar';
import { useToast } from '../components/Toast';
import { useIsDesktop } from '../hooks/useMediaQuery';
import { useOnline } from '../hooks/useOnline';
import { useTheme } from '../hooks/useTheme';
import { decodeSharedRoute } from '../lib/share/shareCodec';
import type { LatLng } from '../lib/types';
import { geocoding } from '../providers/geocoding';
import { addressToSnap } from '../providers/geocoding/streetAddress';
import { pointFromPin } from '../state/pointFactory';
import { useRoute } from '../state/RouteContext';
import type { Slot } from '../state/routeReducer';
import { SheetContext, type SheetCtl } from '../state/SheetContext';

// El mapa (MapLibre) se carga aparte para que el panel aparezca enseguida.
/** Ancho de la barra lateral en desktop (px). */
const SIDEBAR_W = 440;

const MapView = lazy(() => import('../map/MapView').then((m) => ({ default: m.MapView })));

const slotName = (s: Slot) => (s.kind === 'start' ? 'el inicio' : s.kind === 'destination' ? 'el destino' : 'la parada');

export function MainScreen() {
  const { theme } = useTheme();
  const desktop = useIsDesktop();
  const online = useOnline();
  const toast = useToast();
  const route = useRoute();
  const { dispatch, pinTarget, setPinTarget } = route;
  const [snap, setSnap] = useState<SheetSnap>('half');
  const [sheetH, setSheetH] = useState(300);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const loadingShared = useRef(!!params.get('d'));

  // ── Ruta compartida: /r?d=… ──
  const sharedHandled = useRef(false);
  useEffect(() => {
    const code = params.get('d');
    if (!code || sharedHandled.current) return;
    sharedHandled.current = true;
    decodeSharedRoute(code)
      .then((shared) => {
        dispatch({ type: 'load', draft: shared });
        toast('Cargamos la ruta compartida.', 'ok');
      })
      .catch((err: Error) => toast(err.message, 'error'))
      .finally(() => {
        loadingShared.current = false;
        navigate('/', { replace: true });
      });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // El inicio no se completa solo con la ubicación: lo elige el usuario ("Mi ubicación actual").
  // Antes se pedía al entrar y, si el GPS tardaba, pisaba el inicio que ya habías puesto.

  const reverseInto = useCallback(
    async (id: string, p: LatLng) => {
      const r = await geocoding.reverse(p).catch(() => null);
      // El pin se para sobre la calle de su dirección, igual que una dirección escrita.
      if (r) dispatch({ type: 'updatePoint', id, patch: { name: r.name, address: r.address, via: r.street } });
    },
    [dispatch],
  );

  const onMapClick = useCallback(
    (p: LatLng) => {
      if (!pinTarget) return;
      const point = pointFromPin(p);
      dispatch({ type: 'setPoint', slot: pinTarget, point });
      setPinTarget(null);
      setSnap('half');
      // El pin se fija en la dirección más cercana, igual que "Mi ubicación".
      void addressToSnap(p).then((a) => {
        if (a) {
          dispatch({
            type: 'updatePoint',
            id: point.id,
            patch: { lat: a.lat, lng: a.lng, name: a.name, address: a.address, via: a.street },
          });
        } else void reverseInto(point.id, p);
      });
    },
    [pinTarget, dispatch, setPinTarget, reverseInto],
  );

  const onMarkerMoved = useCallback(
    (id: string, p: LatLng) => {
      dispatch({ type: 'updatePoint', id, patch: { lat: p.lat, lng: p.lng, accuracy: undefined } });
      void reverseInto(id, p);
    },
    [dispatch, reverseInto],
  );

  const startPin = (slot: Slot) => {
    setPinTarget(slot);
    if (!desktop) setSnap('collapsed');
  };

  // ── Mientras se escribe en un buscador, el panel va entero (el teclado tapa la mitad de abajo)
  // y al terminar vuelve a la altura que tenía. ──
  const snapRef = useRef(snap);
  useEffect(() => {
    snapRef.current = snap;
  }, [snap]);
  const typingPrev = useRef<SheetSnap | null>(null);
  const typingEndTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const sheetCtl = useMemo<SheetCtl>(
    () => ({
      mobile: !desktop,
      typingStart() {
        clearTimeout(typingEndTimer.current);
        if (typingPrev.current === null) typingPrev.current = snapRef.current;
        setSnap('full');
      },
      typingEnd() {
        clearTimeout(typingEndTimer.current);
        // Un instante de margen: pasar de un buscador a otro no baja y sube el panel.
        typingEndTimer.current = setTimeout(() => {
          const prev = typingPrev.current;
          typingPrev.current = null;
          if (prev) setSnap(prev === 'collapsed' ? 'half' : prev);
        }, 80);
      },
    }),
    [desktop],
  );

  const padding = desktop ? { top: 24, bottom: 24, left: SIDEBAR_W, right: 24 } : { top: 70, bottom: sheetH, left: 10, right: 10 };

  const panel = (
    <div className="space-y-6 pt-1 lg:space-y-0 lg:pt-0">
      {!online && (
        <p role="status" className="rounded-2xl bg-[#3a0d1a] px-4 py-3 text-sm font-semibold text-white lg:m-5 lg:mb-0">
          Estás sin conexión. Podés cargar puntos guardados, pero para buscar direcciones y calcular la ruta necesitás internet.
        </p>
      )}
      <SheetContext.Provider value={sheetCtl}>
        <PointsPanel onPickOnMap={startPin} />
      </SheetContext.Provider>
      <ResultsPanel />
      <RouteActions />
      <CalculateBar />
    </div>
  );

  return (
    <main className="relative h-full overflow-hidden">
      <div className="absolute inset-0">
        <Suspense fallback={<div className="absolute inset-0 bg-surface-2" aria-hidden="true" />}>
          <MapView theme={theme} padding={padding} onMapClick={onMapClick} onMarkerMoved={onMarkerMoved} />
        </Suspense>
      </div>

      {pinTarget && (
        <div
          role="status"
          className="rise fixed top-[calc(env(safe-area-inset-top)+72px)] left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full bg-night py-1.5 pr-1.5 pl-4 text-sm font-semibold text-white shadow-xl lg:left-[calc(50%+220px)]"
        >
          Tocá el mapa para marcar {slotName(pinTarget)}
          <button type="button" onClick={() => (setPinTarget(null), setSnap('half'))} className="min-h-11 rounded-full bg-white/15 px-3">
            Cancelar
          </button>
        </div>
      )}

      {desktop ? (
        <aside
          className="absolute inset-y-0 left-0 z-20 flex flex-col border-r border-line bg-surface shadow-[4px_0_24px_-12px_rgb(30_27_75/0.35)]"
          style={{ width: SIDEBAR_W }}
          aria-label="Panel de la ruta"
        >
          <div className="sunset-line h-1 shrink-0" aria-hidden="true" />
          <TopBar floating={false} />
          <div data-scroll-panel className="min-h-0 flex-1 overflow-y-auto pb-6">
            {panel}
          </div>
        </aside>
      ) : (
        <>
          <TopBar floating />
          <BottomSheet
            snap={snap}
            onSnap={setSnap}
            onHeight={setSheetH}
            label="Panel de la ruta"
            peek={snap === 'collapsed' ? <SheetSummary expanded={false} onExpand={() => setSnap('half')} /> : undefined}
          >
            {panel}
          </BottomSheet>
        </>
      )}
      <AppDialogs />
    </main>
  );
}
