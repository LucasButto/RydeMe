import type { Page } from '@playwright/test';

/** Ubicación simulada del teléfono (Rosario). */
export const HERE = { latitude: -32.9468, longitude: -60.6393 };

/** Paradas sobre una línea hacia el norte: así el orden óptimo es predecible. */
export const PLACES = {
  A: { lat: -32.9368, lng: -60.6393, name: 'Bv. Oroño 1500', street: 'Bv. Oroño', num: '1500' },
  B: { lat: -32.9268, lng: -60.6393, name: 'La Prida 846', street: 'La Prida', num: '846' },
  C: { lat: -32.9168, lng: -60.6393, name: 'Mendoza 300', street: 'Mendoza', num: '300' },
  D: { lat: -32.9068, lng: -60.6393, name: 'Córdoba 2000', street: 'Córdoba', num: '2000' },
};

type P = (typeof PLACES)[keyof typeof PLACES];
const feature = (p: P, id: number) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
  properties: { osm_id: id, osm_type: 'N', street: p.street, housenumber: p.num, city: 'Rosario', state: 'Santa Fe', country: 'Argentina' },
});

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Photon, Nominatim, tiles y fuentes simulados para que el test no dependa de la red. */
export async function mockNetwork(page: Page) {
  await page.route('https://photon.komoot.io/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/reverse')) {
      return route.fulfill({
        json: {
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [HERE.longitude, HERE.latitude] },
              properties: { street: 'Córdoba', housenumber: '1200', city: 'Rosario', state: 'Santa Fe' },
            },
          ],
        },
      });
    }
    const q = fold(url.searchParams.get('q') ?? '');
    const features = [];
    if (q.includes('orono')) features.push(feature(PLACES.A, 1));
    if (q.includes('prida')) features.push(feature(PLACES.B, 2));
    if (q.includes('mendoza')) features.push(feature(PLACES.C, 3));
    if (q.includes('cordoba 2000')) features.push(feature(PLACES.D, 4));
    if (q.startsWith('cas')) {
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [-60.7, -32.99] },
        properties: { osm_id: 9, osm_type: 'N', name: 'Casa Pueblo', city: 'Rosario', state: 'Santa Fe' },
      });
    }
    return route.fulfill({ json: { type: 'FeatureCollection', features } });
  });
  await page.route('https://nominatim.openstreetmap.org/**', (r) => r.fulfill({ status: 503, body: '' }));
  await page.route('https://tiles.openfreemap.org/**', (r) => r.abort());
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort());
  await page.route('https://fonts.gstatic.com/**', (r) => r.abort());
}

/** SpeechRecognition falso: al empezar, "dicta" window.__fakeSpeech con un parcial y un final. */
export const FAKE_SPEECH = `
  (() => {
    class FakeRecognition {
      constructor() { this.lang = ''; this.interimResults = false; this.continuous = false; this.maxAlternatives = 1; }
      start() {
        const text = window.__fakeSpeech || '';
        const words = text.split(' ');
        const mk = (t, isFinal) => {
          const r = [{ transcript: t, confidence: 0.95 }];
          r.isFinal = isFinal;
          const results = [r];
          return { resultIndex: 0, results };
        };
        setTimeout(() => this.onresult && this.onresult(mk(words.slice(0, 2).join(' '), false)), 80);
        setTimeout(() => this.onresult && this.onresult(mk(text, true)), 200);
        setTimeout(() => this.onend && this.onend(), 260);
      }
      stop() { this.onend && this.onend(); }
      abort() {}
    }
    window.SpeechRecognition = FakeRecognition;
    window.webkitSpeechRecognition = FakeRecognition;
    // Compartir: forzamos el respaldo (portapapeles + link visible) para que el test sea determinístico.
    try { Object.defineProperty(Navigator.prototype, 'share', { value: undefined, configurable: true }); } catch (e) {}
  })();
`;
