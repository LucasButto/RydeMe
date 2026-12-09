import type { Map as MlMap } from 'maplibre-gl';
import type { Theme } from '../hooks/useTheme';
import { MAP_PALETTES } from './brandTheme';

/**
 * Edificios: ocultos a escala ciudad (el mapa queda limpio) y completos al acercarse.
 * OSM solo tiene dibujados algunos barrios, así que se suma una capa de Overture Maps
 * (OSM + Google Open Buildings + Microsoft) servida por /api/buildings.
 */
export const BUILDINGS_MIN_ZOOM = 15;
export const BUILDINGS_SOURCE = 'rm-buildings';
export const BUILDINGS_LAYER = 'rm-buildings';
const ATTRIBUTION =
  '<a href="https://docs.overturemaps.org/attribution/" target="_blank" rel="noopener">© Overture Maps Foundation</a> (Google Open Buildings, Microsoft ML Buildings)';

const FADE_IN = ['interpolate', ['linear'], ['zoom'], BUILDINGS_MIN_ZOOM, 0, BUILDINGS_MIN_ZOOM + 0.6, 1] as const;

export function buildingsTilesUrl(origin: string): string {
  return `${origin}/api/buildings?z={z}&x={x}&y={y}`;
}

/** Capas de edificios del estilo base (positron usa `building`). */
function baseBuildingLayers(map: MlMap): string[] {
  return (map.getStyle()?.layers ?? [])
    .filter((l) => !l.id.startsWith('rm-') && 'source-layer' in l && l['source-layer'] === 'building')
    .map((l) => l.id);
}

/** Capa siguiente a los edificios del estilo base: la nueva va en el mismo lugar, debajo de calles y nombres. */
function layerAfter(map: MlMap, ids: string[]): string | undefined {
  const layers = map.getStyle()?.layers ?? [];
  const last = layers.reduce((acc, l, i) => (ids.includes(l.id) ? i : acc), -1);
  return last >= 0 ? layers[last + 1]?.id : undefined;
}

export function addBuildingsLayer(map: MlMap, theme: Theme, origin = window.location.origin): void {
  const base = baseBuildingLayers(map);
  // Los de OSM quedan debajo, con el mismo rango de zoom: aparecen al instante y sirven de respaldo.
  for (const id of base) {
    map.setLayerZoomRange(id, BUILDINGS_MIN_ZOOM, 24);
    map.setPaintProperty(id, 'fill-opacity', FADE_IN as never);
  }
  if (map.getSource(BUILDINGS_SOURCE)) return;
  map.addSource(BUILDINGS_SOURCE, {
    type: 'vector',
    tiles: [buildingsTilesUrl(origin)],
    minzoom: 14,
    maxzoom: 14,
    attribution: ATTRIBUTION,
  });
  map.addLayer(
    {
      id: BUILDINGS_LAYER,
      type: 'fill',
      source: BUILDINGS_SOURCE,
      'source-layer': 'building',
      minzoom: BUILDINGS_MIN_ZOOM,
      paint: { 'fill-opacity': FADE_IN as never, 'fill-antialias': true },
    },
    layerAfter(map, base),
  );
  applyBuildingsTheme(map, theme);
}

/** Relleno y borde de los edificios según el tema (también los del estilo base). */
export function applyBuildingsTheme(map: MlMap, theme: Theme): void {
  const p = MAP_PALETTES[theme];
  for (const id of [...baseBuildingLayers(map), BUILDINGS_LAYER]) {
    if (!map.getLayer(id)) continue;
    map.setPaintProperty(id, 'fill-color', p.building);
    map.setPaintProperty(id, 'fill-outline-color', p.buildingOutline);
  }
}
