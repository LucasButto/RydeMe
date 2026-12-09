# RydeMe — Plan de trabajo

Web app mobile-first para calcular el orden óptimo de paradas de un viaje en auto y abrirlo en Google Maps, Waze o Uber.

## Arquitectura

```
┌──────────────── Cliente (SPA React + Vite) ────────────────┐
│ UI (mapa MapLibre + bottom sheet)                          │
│   │                                                        │
│   ├─ GeocodingProvider ── Photon (búsqueda + reverse)      │
│   │                     └ Nominatim (respaldo reverse,     │
│   │                       1 pedido/s)                      │
│   ├─ RoutingProvider ──── /api/matrix, /api/directions     │
│   ├─ optimizeRoute (Web Worker, fuerza bruta)              │
│   ├─ ride-providers (Uber) + links (Google Maps, Waze)     │
│   └─ UserDataRepository ─ localStorage | Firestore         │
└────────────────────────────────────────────────────────────┘
┌──────── Vercel Functions (/api, runtime Node) ─────────────┐
│ api/matrix.ts, api/directions.ts → api/_lib/handlers.ts    │
│   ├─ validación (2–10 puntos, coordenadas válidas)         │
│   ├─ caché en memoria por combinación de coordenadas       │
│   ├─ OrsRouting (si hay ORS_API_KEY)                       │
│   └─ MockRouting (haversine × 1,3 a 30 km/h) si no hay key │
└────────────────────────────────────────────────────────────┘
En local, un plugin de Vite (`vite.config.ts`) monta los mismos
handlers en /api/* para `npm run dev` y `npm run preview`.
```

- La key de ORS solo existe en el servidor (`ORS_API_KEY`, sin prefijo `VITE_`). `scripts/check-bundle-secrets.mjs` corre al final de `npm run build` y falla si aparece en `dist/`.
- Firebase: Auth (Google) + Firestore con SDK modular. Sin configuración `VITE_FIREBASE_*`, en desarrollo se usan los emuladores (proyecto `demo-rydeme`); en producción sin configuración el login se oculta y todo queda en `localStorage`.
- Las rutas compartidas (`/r?d=…`) se codifican como JSON → deflate-raw (CompressionStream) → base64url. No requieren login.

## Estructura de carpetas

```
api/                    Vercel Functions (matrix, directions) y _lib/ con la lógica pura
public/brand/           logo-light/dark, isologo (archivos de marca)
public/icons/           íconos PWA generados con `npm run icons`
scripts/                generar íconos, chequeo de secretos, runner de tests de reglas
src/lib/                lógica pura con tests (optimizador, links, share, búsqueda, voz, geo)
src/providers/          geocodificación y ruteo detrás de interfaces
src/hooks/              useGeolocation, useSpeechInput, useTheme, useOnline…
src/state/              estado de la ruta (reducer + contexto)
src/data/               repositorios de lugares, rutas y recientes (local / Firestore)
src/firebase/           inicialización de Firebase
src/components/         componentes de UI chicos
src/map/                integración con MapLibre (tema, capas, marcadores)
tests/rules/            tests de reglas de Firestore (emulador)
e2e/                    tests de Playwright (Pixel 7, iPhone 14)
```

## Tareas

1. [x] Proyecto base: Vite + React + TS estricto + Tailwind v4 + Router + ESLint + Vitest.
2. [x] Lógica pura en `src/lib/`: `optimizeRoute`, links de Google Maps/Waze/Uber, codificación de ruta compartida, ranking del buscador, normalización de dictado.
3. [x] `/api`: validación, caché, ORS, mock, traducción de errores; plugin de Vite.
4. [x] Mapa MapLibre + OpenFreeMap (positron) con variante clara/oscura de marca.
5. [x] Panel (bottom sheet), carga de puntos, buscador con voz, geolocalización, optimización en Web Worker, opciones y orden manual.
6. [x] Links externos y compartir.
7. [x] Firebase: auth, repositorios, migración de datos locales, reglas + tests con emulador.
8. [x] PWA con `vite-plugin-pwa`, íconos desde `isologo.svg`.
9. [x] Pulido de diseño (frontend-design, design-critique, accessibility-review, ux-copy) y E2E.
10. [x] README y PENDIENTES.
