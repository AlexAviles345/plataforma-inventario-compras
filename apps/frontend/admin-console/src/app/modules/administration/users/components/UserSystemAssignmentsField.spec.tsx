import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { canManageAccount } from '../hooks/useAdministeredSystems';
import { UserSystemAssignmentsField } from './UserSystemAssignmentsField';

function renderField(administeredSystems: ('INVENTORY' | 'PURCHASES')[]) {
  return render(
    <UserSystemAssignmentsField
      inventoryRole="INVENTORY_MANAGER"
      purchasesRole="ADMIN"
      onInventoryRoleChange={() => undefined}
      onPurchasesRoleChange={() => undefined}
      administeredSystems={administeredSystems}
    />,
  );
}

describe('UserSystemAssignmentsField', () => {
  it('locks the systems the current admin does not administer', () => {
    renderField(['PURCHASES']);

    expect(
      screen.getByRole('combobox', { name: 'Acceso a Inventario' }),
    ).toBeDisabled();
    expect(
      screen.getByRole('combobox', { name: 'Acceso a Compras' }),
    ).toBeEnabled();
    expect(
      screen.getByText(
        'Solo un administrador de este sistema puede cambiar este acceso.',
      ),
    ).toBeInTheDocument();
  });

  it('keeps every system editable for a full admin', () => {
    renderField(['INVENTORY', 'PURCHASES']);

    expect(
      screen.getByRole('combobox', { name: 'Acceso a Inventario' }),
    ).toBeEnabled();
    expect(
      screen.getByRole('combobox', { name: 'Acceso a Compras' }),
    ).toBeEnabled();
  });
});

describe('canManageAccount', () => {
  const manager = { system: 'INVENTORY', role: 'INVENTORY_MANAGER' } as const;
  const agent = { system: 'PURCHASES', role: 'PURCHASES_AGENT' } as const;

  it('requires administering every system of the user', () => {
    expect(canManageAccount([agent], ['PURCHASES'])).toBe(true);
    expect(canManageAccount([manager, agent], ['PURCHASES'])).toBe(false);
    expect(canManageAccount([manager, agent], ['INVENTORY', 'PURCHASES'])).toBe(
      true,
    );
    expect(canManageAccount([], ['PURCHASES'])).toBe(true);
  });
});
