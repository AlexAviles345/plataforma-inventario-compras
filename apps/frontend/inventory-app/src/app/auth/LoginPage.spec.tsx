import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { LoginPage } from './LoginPage';

describe('Inicio de sesión', () => {
  it('muestra y oculta la contraseña con el botón del ojo', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );
    const password = screen.getByLabelText('Contraseña');
    await user.type(password, 'secret');
    expect(password).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: 'Ver contraseña' }));
    expect(password).toHaveAttribute('type', 'text');
    expect(password).toHaveValue('secret');

    await user.click(
      screen.getByRole('button', { name: 'Ocultar contraseña' }),
    );
    expect(password).toHaveAttribute('type', 'password');
  });
});
