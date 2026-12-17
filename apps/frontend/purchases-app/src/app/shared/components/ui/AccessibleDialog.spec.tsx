import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AccessibleDialog } from './AccessibleDialog';

// jsdom no define AnimationEvent, así que React escucha el nombre con prefijo.
function endAnimation(element: Element) {
  fireEvent(element, new Event('webkitAnimationEnd', { bubbles: true }));
}

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir
      </button>
      <AccessibleDialog
        open={open}
        labelledBy="test-title"
        onClose={() => setOpen(false)}
        className="dialog"
      >
        <h1 id="test-title">Confirmación</h1>
        <button type="button" data-autofocus onClick={() => setOpen(false)}>
          Volver
        </button>
        <button type="button">Confirmar</button>
      </AccessibleDialog>
    </>
  );
}

describe('diálogo accesible', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('conserva el diálogo durante su animación de salida y luego lo quita', async () => {
    // Navegador que anima y sin preferencia de movimiento reducido.
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false }) as MediaQueryList),
    );
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('data-state', 'open');
    expect(dialog).toHaveAttribute('data-motion', 'dialog');

    await user.keyboard('{Escape}');
    expect(dialog).toHaveAttribute('data-state', 'closed');
    expect(dialog).toBeInTheDocument();

    endAnimation(dialog);
    expect(dialog).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir' })).toHaveFocus();
  });

  it('sin animaciones quita el diálogo en cuanto se cierra', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true }) as MediaQueryList),
    );
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('atrapa el foco, cierra con Escape y devuelve el foco al disparador', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Abrir' });

    await user.click(trigger);
    const cancel = screen.getByRole('button', { name: 'Volver' });
    const confirm = screen.getByRole('button', { name: 'Confirmar' });
    expect(cancel).toHaveFocus();

    await user.tab({ shift: true });
    expect(confirm).toHaveFocus();
    await user.tab();
    expect(cancel).toHaveFocus();
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
