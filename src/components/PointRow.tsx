import type { ReactNode } from 'react';
import { pointSubtitle, pointTitle } from '../lib/pointLabel';
import type { RoutePoint } from '../lib/types';
import { IconStar, IconX } from './icons';

interface Props {
  point: RoutePoint;
  badge: ReactNode;
  roleLabel: string;
  onEdit(): void;
  onRemove(): void;
  onSave?(): void;
  handle?: ReactNode;
  /** Esquinas: elegir sobre qué calle parar (undefined = la que convenga). */
  onVia?(via: string | undefined): void;
  /** Calle que eligió el último cálculo, si el usuario dejó "la que convenga". */
  chosenStreet?: string;
}

/** Un punto cargado: ícono, nombre corto, dirección y acciones. */
export function PointRow({ point, badge, roleLabel, onEdit, onRemove, onSave, handle, onVia, chosenStreet }: Props) {
  const title = pointTitle(point);
  const corner = onVia && point.streets && point.streets.length >= 2;
  return (
    <div className="rounded-2xl bg-surface lg:rounded-xl lg:ring-1 lg:ring-line">
      <div className="flex min-h-14 items-center gap-2 rounded-2xl px-2 py-1.5 lg:rounded-xl lg:hover:bg-surface-2/60">
        {handle}
        <span className="grid size-9 shrink-0 place-items-center">{badge}</span>
        <button
          type="button"
          onClick={onEdit}
          className="min-h-11 min-w-0 flex-1 rounded-xl px-1 text-left"
          aria-label={`${roleLabel}: ${title}. Tocá para cambiar`}
        >
          <span className="flex items-center gap-1.5">
            {point.icon && point.source !== 'geo' && <span aria-hidden="true">{point.icon}</span>}
            <span className="truncate font-semibold">{title}</span>
          </span>
          <span className="block truncate text-sm text-ink-2">{pointSubtitle(point)}</span>
          {point.source === 'geo' && !point.foreign && point.accuracy && point.accuracy > 100 && (
            <span className="block text-xs font-medium text-accent-ink">Ubicación aproximada (±{point.accuracy} m): ajustá el pin</span>
          )}
        </button>
        {onSave && point.source !== 'saved' && (
          <button
            type="button"
            onClick={onSave}
            className="grid size-11 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-surface-2 hover:text-ink"
            aria-label={`Guardar ${title} en tus lugares`}
            title="Guardar lugar"
          >
            <IconStar width={19} height={19} />
          </button>
        )}
        <button
          type="button"
          onClick={onRemove}
          className="grid size-11 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-surface-2 hover:text-danger"
          aria-label={`Quitar ${roleLabel.toLowerCase()}: ${title}`}
        >
          <IconX width={19} height={19} />
        </button>
      </div>
      {corner && <ViaPicker point={point} roleLabel={roleLabel} onVia={onVia!} chosenStreet={chosenStreet} />}
    </div>
  );
}

/** "Parar sobre: La que convenga · Corrientes · San Juan". */
function ViaPicker({
  point,
  roleLabel,
  onVia,
  chosenStreet,
}: {
  point: RoutePoint;
  roleLabel: string;
  onVia(via: string | undefined): void;
  chosenStreet?: string;
}) {
  const options: { value: string | undefined; label: string }[] = [
    { value: undefined, label: chosenStreet && !point.via ? `La que convenga (${chosenStreet})` : 'La que convenga' },
    ...point.streets!.map((s) => ({ value: s, label: s })),
  ];
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2.5">
      <span className="mr-0.5 text-xs font-semibold text-ink-2" aria-hidden="true">
        Parar sobre
      </span>
      <div role="radiogroup" aria-label={`Calle donde parar en ${roleLabel.toLowerCase()}`} className="contents">
        {options.map((o) => {
          const on = point.via === o.value || (!point.via && o.value === undefined);
          return (
            <button
              key={o.label}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onVia(o.value)}
              className={`min-h-9 rounded-full px-3 text-sm font-semibold transition-colors duration-150 ${
                on ? 'bg-night text-white dark:bg-pink dark:text-night' : 'bg-surface-2 text-ink-2 hover:text-ink'
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function StartBadge() {
  return <img src="/brand/isologo.svg" alt="" width={32} height={32} className="size-8 rounded-full" />;
}

export function NumberBadge({ n }: { n: number }) {
  return (
    <span className="grid size-8 place-items-center rounded-full bg-pink font-display text-[15px] font-semibold text-night" aria-hidden="true">
      {n}
    </span>
  );
}

export function EndBadge() {
  return (
    <span className="grid size-8 place-items-center rounded-full bg-night text-white ring-2 ring-pink/60" aria-hidden="true">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M5 21V4h11l-1.5 3.5L16 11H7v10z" />
      </svg>
    </span>
  );
}
