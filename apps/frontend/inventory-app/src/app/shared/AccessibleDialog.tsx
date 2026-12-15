import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

type DialogPlacement = 'center' | 'left' | 'right';

/** Duración de la animación de salida (`.dialog-panel[data-state='closed']`). */
export const DIALOG_EXIT_MS = 180;

// El centrado «safe» evita que un diálogo más alto que la ventana quede
// cortado arriba sin poder desplazarse hasta su inicio.
const PLACEMENT_CLASSES: Record<DialogPlacement, string> = {
  center: 'grid place-items-start p-4 sm:place-items-center-safe',
  left: 'flex items-stretch justify-start',
  right: 'flex items-stretch justify-end',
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
  animated = false,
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
  /** Entra y sale con una transición suave en lugar de aparecer de golpe. */
  animated?: boolean;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  // Con animación, el diálogo sigue montado mientras corre su salida.
  const [present, setPresent] = useState(open);
  const [previousOpen, setPreviousOpen] = useState(open);
  if (open !== previousOpen) {
    setPreviousOpen(open);
    if (open || !animated) setPresent(open);
  }
  useEffect(() => {
    if (open || !present) return;
    const timer = window.setTimeout(() => setPresent(false), DIALOG_EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [open, present]);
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

  if (!open && !present) return null;
  const state = open ? 'open' : 'closed';
  return createPortal(
    <>
      <div
        aria-hidden="true"
        data-state={animated ? state : undefined}
        className={`fixed inset-0 z-[80] bg-ink/55 backdrop-blur-[2px] dark:bg-black/65 ${animated ? 'dialog-backdrop' : ''}`}
      />
      <div
        className={`fixed inset-0 z-[90] ${open ? '' : 'pointer-events-none'}`}
        onMouseDown={() => {
          if (closeOnBackdrop && !closeDisabled) onClose();
        }}
      />
      <div
        className={`pointer-events-none fixed inset-0 z-[100] overflow-y-auto overscroll-contain ${PLACEMENT_CLASSES[placement]}`}
        inert={!open}
      >
        <section
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={labelledBy}
          aria-describedby={describedBy}
          tabIndex={-1}
          data-state={animated ? state : undefined}
          className={`${open ? 'pointer-events-auto' : ''} ${animated ? 'dialog-panel' : ''} ${className}`}
        >
          {children}
        </section>
      </div>
    </>,
    document.body,
  );
}
