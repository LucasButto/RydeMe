import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useUserData } from '../data/UserDataContext';
import { useSpeechInput } from '../hooks/useSpeechInput';
import { formatKm } from '../lib/format';
import { haversine } from '../lib/geo';
import { parseIntersection } from '../lib/search/intersection';
import { pickConfident, rankSuggestions, type RemoteResult, type Suggestion } from '../lib/search/rankSuggestions';
import { readJson, writeJson } from '../lib/storage';
import type { LatLng, RoutePoint } from '../lib/types';
import { geocoding } from '../providers/geocoding';
import { pointFromSuggestion } from '../state/pointFactory';
import { IconLocate, IconMic, IconPin } from './icons';

interface Props {
  label: string;
  placeholder: string;
  near: LatLng;
  onSelect(point: RoutePoint): void;
  onUseMyLocation(): void;
  onPickOnMap?(): void;
  autoFocus?: boolean;
  onCancel?(): void;
  /** Texto inicial (por ejemplo, al editar un punto). */
  initialQuery?: string;
  /** Borde punteado: un punto nuevo que se está agregando. */
  dashed?: boolean;
  /** Se está buscando "Mi ubicación" para este campo: se muestra la carga dentro del input. */
  locating?: boolean;
}

type Item = { kind: 'geo' } | { kind: 'suggestion'; s: Suggestion };

const MIN_CHARS = 3;
const DEBOUNCE_MS = 300;
const INTERSECTION_DEBOUNCE_MS = 600;
const MIC_NOTE_KEY = 'rydeme:mic-note-seen';

/**
 * Buscador de direcciones (combobox ARIA): lugares guardados primero, después recientes y Photon.
 * Incluye "Mi ubicación actual" como primera opción y dictado por voz.
 */
export function AddressSearch({
  label,
  placeholder,
  near,
  onSelect,
  onUseMyLocation,
  onPickOnMap,
  autoFocus,
  onCancel,
  initialQuery = '',
  dashed = false,
  locating = false,
}: Props) {
  const { places, recents } = useUserData();
  const [query, setQuery] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [remote, setRemote] = useState<RemoteResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [micNote, setMicNote] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const listId = useId();
  const inputId = useId();
  const helpId = useId();

  // La ubicación se actualiza seguido (seguimiento GPS): se lee de un ref para no cancelar
  // y relanzar la búsqueda en cada actualización.
  const nearRef = useRef(near);
  useEffect(() => {
    nearRef.current = near;
  }, [near]);

  const fetchRemote = useCallback(
    async (q: string): Promise<RemoteResult[]> => {
      abortRef.current?.abort();
      if (q.trim().length < MIN_CHARS) {
        setRemote([]);
        setLoading(false);
        return [];
      }
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      setSearchError(null);
      try {
        const res = await geocoding.search(q, { near: nearRef.current, signal: ctrl.signal });
        if (ctrl.signal.aborted) return [];
        setRemote(res);
        return res;
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setSearchError('No pudimos buscar direcciones. Revisá tu conexión y probá de nuevo.');
          setRemote([]);
        }
        return [];
      } finally {
        if (abortRef.current === ctrl) setLoading(false);
      }
    },
    [],
  );

  // Debounce de 300 ms al escribir.
  const skipNext = useRef(false);
  useEffect(() => {
    if (skipNext.current) {
      skipNext.current = false;
      return;
    }
    // Las esquinas cargan los datos de calles del mapa: se espera un poco más a que termine de escribir.
    const t = setTimeout(() => void fetchRemote(query), parseIntersection(query) ? INTERSECTION_DEBOUNCE_MS : DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query, fetchRemote]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const suggestions = useMemo(
    () => rankSuggestions({ query, saved: places, recents, remote: query.trim().length >= MIN_CHARS ? remote : [] }),
    [query, places, recents, remote],
  );
  const items: Item[] = useMemo(
    () => [{ kind: 'geo' }, ...suggestions.map((s): Item => ({ kind: 'suggestion', s }))],
    [suggestions],
  );

  const choose = (item: Item) => {
    setOpen(false);
    if (item.kind === 'geo') onUseMyLocation();
    else onSelect(pointFromSuggestion(item.s));
  };

  const speech = useSpeechInput({
    onInterim: (text) => {
      skipNext.current = true;
      setQuery(text);
    },
    onFinal: async (text) => {
      skipNext.current = true;
      setQuery(text);
      const rem = await fetchRemote(text);
      const ranked = rankSuggestions({ query: text, saved: places, recents, remote: rem });
      const confident = pickConfident(text, ranked, nearRef.current);
      if (confident) {
        onSelect(pointFromSuggestion(confident));
        setOpen(false);
      } else {
        setOpen(true);
        setActive(1);
        inputRef.current?.focus();
      }
    },
  });

  const toggleMic = () => {
    if (!readJson<boolean>(MIC_NOTE_KEY, false)) {
      setMicNote(true);
      writeJson(MIC_NOTE_KEY, true);
    }
    speech.toggle();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(items.length - 1, open ? a + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      if (open && items[active]) {
        e.preventDefault();
        choose(items[active]);
      }
    } else if (e.key === 'Escape') {
      if (open) setOpen(false);
      else onCancel?.();
    } else if (e.key === 'Home' && open) {
      setActive(0);
    } else if (e.key === 'End' && open) {
      setActive(items.length - 1);
    }
  };

  const activeId = open && items[active] ? `${listId}-opt-${active}` : undefined;

  return (
    <div className="relative" aria-busy={locating || undefined}>
      <label htmlFor={inputId} className="sr-only">
        {label}
      </label>
      <div
        className={`relative flex items-center gap-1 overflow-hidden rounded-2xl bg-surface pl-3 transition-colors duration-150 focus-within:border-pink ${
          dashed ? 'border-2 border-dashed border-ink-2/50' : 'border border-ink-2/45 shadow-sm focus-within:ring-1 focus-within:ring-inset focus-within:ring-pink'
        }`}
      >
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          aria-describedby={helpId}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          autoFocus={autoFocus}
          placeholder={placeholder}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(e.target.value ? 1 : 0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={onKeyDown}
          readOnly={locating}
          className="min-h-12 w-full min-w-0 bg-transparent py-2 text-base text-ink outline-none placeholder:text-ink-2"
        />
        {onPickOnMap && (
          <button
            type="button"
            onClick={onPickOnMap}
            className="grid size-11 shrink-0 place-items-center rounded-xl text-ink-2 hover:bg-surface-2 hover:text-ink"
            aria-label={`Marcar ${label.toLowerCase()} en el mapa`}
            title="Marcar en el mapa"
          >
            <IconPin />
          </button>
        )}
        {speech.supported && (
          <button
            type="button"
            onClick={toggleMic}
            aria-pressed={speech.listening}
            aria-label={speech.listening ? 'Dejar de escuchar' : `Dictar ${label.toLowerCase()}`}
            className={`mr-1 grid size-11 shrink-0 place-items-center rounded-xl transition-colors duration-150 ${
              speech.listening ? 'mic-listening bg-pink text-night' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
            }`}
          >
            <IconMic />
          </button>
        )}
        {locating && (
          <div
            role="status"
            data-testid="locating"
            className="skeleton absolute inset-0 flex items-center gap-2.5 pl-3 text-base font-medium text-ink"
          >
            <span className="locating-dot grid size-7 shrink-0 place-items-center rounded-full bg-pink text-night">
              <IconLocate width={16} height={16} />
            </span>
            Buscando tu ubicación…
          </div>
        )}
      </div>

      <div id={helpId} className="px-1 text-sm" aria-live="polite">
        {speech.listening && <p className="mt-1 font-medium text-accent-ink">Escuchando… decí la dirección</p>}
        {speech.error && <p className="mt-1 text-danger">{speech.error.message}</p>}
        {micNote && !speech.error && (
          <p className="mt-1 text-ink-2">
            El dictado lo hace tu navegador y puede procesar el audio en servidores externos (por ejemplo, Google en
            Chrome).
          </p>
        )}
        {searchError && <p className="mt-1 text-danger">{searchError}</p>}
      </div>

      <ul
        id={listId}
        role="listbox"
        aria-label={`Sugerencias para ${label.toLowerCase()}`}
        hidden={!open}
        className="absolute inset-x-0 z-30 mt-1 max-h-80 overflow-y-auto rounded-2xl border border-line bg-surface p-1 shadow-xl"
      >
        {items.map((item, i) => {
          const isActive = i === active;
          const common = {
            id: `${listId}-opt-${i}`,
            role: 'option' as const,
            'aria-selected': isActive,
            onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
            onClick: () => choose(item),
            onMouseEnter: () => setActive(i),
            className: `flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ${isActive ? 'bg-surface-2' : ''}`,
          };
          if (item.kind === 'geo') {
            return (
              <li key="geo" {...common}>
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#3B82F6]/15 text-[#3B82F6]">
                  <IconLocate width={18} height={18} />
                </span>
                <span className="font-semibold">📍 Mi ubicación actual</span>
              </li>
            );
          }
          const s = item.s;
          return (
            <li key={s.id} {...common} data-kind={s.kind}>
              <span
                className="grid size-8 shrink-0 place-items-center rounded-full text-base"
                style={s.highlighted ? { background: `${s.color ?? '#FF5C93'}26` } : undefined}
                aria-hidden="true"
              >
                {s.icon ?? (s.streets ? '🚦' : '📍')}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate font-semibold" style={s.highlighted ? { color: 'var(--ink)' } : undefined}>
                    {s.name}
                  </span>
                  {s.highlighted && (
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold text-night"
                      style={{ background: s.color ?? '#FF5C93' }}
                    >
                      Guardado
                    </span>
                  )}
                </span>
                <span className="block truncate text-sm text-ink-2">
                  {s.kind !== 'saved' && <span className="tabular-nums">{formatKm(haversine(s, near))} · </span>}
                  {s.address}
                </span>
              </span>
            </li>
          );
        })}
        {loading && (
          <li role="presentation" className="px-3 py-2">
            <span className="skeleton block h-4 w-2/3 rounded" />
            <span className="sr-only">Buscando…</span>
          </li>
        )}
        {!loading && query.trim().length >= MIN_CHARS && suggestions.length === 0 && !searchError && (
          <li role="presentation" className="px-3 py-3 text-sm text-ink-2">
            No encontramos esa dirección. Probá con calle y altura, o marcala en el mapa.
          </li>
        )}
      </ul>
    </div>
  );
}
