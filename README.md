# RydeMe

Web app mobile-first para calcular **en qué orden pasar por varias paradas** y recorrer lo menos posible.
Cargás un inicio, de 1 a 8 paradas y cómo termina el viaje (“ruta óptima”, que es la opción por defecto y elige con qué parada terminar; “destino fijo”; o “volver al inicio”);
RydeMe pide una matriz de distancias y tiempos reales, prueba todas las combinaciones (hasta 40.320) en un
Web Worker y te muestra las 3 mejores opciones en el mapa. Después la abrís en **Google Maps** o **Waze** para
navegar, o en **Uber** con las paradas ya cargadas para ver el precio real.

- Mapa: MapLibre GL JS + OpenFreeMap (estilo positron con variante de marca clara y oscura).
- Direcciones: Photon (búsqueda y geocodificación inversa) con respaldo de Nominatim (1 pedido/s) si Photon no
  responde en 4 s. Los resultados se ordenan por cercanía a tu ubicación: primero los de tu ciudad (25 km),
  después el resto del más cercano al más lejano.
- Esquinas: se pueden buscar como "Corrientes y San Juan" (también "e", "&", "/" o "esquina"). Ningún
  geocodificador gratuito entiende intersecciones, así que se calculan con los mismos tiles vectoriales de
  OpenFreeMap que dibuja el mapa (capa `transportation_name`, zoom 14): primero en tu zona (~2 km) y, si no
  aparece, alrededor (~6 km). Una esquina para sobre la **primera calle que escribiste** ("San Juan y Francia" →
  San Juan; "Francia y San Juan" → Francia). Con "Parar sobre" podés cambiarla o dejar "La que convenga".
- Dónde parar: con la key de ORS, antes de la matriz se piden al servicio `snap` las calles a menos de 45 m de
  cada punto (en una esquina, las dos) y la matriz se arma entre esas calles. El optimizador elige a la vez el
  orden de las paradas y la calle de cada una (programación dinámica dentro de la fuerza bruta). Evita vueltas a
  la manzana por enganchar una parada a la calle de mano contraria.
  - Cada parada queda sobre su calle y a 20 m o más de las otras (`CLEAR_M`): a mitad de cuadra queda donde la
    puso el usuario; pegada a un cruce se corre lo justo, así ninguna app duda sobre qué calle está.
  - Además, cada parada queda a 55 m o más de los cruces sobre su calle (o a mitad de cuadra si la cuadra es
    más corta; `api/_lib/corners.ts`, con el trazado de las calles de los tiles de OpenFreeMap). Uber no usa la
    coordenada exacta: pone la parada en la puerta del comercio más cercano de su propio mapa, y cerca de una
    esquina ese comercio suele tener la puerta sobre la otra calle. Si no se pueden cargar las calles, las
    paradas quedan como estaban.
  - En una esquina con "Parar sobre" (por ejemplo, "San Juan y Francia", sobre San Juan), si la calle es mano
    única la parada queda **antes** del cruce, del lado desde el que llega el auto: nunca pasando Francia. El
    sentido sale del atributo `oneway` de la capa `transportation` de los mismos tiles, y las dos manos de un
    bulevar cuentan como un solo cruce. En una calle doble mano se ofrecen los dos lados (cada uno a 55 m,
    antes del cruce) y el optimizador para del lado por el que llega la ruta: si la ruta pasa derecho por la
    esquina, parar antes o después cuesta lo mismo (margen de 30 m o 10 s), y se elige el de llegada. En el
    inicio manda el recorrido total. Si la matriz quedara con más de 30 lugares, el segundo lado se descarta.
  - Eso lo hace la **web** de Uber (la que se abre en la compu, o en un celular sin la app). Probado el
    9/12/2026: cambia cada coordenada por un lugar de su mapa con cualquier variante del link (con `source`
    `MANUAL` o `EXTERNAL`, o directo a `/go/product-selection`). Sin coordenadas descarta la parada, y con un
    `id` inventado deja el destino vacío. Con la sesión iniciada puede elegir otro lugar, así que ninguna
    distancia a la esquina lo asegura. Según la documentación de Uber, la **app** del celular usa la latitud
    y la longitud del link (el nombre es solo para mostrar). Por eso, en la compu, RydeMe avisa debajo de las
    opciones que conviene abrir "Ver en Uber" desde el celular.
  - Una dirección buscada ("San Juan 1405") para siempre sobre su calle. Una esquina, sobre la primera calle
    escrita; se cambia con "Parar sobre".
  - Uber, Google Maps y Waze reciben **esas mismas coordenadas** (no el punto crudo), y con resultados los
    marcadores del mapa se muestran ahí: lo que ves en RydeMe es lo que recibe Uber. La ruta entre paradas la
    calcula cada app a su manera.
- Mapa: flechas de sentido único en las calles desde zoom 15 (atributo `oneway` de OpenStreetMap) y flechas de
  dirección sobre la ruta elegida.
- Edificios: ocultos a escala ciudad y visibles desde zoom 15. OpenStreetMap solo tiene dibujados algunos barrios
  (en Rosario, sobre todo el centro), así que `/api/buildings` sirve los de **Overture Maps** (OSM + Google Open
  Buildings + Microsoft ML Buildings), que cubren toda la ciudad. La función lee el archivo PMTiles público de
  la última release de Overture (la busca en su catálogo STAC), deja solo los polígonos (~130 KB por tile en vez
  de ~700 KB) y los cachea en la CDN 30 días. Si falla, quedan los edificios de OSM.
- Rutas reales: OpenRouteService, **solo desde las Vercel Functions** de `/api` (la key nunca llega al cliente).
- Datos del usuario: sin cuenta en `localStorage`; con login de Google, en Firestore.
- PWA instalable (manifest, íconos y service worker que precachea solo el shell de la app).

Ver `PLAN.md` para la arquitectura y la estructura de carpetas.

---

## Correrlo en local (sin keys reales)

Requisitos: Node 20+ (probado con Node 24). Para los tests de reglas, Java 21+ (ver más abajo).

```powershell
npm install
npm run dev
```

Abrí http://localhost:5173. Sin `ORS_API_KEY`, las funciones de `/api` usan el **MockRoutingProvider**
(distancia en línea recta × 1,3 a 30 km/h), así que la app funciona de punta a punta. **Ojo:** el simulado no
conoce las calles: no respeta manos ni contramanos y dibuja líneas rectas. La app lo avisa en los resultados
(“Ruta simulada”). Con la key de ORS, la matriz y el recorrido salen de las calles reales con su sentido de
circulación (perfil `driving-car`), y el optimizador usa la matriz asimétrica (A→B ≠ B→A).
El plugin de Vite de `vite.config.ts` monta los mismos handlers de `/api/*` en `npm run dev` y
`npm run preview`: no hace falta `vercel dev` ni login a Vercel.

Para usar rutas reales, copiá `.env.example` a `.env.local` y completá `ORS_API_KEY`.

### Firebase en local (emuladores)

Si `VITE_FIREBASE_API_KEY` está vacía, en desarrollo la app se conecta a los emuladores (proyecto `demo-rydeme`):

```powershell
npm run emulators
```

Con los emuladores corriendo, “Iniciar sesión con Google” abre la cuenta de prueba del emulador de Auth.
Sin emuladores, la app funciona igual y guarda todo en `localStorage`.

### Scripts

| Script | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo con `/api` incluido |
| `npm run build` | Typecheck + build + **chequeo de que `ORS_API_KEY` no esté en el bundle** |
| `npm run preview` | Sirve `dist/` (también con `/api`) |
| `npm run typecheck` / `npm run lint` | TypeScript estricto / ESLint |
| `npm test` | Tests unitarios (Vitest): optimizador, links, share, buscador, voz, `/api`, hooks |
| `npm run test:rules` | Reglas de Firestore contra el emulador (`firebase emulators:exec`) |
| `npm run test:e2e` | Playwright en Pixel 7 e iPhone 14 con el ruteo simulado |
| `npm run icons` | Genera los íconos de la PWA desde `public/brand/isologo.(svg\|png)` |

**Java para `test:rules`**: el emulador de Firestore necesita Java 21+. El script usa `JAVA_HOME`, el `java`
del PATH o un JDK portable en `.tools/` (ignorado por git). Para armarlo así:

```powershell
New-Item -ItemType Directory -Force .tools; Invoke-WebRequest https://aka.ms/download-jdk/microsoft-jdk-21-windows-x64.zip -OutFile .tools/jdk.zip; Expand-Archive .tools/jdk.zip .tools; Remove-Item .tools/jdk.zip
```

**Navegadores para `test:e2e`**: `npx playwright install chromium webkit`.

---

## Variables de entorno

| Variable | Dónde | Para qué |
| --- | --- | --- |
| `ORS_API_KEY` | Servidor (Vercel) | Key de OpenRouteService. **Sin** prefijo `VITE_`. Vacía → ruteo simulado. |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` | Cliente | Configuración web de Firebase. Sin ellas, en producción se oculta el login. |
| `VITE_USE_FIREBASE_EMULATORS` | Cliente | `true` para forzar los emuladores. |
| `VITE_UBER_CLIENT_ID` | Cliente (opcional) | Se agrega como `client_id` a los links de Uber. |
| `VITE_DEFAULT_CENTER` | Cliente | `lat,lng` del centro por defecto (Rosario: `-32.9468,-60.6393`). |

`.env.local` está en `.gitignore`.

---

## Crear el proyecto de Firebase

1. En https://console.firebase.google.com creá un proyecto (podés desactivar Analytics).
2. **Authentication → Comenzar → Método de acceso → Google → Habilitar.** En *Configuración → Dominios autorizados*
   agregá tu dominio de Vercel (por ejemplo `rydeme.vercel.app`).
3. **Firestore Database → Crear base de datos** (modo producción, la región que prefieras).
4. **Configuración del proyecto → Tus apps → Web (`</>`)**: registrá la app y copiá `apiKey`, `authDomain`,
   `projectId` y `appId` a las variables `VITE_FIREBASE_*`.
5. Deploy de las reglas (`firestore.rules`):
   ```powershell
   npx firebase login
   npx firebase use --add
   npx firebase deploy --only firestore:rules
   ```

Modelo de datos: `users/{uid}` (`displayName`, `photoURL`, `createdAt`) con las subcolecciones `places`, `routes`
y `recents`. Las reglas solo dejan leer y escribir lo propio y validan tipos y tamaños; todo lo demás está denegado.

## Key de OpenRouteService

1. Creá una cuenta en https://account.heigit.org/signup (HeiGIT es quien mantiene OpenRouteService; la página
   vieja openrouteservice.org/dev ahora redirige ahí y la portada tarda mucho en cargar).
2. Ya con la cuenta, en https://account.heigit.org pedí una key del plan gratis (Standard) y copiala.
   La misma key sirve para `api.heigit.org/openrouteservice/v2/...`, que es lo que usa la app
   (la URL vieja `api.openrouteservice.org` dejó de funcionar el 24/11/2026).
3. Ponela en `ORS_API_KEY` (en `.env.local` para local; en Vercel como variable de entorno).
   El plan gratis tiene límites diarios y por minuto: cuando se superan, la app lo avisa y ofrece reintentar.

## Deploy en Vercel

1. Importá el repo en https://vercel.com/new. **Framework preset: Vite** (lo toma de `vercel.json`).
2. Build command `npm run build`, output `dist` (ya configurado en `vercel.json`).
3. Las funciones de `/api` (`api/matrix.ts`, `api/directions.ts`) se detectan solas y corren en el runtime de
   Node. `api/_lib/` no se publica como función (empieza con guion bajo).
4. En *Settings → Environment Variables* cargá `ORS_API_KEY` y las `VITE_FIREBASE_*` (y opcionales).
5. `vercel.json` reescribe todo lo que no sea `/api/*` ni un archivo estático a `/index.html`, así `/r?d=…` y
   las recargas no dan 404.

---

## Checklist en dispositivos reales (Android e iOS)

Esto **no se puede verificar con tests automáticos**. Probalo con una ruta de 2 o 3 paradas y con otra de 6+.

**Uber — link de varias paradas (“Ver en Uber”)**
- [ ] Android (Chrome), con la app de Uber instalada: ¿abre la **app nativa** o **m.uber.com** en el navegador? Anotalo.
- [ ] Android, sin la app: abre m.uber.com con pickup y paradas cargadas.
- [ ] iOS (Safari), con la app instalada: ¿abre la app nativa o la web? Anotalo.
- [ ] iOS, sin la app: abre m.uber.com con pickup y paradas cargadas.
- [ ] Las paradas aparecen en el mismo orden que en RydeMe y la última es el destino.
- [ ] Con la app de Uber, cada parada queda donde la marca RydeMe. Probá "Corrientes y San Juan" con "Parar
  sobre: San Juan": en la web de Uber esa parada termina en "Mauro Méndez Fotografia, Corrientes 1108".
- [ ] Desktop: debajo de las opciones aparece el aviso “En la compu, Uber mueve las paradas”.
- [ ] Con más de 5 paradas contando el destino final, salta el aviso al cargarlas y el botón de Uber queda deshabilitado.
- [ ] En tu ciudad, Uber acepta esa cantidad de paradas (el límite varía por ciudad).

**Uber — link universal (“Abrir app de Uber (solo destino final)”)**
- [ ] Android: abre la app nativa con origen y destino final.
- [ ] iOS: abre la app nativa con origen y destino final.
- [ ] Desktop: no aparece (en la compu, ese link solo lleva a la portada de uber.com).

**Google Maps**
- [ ] Android: con ≤ 3 paradas intermedias se abre un solo link con todas.
- [ ] Android: con > 3 aparecen “Tramo 1 de N”, … y cada tramo empieza donde terminó el anterior.
- [ ] iOS: lo mismo (con y sin la app de Google Maps instalada).
- [ ] Desktop: hasta 9 paradas intermedias en un solo link.

**Waze**
- [ ] “Siguiente parada en Waze” abre Waze navegando a la primera parada.

**Otros**
- [ ] “Mi ubicación”: pedir permiso, negarlo y ver las instrucciones; concederlo y ver el punto azul.
- [ ] Con el permiso ya concedido, al entrar el inicio queda vacío: solo se pone tu ubicación si elegís “Mi ubicación actual”. Mientras cargás paradas, el inicio no cambia solo.
- [ ] Tocar un marcador del mapa (sin arrastrarlo) no mueve la parada ni pide recalcular.
- [ ] Dictado: Chrome Android dicta en es-AR; Firefox no muestra el botón de micrófono.
- [ ] “Compartir ruta” abre la hoja de compartir del sistema; el link carga la ruta en otro teléfono sin login.
- [ ] Instalar la PWA (Android: “Instalar app”; iOS: Compartir → “Agregar a inicio”).

---

## Limitaciones conocidas

- **Sin precios.** La API de precios de Uber necesita aprobación, no acepta paradas intermedias y sus términos
  prohíben comparar precios. El precio real se ve al abrir Uber (“Ver en Uber” en cada opción).
- **Límite de paradas:** 8 paradas intermedias (10 puntos por pedido a ORS). Uber acepta el inicio y hasta 5 paradas
  contando el destino final (varía por ciudad): al pasarse, la app avisa que ese viaje no se va a poder pedir en Uber.
- **Google Maps en el celular** acepta solo 3 paradas intermedias por link: con más, la ruta se parte en tramos.
- Waze solo navega a un destino a la vez.
- DiDi y Cabify no están: no tienen deep links públicos documentados con paradas. La capa
  `src/lib/ride-providers/` está lista para sumarlos.
- El dictado depende de la Web Speech API del navegador (no existe en Firefox) y puede procesar el audio en
  servidores externos (por ejemplo, Google en Chrome).
- Nominatim no permite cambiar el User-Agent desde el navegador; la app se identifica con el Referer y respeta
  1 pedido por segundo. Para uso intensivo conviene un geocodificador propio.
- El ruteo simulado dibuja líneas rectas entre puntos (solo para desarrollo).

## Marca y recursos de terceros

| Recurso | Origen | Licencia |
| --- | --- | --- |
| `public/brand/logo-light.png`, `logo-dark.png`, `logo.png` | Recortados (fondo transparente) del logotipo provisto por el dueño del proyecto (`public/brand/_source-logo.png`) | Propiedad de RydeMe |
| `public/brand/isologo.svg` | Réplica vectorial del isologo provisto (`public/brand/_source-isologo.webp`) | Propiedad de RydeMe |
| `public/icons/*` | Generados con `npm run icons` desde `isologo.svg` | Propiedad de RydeMe |
| Fuentes Fredoka y Figtree | Google Fonts | SIL Open Font License 1.1 |
| Tiles y estilo positron | OpenFreeMap / OpenMapTiles, datos © OpenStreetMap | ODbL (atribución visible en el mapa) |
| Geocodificación | Photon (Komoot) y Nominatim, datos © OpenStreetMap | ODbL |
| Edificios (`/api/buildings`) | Overture Maps Foundation (tiles PMTiles de cada release), con datos de OpenStreetMap, Google Open Buildings y Microsoft Global ML Building Footprints | ODbL (Google Open Buildings: CC BY 4.0). Atribución visible en el mapa |
| `pmtiles` (lectura de PMTiles en el servidor) | Protomaps, npm | BSD-3-Clause |

Para cambiar la marca, pisá los archivos de `public/brand/` con los mismos nombres y corré `npm run icons`.
