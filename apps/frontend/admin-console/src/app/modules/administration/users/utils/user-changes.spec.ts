import { describe, expect, it } from 'vitest';

import type { AdminUser } from '../types/users-admin.types';
import { describeUserChanges } from './user-changes';
import { toEditDefaults } from './user-form-defaults';

const user: AdminUser = {
  id: '00000000-0000-4000-8000-000000000010',
  email: 'gestor@techdistribution.test',
  givenNames: 'Gestor',
  firstSurname: 'Pérez',
  secondSurname: null,
  fullName: 'Gestor Pérez',
  phone: null,
  jobTitle: null,
  employeeNumber: null,
  active: true,
  consoleAccess: false,
  assignments: [{ system: 'INVENTORY', role: 'INVENTORY_MANAGER' }],
  version: 3,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

describe('describeUserChanges', () => {
  it('no reporta cambios si el formulario conserva los datos', () => {
    expect(describeUserChanges(user, toEditDefaults(user))).toEqual([]);
  });

  it('ignora mayúsculas y espacios que el guardado normaliza', () => {
    const values = {
      ...toEditDefaults(user),
      email: '  GESTOR@techdistribution.test ',
      givenNames: ' Gestor ',
      secondSurname: '  ',
    };
    expect(describeUserChanges(user, values)).toEqual([]);
  });

  it('describe cada cambio con su valor anterior y el nuevo', () => {
    const values = {
      ...toEditDefaults(user),
      givenNames: 'Gestora',
      jobTitle: 'Jefa de almacén',
      password: 'una-contraseña-segura',
      inventoryRole: 'ADMIN' as const,
      purchasesRole: 'PURCHASES_AGENT' as const,
      consoleAccess: true,
      active: false,
    };

    expect(describeUserChanges(user, values)).toEqual([
      { label: 'Nombre(s)', from: 'Gestor', to: 'Gestora' },
      { label: 'Puesto o área', from: 'Sin capturar', to: 'Jefa de almacén' },
      {
        label: 'Contraseña',
        to: 'Se restablecerá y se cerrarán sus sesiones activas',
      },
      {
        label: 'Inventario',
        from: 'Gestor de inventario',
        to: 'Administrador',
      },
      { label: 'Compras', from: 'Sin acceso', to: 'Agente de compras' },
      { label: 'Acceso a la consola', from: 'Sin acceso', to: 'Permitido' },
      { label: 'Estado', from: 'Activo', to: 'Inactivo' },
    ]);
  });
});
