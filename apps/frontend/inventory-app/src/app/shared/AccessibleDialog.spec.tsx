import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { AccessibleDialog } from '@/app/shared/AccessibleDialog';

function Harness({ animated = false }: { animated?: boolean }) {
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
        animated={animated}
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
  it('con animación conserva el diálogo durante su salida y luego lo quita', async () => {
    const user = userEvent.setup();
    render(<Harness animated />);

    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('data-state', 'open');

    await user.keyboard('{Escape}');
    expect(dialog).toHaveAttribute('data-state', 'closed');
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Abrir' })).toHaveFocus();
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
