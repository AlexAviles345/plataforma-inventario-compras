import { useEffect, useState, type AnimationEvent } from 'react';

/**
 * Respaldo por si la animación de salida no llega a terminar (por ejemplo, si
 * el elemento queda oculto). Supera la salida más larga de globals.css.
 */
const EXIT_FALLBACK_MS = 400;

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** El navegador puede animar y el usuario no pidió reducir el movimiento. */
export function canAnimate(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    !window.matchMedia(REDUCED_MOTION_QUERY).matches
  );
}

/**
 * Mantiene montado un elemento mientras corre su animación de salida.
 *
 * - `present`: si el elemento debe renderizarse.
 * - `state`: valor para `data-state`; el CSS elige con él la entrada o la salida.
 * - `onAnimationEnd`: va en el elemento animado y lo desmonta al terminar la
 *   salida. Los tiempos viven solo en globals.css.
 *
 * Sin animaciones (movimiento reducido o pruebas sin navegador) el elemento se
 * desmonta en cuanto se cierra.
 */
export function usePresence(open: boolean) {
  const [present, setPresent] = useState(open);
  const [previousOpen, setPreviousOpen] = useState(open);
  if (open !== previousOpen) {
    setPreviousOpen(open);
    if (open || !canAnimate()) setPresent(open);
  }

  useEffect(() => {
    if (open || !present) return;
    const timer = window.setTimeout(() => setPresent(false), EXIT_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [open, present]);

  return {
    present: open || present,
    state: open ? ('open' as const) : ('closed' as const),
    onAnimationEnd: (event: AnimationEvent<HTMLElement>) => {
      // Las animaciones de los hijos también llegan aquí por burbujeo.
      if (!open && event.target === event.currentTarget) setPresent(false);
    },
  };
}
