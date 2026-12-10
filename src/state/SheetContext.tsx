import { createContext, useContext } from 'react';

/**
 * Comunicación entre el panel de puntos y el bottom sheet (solo móvil).
 * En desktop no hay sheet: los métodos no hacen nada.
 */
export interface SheetCtl {
  /** Hay bottom sheet (móvil). */
  mobile: boolean;
  /** Se empezó a escribir en un buscador: abrir el panel entero para que el teclado no tape. */
  typingStart(): void;
  /** Se terminó de escribir: volver a la altura que tenía el panel. */
  typingEnd(): void;
}

const noop: SheetCtl = { mobile: false, typingStart() {}, typingEnd() {} };

export const SheetContext = createContext<SheetCtl>(noop);

export const useSheet = () => useContext(SheetContext);

/** Contenedor con scroll del panel (bottom sheet en móvil, barra lateral en desktop). */
export const SCROLL_PANEL_ATTR = 'data-scroll-panel';

export function scrollPanelOf(el: Element | null): HTMLElement | null {
  return (el?.closest(`[${SCROLL_PANEL_ATTR}]`) as HTMLElement | null) ?? null;
}

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Hace scroll en el panel para que se vea desde `top` hasta `bottom` (el último tiene prioridad
 * si no entra todo), dejando libre lo que tapa la barra fija de "Calcular".
 */
export function revealInPanel(top: HTMLElement | null, bottom: HTMLElement | null) {
  const target = bottom ?? top;
  const panel = scrollPanelOf(target);
  if (!panel || !target) return;
  const box = panel.getBoundingClientRect();
  const bar = panel.querySelector<HTMLElement>('[data-calc-bar]');
  const barH = bar ? bar.getBoundingClientRect().height : 0;
  const visTop = box.top + 8;
  const visBottom = box.bottom - barH - 12;
  const b = target.getBoundingClientRect().bottom;
  const t = (top ?? target).getBoundingClientRect().top;
  // Primero, que se vea entero el de abajo. Si ya se ve y el de arriba quedó escondido arriba,
  // subir lo que se pueda sin que el de abajo salga de la vista.
  const delta = b > visBottom ? b - visBottom : -Math.min(Math.max(0, visTop - t), visBottom - b);
  if (Math.abs(delta) < 1) return;
  panel.scrollBy({
    top: delta,
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
  });
}
