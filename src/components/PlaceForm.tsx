import { useState, type FormEvent } from 'react';
import { DEFAULT_CENTER } from '../config';
import { useUserData } from '../data/UserDataContext';
import { newId } from '../lib/id';
import { PLACE_COLORS, PLACE_PRESETS, type PlaceType, type SavedPlace } from '../lib/userData';
import { useGeo } from '../state/GeoContext';
import type { PlaceDraft } from '../state/UiContext';
import { AddressSearch } from './AddressSearch';
import { useToast } from './Toast';

const EMOJIS = ['⭐', '🏠', '💼', '🏫', '🏋️', '🍕', '🎉', '❤️', '⚽', '🛒'];

export function PlaceForm({ draft, place, onDone }: { draft?: PlaceDraft; place?: SavedPlace; onDone(): void }) {
  const { savePlace, places } = useUserData();
  const geo = useGeo();
  const toast = useToast();
  const [type, setType] = useState<PlaceType>(place?.type ?? (draft?.label ? 'custom' : places.some((p) => p.type === 'home') ? 'custom' : 'home'));
  const [label, setLabel] = useState(place?.label ?? (type === 'custom' ? (draft?.label ?? '') : PLACE_PRESETS.home.label));
  const [icon, setIcon] = useState(place?.icon ?? (type === 'home' ? '🏠' : '⭐'));
  const [color, setColor] = useState(place?.color ?? PLACE_COLORS[0]!);
  const [loc, setLoc] = useState<PlaceDraft | null>(place ?? draft ?? null);
  const [error, setError] = useState<string | null>(null);

  const pickType = (t: PlaceType) => {
    setType(t);
    if (t !== 'custom') {
      setLabel(PLACE_PRESETS[t].label);
      setIcon(PLACE_PRESETS[t].icon);
      setColor(PLACE_PRESETS[t].color);
    } else if (label === 'Casa' || label === 'Trabajo') {
      setLabel(draft?.label ?? '');
      setIcon('⭐');
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const name = label.trim();
    if (!name) return setError('Poné un nombre para el lugar.');
    if (!loc) return setError('Elegí la ubicación del lugar.');
    const now = Date.now();
    const saved: SavedPlace = {
      id: place?.id ?? newId(),
      label: name.slice(0, 40),
      type,
      icon: icon.trim() || '⭐',
      color,
      lat: loc.lat,
      lng: loc.lng,
      address: loc.address.slice(0, 300),
      createdAt: place?.createdAt ?? now,
      updatedAt: now,
    };
    try {
      await savePlace(saved);
      toast(`Guardamos “${saved.label}” en tus lugares.`, 'ok');
      onDone();
    } catch {
      setError('No pudimos guardar el lugar. Probá de nuevo.');
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Tipo</legend>
        <div className="grid grid-cols-3 gap-1 rounded-2xl bg-surface-2 p-1">
          {(
            [
              ['home', '🏠 Casa'],
              ['work', '💼 Trabajo'],
              ['custom', '⭐ Otro'],
            ] as const
          ).map(([t, text]) => (
            <label key={t} className={`grid min-h-11 cursor-pointer place-items-center rounded-xl text-sm font-semibold ${type === t ? 'bg-surface shadow-sm' : 'text-ink-2'}`}>
              <input type="radio" name="place-type" value={t} checked={type === t} onChange={() => pickType(t)} className="sr-only" />
              {text}
            </label>
          ))}
        </div>
      </fieldset>

      <label className="block">
        <span className="text-sm font-semibold">Nombre</span>
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={40}
          required
          placeholder="Ej.: Casa de Ana"
          className="mt-1 min-h-12 w-full rounded-2xl border border-line bg-surface px-3 text-base"
        />
      </label>

      {type === 'custom' && (
        <>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Ícono</legend>
            <div className="flex flex-wrap gap-1.5">
              {EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  aria-pressed={icon === em}
                  aria-label={`Ícono ${em}`}
                  onClick={() => setIcon(em)}
                  className={`grid size-11 place-items-center rounded-xl text-xl ${icon === em ? 'bg-pink/25 ring-2 ring-pink' : 'bg-surface-2'}`}
                >
                  {em}
                </button>
              ))}
              <input
                aria-label="Otro emoji"
                value={EMOJIS.includes(icon) ? '' : icon}
                onChange={(e) => setIcon(Array.from(e.target.value).slice(0, 2).join(''))}
                placeholder="✏️"
                className="size-11 rounded-xl border border-line bg-surface text-center text-xl"
              />
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Color</legend>
            <div className="flex gap-2">
              {PLACE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={color === c}
                  aria-label={`Color ${c}`}
                  onClick={() => setColor(c)}
                  className={`size-11 rounded-full ${color === c ? 'ring-4 ring-ink/70 ring-offset-2 ring-offset-surface' : ''}`}
                  style={{ background: c }}
                />
              ))}
            </div>
          </fieldset>
        </>
      )}

      <div>
        <span className="text-sm font-semibold">Ubicación</span>
        {loc ? (
          <div className="mt-1 flex items-center justify-between gap-2 rounded-2xl bg-surface-2 px-3 py-2">
            <span className="min-w-0 truncate text-sm">{loc.address}</span>
            <button type="button" onClick={() => setLoc(null)} className="min-h-11 shrink-0 rounded-full px-3 text-sm font-semibold text-accent-ink">
              Cambiar
            </button>
          </div>
        ) : (
          <div className="mt-1">
            <AddressSearch
              label="Ubicación del lugar"
              placeholder="Buscá la dirección"
              near={geo.fix ?? DEFAULT_CENTER}
              onSelect={(p) => setLoc({ lat: p.lat, lng: p.lng, address: p.address })}
              onUseMyLocation={() =>
                void geo.locatePoint().then((p) => p && setLoc({ lat: p.lat, lng: p.lng, address: p.address }))
              }
            />
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      <button type="submit" className="min-h-12 w-full rounded-2xl bg-pink font-display text-lg font-semibold text-night">
        Guardar lugar
      </button>
    </form>
  );
}
