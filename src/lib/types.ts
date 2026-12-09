export interface LatLng {
  lat: number;
  lng: number;
}

/** De dónde salió un punto. `geo` = "Mi ubicación" congelada en el momento de uso. */
export type PointSource = 'search' | 'saved' | 'recent' | 'pin' | 'geo' | 'shared';

export interface RoutePoint extends LatLng {
  id: string;
  /** Nombre corto ("Casa", "Córdoba 1200"). */
  name: string;
  /** Dirección completa. */
  address: string;
  source: PointSource;
  /** Emoji o ícono a mostrar. */
  icon?: string;
  /** Para puntos `geo`: cuándo se tomó la ubicación (epoch ms). */
  capturedAt?: number;
  /** Para puntos `geo`: de quién es la ubicación (nombre visible). */
  owner?: string;
  /** Precisión en metros de un punto `geo`. */
  accuracy?: number;
  /** Punto `geo` que vino de una ruta compartida o guardada (no es la ubicación actual). */
  foreign?: boolean;
  /** Para esquinas: las calles que se cruzan ("Corrientes", "San Juan"). */
  streets?: string[];
  /** Calle sobre la que se quiere parar. Sin valor, RydeMe elige la que dé mejor recorrido. */
  via?: string;
}

export type DestinationMode = 'fixed' | 'lastStop';
export type Criterion = 'distance' | 'duration';

export interface RouteDraft {
  start: RoutePoint | null;
  stops: RoutePoint[];
  destination: RoutePoint | null;
  destinationMode: DestinationMode;
  returnToStart: boolean;
  criterion: Criterion;
}

export interface Matrix {
  /** Metros. matrix[i][j] = de i a j. */
  distances: number[][];
  /** Segundos. */
  durations: number[][];
  /** 'mock' = simulado (línea recta, no respeta el sentido de las calles). */
  provider?: 'ors' | 'mock';
  /**
   * Si está, la matriz es entre calles candidatas y no entre puntos: `candidates[k]` es un
   * lugar sobre una calle donde se puede parar para el punto `candidates[k].point`.
   */
  candidates?: StreetCandidate[];
}

export interface StreetCandidate extends LatLng {
  /** Índice del punto (0 = inicio, 1..n = paradas, n+1 = destino). */
  point: number;
  /** Nombre de la calle ('' si no tiene). */
  street: string;
}

export const MAX_STOPS = 8;
export const MAX_POINTS = 10;
