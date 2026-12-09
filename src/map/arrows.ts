import type { Map as MlMap } from 'maplibre-gl';
import type { Theme } from '../hooks/useTheme';

export const ONEWAY_IMAGE = 'rm-oneway-arrow';
export const ROUTE_ARROW_IMAGE = 'rm-route-arrow';

/** Desde este zoom se ven las flechas de sentido de las calles (como en Google Maps). */
export const ONEWAY_MIN_ZOOM = 15;

const RATIO = 2;

/**
 * Flecha apuntando a la derecha: con `symbol-placement: line` MapLibre la alinea con el
 * sentido en que está dibujada la calle.
 */
function drawArrow(w: number, h: number, color: string, kind: 'oneway' | 'chevron'): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = w * RATIO;
  canvas.height = h * RATIO;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(RATIO, RATIO);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind === 'oneway') {
    // Línea con punta: → (fina, discreta, sobre la calle).
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(1.5, h / 2);
    ctx.lineTo(w - 2.5, h / 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w - 0.5, h / 2);
    ctx.lineTo(w - 7, 0.8);
    ctx.lineTo(w - 7, h - 0.8);
    ctx.closePath();
    ctx.fill();
  } else {
    // Chevron › para la ruta elegida.
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 2.5, 1.5);
    ctx.lineTo(w / 2 + 2.5, h / 2);
    ctx.lineTo(w / 2 - 2.5, h - 1.5);
    ctx.stroke();
  }
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function putImage(map: MlMap, name: string, data: ImageData) {
  if (map.hasImage(name)) map.updateImage(name, data);
  else map.addImage(name, data, { pixelRatio: RATIO });
}

export function onewayColor(theme: Theme): string {
  return theme === 'dark' ? '#A39BD6' : '#6F6690';
}

/** Crea (o recolorea) las imágenes de flechas para el tema actual. */
export function ensureArrowImages(map: MlMap, theme: Theme): void {
  putImage(map, ONEWAY_IMAGE, drawArrow(22, 10, onewayColor(theme), 'oneway'));
  putImage(map, ROUTE_ARROW_IMAGE, drawArrow(12, 12, '#FFFFFF', 'chevron'));
}

/** Primera capa de etiquetas del estilo base: las flechas van debajo de los nombres de calle. */
export function firstLabelLayerId(map: MlMap): string | undefined {
  return map.getStyle()?.layers?.find((l) => l.type === 'symbol' && !l.id.startsWith('rm-'))?.id;
}

/**
 * Capa con las flechas de sentido único. Usa el atributo `oneway` de OpenMapTiles
 * (1 = en el sentido del dibujo, -1 = al revés) de la capa `transportation`.
 */
export function addOnewayLayer(map: MlMap): void {
  if (map.getLayer('rm-oneway')) return;
  const source = Object.entries(map.getStyle()?.sources ?? {}).find(([, s]) => s.type === 'vector')?.[0];
  if (!source) return;
  map.addLayer(
    {
      id: 'rm-oneway',
      type: 'symbol',
      source,
      'source-layer': 'transportation',
      minzoom: ONEWAY_MIN_ZOOM,
      filter: [
        'all',
        ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
        ['match', ['get', 'oneway'], [1, -1], true, false],
        ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service'], true, false],
      ],
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': ['interpolate', ['linear'], ['zoom'], 15, 110, 18, 160],
        'icon-image': ONEWAY_IMAGE,
        'icon-rotate': ['match', ['get', 'oneway'], -1, 180, 0],
        'icon-rotation-alignment': 'map',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 15, 0.85, 18, 1.2],
        'icon-allow-overlap': false,
        'icon-ignore-placement': true,
        'icon-padding': 0,
      },
      paint: { 'icon-opacity': ['interpolate', ['linear'], ['zoom'], 15, 0, 15.5, 0.9] },
    },
    firstLabelLayerId(map),
  );
}
