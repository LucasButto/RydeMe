import { haversine } from '../geo';
import { fold } from '../text';
import type { LatLng } from '../types';
import type { RecentPlace, SavedPlace } from '../userData';

export type SuggestionKind = 'saved' | 'recent' | 'remote';

export interface Suggestion extends LatLng {
  id: string;
  kind: SuggestionKind;
  name: string;
  address: string;
  icon?: string;
  color?: string;
  /** Lugares guardados: se muestran destacados. */
  highlighted: boolean;
  city?: string;
  /** Esquinas: las dos calles que se cruzan. */
  streets?: string[];
  /** Calle de la dirección ("San Juan" en "San Juan 1405"), si se conoce. */
  street?: string;
}

export interface RemoteResult extends LatLng {
  id: string;
  name: string;
  address: string;
  city?: string;
  /** Esquinas: las dos calles que se cruzan. */
  streets?: string[];
  /** Calle de la dirección ("San Juan" en "San Juan 1405"), si se conoce. */
  street?: string;
}

const DEDUPE_M = 30;

function savedScore(q: string, place: SavedPlace): number | null {
  const label = fold(place.label);
  const address = fold(place.address);
  if (!q) return 5;
  if (label === q) return 0;
  if (label.startsWith(q)) return 1;
  if (label.split(' ').some((w) => w.startsWith(q))) return 2;
  if (label.includes(q)) return 3;
  if (address.includes(q)) return 4;
  return null;
}

const typeOrder = { home: 0, work: 1, custom: 2 } as const;

export function savedToSuggestion(p: SavedPlace): Suggestion {
  return {
    id: `saved:${p.id}`,
    kind: 'saved',
    lat: p.lat,
    lng: p.lng,
    name: p.label,
    address: p.address,
    icon: p.icon,
    color: p.color,
    highlighted: true,
  };
}

/**
 * Ordena las sugerencias del buscador: primero los lugares guardados que coinciden
 * (por etiqueta o dirección, sin distinguir mayúsculas ni tildes), después los recientes
 * y al final los resultados remotos (Photon). Saca duplicados cercanos.
 */
export function rankSuggestions(input: {
  query: string;
  saved: SavedPlace[];
  recents: RecentPlace[];
  remote: RemoteResult[];
  maxRecents?: number;
  maxRemote?: number;
}): Suggestion[] {
  const q = fold(input.query);
  const out: Suggestion[] = [];
  const isDup = (p: LatLng) => out.some((s) => haversine(s, p) < DEDUPE_M);

  const saved = input.saved
    .map((p) => ({ p, score: savedScore(q, p) }))
    .filter((x): x is { p: SavedPlace; score: number } => x.score !== null)
    .sort(
      (a, b) =>
        a.score - b.score ||
        typeOrder[a.p.type] - typeOrder[b.p.type] ||
        a.p.label.localeCompare(b.p.label, 'es'),
    );
  for (const { p } of saved) out.push(savedToSuggestion(p));

  const recents = input.recents
    .filter((r) => !q || fold(r.address).includes(q))
    .sort((a, b) => b.usedAt - a.usedAt)
    .slice(0, input.maxRecents ?? 3);
  for (const r of recents) {
    if (isDup(r)) continue;
    const [first, ...rest] = r.address.split(',');
    out.push({
      id: `recent:${r.id}`,
      kind: 'recent',
      lat: r.lat,
      lng: r.lng,
      name: first?.trim() || r.address,
      address: rest.join(',').trim() || r.address,
      icon: '🕘',
      highlighted: false,
    });
  }

  for (const r of input.remote.slice(0, input.maxRemote ?? 6)) {
    if (isDup(r)) continue;
    out.push({ ...r, id: `remote:${r.id}`, kind: 'remote', highlighted: false });
  }
  return out;
}

/**
 * ¿Se puede elegir sola la primera sugerencia (por ejemplo, después de un dictado)?
 * Sí si coincide exacto con la etiqueta de un lugar guardado, o si hay un único resultado
 * remoto cerca (en la ciudad del usuario).
 */
export function pickConfident(query: string, suggestions: Suggestion[], near: LatLng, cityRadiusM = 30_000): Suggestion | null {
  const q = fold(query);
  const exact = suggestions.find((s) => s.kind === 'saved' && fold(s.name) === q);
  if (exact) return exact;
  const remoteNear = suggestions.filter((s) => s.kind === 'remote' && haversine(s, near) <= cityRadiusM);
  if (remoteNear.length === 1) return remoteNear[0]!;
  return null;
}
