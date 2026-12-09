import { describe, expect, it } from 'vitest';
import { UBER_MAX_EXTRA_STOPS, uberMultiStopLink, uberUniversalLink } from './uber';
import type { RidePlace } from './types';

const place = (i: number, name = `Parada ${i}`): RidePlace => ({
  lat: -32.94 - i / 1000,
  lng: -60.64 - i / 1000,
  name,
  address: `Calle ${i} 100, Rosario`,
});

function decodeParam(url: string, key: string) {
  const raw = url.split(/[?&]/).find((p) => p.startsWith(`${key}=`));
  return raw ? JSON.parse(decodeURIComponent(raw.slice(key.length + 1))) : undefined;
}

describe('uberMultiStopLink', () => {
  it('codifica pickup y cada drop como JSON con encodeURIComponent', () => {
    const res = uberMultiStopLink({ pickup: place(0, 'Casa & "Co"'), drops: [place(1), place(2)] });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.url.startsWith('https://m.uber.com/looking?pickup=%7B%22latitude%22')).toBe(true);
    expect(res.url).not.toContain('"');
    expect(res.url).not.toContain(' ');
    expect(decodeParam(res.url, 'pickup')).toEqual({
      latitude: -32.94,
      longitude: -60.64,
      addressLine1: 'Casa & "Co"',
      addressLine2: 'Calle 0 100, Rosario',
    });
  });

  it('respeta el orden de drop[i] y el último es el destino final', () => {
    const drops = [place(3, 'Ana'), place(1, 'Beto'), place(2, 'Destino')];
    const res = uberMultiStopLink({ pickup: place(0), drops });
    if (!res.ok) throw new Error(res.reason);
    expect(res.url.indexOf('drop[0]=')).toBeLessThan(res.url.indexOf('drop[1]='));
    expect(res.url.indexOf('drop[1]=')).toBeLessThan(res.url.indexOf('drop[2]='));
    expect(decodeParam(res.url, 'drop[0]').addressLine1).toBe('Ana');
    expect(decodeParam(res.url, 'drop[2]').addressLine1).toBe('Destino');
    expect(res.url).not.toContain('drop[3]');
  });

  it(`acepta hasta ${UBER_MAX_EXTRA_STOPS} paradas extra + destino (5 en total) y rechaza más`, () => {
    const ok = uberMultiStopLink({ pickup: place(0), drops: Array.from({ length: 5 }, (_, i) => place(i + 1)) });
    expect(ok.ok).toBe(true);
    const tooMany = uberMultiStopLink({ pickup: place(0), drops: Array.from({ length: 6 }, (_, i) => place(i + 1)) });
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) expect(tooMany.reason).toMatch(/hasta 5 paradas/);
  });

  it('agrega client_id solo si se configura', () => {
    const req = { pickup: place(0), drops: [place(1)] };
    const a = uberMultiStopLink(req);
    const b = uberMultiStopLink(req, { clientId: 'abc123' });
    expect(a.ok && a.url).not.toContain('client_id');
    expect(b.ok && b.url).toContain('&client_id=abc123');
  });
});

describe('uberUniversalLink', () => {
  it('arma el link universal con pickup y solo el destino final', () => {
    const res = uberUniversalLink({ pickup: place(0, 'Mi casa'), drops: [place(1), place(2, 'Destino final')] });
    if (!res.ok) throw new Error(res.reason);
    expect(res.url).toBe(
      'https://m.uber.com/ul/?action=setPickup' +
        '&pickup[latitude]=-32.94&pickup[longitude]=-60.64' +
        '&pickup[nickname]=Mi%20casa&pickup[formatted_address]=Calle%200%20100%2C%20Rosario' +
        '&dropoff[latitude]=-32.942&dropoff[longitude]=-60.642' +
        '&dropoff[nickname]=Destino%20final&dropoff[formatted_address]=Calle%202%20100%2C%20Rosario',
    );
  });

  it('agrega client_id si existe', () => {
    const res = uberUniversalLink({ pickup: place(0), drops: [place(1)] }, { clientId: 'xyz' });
    expect(res.ok && res.url.endsWith('&client_id=xyz')).toBe(true);
  });
});
