import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { handleBuildings } from './api/_lib/buildings.ts';
import { handleDirections, handleMatrix, type HandlerDeps } from './api/_lib/handlers.ts';

/**
 * Monta los mismos handlers de /api (Vercel Functions) en el servidor de Vite,
 * para que `npm run dev` y `npm run preview` funcionen de punta a punta sin `vercel dev`.
 */
function localApi(getDeps: () => HandlerDeps): Plugin {
  const routes = { '/api/matrix': handleMatrix, '/api/directions': handleDirections } as const;

  const readBody = (req: IncomingMessage) =>
    new Promise<unknown>((resolve) => {
      let data = '';
      req.on('data', (c: Buffer) => (data += c.toString('utf8')));
      req.on('end', () => {
        try {
          resolve(data ? JSON.parse(data) : null);
        } catch {
          resolve(null);
        }
      });
    });

  const middleware: Connect.NextHandleFunction = (req, res: ServerResponse, next) => {
    const url = req.url ?? '';
    if (url.split('?')[0] === '/api/buildings') {
      void handleBuildings(req.method ?? 'GET', url).then((out) => {
        res.statusCode = out.status;
        for (const [k, v] of Object.entries(out.headers)) res.setHeader(k, v);
        res.end(out.body ? Buffer.from(out.body) : undefined);
      });
      return;
    }
    const path = url.split('?')[0] as keyof typeof routes;
    const handler = routes[path];
    if (!handler) return next();
    void (async () => {
      const body = req.method === 'POST' ? await readBody(req) : null;
      const out = await handler(req.method ?? 'GET', body, getDeps());
      res.statusCode = out.status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      for (const [k, v] of Object.entries(out.headers ?? {})) res.setHeader(k, v);
      res.end(JSON.stringify(out.body));
    })();
  };

  return {
    name: 'rydeme-local-api',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig(({ mode }) => {
  // Variables sin prefijo VITE_ (como ORS_API_KEY) solo se usan acá, en el servidor.
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [
      react(),
      tailwindcss(),
      localApi(() => ({ apiKey: process.env.ORS_API_KEY ?? env.ORS_API_KEY })),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: 'auto',
        includeAssets: ['brand/*.svg', 'brand/logo-*.png', 'icons/*.png'],
        manifest: {
          name: 'RydeMe',
          short_name: 'RydeMe',
          description: 'Calculá el mejor orden para pasar por todas las paradas.',
          lang: 'es-AR',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          theme_color: '#1E1B4B',
          background_color: '#1E1B4B',
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // Solo el shell de la app. Nada de /api ni de Firebase.
          globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
          globIgnores: ['brand/_source-*'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/__\//],
          runtimeCaching: [],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        },
        devOptions: { enabled: false },
      }),
    ],
    worker: { format: 'es' },
    server: { port: 5173 },
    build: { sourcemap: false, chunkSizeWarningLimit: 1500 },
  };
});
