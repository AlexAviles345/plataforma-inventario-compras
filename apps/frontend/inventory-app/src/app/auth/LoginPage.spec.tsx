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

  it('liga los errores a cada campo y avisa si Bloq Mayús está activo', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    const email = screen.getByLabelText('Correo electrónico');
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAccessibleDescription(
      'Ingresa un correo electrónico válido',
    );

    const password = screen.getByLabelText('Contraseña');
    await user.click(password);
    await user.keyboard('{CapsLock}');
    expect(password).toHaveAccessibleDescription(
      'Ingresa tu contraseña Bloq Mayús está activado.',
    );
  });
});
