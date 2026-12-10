import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as RPointerEvent,
  type KeyboardEvent,
} from "react";
import { DEFAULT_CENTER } from "../config";
import { useUserData } from "../data/UserDataContext";
import { newId } from "../lib/id";
import { pointTitle } from "../lib/pointLabel";
import { UBER_MAX_DROPS } from "../lib/ride-providers/uber";
import { MAX_STOPS, type LatLng, type RoutePoint } from "../lib/types";
import { useGeo } from "../state/GeoContext";
import { useRoute } from "../state/RouteContext";
import type { Slot } from "../state/routeReducer";
import { revealInPanel } from "../state/SheetContext";
import { useUi } from "../state/UiContext";
import { AddressSearch } from "./AddressSearch";
import { IconGrip, IconLocate, IconPlus } from "./icons";
import { EndBadge, NumberBadge, PointRow, StartBadge } from "./PointRow";
import { useToast } from "./Toast";

/** Fuera del componente: el compilador de React marca Date.now como impuro. */
const timestamp = () => Date.now();

const slotKey = (s: Slot) =>
  s.kind === "stop" ? `stop:${s.id ?? "new"}` : s.kind;

type EndChoice = "lastStop" | "fixed" | "return";

/** Tipo de viaje: cómo termina. "Ruta óptima" es el valor por defecto. */
const END_OPTIONS: { value: EndChoice; label: string; hint: string }[] = [
  {
    value: "lastStop",
    label: "Viaje óptimo",
    hint: "RydeMe elige con qué parada conviene terminar.",
  },
  {
    value: "fixed",
    label: "Destino fijo",
    hint: "Pasa por todas las paradas y termina en el destino que elijas.",
  },
  {
    value: "return",
    label: "Volver al inicio",
    hint: "Pasa por todas las paradas y vuelve al punto de partida.",
  },
];

export function PointsPanel({
  onPickOnMap,
}: {
  onPickOnMap(slot: Slot): void;
}) {
  const { draft, dispatch, moveStop, selectedOption, pointsOf, streetsOf } =
    useRoute();
  const { addRecent } = useUserData();
  const geo = useGeo();
  const toast = useToast();
  const ui = useUi();
  const [editing, setEditing] = useState<string | null>(null);
  const [locating, setLocating] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");

  const near: LatLng = geo.fix ?? draft.start ?? DEFAULT_CENTER;

  // Calle que eligió el último cálculo para cada punto (para mostrarla en las esquinas).
  const chosen = new Map<string, string>();
  if (selectedOption) {
    const streets = streetsOf(selectedOption);
    pointsOf(selectedOption).forEach(
      (p, i) =>
        streets[i] && !chosen.has(p.id) && chosen.set(p.id, streets[i]!),
    );
  }
  const viaProps = (p: RoutePoint) => ({
    onVia: (via: string | undefined) =>
      dispatch({ type: "updatePoint", id: p.id, patch: { via } }),
    chosenStreet: chosen.get(p.id),
  });

  const setPoint = (slot: Slot, point: RoutePoint) => {
    dispatch({ type: "setPoint", slot, point });
    setEditing(null);
    if (slot.kind === "stop" && slot.id) scheduleReveal("stop");
    if (
      point.source === "search" ||
      point.source === "recent" ||
      point.source === "pin"
    ) {
      void addRecent({
        id: newId(),
        lat: point.lat,
        lng: point.lng,
        address: point.address,
        usedAt: timestamp(),
      });
    }
  };

  const locateInto = async (slot: Slot) => {
    const key = slotKey(slot);
    setLocating(key);
    const p = await geo.locatePoint();
    setLocating(null);
    if (p) setPoint(slot, p);
  };

  const savePlace = (p: RoutePoint) =>
    ui.open({
      kind: "placeForm",
      draft: {
        lat: p.lat,
        lng: p.lng,
        address: p.address,
        label: p.source === "geo" ? "" : p.name,
      },
    });

  const search = (
    slot: Slot,
    label: string,
    placeholder: string,
    autoFocus = false,
    initialQuery?: string,
    dashed = false,
  ) => (
    <div>
      <AddressSearch
        label={label}
        placeholder={placeholder}
        near={near}
        autoFocus={autoFocus}
        initialQuery={initialQuery}
        dashed={dashed}
        locating={locating === slotKey(slot)}
        onSelect={(p) => setPoint(slot, p)}
        onUseMyLocation={() => void locateInto(slot)}
        onPickOnMap={() => onPickOnMap(slot)}
        onCancel={editing ? () => setEditing(null) : undefined}
      />
    </div>
  );

  // ── Reordenar paradas (arrastrar con el dedo o con el teclado) ──
  const listRef = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<{
    from: number;
    over: number;
    dy: number;
    startY: number;
  } | null>(null);

  const onHandleDown = (e: RPointerEvent<HTMLButtonElement>, index: number) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ from: index, over: index, dy: 0, startY: e.clientY });
  };
  const onHandleMove = (e: RPointerEvent<HTMLButtonElement>) => {
    if (!drag || !listRef.current) return;
    const items = Array.from(listRef.current.children) as HTMLElement[];
    let over = drag.from;
    items.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      if (e.clientY > r.top + r.height / 2 && i > drag.from) over = i;
      if (
        e.clientY < r.top + r.height / 2 &&
        i < drag.from &&
        over === drag.from
      )
        over = i;
    });
    if (e.clientY < (items[0]?.getBoundingClientRect().top ?? 0)) over = 0;
    setDrag({ ...drag, over, dy: e.clientY - drag.startY });
  };
  const onHandleUp = () => {
    if (drag && drag.over !== drag.from) {
      moveStop(drag.from, drag.over);
      setAnnounce(`Parada movida a la posición ${drag.over + 1}.`);
    }
    setDrag(null);
  };
  const onHandleKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const to =
      e.key === "ArrowUp"
        ? index - 1
        : e.key === "ArrowDown"
          ? index + 1
          : null;
    if (to === null || to < 0 || to >= draft.stops.length) return;
    e.preventDefault();
    moveStop(index, to);
    setAnnounce(
      `Parada movida a la posición ${to + 1} de ${draft.stops.length}.`,
    );
    requestAnimationFrame(() => {
      const btns =
        listRef.current?.querySelectorAll<HTMLButtonElement>(
          "[data-drag-handle]",
        );
      btns?.[to]?.focus();
    });
  };

  const end: EndChoice = draft.returnToStart ? "return" : draft.destinationMode;
  const setEnd = (value: EndChoice) => {
    if (value === "return")
      return dispatch({ type: "setReturnToStart", value: true });
    if (draft.returnToStart)
      dispatch({ type: "setReturnToStart", value: false });
    dispatch({ type: "setDestinationMode", mode: value });
  };
  const canAdd = draft.stops.length < MAX_STOPS;

  // Uber acepta el inicio y hasta 5 lugares más, contando el destino final.
  const uberDrops =
    draft.stops.length +
    (end === "fixed" && draft.destination ? 1 : 0) +
    (end === "return" ? 1 : 0);
  const overUber = uberDrops > UBER_MAX_DROPS;
  const prevDrops = useRef(uberDrops);
  useEffect(() => {
    if (uberDrops > UBER_MAX_DROPS && prevDrops.current <= UBER_MAX_DROPS) {
      toast(
        `Este viaje no se va a poder pedir en Uber: acepta hasta ${UBER_MAX_DROPS} paradas contando el destino final, y este tiene ${uberDrops}.`,
        "error",
      );
    }
    prevDrops.current = uberDrops;
  }, [uberDrops, toast]);

  // ── Después de cargar un punto, dejar a la vista el paso siguiente ──
  // Inicio → "Agregá una parada". Parada → "Agregá una parada" y el destino final (si hay).
  // Destino → el destino (abajo queda fija la barra de "Calcular").
  const startRef = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLDivElement>(null);
  const destRef = useRef<HTMLDivElement>(null);
  // Solo los ids: un punto nuevo trae id nuevo; arrastrar un pin en el mapa no cambia nada acá.
  // (Cambiar una parada que ya estaba conserva su id: eso lo avisa setPoint.)
  const startSig = draft.start?.id ?? "";
  const stopsSig = draft.stops.map((s) => s.id).join("|");
  const destSig = draft.destination?.id ?? "";
  const prevSig = useRef({
    startSig,
    stopsSig,
    destSig,
    stopsN: draft.stops.length,
  });
  const revealNext = (kind: "start" | "stop" | "destination") => {
    if (kind === "destination") revealInPanel(destRef.current, destRef.current);
    else if (kind === "stop")
      revealInPanel(addRef.current, destRef.current ?? addRef.current);
    else revealInPanel(startRef.current, addRef.current);
  };
  const revealTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  // Se espera a que se cierre el teclado y el panel vuelva a su altura.
  const scheduleReveal = (kind: "start" | "stop" | "destination") => {
    clearTimeout(revealTimer.current);
    revealTimer.current = setTimeout(() => revealNext(kind), 320);
  };
  useEffect(() => () => clearTimeout(revealTimer.current), []);
  useEffect(() => {
    const p = prevSig.current;
    prevSig.current = {
      startSig,
      stopsSig,
      destSig,
      stopsN: draft.stops.length,
    };
    if (destSig && destSig !== p.destSig) scheduleReveal("destination");
    else if (draft.stops.length > p.stopsN) scheduleReveal("stop");
    else if (startSig && startSig !== p.startSig) scheduleReveal("start");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startSig, stopsSig, destSig]);

  const sectionLabel =
    "text-xs font-bold uppercase tracking-wider text-accent-ink";

  return (
    <section
      aria-labelledby="points-title"
      className="space-y-3 lg:space-y-4 lg:px-5 lg:py-5"
    >
      <h2 id="points-title" className="sr-only">
        Puntos del viaje
      </h2>

      {/* Tipo de viaje */}
      <div>
        <div
          role="radiogroup"
          aria-label="Tipo de viaje"
          className="grid grid-cols-3 gap-1 rounded-2xl bg-surface-2 p-1"
        >
          {END_OPTIONS.map((o) => {
            const on = end === o.value;
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setEnd(o.value)}
                className={`min-h-11 rounded-xl px-1.5 text-sm font-semibold leading-tight transition-colors duration-150 ${
                  on
                    ? "bg-night text-white shadow-sm dark:bg-pink dark:text-night"
                    : "text-ink-2 hover:text-ink"
                }`}
              >
                {o.label}
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 px-1 text-sm text-ink-2">
          {END_OPTIONS.find((o) => o.value === end)!.hint}
        </p>
      </div>

      {/* Inicio */}
      <div
        ref={startRef}
        data-search-anchor
        className="scroll-mt-2 rounded-2xl border border-pink/40 bg-pink/[0.07] p-1.5"
      >
        <div className="mb-1 flex min-h-8 items-center justify-between pr-1 pl-2">
          <span className={sectionLabel}>Inicio</span>
          {!draft.start && (
            <button
              type="button"
              onClick={() => void locateInto({ kind: "start" })}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-accent-ink hover:bg-surface-2"
            >
              <IconLocate width={17} height={17} /> Mi ubicación
            </button>
          )}
        </div>
        {draft.start && editing !== "start" ? (
          <PointRow
            point={draft.start}
            badge={<StartBadge />}
            roleLabel="Inicio"
            onEdit={() => setEditing("start")}
            onRemove={() =>
              dispatch({ type: "removePoint", id: draft.start!.id })
            }
            onSave={() => savePlace(draft.start!)}
            {...viaProps(draft.start)}
          />
        ) : (
          search(
            { kind: "start" },
            "Inicio",
            "¿Desde dónde salen?",
            editing === "start",
            editing ? draft.start?.name : undefined,
          )
        )}
        {geo.error && geo.error.code === "denied" && !draft.start && (
          <p className="mt-1 px-1 text-sm text-danger" role="alert">
            {geo.error.message}
          </p>
        )}
      </div>

      {/* Paradas */}
      <div>
        <div className="mb-1 flex items-center justify-between px-1">
          <span className="text-xs font-semibold uppercase tracking-wider text-ink-2">
            Paradas{" "}
            <span className="font-normal normal-case tracking-normal">
              ({draft.stops.length} de {MAX_STOPS})
            </span>
          </span>
          {draft.stops.length > 1 && (
            <span className="text-xs text-ink-2">
              Arrastrá ⠿ para cambiar el orden
            </span>
          )}
        </div>
        <ol ref={listRef} className="space-y-1.5" aria-label="Paradas">
          {draft.stops.map((s, i) => {
            const dragging = drag?.from === i;
            const shift =
              drag && !dragging
                ? drag.from < i && drag.over >= i
                  ? -1
                  : drag.from > i && drag.over <= i
                    ? 1
                    : 0
                : 0;
            return (
              <li
                key={s.id}
                className={`relative transition-transform duration-150 ${dragging ? "z-10 scale-[1.02] shadow-xl" : ""}`}
                style={{
                  transform: dragging
                    ? `translateY(${drag!.dy}px)`
                    : shift
                      ? `translateY(${shift * 100}%)`
                      : undefined,
                  transitionProperty: dragging ? "none" : undefined,
                }}
              >
                {editing === s.id ? (
                  search(
                    { kind: "stop", id: s.id },
                    `Parada ${i + 1}`,
                    "Dirección de la parada",
                    true,
                    s.name,
                  )
                ) : (
                  <PointRow
                    point={s}
                    badge={<NumberBadge n={i + 1} />}
                    roleLabel={`Parada ${i + 1}`}
                    onEdit={() => setEditing(s.id)}
                    onRemove={() => dispatch({ type: "removePoint", id: s.id })}
                    onSave={() => savePlace(s)}
                    {...viaProps(s)}
                    handle={
                      draft.stops.length > 1 ? (
                        <button
                          type="button"
                          data-drag-handle
                          aria-label={`Mover parada ${i + 1} (${s.name}). Usá las flechas arriba y abajo`}
                          onPointerDown={(e) => onHandleDown(e, i)}
                          onPointerMove={onHandleMove}
                          onPointerUp={onHandleUp}
                          onPointerCancel={() => setDrag(null)}
                          onKeyDown={(e) => onHandleKey(e, i)}
                          className="grid h-11 w-8 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-ink-2 active:cursor-grabbing"
                        >
                          <IconGrip />
                        </button>
                      ) : undefined
                    }
                  />
                )}
              </li>
            );
          })}
        </ol>
        <p className="sr-only" aria-live="polite">
          {announce}
        </p>
        <div ref={addRef}>
          {editing === "new-stop" ? (
            <div className="mt-1.5">
              {search(
                { kind: "stop" },
                `Parada ${draft.stops.length + 1}`,
                "Dirección de la parada",
                true,
                undefined,
                true,
              )}
            </div>
          ) : (
            <button
              type="button"
              disabled={!canAdd}
              onClick={() => setEditing("new-stop")}
              className="mt-1.5 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ink-2/50 font-semibold text-ink-2 transition-colors duration-150 hover:border-pink hover:text-ink disabled:cursor-not-allowed disabled:opacity-60"
            >
              <IconPlus width={18} height={18} />
              {canAdd
                ? "Agregá una parada"
                : `Llegaste al máximo de ${MAX_STOPS} paradas`}
            </button>
          )}
        </div>
        {overUber && (
          <p
            role="status"
            className="mt-2 rounded-2xl border border-warn/50 bg-warn/10 px-3 py-2 text-sm text-ink"
          >
            <strong className="font-semibold">
              Este viaje no se va a poder pedir en Uber.
            </strong>{" "}
            Uber acepta hasta {UBER_MAX_DROPS} paradas contando el destino
            final, y este tiene {uberDrops}. Igual podés calcular el orden y
            abrirlo en Google Maps.
          </p>
        )}
      </div>

      {/* Destino final */}
      {end !== "lastStop" && (
        <div
          ref={destRef}
          data-search-anchor
          className="rounded-2xl border border-dusk/45 bg-dusk/[0.08] p-1.5 dark:border-pink/30"
        >
          <div className="mb-1 flex min-h-8 items-center pl-2">
            <span className={sectionLabel}>Destino final</span>
          </div>
          {end === "return" ? (
            <div className="flex min-h-14 items-center gap-2 rounded-2xl bg-surface px-2 py-1.5 lg:rounded-xl">
              <span className="grid size-9 shrink-0 place-items-center">
                <EndBadge />
              </span>
              <span className="min-w-0 px-1">
                <span className="block font-semibold">Vuelve al inicio</span>
                <span className="block truncate text-sm text-ink-2">
                  {draft.start
                    ? pointTitle(draft.start)
                    : "El punto de partida"}
                </span>
              </span>
            </div>
          ) : draft.destination && editing !== "destination" ? (
            <PointRow
              point={draft.destination}
              badge={<EndBadge />}
              roleLabel="Destino"
              onEdit={() => setEditing("destination")}
              onRemove={() =>
                dispatch({ type: "removePoint", id: draft.destination!.id })
              }
              onSave={() => savePlace(draft.destination!)}
              {...viaProps(draft.destination)}
            />
          ) : (
            search(
              { kind: "destination" },
              "Destino",
              "¿Dónde termina el viaje?",
              editing === "destination",
              editing ? draft.destination?.name : undefined,
            )
          )}
        </div>
      )}
    </section>
  );
}
