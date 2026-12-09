import { describe, expect, it } from 'vitest';
import { pickConfident, rankSuggestions, type RemoteResult } from './rankSuggestions';
import type { RecentPlace, SavedPlace } from '../userData';

const saved = (label: string, address: string, type: SavedPlace['type'] = 'custom', lat = -32.95): SavedPlace => ({
  id: label,
  label,
  type,
  icon: '⭐',
  color: '#FF5C93',
  lat,
  lng: -60.65,
  address,
  createdAt: 0,
  updatedAt: 0,
});

const places = [
  saved('Gimnasio', 'Oroño 1500, Rosario', 'custom', -32.96),
  saved('Casa', 'La Prida 846, Rosario', 'home', -32.97),
  saved('Trabajo', 'Córdoba 1200, Rosario', 'work', -32.98),
];

const remote: RemoteResult[] = [
  { id: 'r1', lat: -32.9, lng: -60.6, name: 'Casa Pueblo', address: 'Mendoza 100, Rosario', city: 'Rosario' },
  { id: 'r2', lat: -34.6, lng: -58.4, name: 'Casa Rosada', address: 'Balcarce 50, CABA', city: 'Buenos Aires' },
];

describe('rankSuggestions', () => {
  it('pone primero los lugares guardados y los marca como destacados', () => {
    const res = rankSuggestions({ query: 'casa', saved: places, recents: [], remote });
    expect(res[0]).toMatchObject({ kind: 'saved', name: 'Casa', highlighted: true, icon: '⭐' });
    expect(res.slice(1).every((s) => s.kind === 'remote' && !s.highlighted)).toBe(true);
  });

  it('acepta prefijos y no distingue mayúsculas ni tildes', () => {
    expect(rankSuggestions({ query: 'CAS', saved: places, recents: [], remote: [] })[0]!.name).toBe('Casa');
    expect(rankSuggestions({ query: 'cordoba', saved: places, recents: [], remote: [] })[0]!.name).toBe('Trabajo');
    expect(rankSuggestions({ query: 'GIMNÁSIO', saved: places, recents: [], remote: [] })[0]!.name).toBe('Gimnasio');
  });

  it('busca también por dirección', () => {
    const res = rankSuggestions({ query: 'la prida', saved: places, recents: [], remote: [] });
    expect(res.map((s) => s.name)).toEqual(['Casa']);
  });

  it('ordena guardados → recientes → remotos y saca duplicados', () => {
    const recents: RecentPlace[] = [
      { id: 'x', lat: -32.99, lng: -60.7, address: 'Casa de Ana, Pellegrini 900', usedAt: 2 },
      // duplicado del guardado "Casa" (mismas coordenadas)
      { id: 'y', lat: -32.97, lng: -60.65, address: 'Casa vieja', usedAt: 3 },
    ];
    const res = rankSuggestions({ query: 'casa', saved: places, recents, remote });
    expect(res.map((s) => s.kind)).toEqual(['saved', 'recent', 'remote', 'remote']);
  });

  it('sin texto muestra todos los guardados (Casa y Trabajo primero)', () => {
    const res = rankSuggestions({ query: '', saved: places, recents: [], remote: [] });
    expect(res.map((s) => s.name)).toEqual(['Casa', 'Trabajo', 'Gimnasio']);
  });
});

describe('pickConfident', () => {
  const near = { lat: -32.9468, lng: -60.6393 };
  it('elige el lugar guardado con etiqueta exacta', () => {
    const res = rankSuggestions({ query: 'Casa', saved: places, recents: [], remote });
    expect(pickConfident('casa', res, near)?.name).toBe('Casa');
  });
  it('elige un único resultado remoto en la ciudad', () => {
    const res = rankSuggestions({ query: 'mendoza 100', saved: [], recents: [], remote });
    expect(pickConfident('mendoza 100', res, near)?.id).toBe('remote:r1');
  });
  it('no elige si hay varios resultados cerca', () => {
    const two = [...remote, { ...remote[0]!, id: 'r3', lat: -32.91 }];
    const res = rankSuggestions({ query: 'x', saved: [], recents: [], remote: two });
    expect(pickConfident('x', res, near)).toBeNull();
  });
});
