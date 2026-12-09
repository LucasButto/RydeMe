import { isValidLatLng } from '../geo';
import { newId } from '../id';
import { MAX_STOPS, type Criterion, type DestinationMode, type RouteDraft, type RoutePoint } from '../types';

/** Punto compacto: [lat, lng, nombre, dirección, ícono?, capturedAt?, owner?]. */
type P = [number, number, string, string, string?, number?, string?];

interface Payload {
  v: 1;
  s: P | null;
  t: P[];
  d: P | null;
  m: 'f' | 'l';
  r: 0 | 1;
  c: 'd' | 't';
}

export type SharedRoute = Pick<RouteDraft, 'start' | 'stops' | 'destination' | 'destinationMode' | 'returnToStart' | 'criterion'>;

const round = (n: number) => Math.round(n * 1e6) / 1e6;

function toP(p: RoutePoint): P {
  const out: P = [round(p.lat), round(p.lng), p.name.slice(0, 80), p.address.slice(0, 200)];
  const geo = p.source === 'geo';
  if (p.icon || geo) out[4] = p.icon ?? '';
  if (geo) {
    out[5] = p.capturedAt ?? Date.now();
    if (p.owner) out[6] = p.owner.slice(0, 60);
  }
  return out;
}

function fromP(p: unknown): RoutePoint | null {
  if (!Array.isArray(p) || p.length < 4) return null;
  const [lat, lng, name, address, icon, capturedAt, owner] = p as unknown[];
  if (!isValidLatLng({ lat, lng }) || typeof name !== 'string' || typeof address !== 'string') return null;
  const point: RoutePoint = {
    id: newId(),
    lat: lat as number,
    lng: lng as number,
    name,
    address,
    source: typeof capturedAt === 'number' ? 'geo' : 'shared',
  };
  if (typeof icon === 'string' && icon) point.icon = icon;
  if (typeof capturedAt === 'number') {
    point.capturedAt = capturedAt;
    point.foreign = true;
  }
  if (typeof owner === 'string' && owner) point.owner = owner;
  return point;
}

function bytesToB64url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const res = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

/** Ruta → texto corto apto para URL (JSON → deflate-raw → base64url). */
export async function encodeSharedRoute(route: SharedRoute): Promise<string> {
  const payload: Payload = {
    v: 1,
    s: route.start ? toP(route.start) : null,
    t: route.stops.map(toP),
    d: route.destination && route.destinationMode === 'fixed' && !route.returnToStart ? toP(route.destination) : null,
    m: route.destinationMode === 'fixed' ? 'f' : 'l',
    r: route.returnToStart ? 1 : 0,
    c: route.criterion === 'distance' ? 'd' : 't',
  };
  const json = new TextEncoder().encode(JSON.stringify(payload));
  return bytesToB64url(await pipe(json, new CompressionStream('deflate-raw')));
}

/** Inverso de `encodeSharedRoute`. Tira error si el link está roto. */
export async function decodeSharedRoute(code: string): Promise<SharedRoute> {
  let payload: Payload;
  try {
    const bytes = await pipe(b64urlToBytes(code), new DecompressionStream('deflate-raw'));
    payload = JSON.parse(new TextDecoder().decode(bytes)) as Payload;
  } catch {
    throw new Error('El link de la ruta está incompleto o dañado.');
  }
  if (!payload || payload.v !== 1 || !Array.isArray(payload.t)) {
    throw new Error('El link de la ruta no es válido.');
  }
  const stops = payload.t.map(fromP).filter((p): p is RoutePoint => p !== null).slice(0, MAX_STOPS);
  const destinationMode: DestinationMode = payload.m === 'l' ? 'lastStop' : 'fixed';
  const criterion: Criterion = payload.c === 't' ? 'duration' : 'distance';
  return {
    start: payload.s ? fromP(payload.s) : null,
    stops,
    destination: payload.d ? fromP(payload.d) : null,
    destinationMode,
    returnToStart: payload.r === 1,
    criterion,
  };
}

export function shareUrl(origin: string, code: string): string {
  return `${origin}/r?d=${code}`;
}
