import { describe, expect, it, vi } from 'vitest';
import type { RemoteResult } from '../../lib/search/rankSuggestions';
import { createGeocoding } from './index';
import type { GeocodingProvider } from './types';

const near = { lat: -33.7456, lng: -61.9688 }; // Venado Tuerto
const ros: RemoteResult = { id: 'ros', lat: -32.9482, lng: -60.6341, name: 'Laprida 873', address: 'Laprida 873, Rosario' };
const vt: RemoteResult = { id: 'vt', lat: -33.7461, lng: -61.9672, name: 'Laprida 873', address: 'Laprida 873, Venado Tuerto' };

function photonMock(impl: GeocodingProvider['search']): GeocodingProvider {
  return { search: vi.fn(impl), reverse: vi.fn(async () => null) };
}

describe('createGeocoding', () => {
  it('ordena los resultados de Photon por cercanía', async () => {
    const g = createGeocoding(photonMock(async () => [ros, vt]), { search: vi.fn() });
    const res = await g.search('laprida 873', { near });
    expect(res.map((r) => r.id)).toEqual(['vt', 'ros']);
  });

  it('si Photon falla (caído o timeout), busca en el respaldo', async () => {
    const fallback = { search: vi.fn(async () => [vt]) };
    const g = createGeocoding(
      photonMock(async () => {
        throw new DOMException('Timeout', 'TimeoutError');
      }),
      fallback,
    );
    expect((await g.search('laprida 873', { near })).map((r) => r.id)).toEqual(['vt']);
    expect(fallback.search).toHaveBeenCalledTimes(1);
  });

  it('después de una falla va directo al respaldo durante un minuto', async () => {
    let t = 0;
    const photon = photonMock(async () => {
      throw new Error('down');
    });
    const fallback = { search: vi.fn(async () => [vt]) };
    const g = createGeocoding(photon, fallback, () => t);
    await g.search('a b c', { near });
    await g.search('a b c d', { near });
    expect(photon.search).toHaveBeenCalledTimes(1);
    t = 61_000;
    await g.search('a b c d e', { near });
    expect(photon.search).toHaveBeenCalledTimes(2);
  });

  it('una cancelación del usuario no pasa al respaldo', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const fallback = { search: vi.fn(async () => [vt]) };
    const g = createGeocoding(
      photonMock(async () => {
        throw new DOMException('Aborted', 'AbortError');
      }),
      fallback,
    );
    await expect(g.search('laprida', { near, signal: ctrl.signal })).rejects.toThrow();
    expect(fallback.search).not.toHaveBeenCalled();
  });
});
