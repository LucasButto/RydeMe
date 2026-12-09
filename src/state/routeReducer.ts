import { MAX_STOPS, type Criterion, type DestinationMode, type RouteDraft, type RoutePoint } from '../lib/types';
import type { EndMode } from '../lib/optimizer/optimizeRoute';

export type Slot = { kind: 'start' } | { kind: 'destination' } | { kind: 'stop'; id?: string };

export type RouteAction =
  | { type: 'setPoint'; slot: Slot; point: RoutePoint }
  | { type: 'updatePoint'; id: string; patch: Partial<RoutePoint> }
  | { type: 'removePoint'; id: string }
  | { type: 'moveStop'; from: number; to: number }
  | { type: 'setDestinationMode'; mode: DestinationMode }
  | { type: 'setReturnToStart'; value: boolean }
  | { type: 'setCriterion'; criterion: Criterion }
  | { type: 'load'; draft: RouteDraft }
  | { type: 'reset' };

export const emptyDraft: RouteDraft = {
  start: null,
  stops: [],
  destination: null,
  // Por defecto, "Ruta óptima": RydeMe elige con qué parada termina.
  destinationMode: 'lastStop',
  returnToStart: false,
  criterion: 'distance',
};

export function routeReducer(state: RouteDraft, action: RouteAction): RouteDraft {
  switch (action.type) {
    case 'setPoint': {
      const { slot, point } = action;
      if (slot.kind === 'start') return { ...state, start: point };
      if (slot.kind === 'destination') return { ...state, destination: point };
      if (slot.id) {
        return { ...state, stops: state.stops.map((s) => (s.id === slot.id ? { ...point, id: s.id } : s)) };
      }
      if (state.stops.length >= MAX_STOPS) return state;
      return { ...state, stops: [...state.stops, point] };
    }
    case 'updatePoint': {
      const upd = (p: RoutePoint | null) => (p && p.id === action.id ? { ...p, ...action.patch, id: p.id } : p);
      return {
        ...state,
        start: upd(state.start),
        destination: upd(state.destination),
        stops: state.stops.map((s) => upd(s)!),
      };
    }
    case 'removePoint':
      return {
        ...state,
        start: state.start?.id === action.id ? null : state.start,
        destination: state.destination?.id === action.id ? null : state.destination,
        stops: state.stops.filter((s) => s.id !== action.id),
      };
    case 'moveStop': {
      const { from, to } = action;
      if (from === to || from < 0 || to < 0 || from >= state.stops.length || to >= state.stops.length) return state;
      const stops = [...state.stops];
      const [item] = stops.splice(from, 1);
      stops.splice(to, 0, item!);
      return { ...state, stops };
    }
    case 'setDestinationMode':
      return { ...state, destinationMode: action.mode };
    case 'setReturnToStart':
      return { ...state, returnToStart: action.value };
    case 'setCriterion':
      return { ...state, criterion: action.criterion };
    case 'load':
      return { ...action.draft, stops: action.draft.stops.slice(0, MAX_STOPS) };
    case 'reset':
      return { ...emptyDraft, criterion: state.criterion };
  }
}

export function endModeOf(d: Pick<RouteDraft, 'destinationMode' | 'returnToStart'>): EndMode {
  if (d.returnToStart) return 'return';
  return d.destinationMode === 'fixed' ? 'fixed' : 'free';
}

/** ¿Hay puntos suficientes para calcular? */
export function isReady(d: RouteDraft): boolean {
  if (!d.start || d.stops.length < 1) return false;
  return endModeOf(d) !== 'fixed' || d.destination !== null;
}

/** Puntos de la matriz en orden: inicio, paradas, destino (si es fijo). */
export function matrixPoints(d: RouteDraft): RoutePoint[] {
  const pts = [d.start!, ...d.stops];
  if (endModeOf(d) === 'fixed' && d.destination) pts.push(d.destination);
  return pts;
}

/**
 * Firma del conjunto de puntos (sin importar el orden de las paradas): si cambia,
 * la matriz calculada ya no sirve.
 */
export function pointsSignature(d: RouteDraft): string {
  const f = (p: RoutePoint | null) => (p ? `${p.id}@${p.lat.toFixed(5)},${p.lng.toFixed(5)}${p.via ? `/${p.via}` : ''}` : '-');
  const stops = d.stops.map(f).sort().join('|');
  return [f(d.start), stops, endModeOf(d) === 'fixed' ? f(d.destination) : '', endModeOf(d)].join('#');
}
