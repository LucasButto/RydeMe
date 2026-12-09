export interface Coord {
  lat: number;
  lng: number;
  /** Calle sobre la que el usuario quiere parar (por ejemplo, en una esquina). */
  via?: string;
}

/** Lugar concreto sobre una calle donde se puede parar para un punto. */
export interface Candidate {
  /** Índice del punto original. */
  point: number;
  lat: number;
  lng: number;
  /** Nombre de la calle (vacío si no tiene). */
  street: string;
  /**
   * El otro lado del cruce, en una esquina de calle doble mano. Si la matriz quedara demasiado
   * grande, es lo primero que se descarta.
   */
  alt?: true;
}

export interface MatrixResult {
  /** Metros. */
  distances: number[][];
  /** Segundos. */
  durations: number[][];
}

export interface DirectionsResult {
  /** [lng, lat] como GeoJSON. */
  coordinates: [number, number][];
  distance: number;
  duration: number;
}

/** Ruteo del lado del servidor: ORS o el simulado. */
export interface ServerRouting {
  name: 'ors' | 'mock';
  matrix(points: Coord[]): Promise<MatrixResult>;
  /**
   * Calles cercanas donde se puede parar para cada punto (en una esquina, las dos).
   * Opcional: el simulado no lo tiene.
   */
  candidates?(points: Coord[]): Promise<Candidate[][]>;
  directions(points: Coord[]): Promise<DirectionsResult>;
}

export type ErrorCode =
  | 'INVALID_INPUT'
  | 'RATE_LIMIT'
  | 'AUTH'
  | 'UNROUTABLE'
  | 'TOO_FAR'
  | 'UPSTREAM'
  | 'METHOD';

export class RoutingError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export interface ApiResponse {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}
