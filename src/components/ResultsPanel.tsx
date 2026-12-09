import { useEffect, useMemo, useState } from 'react';
import { UBER_CLIENT_ID } from '../config';
import { isMobileBrowser } from '../lib/device';
import { formatDelta, formatKm, formatMinutes } from '../lib/format';
import { buildGoogleMapsLegs } from '../lib/links/googleMaps';
import { wazeNavigateUrl } from '../lib/links/waze';
import type { RouteOption } from '../lib/optimizer/optimizeRoute';
import { pointTitle } from '../lib/pointLabel';
import { getRideProviders, type RideRequest } from '../lib/ride-providers';
import { streetAddress } from '../providers/geocoding/streetAddress';
import type { RoutePoint } from '../lib/types';
import { useOnline } from '../hooks/useOnline';
import { useRoute, type Selection } from '../state/RouteContext';
import { IconExternal } from './icons';

const providers = getRideProviders({ uberClientId: UBER_CLIENT_ID });
const uber = providers.find((p) => p.id === 'uber')!;

/**
 * Nombre de cada punto para Uber: la calle y la altura donde se para ("San Juan 1426").
 * Mientras se busca (o si no hay altura), una esquina se nombra por la calle elegida
 * ("San Juan y Corrientes") y el resto con su nombre de siempre.
 */
function uberName(p: RoutePoint, street: string, found: string | null | undefined): string {
  if (found) return found;
  if (street && p.streets && p.streets.length > 1) {
    return [street, ...p.streets.filter((s) => s !== street)].join(' y ');
  }
  // A Uber va la dirección, sin "Tu ubicación ·".
  return p.source === 'geo' ? p.name : pointTitle(p);
}

function useStreetAddresses(points: RoutePoint[], streets: string[]): (string | null | undefined)[] {
  const key = points.map((p, i) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}|${streets[i] ?? ''}`).join(';');
  const [found, setFound] = useState<Record<string, string | null>>({});
  useEffect(() => {
    let alive = true;
    for (const [i, p] of points.entries()) {
      const k = `${p.lat.toFixed(5)},${p.lng.toFixed(5)}|${streets[i] ?? ''}`;
      void streetAddress(p, streets[i] || undefined).then((v) => {
        if (alive) setFound((m) => (m[k] === v ? m : { ...m, [k]: v }));
      });
    }
    return () => {
      alive = false;
    };
    // `key` resume puntos y calles.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return points.map((p, i) => found[`${p.lat.toFixed(5)},${p.lng.toFixed(5)}|${streets[i] ?? ''}`]);
}

function rideRequest(points: RoutePoint[], streets: string[] = [], found: (string | null | undefined)[] = []): RideRequest {
  const toPlace = (p: RoutePoint, i: number) => ({
    lat: p.lat,
    lng: p.lng,
    name: uberName(p, streets[i] ?? '', found[i]),
    address: p.address,
  });
  return { pickup: toPlace(points[0]!, 0), drops: points.slice(1).map((p, i) => toPlace(p, i + 1)) };
}

function emptyMessage(d: ReturnType<typeof useRoute>['draft']): string {
  if (!d.start && d.stops.length === 0) return 'Agregá el inicio y al menos una parada para calcular el mejor orden.';
  if (!d.start) return 'Falta el inicio: ¿desde dónde salen?';
  if (d.stops.length === 0) return 'Agregá al menos una parada.';
  return 'Elegí el destino final, o cambiá a “Ruta óptima” para que RydeMe elija con qué parada terminar.';
}

export function ResultsPanel() {
  const r = useRoute();
  const online = useOnline();
  const { draft } = r;

  return (
    <section aria-labelledby="results-title" className="space-y-3 lg:border-t lg:border-line lg:px-5 lg:py-5">
      <div className="flex items-center justify-between gap-2">
        <h2 id="results-title" className="font-display text-lg font-semibold">
          Mejor orden
        </h2>
        <div role="radiogroup" aria-label="Criterio de optimización" className="flex rounded-full bg-surface-2 p-1">
          {(
            [
              ['distance', 'Menos km'],
              ['duration', 'Menos tiempo'],
            ] as const
          ).map(([c, text]) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={draft.criterion === c}
              onClick={() => r.setCriterion(c)}
              className={`min-h-11 rounded-full px-3 text-sm font-semibold transition-colors duration-150 ${
                draft.criterion === c ? 'bg-night text-white dark:bg-pink dark:text-night' : 'text-ink-2'
              }`}
            >
              {text}
            </button>
          ))}
        </div>
      </div>

      {!r.ready ? (
        <div className="rounded-2xl border border-dashed border-line px-4 py-5 text-center">
          <p className="font-semibold">{emptyMessage(draft)}</p>
          <p className="mt-1 text-sm text-ink-2">Podés escribir, dictar, usar tus lugares guardados o tocar el mapa.</p>
        </div>
      ) : (
        <>
          {!online && <p className="text-sm text-ink-2">Necesitás conexión para calcular la ruta.</p>}
          {r.stale && <p className="text-sm text-ink-2">Cambiaste los puntos: recalculá para ver las opciones.</p>}
        </>
      )}

      {r.status === 'loading' && (
        <div aria-busy="true" aria-label="Calculando opciones" className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-24 rounded-2xl" />
          ))}
        </div>
      )}

      {r.status === 'error' && r.error && (
        <div role="alert" className="rounded-2xl border border-danger/40 bg-danger/10 px-4 py-3">
          <p className="font-semibold text-danger">{r.error}</p>
          <button
            type="button"
            onClick={() => void r.calculate()}
            className="mt-2 min-h-11 rounded-full bg-ink px-4 text-sm font-semibold text-bg"
          >
            Reintentar
          </button>
        </div>
      )}

      {r.status === 'ready' && r.options.length > 0 && r.simulated && (
        <div role="note" data-testid="simulated-note" className="rounded-2xl border border-warn/50 bg-warn/10 px-4 py-3 text-sm">
          <p className="font-semibold">Ruta simulada: no tiene en cuenta el sentido de las calles</p>
          <p className="mt-1 text-ink-2">
            Las distancias son aproximadas y el recorrido se dibuja en línea recta. Para calcular por calles reales (con
            manos y contramanos), falta configurar la key de OpenRouteService en el servidor (ver README).
          </p>
        </div>
      )}

      {r.status === 'ready' && r.options.length > 0 && <OptionsList />}
    </section>
  );
}

function OptionsList() {
  const r = useRoute();
  const best = r.options[0]!;
  return (
    <div className="space-y-2">
      {r.manual && (
        <OptionCard
          option={r.manual}
          title="Tu orden"
          subtitle="Así como está la lista"
          best={best}
          selection="manual"
        />
      )}
      <ul className="space-y-2" aria-label="Opciones de orden">
        {r.options.map((o, i) => (
          <li key={o.order.join('-')}>
            <OptionCard option={o} title={`Opción ${i + 1}`} subtitle={i === 0 ? 'La mejor' : undefined} best={best} selection={i} />
          </li>
        ))}
      </ul>
      <p className="px-1 text-xs text-ink-2">El precio lo ves en Uber. Puede variar por demanda.</p>
      {!isMobileBrowser() && (
        // Probado: la web de Uber cambia cada coordenada por el lugar más cercano de su mapa,
        // con cualquier variante del link. La app nativa la recibe tal cual (docs de Uber).
        <p role="note" data-testid="uber-web-note" className="px-1 text-xs text-ink-2">
          <span className="font-semibold text-ink">En la compu, Uber mueve las paradas.</span> Su web cambia cada una
          por el lugar más cercano de su mapa (a veces, sobre otra calle). En el celular, “Ver en Uber” abre la app de
          Uber con los puntos de RydeMe: pasate la ruta con “Compartir ruta”.
        </p>
      )}
      <SelectedActions />
    </div>
  );
}

function OptionCard({
  option,
  title,
  subtitle,
  best,
  selection,
}: {
  option: RouteOption;
  title: string;
  subtitle?: string;
  best: RouteOption;
  selection: Selection;
}) {
  const r = useRoute();
  const selected = r.selected === selection;
  const points = r.pointsOf(option);
  const isBest = option === best;
  // Uber recibe el punto exacto donde para RydeMe (la calle elegida), no el punto crudo.
  const linkPoints = useMemo(() => r.linkPointsOf(option), [r, option]);
  const streets = useMemo(() => r.streetsOf(option), [r, option]);
  const found = useStreetAddresses(linkPoints, streets);
  const link = uber.multiStopLink(rideRequest(linkPoints, streets, found));
  const stops = points.slice(1, -1);
  const lastIsStop = r.draft.destinationMode === 'lastStop' && !r.draft.returnToStart;
  const visit = lastIsStop ? points.slice(1) : stops;

  return (
    <article
      className={`rise rounded-2xl border-2 p-3 transition-colors duration-150 ${
        selected ? 'border-pink bg-surface shadow-lg' : 'border-line bg-surface'
      }`}
      aria-label={`${title}${subtitle ? `, ${subtitle.toLowerCase()}` : ''}`}
      data-testid={selection === 'manual' ? 'option-manual' : `option-${selection}`}
    >
      <button
        type="button"
        onClick={() => r.select(selection)}
        aria-pressed={selected}
        className="block w-full rounded-xl text-left"
      >
        <span className="flex items-baseline justify-between gap-2">
          <span className="font-display text-base font-semibold">
            {title}
            {subtitle && <span className={`ml-2 text-sm font-medium ${isBest ? 'text-accent-ink' : 'text-ink-2'}`}>{subtitle}</span>}
          </span>
          <span className="shrink-0 text-right font-semibold tabular-nums">
            {formatKm(option.distance)} · {formatMinutes(option.duration)}
          </span>
        </span>
        <span className="mt-1 block text-sm tabular-nums text-ink-2" data-testid="delta">
          {isBest ? (r.draft.criterion === 'distance' ? 'Es la opción más corta' : 'Es la opción más rápida') : formatDelta(option.distance - best.distance, option.duration - best.duration)}
          {!isBest && ' vs. la mejor'}
        </span>
        <span className="sr-only">Orden de paso: {visit.map((p, i) => `${i + 1}, ${p.name}`).join('; ')}.</span>
        <span className="mt-2 flex flex-wrap gap-1.5" aria-hidden="true">
          {visit.map((p, i) => (
            <span key={p.id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-surface-2 py-1 pr-2.5 pl-1 text-sm">
              <span className="grid size-5 place-items-center rounded-full bg-pink text-xs font-bold text-night">{i + 1}</span>
              <span className="truncate">{p.name}</span>
            </span>
          ))}
        </span>
      </button>
      <div className="mt-3">
        {link.ok ? (
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-black px-4 text-sm font-semibold text-white"
            aria-label={`Ver ${title.toLowerCase()} en Uber`}
          >
            Ver en Uber <IconExternal width={16} height={16} />
          </a>
        ) : (
          <div>
            <button type="button" disabled className="min-h-11 rounded-full bg-surface-2 px-4 text-sm font-semibold text-ink-2">
              Ver en Uber
            </button>
            <p className="mt-1 text-xs text-ink-2">{link.reason}</p>
          </div>
        )}
      </div>
    </article>
  );
}

function SelectedActions() {
  const r = useRoute();
  const option = r.selectedOption;
  const points = useMemo(() => (option ? r.linkPointsOf(option) : []), [option, r]);
  const streets = useMemo(() => (option ? r.streetsOf(option) : []), [option, r]);
  const found = useStreetAddresses(points, streets);
  if (!option || points.length < 2) return null;
  const legs = buildGoogleMapsLegs(points, { mobile: isMobileBrowser() });
  const universal = uber.singleDestinationLink(rideRequest(points, streets, found));
  const next = points[1]!;

  return (
    <div className="space-y-2 rounded-2xl bg-surface-2 p-3" aria-label="Abrir la ruta elegida">
      <p className="text-sm font-semibold">Para el conductor</p>
      <div className="flex flex-col gap-2">
        {legs.map((leg) => (
          <a
            key={leg.index}
            href={leg.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-night px-4 font-semibold text-white dark:bg-white dark:text-night"
          >
            {legs.length === 1 ? 'Abrir en Google Maps' : `Abrir en Google Maps · ${leg.label}`}
            <IconExternal width={16} height={16} />
          </a>
        ))}
      </div>
      {legs.length > 1 && (
        <p className="text-xs text-ink-2">
          En el celular, Google Maps acepta hasta 3 paradas intermedias por ruta, así que la partimos en {legs.length} tramos.
          Abrí el siguiente cuando termines el anterior.
        </p>
      )}
      <a
        href={wazeNavigateUrl(next)}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface px-4 font-semibold"
      >
        Siguiente parada en Waze: {next.name}
      </a>
      {/* En la compu, el link universal solo lleva a la portada de uber.com: sirve en el celular. */}
      {universal.ok && isMobileBrowser() && (
        <a href={universal.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent-ink underline underline-offset-4">
          Abrir app de Uber (solo destino final)
        </a>
      )}
    </div>
  );
}
