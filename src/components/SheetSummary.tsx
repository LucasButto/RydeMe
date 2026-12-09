import { formatKm, formatMinutes } from '../lib/format';
import { useRoute } from '../state/RouteContext';

/** Resumen compacto del viaje, visible con el panel colapsado. */
export function SheetSummary({ onExpand, expanded }: { onExpand(): void; expanded: boolean }) {
  const { draft, selectedOption, selected } = useRoute();
  const n = draft.stops.length;
  const label = selectedOption
    ? `${selected === 'manual' ? 'Tu orden' : `Opción ${Number(selected) + 1}`}: ${formatKm(selectedOption.distance)} · ${formatMinutes(selectedOption.duration)}`
    : n === 0
      ? '¿A dónde van hoy?'
      : `${n} ${n === 1 ? 'parada' : 'paradas'} cargadas`;
  const hint = selectedOption ? `${n} paradas · ${draft.criterion === 'distance' ? 'menos km' : 'menos tiempo'}` : 'Cargá el inicio, las paradas y el destino';
  return (
    <button
      type="button"
      onClick={onExpand}
      aria-expanded={expanded}
      className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl text-left"
    >
      <span className="min-w-0">
        <span className="block truncate font-display text-lg font-semibold">{label}</span>
        <span className="block truncate text-sm text-ink-2">{hint}</span>
      </span>
      {!expanded && <span className="shrink-0 rounded-full bg-pink px-3 py-1.5 text-sm font-semibold text-night">Detalles</span>}
    </button>
  );
}
