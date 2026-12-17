import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { usePresence } from '@shared/hooks/usePresence';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

type DialogPlacement = 'center' | 'left' | 'right';

// El centrado «safe» evita que un diálogo más alto que la ventana quede
// cortado arriba sin poder desplazarse hasta su inicio.
const PLACEMENT_CLASSES: Record<DialogPlacement, string> = {
  center: 'grid place-items-start p-4 sm:place-items-center-safe',
  left: 'flex items-stretch justify-start',
  right: 'flex items-stretch justify-end',
};

// Especificación de movimiento (globals.css): los diálogos centrados aparecen
// con acercamiento y los paneles laterales se deslizan desde su lado.
const MOTION: Record<DialogPlacement, { kind: string; effect: string }> = {
  center: { kind: 'dialog', effect: 'motion-zoom' },
  left: { kind: 'panel', effect: 'motion-slide-left' },
  right: { kind: 'panel', effect: 'motion-slide-right' },
};

export function AccessibleDialog({
  open,
  labelledBy,
  describedBy,
  onClose,
  children,
  className,
  placement = 'center',
  closeOnBackdrop = false,
  closeDisabled = false,
}: {
  open: boolean;
  labelledBy: string;
  describedBy?: string;
  onClose: () => void;
  children: ReactNode;
  className: string;
  placement?: DialogPlacement;
  closeOnBackdrop?: boolean;
  closeDisabled?: boolean;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  // El diálogo sigue montado mientras corre su animación de salida.
  const { present, state, onAnimationEnd } = usePresence(open);
  const motion = MOTION[placement];
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusable = () =>
      Array.from(
        dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter((element) => !element.hidden);
    const initial =
      dialog.querySelector<HTMLElement>('[data-autofocus]') ??
      focusable()[0] ??
      dialog;
    initial.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !closeDisabled) {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const elements = focusable();
      if (elements.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, [closeDisabled, open]);

  if (!present) return null;
  return createPortal(
    <>
      <div
        aria-hidden="true"
        data-state={state}
        data-motion={motion.kind}
        className="motion-fade fixed inset-0 z-[80] bg-ink/55 backdrop-blur-[2px] dark:bg-black/65"
      />
      <div
        className={`fixed inset-0 z-[90] ${open ? '' : 'pointer-events-none'}`}
        onMouseDown={() => {
          if (closeOnBackdrop && !closeDisabled) onClose();
        }}
      />
      <div
        className={`pointer-events-none fixed inset-0 z-[100] overflow-y-auto overscroll-contain ${PLACEMENT_CLASSES[placement]}`}
        // Mientras sale ya no forma parte de la página para nadie.
        inert={!open}
        aria-hidden={open ? undefined : true}
      >
        <section
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={labelledBy}
          aria-describedby={describedBy}
          tabIndex={-1}
          data-state={state}
          data-motion={motion.kind}
          onAnimationEnd={onAnimationEnd}
          className={`${open ? 'pointer-events-auto' : ''} ${motion.effect} ${className}`}
        >
          {children}
        </section>
      </div>
    </>,
    document.body,
  );
}
