const env = import.meta.env;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'demo-api-key',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'demo-rydeme.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'demo-rydeme',
  appId: env.VITE_FIREBASE_APP_ID || '1:000000000000:web:0000000000000000',
};

const hasRealConfig = !!env.VITE_FIREBASE_API_KEY;

const onLocalhost = typeof location !== 'undefined' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

/**
 * Sin configuración real, en desarrollo se usan los emuladores (proyecto demo-rydeme).
 * Los emuladores corren en 127.0.0.1: fuera de localhost (por ejemplo, en Vercel) nunca se usan,
 * aunque VITE_USE_FIREBASE_EMULATORS haya quedado en `true`.
 */
export const useEmulators = (env.VITE_USE_FIREBASE_EMULATORS === 'true' || (!hasRealConfig && env.DEV)) && (env.DEV || onLocalhost);

/** En producción sin configuración, el login se oculta y todo queda en localStorage. */
export const firebaseEnabled = hasRealConfig || useEmulators;
