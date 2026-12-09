import type { Feature, FeatureCollection } from 'geojson';
import { LngLatBounds, Map as MaplibreMap, Marker, setWorkerUrl, type GeoJSONSource, type Map as MlMap } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_CENTER } from '../config';
import { circlePolygon } from '../lib/geo';
import { pointTitle } from '../lib/pointLabel';
import type { LatLng, RoutePoint } from '../lib/types';
import type { Theme } from '../hooks/useTheme';
import { useGeo } from '../state/GeoContext';
import { useRoute, type Selection } from '../state/RouteContext';
import { IconLocate } from '../components/icons';
import { addOnewayLayer, ensureArrowImages, ROUTE_ARROW_IMAGE } from './arrows';
import { applyBrandTheme, MAP_STYLE_URL } from './brandTheme';
import { addBuildingsLayer, applyBuildingsTheme } from './buildings';

interface Props {
  theme: Theme;
  padding: { top: number; bottom: number; left: number; right: number };
  onMapClick(p: LatLng): void;
  onMarkerMoved(id: string, p: LatLng): void;
}

// El worker de MapLibre se resuelve por import.meta.url; con Vite hay que indicarlo explícito.
setWorkerUrl(maplibreWorkerUrl);

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

function markerEl(kind: 'start' | 'stop' | 'end', label: string, text = ''): HTMLElement {
  const el = document.createElement('div');
  el.className = `rm-marker rm-marker--${kind}`;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', label);
  if (kind === 'start') {
    const img = document.createElement('img');
    img.src = '/brand/isologo.svg';
    img.alt = '';
    el.appendChild(img);
  } else if (kind === 'end') {
    el.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 21V4h11l-1.5 3.5L16 11H7v10z"/></svg>';
  } else {
    el.textContent = text;
  }
  return el;
}

/** Píxeles que el dedo puede correrse al tocar un marcador sin que cuente como arrastre. */
const DRAG_TOLERANCE_PX = 8;
/** Un arrastre más corto que esto se descarta y el marcador vuelve a su lugar. */
const MIN_DRAG_PX = 16;

export function MapView({ theme, padding, onMapClick, onMarkerMoved }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const markers = useRef(new globalThis.Map<string, { marker: Marker; sig: string }>());
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const route = useRoute();
  const geo = useGeo();
  const cbs = useRef({ onMapClick, onMarkerMoved, select: route.select, pinActive: !!route.pinTarget });
  useEffect(() => {
    cbs.current = { onMapClick, onMarkerMoved, select: route.select, pinActive: !!route.pinTarget };
  });

  // ── Crear el mapa una sola vez ──
  useEffect(() => {
    if (!container.current) return;
    let map: MlMap;
    try {
      map = new MaplibreMap({
        container: container.current,
        style: MAP_STYLE_URL,
        center: [DEFAULT_CENTER.lng, DEFAULT_CENTER.lat],
        zoom: 12.5,
        attributionControl: { compact: true },
        dragRotate: false,
        // Solo en desarrollo: permite capturas del canvas para revisar el diseño.
        canvasContextAttributes: { preserveDrawingBuffer: import.meta.env.DEV },
        pitchWithRotate: false,
      });
    } catch {
      queueMicrotask(() => setFailed(true));
      return;
    }
    map.touchZoomRotate.disableRotation();
    mapRef.current = map;
    if (import.meta.env.DEV) (window as unknown as { __rmMap?: MlMap }).__rmMap = map;
    map.on('load', () => {
      const initialTheme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
      ensureArrowImages(map, initialTheme);
      addBuildingsLayer(map, initialTheme);
      addOnewayLayer(map);
      map.addSource('rm-routes', { type: 'geojson', data: EMPTY });
      map.addSource('rm-me', { type: 'geojson', data: EMPTY });
      map.addLayer({
        id: 'rm-me-accuracy',
        type: 'fill',
        source: 'rm-me',
        filter: ['==', ['get', 'kind'], 'accuracy'],
        paint: { 'fill-color': '#3B82F6', 'fill-opacity': 0.14 },
      });
      map.addLayer({
        id: 'rm-route-alt',
        type: 'line',
        source: 'rm-routes',
        filter: ['==', ['get', 'selected'], false],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#9C95B8', 'line-width': 5, 'line-opacity': 0.75 },
      });
      map.addLayer({
        id: 'rm-route-casing',
        type: 'line',
        source: 'rm-routes',
        filter: ['==', ['get', 'selected'], true],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#1E1B4B', 'line-width': 10, 'line-opacity': 0.9 },
      });
      map.addLayer({
        id: 'rm-route-main',
        type: 'line',
        source: 'rm-routes',
        filter: ['==', ['get', 'selected'], true],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#FF5C93', 'line-width': 5.5 },
      });
      // Flechas sobre la ruta elegida: muestran hacia dónde se va.
      map.addLayer({
        id: 'rm-route-arrows',
        type: 'symbol',
        source: 'rm-routes',
        filter: ['==', ['get', 'selected'], true],
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 70,
          'icon-image': ROUTE_ARROW_IMAGE,
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-size': 0.8,
        },
      });
      map.addLayer({
        id: 'rm-me-dot',
        type: 'circle',
        source: 'rm-me',
        filter: ['==', ['get', 'kind'], 'dot'],
        paint: { 'circle-radius': 7.5, 'circle-color': '#3B82F6', 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 3 },
      });
      setLoaded(true);
    });
    map.on('click', (e) => {
      if (cbs.current.pinActive) {
        cbs.current.onMapClick({ lat: e.lngLat.lat, lng: e.lngLat.lng });
        return;
      }
      const hit = map.queryRenderedFeatures(e.point, { layers: ['rm-route-alt'] })[0];
      const sel = hit?.properties?.selection as string | undefined;
      if (sel !== undefined) cbs.current.select(sel === 'manual' ? 'manual' : Number(sel));
    });
    map.on('mouseenter', 'rm-route-alt', () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', 'rm-route-alt', () => (map.getCanvas().style.cursor = ''));
    map.on('error', () => undefined);
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(container.current);
    const ms = markers.current;
    return () => {
      ro.disconnect();
      ms.forEach((m) => m.marker.remove());
      ms.clear();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // ── Tema ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    applyBrandTheme(map, theme);
    applyBuildingsTheme(map, theme);
    ensureArrowImages(map, theme);
    map.setPaintProperty('rm-route-casing', 'line-color', theme === 'dark' ? '#0F0D24' : '#FFFFFF');
  }, [theme, loaded]);

  // ── Padding del mapa (panel lateral en desktop, bottom sheet en móvil) ──
  const padLeft = padding.left;
  useEffect(() => {
    mapRef.current?.setPadding({ top: 0, bottom: 0, left: padLeft, right: 0 });
  }, [padLeft]);

  // ── Cursor en modo "marcar en el mapa" ──
  useEffect(() => {
    const c = mapRef.current?.getCanvas();
    if (c) c.style.cursor = route.pinTarget ? 'crosshair' : '';
  }, [route.pinTarget]);

  // ── Marcadores ──
  const { draft, selectedOption, pointsOf, linkPointsOf } = route;
  const markerList = useMemo(() => {
    // Con resultados, cada marcador va donde para el auto (la calle elegida): es el mismo punto
    // que reciben Uber, Google Maps y Waze. Sin resultados, donde lo puso el usuario.
    const exact = new Map<string, LatLng>();
    if (selectedOption) {
      for (const p of linkPointsOf(selectedOption)) if (!exact.has(p.id)) exact.set(p.id, { lat: p.lat, lng: p.lng });
    }
    const list: { p: RoutePoint; at: LatLng; kind: 'start' | 'stop' | 'end'; text: string; label: string }[] = [];
    const push = (p: RoutePoint, kind: 'start' | 'stop' | 'end', text: string, label: string) =>
      list.push({ p, at: exact.get(p.id) ?? p, kind, text, label });
    if (draft.start) push(draft.start, 'start', '', `Inicio: ${pointTitle(draft.start)}`);
    let order = draft.stops;
    if (selectedOption) {
      const visit = pointsOf(selectedOption).filter((p) => draft.stops.some((s) => s.id === p.id));
      if (visit.length === draft.stops.length) order = visit;
    }
    order.forEach((s, i) => push(s, 'stop', String(i + 1), `Parada ${i + 1}: ${s.name}`));
    if (draft.destination && draft.destinationMode === 'fixed' && !draft.returnToStart) {
      push(draft.destination, 'end', '', `Destino: ${draft.destination.name}`);
    }
    return list;
  }, [draft, selectedOption, pointsOf, linkPointsOf]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const seen = new Set<string>();
    for (const m of markerList) {
      seen.add(m.p.id);
      const sig = `${m.kind}|${m.text}|${m.label}`;
      const existing = markers.current.get(m.p.id);
      if (existing && existing.sig === sig) {
        existing.marker.setLngLat([m.at.lng, m.at.lat]);
        continue;
      }
      existing?.marker.remove();
      // clickTolerance: un toque con el dedo que se corre unos píxeles no es un arrastre.
      const marker = new Marker({ element: markerEl(m.kind, m.label, m.text), draggable: true, clickTolerance: DRAG_TOLERANCE_PX })
        .setLngLat([m.at.lng, m.at.lat])
        .addTo(map);
      const id = m.p.id;
      let from: { x: number; y: number } | null = null;
      marker.on('dragstart', () => {
        from = map.project(marker.getLngLat());
      });
      marker.on('dragend', () => {
        const ll = marker.getLngLat();
        const to = map.project(ll);
        const start = from;
        from = null;
        // Un movimiento mínimo no cambia la parada (si no, obliga a recalcular la ruta).
        if (start && Math.hypot(to.x - start.x, to.y - start.y) < MIN_DRAG_PX) {
          marker.setLngLat(map.unproject([start.x, start.y]));
          return;
        }
        cbs.current.onMarkerMoved(id, { lat: ll.lat, lng: ll.lng });
      });
      markers.current.set(id, { marker, sig });
    }
    for (const [id, m] of markers.current) {
      if (!seen.has(id)) {
        m.marker.remove();
        markers.current.delete(id);
      }
    }
  }, [markerList]);

  // ── Encuadre cuando cambian los puntos (los del usuario: calcular no mueve la cámara) ──
  const fitKey = markerList.map((m) => `${m.p.id}@${m.p.lat.toFixed(4)},${m.p.lng.toFixed(4)}`).sort().join('|');
  const padRef = useRef(padding);
  useEffect(() => {
    padRef.current = padding;
  });
  useEffect(() => {
    const map = mapRef.current;
    if (!map || markerList.length === 0) return;
    const pad = padRef.current;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const safe = {
      top: pad.top + 30,
      bottom: Math.min(pad.bottom + 30, map.getContainer().clientHeight * 0.55),
      left: pad.left + 30,
      right: pad.right + 30,
    };
    if (markerList.length === 1) {
      const p = markerList[0]!.p;
      map.easeTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 14), padding: safe, duration: reduce ? 0 : 400 });
      return;
    }
    const b = new LngLatBounds();
    markerList.forEach((m) => b.extend([m.p.lng, m.p.lat]));
    map.fitBounds(b, { padding: safe, maxZoom: 15, duration: reduce ? 0 : 450 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  // ── Rutas (elegida en rosa, alternativas en gris) ──
  const { options, manual, selected, geometries, geometryKey } = route;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    const list: { sel: Selection; key: string }[] = options.map((o, i) => ({ sel: i, key: geometryKey(o) }));
    if (manual) list.push({ sel: 'manual', key: geometryKey(manual) });
    const features: Feature[] = [];
    for (const { sel, key } of list) {
      const g = geometries[key];
      if (!g) continue;
      features.push({
        type: 'Feature',
        properties: { selection: String(sel), selected: sel === selected },
        geometry: { type: 'LineString', coordinates: g.coordinates },
      });
    }
    // La seleccionada va última para quedar arriba.
    features.sort((a, b) => Number(a.properties!.selected) - Number(b.properties!.selected));
    (map.getSource('rm-routes') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features });
  }, [loaded, options, manual, selected, geometries, geometryKey]);

  // ── Punto azul + círculo de precisión ──
  const fix = geo.fix;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    const src = map.getSource('rm-me') as GeoJSONSource | undefined;
    if (!fix) {
      src?.setData(EMPTY);
      return;
    }
    src?.setData({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { kind: 'accuracy' }, geometry: { type: 'Polygon', coordinates: [circlePolygon(fix, fix.accuracy)] } },
        { type: 'Feature', properties: { kind: 'dot' }, geometry: { type: 'Point', coordinates: [fix.lng, fix.lat] } },
      ],
    });
  }, [fix, loaded]);

  const { locate } = geo;
  const centerOnMe = useCallback(async () => {
    try {
      const f = fix ?? (await locate());
      mapRef.current?.easeTo({ center: [f.lng, f.lat], zoom: 15, padding: padRef.current });
    } catch {
      /* el error se muestra en el panel */
    }
  }, [fix, locate]);

  return (
    <div className="absolute inset-0">
      {/* Estilo en línea: el CSS de MapLibre (sin capa) pisaría las utilidades de Tailwind. */}
      <div ref={container} style={{ position: 'absolute', inset: 0 }} role="region" aria-label="Mapa de la ruta" />
      {failed && (
        <div className="absolute inset-0 grid place-items-center bg-surface-2 p-6 text-center text-ink-2">
          No pudimos cargar el mapa en este navegador. Igual podés cargar los puntos y calcular la ruta.
        </div>
      )}
      <button
        type="button"
        onClick={() => void centerOnMe()}
        className="absolute right-3 z-10 grid size-12 place-items-center rounded-full bg-surface text-[#2563EB] shadow-lg ring-1 ring-line transition-[bottom] duration-200"
        style={{ bottom: padding.bottom + 12 }}
        aria-label="Centrar en mí"
        title="Centrar en mí"
      >
        <IconLocate />
      </button>
    </div>
  );
}
