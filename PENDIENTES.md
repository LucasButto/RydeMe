# Pendientes

No quedó ningún test fallando ni desactivado. Esto es lo que **no se pudo verificar** desde acá y conviene probar a mano:

1. **Links de Uber y Google Maps en dispositivos reales.** Si el link de varias paradas de Uber
   (`m.uber.com/looking?...`) abre la app nativa o la web depende del sistema y de la versión de la app: no se
   puede comprobar con tests automáticos. Usá el checklist del README (Android e iOS).
2. **Login con Google contra un proyecto real de Firebase.** El flujo se probó solo a nivel de reglas (emulador) y
   de código; el E2E corre sin login (todo en `localStorage`). Falta probar el popup de Google, la migración de
   datos locales a la cuenta y la sincronización entre dispositivos con un proyecto real.
3. **OpenRouteService con una key real.** Los handlers se testearon con respuestas simuladas de ORS (éxito, 401,
   403, 404/2010, 429, 5xx y errores de red). Falta una prueba con la key real y ver los límites del plan gratis.
4. **Nominatim y el User-Agent.** Desde el navegador no se puede fijar un User-Agent propio; la app usa el
   Referer y limita a 1 pedido por segundo. Si el uso crece, mover la geocodificación inversa a una función de
   `/api` (con User-Agent identificable) o a un servicio propio.
5. **Nominatim como respaldo de búsqueda.** Photon estuvo caído durante las pruebas (sin respuesta); por eso la
   búsqueda ahora corta a los 4 s y pasa a Nominatim por 60 s. La política de Nominatim desaconseja usarlo para
   autocompletar: como respaldo ocasional está bien (1 pedido/s, se descartan los cancelados), pero si Photon
   falla seguido conviene un geocodificador propio o un plan pago.
6. **Calles candidatas y cuota de ORS.** Cada cálculo usa 1 pedido a `snap` + 1 matriz (hasta 30 lugares: 10
   puntos × 3 calles) + 1 `directions` por opción. Revisar los límites diarios del plan gratis con uso real.
   Los links para compartir no guardan la calle elegida en una esquina (se recalcula con "La que convenga").
   En una esquina se ofrece un solo lado de cada calle (el más cercano al punto); ofrecer los dos lados
   (antes y después del cruce) podría ahorrar alguna vuelta más, a costa de más lugares en la matriz.
   Falta confirmar en celulares reales que Uber deja cada parada sobre la misma calle que RydeMe. Uber pone la
   parada en la puerta del comercio más cercano de su mapa (no en la coordenada exacta, y su documentación no
   ofrece ningún campo para forzarla): a 36 m de Corrientes, "San Juan 1423" terminaba sobre Corrientes; a
   55 m, "San Juan 1439" quedaba bien. Por eso las paradas se alejan 55 m de los cruces (`CORNER_CLEAR_M`). Si
   en otra esquina vuelve a pasar, subir ese valor (el tope es la mitad de la cuadra).
   Medido el 9/12/2026 en la **web** de Uber, sin sesión, sobre San Juan:
   - Hasta 50 m de Corrientes, de los dos lados, elige "Mauro Méndez Fotografia" (Corrientes 1108) y deja la
     parada sobre Corrientes, 48 m al sur.
   - Del lado oeste, desde 53 m elige "San Juan 1434".
   - Del lado de la plaza, desde 45 m elige "Plaza Sarmiento", cuyo punto está en la esquina.

   En una captura del usuario, con su sesión iniciada, la parada "San Juan 1441" (a unos 55-60 m) figuraba
   igual como Corrientes 1108. Con cuenta, la web puede elegir otro lugar, así que ninguna distancia fija lo
   asegura. El link no puede evitarlo: se probaron `source` `MANUAL`/`EXTERNAL`, `/go/product-selection`
   directo, solo texto (descarta la parada) e `id` inventado (deja el destino vacío).

   En la compu, RydeMe avisa debajo de las opciones. **Falta probar con la app de Uber en el celular**, que
   según la documentación usa la coordenada tal cual:
   - Si la respeta, conviene bajar `CORNER_CLEAR_M` para que cada parada quede exactamente donde la marca el
     usuario.
   - Si también la cambia, mantenerlo o subirlo.
7. **Overpass descartado para esquinas.** Durante las pruebas overpass-api.de devolvió 502/timeouts y otros
   servidores tardaron 15 s: por eso las esquinas se calculan con los tiles del mapa. Limitación: solo se buscan
   en ~6 km alrededor de tu ubicación (o del inicio).
8. **Edificios de Overture.** Los tiles PMTiles de Overture son para su explorador y no se garantizan para
   producción: cada release se borra a los ~60 días. La función busca la release más nueva en el catálogo STAC
   cada 6 h (si falla, usa `FALLBACK_RELEASE` en `api/_lib/buildings.ts`). Si Overture cambia la ruta de los
   tiles, solo se ven los edificios de OSM. Con mucho uso conviene generar un PMTiles propio de las ciudades que
   importan. Falta confirmar en Vercel que la CDN respeta el `Cache-Control` de la función (en local funciona).
9. **Rendimiento en Lighthouse (83 en móvil).** Accesibilidad y Buenas prácticas dan 100. El peso principal es
   MapLibre (se carga diferido); se podría mejorar precargando las fuentes o sirviéndolas desde el mismo dominio.
