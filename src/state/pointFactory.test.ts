import { describe, expect, it } from 'vitest';
import type { Suggestion } from '../lib/search/rankSuggestions';
import { pointFromFix, pointFromSuggestion } from './pointFactory';

const base: Suggestion = {
  id: 'remote:w1',
  kind: 'remote',
  lat: -32.94928,
  lng: -60.64387,
  name: 'San Juan 1405',
  address: 'San Juan 1405, Rosario, Santa Fe',
  highlighted: false,
};

describe('pointFromSuggestion', () => {
  it('una dirección para sobre su calle', () => {
    const p = pointFromSuggestion({ ...base, street: 'San Juan' });
    expect(p.via).toBe('San Juan');
    expect(p.streets).toBeUndefined();
  });

  it('una esquina para sobre la primera calle escrita (y deja elegir la otra)', () => {
    const p = pointFromSuggestion({ ...base, name: 'Corrientes y San Juan', streets: ['Corrientes', 'San Juan'] });
    expect(p.via).toBe('Corrientes');
    expect(p.streets).toEqual(['Corrientes', 'San Juan']);
    expect(p.icon).toBe('🚦');
    const q = pointFromSuggestion({ ...base, name: 'San Juan y Corrientes', streets: ['San Juan', 'Corrientes'] });
    expect(q.via).toBe('San Juan');
  });

  it('sin calle conocida, RydeMe elige', () => {
    expect(pointFromSuggestion(base).via).toBeUndefined();
  });
});

describe('pointFromFix', () => {
  const fix = { lat: -32.9495, lng: -60.64385, accuracy: 120, timestamp: 0, lowAccuracy: true };

  it('“Mi ubicación” para sobre la calle de su dirección', () => {
    const p = pointFromFix(fix, { name: 'San Juan 1439', address: 'San Juan 1439, Rosario', street: 'San Juan' });
    expect(p.source).toBe('geo');
    expect(p.via).toBe('San Juan');
  });

  it('sin dirección queda en automático', () => {
    expect(pointFromFix(fix, null).via).toBeUndefined();
    expect(pointFromFix(fix, { name: 'Plaza', address: 'Plaza, Rosario' }).via).toBeUndefined();
  });
});
