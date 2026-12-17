import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { useSessionStore } from '@shared/stores/auth-session.store';
import { createAccessToken } from '@/test/token-fixture';
import { MANAGED_SYSTEM } from '../logbook.config';
import { LogbookLink } from './LogbookLink';

const RECORD_ID = '22222222-2222-4222-8222-222222222222';
const OPERATOR_ROLE =
  MANAGED_SYSTEM === 'INVENTORY' ? 'INVENTORY_MANAGER' : 'PURCHASES_AGENT';

function LogbookProbe() {
  const state = useLocation().state as { filters?: string } | null;
  return <p data-testid="filters">{state?.filters}</p>;
}

function renderLink(role: 'ADMIN' | typeof OPERATOR_ROLE) {
  useSessionStore
    .getState()
    .installBundle(createAccessToken({ system: MANAGED_SYSTEM, role }));
  render(
    <MemoryRouter initialEntries={['/registro']}>
      <Routes>
        <Route
          path="/registro"
          element={<LogbookLink recordId={RECORD_ID} />}
        />
        <Route path="/bitacora" element={<LogbookProbe />} />
      </Routes>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

describe('Ver en bitácora', () => {
  it('no se muestra a quien no es administrador del sistema', () => {
    renderLink(OPERATOR_ROLE);

    expect(
      screen.queryByRole('link', { name: 'Ver en bitácora' }),
    ).not.toBeInTheDocument();
  });

  it('abre la bitácora filtrada por el registro, sin ponerlo en la dirección', async () => {
    const user = renderLink('ADMIN');

    const link = screen.getByRole('link', { name: 'Ver en bitácora' });
    expect(link).toHaveAttribute('href', '/bitacora');
    await user.click(link);

    expect(screen.getByTestId('filters')).toHaveTextContent(
      `period=all&recordId=${RECORD_ID}`,
    );
  });
});
