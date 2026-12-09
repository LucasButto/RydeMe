import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
} from 'react';
import { evaluateOrder, type EndMode, type RouteOption } from '../lib/optimizer/optimizeRoute';
import { runOptimizer } from '../lib/optimizer/runOptimizer';
import type { LatLng, Matrix, RouteDraft, RoutePoint } from '../lib/types';
import { routing } from '../providers/routing/apiRouting';
import type { RouteGeometry } from '../providers/routing/types';
import { emptyDraft, endModeOf, isReady, matrixPoints, pointsSignature, routeReducer, type RouteAction, type Slot } from './routeReducer';

export type Selection = number | 'manual';

interface Computed {
  signature: string;
  points: RoutePoint[];
  matrix: Matrix;
  endMode: EndMode;
  stopIds: string[];
}

interface Ctx {
  draft: RouteDraft;
  dispatch: Dispatch<RouteAction>;
  ready: boolean;
  pinTarget: Slot | null;
  setPinTarget(s: Slot | null): void;
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  /** Los puntos cambiaron desde el último cálculo. */
  stale: boolean;
  options: RouteOption[];
  /** Totales del orden actual de la lista (orden manual), si difiere del óptimo. */
  manual: RouteOption | null;
  selected: Selection;
  select(s: Selection): void;
  selectedOption: RouteOption | null;
  calculate(): Promise<void>;
  setCriterion(c: RouteDraft['criterion']): void;
  moveStop(from: number, to: number): void;
  /** Puntos en el orden de paso de una opción. */
  pointsOf(option: RouteOption): RoutePoint[];
  /**
   * Puntos en orden de paso con las coordenadas exactas donde se para (la calle elegida).
   * Es lo que se manda a Uber, Google Maps y Waze: así coinciden con la ruta de RydeMe.
   */
  linkPointsOf(option: RouteOption): RoutePoint[];
  /** Calle elegida para parar en cada punto de una opción ('' si no se sabe). */
  streetsOf(option: RouteOption): string[];
  geometries: Record<string, RouteGeometry>;
  geometryKey(option: RouteOption): string;
  /** El cálculo usó el ruteo simulado (no hay key de OpenRouteService en el servidor). */
  simulated: boolean;
}

const RouteCtx = createContext<Ctx | null>(null);

export function RouteProvider({ children, initial }: { children: ReactNode; initial?: RouteDraft }) {
  const [draft, dispatch] = useReducer(routeReducer, initial ?? emptyDraft);
  const [pinTarget, setPinTarget] = useState<Slot | null>(null);
  const [computed, setComputed] = useState<Computed | null>(null);
  const [options, setOptions] = useState<RouteOption[]>([]);
  const [status, setStatus] = useState<Ctx['status']>('idle');
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Selection>(0);
  const [geometries, setGeometries] = useState<Record<string, RouteGeometry>>({});
  /** El usuario reordenó a mano después de calcular. */
  const [manualTouched, setManualTouched] = useState(false);
  const reqId = useRef(0);

  const ready = isReady(draft);
  const signature = pointsSignature(draft);
  const stale = !!computed && computed.signature !== signature;

  const optimize = useCallback(async (c: Computed, criterion: RouteDraft['criterion']) => {
    const res = await runOptimizer(c.matrix, { stopCount: c.stopIds.length, endMode: c.endMode, criterion, topK: 3 });
    setOptions(res);
    return res;
  }, []);

  const calculate = useCallback(async () => {
    if (!isReady(draft)) return;
    const id = ++reqId.current;
    setStatus('loading');
    setError(null);
    try {
      const points = matrixPoints(draft);
      const matrix = await routing.matrix(points);
      if (id !== reqId.current) return;
      const c: Computed = {
        signature: pointsSignature(draft),
        points,
        matrix,
        endMode: endModeOf(draft),
        stopIds: draft.stops.map((s) => s.id),
      };
      setComputed(c);
      await optimize(c, draft.criterion);
      if (id !== reqId.current) return;
      setSelected(0);
      setManualTouched(false);
      setStatus('ready');
    } catch (err) {
      if (id !== reqId.current) return;
      setError(err instanceof Error ? err.message : 'No pudimos calcular la ruta.');
      setStatus('error');
    }
  }, [draft, optimize]);

  // Cambio de criterio: recalcula con la misma matriz (sin volver a pedirla).
  const setCriterion = useCallback(
    (criterion: RouteDraft['criterion']) => {
      dispatch({ type: 'setCriterion', criterion });
      if (computed && computed.signature === pointsSignature(draft)) {
        void optimize(computed, criterion).then(() => setSelected((s) => (s === 'manual' ? s : 0)));
      }
    },
    [computed, draft, optimize],
  );

  // Reordenar a mano muestra "Tu orden".
  const moveStop = useCallback((from: number, to: number) => {
    dispatch({ type: 'moveStop', from, to });
    setManualTouched(true);
    setSelected('manual');
  }, []);

  // Orden manual: el orden actual de la lista evaluado con la matriz.
  const manual = useMemo(() => {
    if (!computed || stale || !options.length || !manualTouched) return null;
    const order = draft.stops.map((s) => computed.stopIds.indexOf(s.id));
    if (order.some((i) => i < 0)) return null;
    if (options.some((o) => o.order.join() === order.join())) return null;
    return evaluateOrder(computed.matrix, order, {
      stopCount: computed.stopIds.length,
      endMode: computed.endMode,
      criterion: draft.criterion,
    });
  }, [computed, stale, options, draft.stops, draft.criterion, manualTouched]);

  // Si el orden manual coincide con una opción (o no hay), se vuelve a la mejor.
  const effectiveSelected: Selection = selected === 'manual' && !manual ? 0 : selected;

  const pointsOf = useCallback(
    (o: RouteOption) => (computed ? o.sequence.map((i) => computed.points[i]!) : []),
    [computed],
  );
  /** Coordenadas donde se para de verdad: la calle elegida para cada punto (o el punto). */
  const stopCoords = useCallback(
    (o: RouteOption): LatLng[] => {
      const cands = computed?.matrix.candidates;
      if (!cands) return pointsOf(o);
      return o.stopsAt.map((k) => ({ lat: cands[k]!.lat, lng: cands[k]!.lng }));
    },
    [computed, pointsOf],
  );
  const linkPointsOf = useCallback(
    (o: RouteOption): RoutePoint[] => {
      const coords = stopCoords(o);
      return pointsOf(o).map((p, i) => {
        const c = coords[i];
        return c ? { ...p, lat: c.lat, lng: c.lng } : p;
      });
    },
    [pointsOf, stopCoords],
  );
  const streetsOf = useCallback(
    (o: RouteOption) => {
      const cands = computed?.matrix.candidates;
      return o.sequence.map((_, i) => (cands ? (cands[o.stopsAt[i]!]?.street ?? '') : ''));
    },
    [computed],
  );
  // La clave usa las coordenadas donde se para: el índice de la candidata cambia entre cálculos.
  const geometryKey = useCallback(
    (o: RouteOption) => stopCoords(o).map((c) => `${c.lat.toFixed(6)},${c.lng.toFixed(6)}`).join('>'),
    [stopCoords],
  );

  // Geometrías: opciones + orden manual.
  useEffect(() => {
    if (!computed || stale) return;
    const list = [...options, ...(manual ? [manual] : [])];
    for (const o of list) {
      const key = geometryKey(o);
      if (geometries[key]) continue;
      routing
        .directions(stopCoords(o))
        .then((g) => setGeometries((m) => ({ ...m, [key]: g })))
        .catch(() => undefined);
    }
  }, [computed, stale, options, manual, geometryKey, stopCoords, geometries]);

  const selectedOption = effectiveSelected === 'manual' ? manual : (options[effectiveSelected] ?? null);

  const value: Ctx = {
    draft,
    dispatch,
    ready,
    pinTarget,
    setPinTarget,
    status,
    error,
    stale,
    options: stale ? [] : options,
    manual,
    selected: effectiveSelected,
    select: setSelected,
    setCriterion,
    moveStop,
    selectedOption: stale ? null : selectedOption,
    calculate,
    pointsOf,
    linkPointsOf,
    streetsOf,
    geometries,
    geometryKey,
    simulated: computed?.matrix.provider === 'mock',
  };
  return <RouteCtx.Provider value={value}>{children}</RouteCtx.Provider>;
}

export function useRoute(): Ctx {
  const c = useContext(RouteCtx);
  if (!c) throw new Error('useRoute fuera de RouteProvider');
  return c;
}
