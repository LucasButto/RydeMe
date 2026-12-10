import { useOnline } from '../hooks/useOnline';
import { useRoute } from '../state/RouteContext';
import { IconRoute } from './icons';

/** Acción principal, siempre a mano: fija abajo del panel mientras haga falta calcular. */
export function CalculateBar() {
  const r = useRoute();
  const online = useOnline();
  const show = r.ready && r.status !== 'loading' && (r.status !== 'ready' || r.stale || r.options.length === 0);
  if (!show) return null;
  return (
    <div data-calc-bar className="sticky bottom-0 z-10 -mx-4 bg-gradient-to-t from-bg from-75% to-transparent px-4 pt-4 pb-2 lg:mx-0 lg:border-t lg:border-line lg:bg-surface lg:bg-none lg:px-5 lg:py-4">
      <button
        type="button"
        onClick={() => void r.calculate()}
        disabled={!online}
        className="flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl bg-pink px-4 py-3 font-display text-lg font-semibold text-night shadow-[0_10px_24px_-10px_rgb(255_92_147/0.8)] transition-transform duration-150 active:scale-[0.98] disabled:opacity-60"
      >
        <IconRoute />
        {r.stale ? 'Recalcular el mejor orden' : 'Calcular el mejor orden'}
      </button>
    </div>
  );
}
