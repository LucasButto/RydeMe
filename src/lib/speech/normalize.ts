import { fold } from '../text';

const UNITS: Record<string, number> = {
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17,
  dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22,
  veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28,
  veintinueve: 29,
};
const TENS: Record<string, number> = {
  treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
};
const HUNDREDS: Record<string, number> = {
  cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300,
  cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600,
  seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800,
  novecientos: 900, novecientas: 900,
};

const isNumberWord = (w: string) => w in UNITS || w in TENS || w in HUNDREDS || w === 'mil';

/** Convierte una secuencia de palabras numéricas ("ochocientos cuarenta y seis") en número. */
export function wordsToNumber(words: string[]): number | null {
  let total = 0;
  let current = 0;
  let any = false;
  for (const raw of words) {
    const w = fold(raw);
    if (w === 'y') continue;
    if (w in UNITS) current += UNITS[w]!;
    else if (w in TENS) current += TENS[w]!;
    else if (w in HUNDREDS) current += HUNDREDS[w]!;
    else if (w === 'mil') {
      total += (current || 1) * 1000;
      current = 0;
    } else return null;
    any = true;
  }
  return any ? total + current : null;
}

/**
 * Normaliza el texto dictado: números en palabras → dígitos ("ochocientos cuarenta y seis" → "846"),
 * sin puntuación final y con espacios prolijos.
 */
export function normalizeSpeech(text: string): string {
  const tokens = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const start = i;
    const seq: string[] = [];
    while (i < tokens.length) {
      const w = fold(tokens[i]!.replace(/[.,;:!?¿¡]+$/g, ''));
      if (isNumberWord(w)) {
        seq.push(w);
        i++;
        continue;
      }
      // "cuarenta y seis": la "y" solo une decenas con unidades.
      const prev = seq[seq.length - 1];
      const next = tokens[i + 1] ? fold(tokens[i + 1]!.replace(/[.,;:!?]+$/g, '')) : '';
      if (w === 'y' && prev && prev in TENS && (UNITS[next] ?? 99) < 10) {
        seq.push(w);
        i++;
        continue;
      }
      break;
    }
    if (seq.length === 0) {
      out.push(tokens[i]!);
      i++;
      continue;
    }
    // "un", "una" o "uno" sueltos quedan como palabra ("un bar").
    const lone = seq.length === 1 && (seq[0] === 'un' || seq[0] === 'una' || seq[0] === 'uno');
    const n = lone ? null : wordsToNumber(seq);
    const original = tokens.slice(start, i);
    const trailing = original[original.length - 1]!.match(/[.,;:!?]+$/)?.[0] ?? '';
    out.push(n === null ? original.join(' ') : `${n}${trailing}`);
  }
  return out
    .join(' ')
    .replace(/\s+([,;:])/g, '$1')
    .replace(/[\s.。…]+$/u, '')
    .trim();
}
