import { useState } from 'react';
import { encodeSharedRoute, shareUrl } from '../lib/share/shareCodec';
import { useRoute } from '../state/RouteContext';
import { useUi } from '../state/UiContext';
import { IconBookmark, IconShare } from './icons';
import { useToast } from './Toast';

/** Compartir (Web Share API o portapapeles) y guardar la ruta. */
export function RouteActions() {
  const { draft } = useRoute();
  const ui = useUi();
  const toast = useToast();
  const [link, setLink] = useState<string | null>(null);
  const hasPoints = !!draft.start || draft.stops.length > 0;
  if (!hasPoints) return null;

  const share = async () => {
    const code = await encodeSharedRoute(draft);
    const url = shareUrl(window.location.origin, code);
    setLink(url);
    const data = { title: 'Ruta en RydeMe', text: 'Mirá el orden de las paradas en RydeMe', url };
    try {
      if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
        await navigator.share(data);
        return;
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copiado. Pegalo donde quieras.', 'ok');
    } catch {
      toast('Copiá el link de abajo para compartir la ruta.');
    }
  };

  return (
    <div className="space-y-2 lg:border-t lg:border-line lg:px-5 lg:py-5">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void share()}
          className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface font-semibold"
        >
          <IconShare width={18} height={18} /> Compartir ruta
        </button>
        <button
          type="button"
          onClick={() => ui.open({ kind: 'saveRoute' })}
          className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface font-semibold"
        >
          <IconBookmark width={18} height={18} /> Guardar ruta
        </button>
      </div>
      {link && (
        <label className="block">
          <span className="px-1 text-xs font-semibold text-ink-2">Link para compartir</span>
          <input
            readOnly
            value={link}
            onFocus={(e) => e.currentTarget.select()}
            className="mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-2 px-3 text-sm text-ink"
            data-testid="share-link"
          />
        </label>
      )}
    </div>
  );
}
