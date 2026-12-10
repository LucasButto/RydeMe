import { useEffect, useRef, useState, type ReactNode, type PointerEvent as RPointerEvent } from 'react';

export type SheetSnap = 'collapsed' | 'half' | 'full';

const COLLAPSED_PX = 112;

function heights(vh: number): Record<SheetSnap, number> {
  return { collapsed: COLLAPSED_PX, half: Math.round(vh * 0.52), full: Math.round(vh - 76) };
}

interface Props {
  snap: SheetSnap;
  onSnap(s: SheetSnap): void;
  onHeight(px: number): void;
  children: ReactNode;
  /** Resumen siempre visible (también colapsado). */
  peek?: ReactNode;
  label: string;
}

/** Panel inferior arrastrable con tres alturas: colapsado, a la mitad y completo. */
export function BottomSheet({ snap, onSnap, onHeight, children, peek, label }: Props) {
  const [vh, setVh] = useState(() => window.innerHeight);
  const [dragH, setDragH] = useState<number | null>(null);
  const start = useRef<{ y: number; h: number; t: number } | null>(null);

  useEffect(() => {
    const on = () => setVh(window.innerHeight);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  const hs = heights(vh);
  const height = dragH ?? hs[snap];
  useEffect(() => {
    if (dragH === null) onHeight(hs[snap]);
  }, [hs[snap], dragH]); // eslint-disable-line react-hooks/exhaustive-deps

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { y: e.clientY, h: height, t: performance.now() };
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    const h = Math.min(hs.full, Math.max(hs.collapsed - 40, start.current.h - (e.clientY - start.current.y)));
    setDragH(h);
  };
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    const dy = e.clientY - s.y;
    const h = dragH ?? s.h;
    setDragH(null);
    if (Math.abs(dy) < 6) {
      onSnap(snap === 'collapsed' ? 'half' : snap === 'half' ? 'full' : 'collapsed');
      return;
    }
    const velocity = dy / Math.max(1, performance.now() - s.t);
    const order: SheetSnap[] = ['collapsed', 'half', 'full'];
    let target = order.reduce((best, k) => (Math.abs(hs[k] - h) < Math.abs(hs[best] - h) ? k : best), snap);
    if (Math.abs(velocity) > 0.6) {
      const i = order.indexOf(snap);
      target = order[Math.max(0, Math.min(2, i + (velocity < 0 ? 1 : -1)))]!;
    }
    onSnap(target);
  };

  const next: Record<SheetSnap, string> = { collapsed: 'Mostrar más del panel', half: 'Expandir el panel', full: 'Achicar el panel' };

  return (
    <section
      aria-label={label}
      className="fixed inset-x-0 bottom-0 z-20 flex flex-col rounded-t-[28px] bg-bg pb-[env(safe-area-inset-bottom)] shadow-[var(--sheet-shadow)]"
      style={{
        height,
        transition: dragH === null ? 'height 220ms var(--ease-out-soft)' : 'none',
      }}
    >
      <div
        className="sheet-edge pointer-events-none absolute -inset-x-px -top-px h-[29px] rounded-t-[29px]"
        aria-hidden="true"
      />
      <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (start.current = null, setDragH(null))} className="touch-none">
        <button
          type="button"
          onClick={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSnap(snap === 'collapsed' ? 'half' : snap === 'half' ? 'full' : 'collapsed');
            }
            if (e.key === 'ArrowUp') onSnap(snap === 'collapsed' ? 'half' : 'full');
            if (e.key === 'ArrowDown') onSnap(snap === 'full' ? 'half' : 'collapsed');
          }}
          aria-label={next[snap]}
          aria-expanded={snap !== 'collapsed'}
          className="mx-auto flex h-8 w-full cursor-grab items-center justify-center rounded-t-[28px]"
        >
          <span className="h-1.5 w-11 rounded-full bg-ink-2/40" aria-hidden="true" />
        </button>
      </div>
      {peek && <div className="shrink-0 px-4 pb-2">{peek}</div>}
      <div data-scroll-panel className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6" hidden={snap === 'collapsed' && dragH === null}>
        {children}
      </div>
    </section>
  );
}
