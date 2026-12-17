import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { BreadcrumbNav } from './BreadcrumbNav';

function crumbs(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <BreadcrumbNav />
    </MemoryRouter>,
  );
  return screen.getAllByRole('listitem').map((item) => item.textContent);
}

describe('BreadcrumbNav', () => {
  it('names the logbook and the screen of an operation', () => {
    expect(crumbs('/administration/logbook')).toEqual([
      'Administración',
      'Bitácora',
    ]);
  });

  it('names the system and the operation instead of the address segments', () => {
    expect(crumbs('/administration/logbook/compras/42')).toEqual([
      'Administración',
      'Bitácora',
      'Compras',
      'Operación',
    ]);
    // El sistema no tiene página propia: no es un enlace.
    expect(screen.queryByRole('link', { name: 'Compras' })).toBeNull();
  });

  it('links a user to its detail screen', () => {
    crumbs('/administration/users/00000000-0000-4000-8000-000000000010/edit');
    expect(screen.getByRole('link', { name: 'Usuario' })).toHaveAttribute(
      'href',
      '/administration/users/00000000-0000-4000-8000-000000000010',
    );
  });
});
