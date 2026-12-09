import { useState, type FormEvent } from 'react';
import { useUserData } from '../data/UserDataContext';
import { useTheme } from '../hooks/useTheme';
import { newId } from '../lib/id';
import type { RouteDraft, RoutePoint } from '../lib/types';
import type { SavedRoute } from '../lib/userData';
import { useRoute } from '../state/RouteContext';
import { useUi } from '../state/UiContext';
import { Dialog } from './Dialog';
import { PlaceForm } from './PlaceForm';
import { useToast } from './Toast';

export function AppDialogs() {
  const ui = useUi();
  const d = ui.dialog;
  return (
    <>
      <Dialog open={d.kind === 'library'} onClose={ui.close} title="Tus lugares y rutas" wide>
        {d.kind === 'library' && <Library initialTab={d.tab} />}
      </Dialog>
      <Dialog
        open={d.kind === 'placeForm'}
        onClose={ui.close}
        title={d.kind === 'placeForm' && d.place ? 'Editar lugar' : 'Guardar lugar'}
      >
        {d.kind === 'placeForm' && <PlaceForm draft={d.draft} place={d.place} onDone={ui.close} />}
      </Dialog>
      <Dialog open={d.kind === 'saveRoute'} onClose={ui.close} title="Guardar ruta">
        {d.kind === 'saveRoute' && <SaveRouteForm onDone={ui.close} />}
      </Dialog>
      <Dialog open={d.kind === 'account'} onClose={ui.close} title="Tu cuenta">
        {d.kind === 'account' && <Account />}
      </Dialog>
      <MigrationPrompt />
    </>
  );
}

function Library({ initialTab }: { initialTab: 'places' | 'routes' }) {
  const [tab, setTab] = useState(initialTab);
  const data = useUserData();
  const ui = useUi();
  const route = useRoute();
  const toast = useToast();

  const openRoute = (r: SavedRoute) => {
    const pts = r.points.map((p) => (p.source === 'geo' ? { ...p, foreign: true } : p)) as RoutePoint[];
    const fixed = r.destinationMode === 'fixed' && !r.returnToStart;
    const draft: RouteDraft = {
      start: pts[0] ?? null,
      stops: fixed ? pts.slice(1, -1) : pts.slice(1),
      destination: fixed ? (pts[pts.length - 1] ?? null) : null,
      destinationMode: r.destinationMode,
      returnToStart: r.returnToStart,
      criterion: r.criterion,
    };
    route.dispatch({ type: 'load', draft });
    ui.close();
    toast(`Abriste “${r.name}”.`, 'ok');
  };

  return (
    <div>
      <div role="tablist" aria-label="Secciones" className="mb-4 grid grid-cols-2 gap-1 rounded-2xl bg-surface-2 p-1">
        {(
          [
            ['places', `Lugares (${data.places.length})`],
            ['routes', `Rutas (${data.routes.length})`],
          ] as const
        ).map(([t, text]) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`min-h-11 rounded-xl text-sm font-semibold ${tab === t ? 'bg-surface shadow-sm' : 'text-ink-2'}`}
          >
            {text}
          </button>
        ))}
      </div>

      {tab === 'places' ? (
        <div role="tabpanel" className="space-y-2">
          {data.places.length === 0 && (
            <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-ink-2">
              Todavía no guardaste lugares. Guardá tu casa o tu trabajo para cargarlos en un toque.
            </p>
          )}
          <ul className="space-y-1.5">
            {[...data.places]
              .sort((a, b) => ({ home: 0, work: 1, custom: 2 })[a.type] - ({ home: 0, work: 1, custom: 2 })[b.type])
              .map((p) => (
                <li key={p.id} className="flex items-center gap-2 rounded-2xl border border-line px-2 py-1.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full text-lg" style={{ background: `${p.color}33` }} aria-hidden="true">
                    {p.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{p.label}</span>
                    <span className="block truncate text-sm text-ink-2">{p.address}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => ui.open({ kind: 'placeForm', place: p })}
                    className="min-h-11 rounded-full px-3 text-sm font-semibold text-accent-ink"
                    aria-label={`Editar ${p.label}`}
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`¿Eliminar “${p.label}” de tus lugares?`)) void data.deletePlace(p.id);
                    }}
                    className="min-h-11 rounded-full px-3 text-sm font-semibold text-danger"
                    aria-label={`Eliminar ${p.label}`}
                  >
                    Eliminar
                  </button>
                </li>
              ))}
          </ul>
          <button
            type="button"
            onClick={() => ui.open({ kind: 'placeForm' })}
            className="min-h-12 w-full rounded-2xl border-2 border-dashed border-line font-semibold text-ink-2 hover:border-pink hover:text-ink"
          >
            + Agregá un lugar
          </button>
        </div>
      ) : (
        <div role="tabpanel" className="space-y-2">
          {data.routes.length === 0 && (
            <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-ink-2">
              Todavía no guardaste rutas. Cargá los puntos y tocá “Guardar ruta”.
            </p>
          )}
          <ul className="space-y-1.5">
            {data.routes.map((r) => (
              <li key={r.id} className="flex items-center gap-2 rounded-2xl border border-line px-3 py-1.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{r.name}</span>
                  <span className="block text-sm text-ink-2">
                    {r.points.length} puntos{r.returnToStart ? ' · vuelve al inicio' : ''}
                  </span>
                </span>
                <button type="button" onClick={() => openRoute(r)} className="min-h-11 rounded-full bg-pink px-4 text-sm font-semibold text-night">
                  Abrir
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (confirm(`¿Eliminar la ruta “${r.name}”?`)) void data.deleteRoute(r.id);
                  }}
                  className="min-h-11 rounded-full px-3 text-sm font-semibold text-danger"
                  aria-label={`Eliminar ruta ${r.name}`}
                >
                  Eliminar
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {data.storage === 'local' && (
        <p className="mt-4 text-xs text-ink-2">
          Se guardan en este dispositivo.{data.firebaseEnabled ? ' Iniciá sesión para tenerlos en todos lados.' : ''}
        </p>
      )}
    </div>
  );
}

function SaveRouteForm({ onDone }: { onDone(): void }) {
  const { draft } = useRoute();
  const { saveRoute } = useUserData();
  const toast = useToast();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const fixed = draft.destinationMode === 'fixed' && !draft.returnToStart;
  const points = [draft.start, ...draft.stops, fixed ? draft.destination : null].filter((p): p is RoutePoint => !!p);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Poné un nombre para la ruta.');
    if (!draft.start || points.length < 2) return setError('Cargá al menos el inicio y una parada.');
    const now = Date.now();
    try {
      await saveRoute({
        id: newId(),
        name: name.trim().slice(0, 60),
        points,
        destinationMode: draft.destinationMode,
        returnToStart: draft.returnToStart,
        criterion: draft.criterion,
        createdAt: now,
        updatedAt: now,
      });
      toast(`Guardamos “${name.trim()}”.`, 'ok');
      onDone();
    } catch {
      setError('No pudimos guardar la ruta. Probá de nuevo.');
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
      <label className="block">
        <span className="text-sm font-semibold">Nombre de la ruta</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          placeholder="Ej.: Vuelta del sábado"
          className="mt-1 min-h-12 w-full rounded-2xl border border-line bg-surface px-3 text-base"
        />
      </label>
      <p className="text-sm text-ink-2">{points.length} puntos. Las ubicaciones actuales se guardan con las coordenadas de este momento.</p>
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      <button type="submit" className="min-h-12 w-full rounded-2xl bg-pink font-display text-lg font-semibold text-night">
        Guardar ruta
      </button>
    </form>
  );
}

/** Mensaje para cada error de login. Los de configuración dicen qué falta en Firebase. */
function signInErrorMessage(code: string | undefined): string {
  switch (code) {
    case 'auth/popup-blocked':
      return 'El navegador bloqueó la ventana de Google. Permití las ventanas emergentes para este sitio y probá de nuevo.';
    case 'auth/unauthorized-domain':
      return 'Este dominio no está autorizado en Firebase (Authentication → Configuración → Dominios autorizados).';
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return 'El acceso con Google no está activado en Firebase (Authentication → Método de acceso → Google).';
    case 'auth/invalid-api-key':
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
      return 'La configuración de Firebase no es válida: revisá las variables VITE_FIREBASE_* y volvé a desplegar.';
    case 'auth/network-request-failed':
      return 'No pudimos conectarnos con Google. Revisá tu conexión y probá de nuevo.';
    default:
      return `No pudimos iniciar sesión. Probá de nuevo.${code ? ` (${code})` : ''}`;
  }
}

function Account() {
  const data = useUserData();
  const { theme } = useTheme();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const signIn = async () => {
    setBusy(true);
    try {
      await data.signIn();
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        console.error('[RydeMe] No se pudo iniciar sesión:', code ?? err, err);
        toast(signInErrorMessage(code), 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 text-center">
      <img
        src={theme === 'dark' ? '/brand/logo-dark.png' : '/brand/logo-light.png'}
        alt="RydeMe"
        width={200}
        height={53}
        className="mx-auto h-auto w-44"
      />
      {!data.firebaseEnabled ? (
        <p className="text-sm text-ink-2">El inicio de sesión no está configurado. Tus lugares y rutas se guardan en este dispositivo.</p>
      ) : data.user ? (
        <>
          <div className="flex items-center justify-center gap-3">
            {data.user.photoURL && <img src={data.user.photoURL} alt="" width={44} height={44} className="size-11 rounded-full" referrerPolicy="no-referrer" />}
            <div className="text-left">
              <p className="font-semibold">{data.user.displayName ?? 'Tu cuenta'}</p>
              <p className="text-sm text-ink-2">Tus lugares y rutas se guardan en tu cuenta.</p>
            </div>
          </div>
          <button type="button" onClick={() => void data.signOut()} className="min-h-12 w-full rounded-2xl border border-line font-semibold">
            Cerrar sesión
          </button>
        </>
      ) : (
        <>
          <p className="text-ink-2">
            Iniciá sesión para tener tus lugares y rutas en todos tus dispositivos. Es opcional: sin cuenta, RydeMe funciona igual.
          </p>
          <button
            type="button"
            disabled={busy || !data.authReady}
            onClick={() => void signIn()}
            className="flex min-h-12 w-full items-center justify-center gap-3 rounded-2xl border border-line bg-white font-semibold text-[#1f1f1f] disabled:opacity-60"
          >
            <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z" />
              <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
              <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
              <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
            </svg>
            {busy ? 'Abriendo Google…' : 'Iniciar sesión con Google'}
          </button>
        </>
      )}
    </div>
  );
}

function MigrationPrompt() {
  const data = useUserData();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={data.migrationPending} onClose={data.dismissMigration} title="¿Pasamos tus datos a tu cuenta?">
      <p className="text-ink-2">
        En este dispositivo tenés lugares, rutas o recientes guardados sin cuenta. Podés pasarlos a tu cuenta para verlos en
        todos lados.
      </p>
      <div className="mt-4 grid gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await data.migrate();
              toast('Listo: tus datos ya están en tu cuenta.', 'ok');
            } catch {
              toast('No pudimos pasar los datos. Probá de nuevo más tarde.', 'error');
            } finally {
              setBusy(false);
            }
          }}
          className="min-h-12 rounded-2xl bg-pink font-semibold text-night"
        >
          {busy ? 'Pasando…' : 'Pasar a mi cuenta'}
        </button>
        <button type="button" onClick={data.dismissMigration} className="min-h-12 rounded-2xl border border-line font-semibold">
          Ahora no
        </button>
      </div>
    </Dialog>
  );
}
