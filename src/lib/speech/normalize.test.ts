import { describe, expect, it } from 'vitest';
import { normalizeSpeech, wordsToNumber } from './normalize';

describe('normalizeSpeech', () => {
  it('convierte números dichos en palabras a dígitos', () => {
    expect(normalizeSpeech('La Prida ochocientos cuarenta y seis')).toBe('La Prida 846');
    expect(normalizeSpeech('Córdoba mil doscientos')).toBe('Córdoba 1200');
    expect(normalizeSpeech('Pellegrini dos mil quinientos treinta')).toBe('Pellegrini 2530');
    expect(normalizeSpeech('Oroño cien')).toBe('Oroño 100');
    expect(normalizeSpeech('San Martín veintiuno')).toBe('San Martín 21');
  });

  it('saca el punto final y los espacios sobrantes', () => {
    expect(normalizeSpeech('  La Prida 846 Rosario. ')).toBe('La Prida 846 Rosario');
    expect(normalizeSpeech('casa.')).toBe('casa');
    expect(normalizeSpeech('Casa')).toBe('Casa');
  });

  it('no toca la "y" que no une números ni los artículos "un/una"', () => {
    expect(normalizeSpeech('Sarmiento y Córdoba')).toBe('Sarmiento y Córdoba');
    expect(normalizeSpeech('un bar en Pichincha')).toBe('un bar en Pichincha');
    expect(normalizeSpeech('cuarenta y Mitre')).toBe('40 y Mitre');
  });

  it('mantiene la puntuación intermedia', () => {
    expect(normalizeSpeech('Mendoza trescientos, Rosario.')).toBe('Mendoza 300, Rosario');
  });

  it('wordsToNumber', () => {
    expect(wordsToNumber(['novecientos', 'noventa', 'y', 'nueve'])).toBe(999);
    expect(wordsToNumber(['mil'])).toBe(1000);
    expect(wordsToNumber(['diecisÉis'])).toBe(16);
    expect(wordsToNumber(['hola'])).toBeNull();
  });
});
