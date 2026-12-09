import { describe, expect, it } from 'vitest';
import { buildGoogleMapsLegs, googleMapsDirUrl } from './googleMaps';
import { wazeNavigateUrl } from './waze';

const P = (i: number) => ({ lat: -32.9 - i / 100, lng: -60.6 - i / 100 });

describe('Google Maps', () => {
  it('usa %7C como separador de waypoints y travelmode=driving', () => {
    const url = googleMapsDirUrl(P(0), P(3), [P(1), P(2)]);
    expect(url).toBe(
      'https://www.google.com/maps/dir/?api=1&origin=-32.9,-60.6&destination=-32.93,-60.63&waypoints=-32.91,-60.61%7C-32.92,-60.62&travelmode=driving',
    );
    expect(url).not.toContain('|');
  });

  it('sin paradas intermedias no agrega waypoints', () => {
    expect(googleMapsDirUrl(P(0), P(1))).not.toContain('waypoints');
  });

  it('en móvil con hasta 3 paradas intermedias es un solo link', () => {
    const legs = buildGoogleMapsLegs([P(0), P(1), P(2), P(3), P(4)], { mobile: true });
    expect(legs).toHaveLength(1);
    expect(legs[0]!.label).toBe('Ruta completa');
  });

  it('en móvil con más de 3 paradas parte la ruta en tramos encadenados', () => {
    // inicio + 6 paradas + destino = 8 puntos
    const seq = Array.from({ length: 8 }, (_, i) => P(i));
    const legs = buildGoogleMapsLegs(seq, { mobile: true });
    expect(legs).toHaveLength(2);
    expect(legs[0]!.label).toBe('Tramo 1 de 2');
    const u0 = new URL(legs[0]!.url);
    const u1 = new URL(legs[1]!.url);
    expect(u0.searchParams.get('origin')).toBe('-32.9,-60.6');
    expect(u0.searchParams.get('waypoints')!.split('|')).toHaveLength(3);
    expect(u0.searchParams.get('destination')).toBe('-32.94,-60.64');
    // el tramo 2 arranca donde terminó el 1
    expect(u1.searchParams.get('origin')).toBe('-32.94,-60.64');
    expect(u1.searchParams.get('destination')).toBe('-32.97,-60.67');
    expect(u1.searchParams.get('waypoints')!.split('|')).toHaveLength(2);
  });

  it('en desktop entra todo en un link (hasta 9 intermedias)', () => {
    const seq = Array.from({ length: 10 }, (_, i) => P(i));
    expect(buildGoogleMapsLegs(seq, { mobile: false })).toHaveLength(1);
  });
});

describe('Waze', () => {
  it('navega a un único destino', () => {
    expect(wazeNavigateUrl(P(1))).toBe('https://waze.com/ul?ll=-32.91,-60.61&navigate=yes');
  });
});
