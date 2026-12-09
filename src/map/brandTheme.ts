import type { Map as MlMap } from 'maplibre-gl';
import type { Theme } from '../hooks/useTheme';

export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

interface Palette {
  background: string;
  water: string;
  green: string;
  building: string;
  buildingOutline: string;
  roadMajor: string;
  roadMinor: string;
  casing: string;
  boundary: string;
  text: string;
  halo: string;
}

/** Variante propia de positron: violeta suave de día, noche violeta de noche. */
export const MAP_PALETTES: Record<Theme, Palette> = {
  light: {
    background: '#F6F2FB',
    water: '#CBD2F5',
    green: '#E6EFE3',
    building: '#ECE5F4',
    buildingOutline: '#DED3EC',
    roadMajor: '#FFD3E2',
    roadMinor: '#FFFFFF',
    casing: '#DCD1EA',
    boundary: '#BDB0D4',
    text: '#4A4266',
    halo: '#FFFFFF',
  },
  dark: {
    background: '#120F2A',
    water: '#25306F',
    green: '#17213A',
    building: '#241F50',
    buildingOutline: '#302A66',
    roadMajor: '#8A3F9E',
    roadMinor: '#3B3572',
    casing: '#0F0D24',
    boundary: '#3E3670',
    text: '#BDB4DD',
    halo: '#0F0D24',
  },
};

const MAJOR = /motorway|trunk|primary|secondary/;
const ROAD = /highway|road|street|motorway|trunk|primary|secondary|tertiary|minor|service|path|track|bridge|tunnel/;

function set(map: MlMap, id: string, prop: string, value: unknown) {
  try {
    map.setPaintProperty(id, prop as never, value as never);
  } catch {
    /* capa sin esa propiedad */
  }
}

/** Recolorea las capas de positron con la paleta de marca (sin recargar el estilo). */
export function applyBrandTheme(map: MlMap, theme: Theme): void {
  const p = MAP_PALETTES[theme];
  const layers = map.getStyle()?.layers ?? [];
  for (const layer of layers) {
    const id = layer.id;
    if (id.startsWith('rm-')) continue;
    if (layer.type === 'background') set(map, id, 'background-color', p.background);
    else if (layer.type === 'fill') {
      if (/water/.test(id)) set(map, id, 'fill-color', p.water);
      else if (/park|wood|grass|landcover|green|forest/.test(id)) set(map, id, 'fill-color', p.green);
      else if (/building/.test(id)) {
        set(map, id, 'fill-color', p.building);
        set(map, id, 'fill-outline-color', p.buildingOutline);
      }
      else if (/landuse|residential/.test(id)) set(map, id, 'fill-color', p.background);
    } else if (layer.type === 'line') {
      if (/water/.test(id)) set(map, id, 'line-color', p.water);
      else if (/boundary|admin/.test(id)) set(map, id, 'line-color', p.boundary);
      else if (/casing/.test(id)) set(map, id, 'line-color', p.casing);
      else if (ROAD.test(id)) set(map, id, 'line-color', MAJOR.test(id) ? p.roadMajor : p.roadMinor);
    } else if (layer.type === 'symbol') {
      set(map, id, 'text-color', /water/.test(id) ? (theme === 'dark' ? '#8E98E0' : '#5560A8') : p.text);
      set(map, id, 'text-halo-color', p.halo);
    }
  }
}
