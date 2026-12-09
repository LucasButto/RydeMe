import { describe, expect, it, vi } from 'vitest';
import { addressToSnap, pickNearestAddress, pickStreetAddress, sameStreet, streetAddress } from './streetAddress';

const f = (street?: string, housenumber?: string) => ({ properties: { street, housenumber } });

describe('sameStreet', () => {
  it('compara sin acentos ni prefijos', () => {
    expect(sameStreet('Bulevar Nicasio Oroño', 'Bv. Nicasio Orono')).toBe(true);
    expect(sameStreet('San Juan', 'san juan')).toBe(true);
    expect(sameStreet('Corrientes', 'San Juan')).toBe(false);
    expect(sameStreet('', 'San Juan')).toBe(false);
  });
});

describe('pickStreetAddress', () => {
  const near = [f('Corrientes', '802'), f('San Juan'), f('San Juan', '1426'), f('San Juan', '1428')];

  it('usa la primera altura sobre la calle donde se para', () => {
    expect(pickStreetAddress(near, 'San Juan')).toBe('San Juan 1426');
  });

  it('sin calle conocida, la dirección más cercana', () => {
    expect(pickStreetAddress(near)).toBe('Corrientes 802');
  });

  it('limpia la altura', () => {
    expect(pickStreetAddress([f('General Soler', '1515  n')])).toBe('General Soler 1515');
    expect(pickStreetAddress([f('San Juan', '1426 bis')])).toBe('San Juan 1426 bis');
  });

  it('null si no hay altura sobre esa calle', () => {
    expect(pickStreetAddress(near, 'Mendoza')).toBeNull();
    expect(pickStreetAddress([f('San Juan', 's/n')], 'San Juan')).toBeNull();
  });
});

describe('streetAddress', () => {
  it('pide direcciones cerca del punto y cachea el resultado', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ features: [f('San Juan', '1426')] })));
    const p = { lat: -32.94931, lng: -60.64401 };
    expect(await streetAddress(p, 'San Juan', fetch as unknown as typeof globalThis.fetch)).toBe('San Juan 1426');
    expect(await streetAddress(p, 'San Juan', fetch as unknown as typeof globalThis.fetch)).toBe('San Juan 1426');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toContain('layer=house');
  });

  it('si Photon falla devuelve null', async () => {
    const fetch = vi.fn(async () => {
      throw new Error('offline');
    });
    expect(await streetAddress({ lat: 1, lng: 2 }, undefined, fetch as unknown as typeof globalThis.fetch)).toBeNull();
  });
});

describe('nearestAddress', () => {
  const house = (street: string, n: string, lng: number, lat: number) => ({
    geometry: { coordinates: [lng, lat] as [number, number] },
    properties: { street, housenumber: n, city: 'Rosario', state: 'Santa Fe' },
  });

  it('toma la dirección con altura más cercana y sus coordenadas', () => {
    const a = pickNearestAddress([
      { properties: { street: 'San Juan' } },
      house('San Juan', '1439', -60.64383, -32.94935),
      house('Corrientes', '802', -60.6434, -32.9496),
    ]);
    expect(a).toEqual({
      name: 'San Juan 1439',
      address: 'San Juan 1439, Rosario, Santa Fe',
      street: 'San Juan',
      lat: -32.94935,
      lng: -60.64383,
    });
  });

  it('no mueve el punto si la dirección está lejos', async () => {
    const reply = (lng: number, lat: number) =>
      vi.fn(async () => new Response(JSON.stringify({ features: [house('San Juan', '1439', lng, lat)] })));
    const p = { lat: -32.9495, lng: -60.64385 };
    expect((await addressToSnap(p, reply(-60.64383, -32.94935) as unknown as typeof fetch))?.name).toBe('San Juan 1439');
    expect(await addressToSnap(p, reply(-60.6450, -32.9500) as unknown as typeof fetch)).toBeNull();
  });
});
