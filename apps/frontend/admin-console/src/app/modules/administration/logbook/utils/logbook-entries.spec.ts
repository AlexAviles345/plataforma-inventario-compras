import { describe, expect, it } from 'vitest';

import type { LogbookEntry } from '../types/logbook.types';
import {
  describeUserAgent,
  fieldChanges,
  formatValue,
  groupByTransaction,
  isLegacyEntry,
  parentRecordId,
  periodRange,
  personLabel,
  reconstructRecord,
} from './logbook-entries';
import {
  parseLogbookFilters,
  serializeLogbookFilters,
  switchSystem,
} from './logbook-filters';
import { actionLabel, fieldLabel, roleLabel } from './logbook-labels';

function logbookEntry(overrides: Partial<LogbookEntry> = {}): LogbookEntry {
  return {
    id: '1',
    source: 'SYSTEM',
    module: 'Órdenes de compra',
    entity: 'Orden de compra',
    affectedTable: 'purchase_orders',
    operation: 'INSERT',
    recordId: 'order-1',
    action: 'ORDER_CREATED',
    description: 'Alta de una orden para Mayorista',
    transactionId: '900',
    requestId: '11111111-1111-4111-8111-111111111111',
    previousData: null,
    newData: { status: 'DRAFT' },
    user: { id: 'user-1', fullName: 'Ana López', email: 'ana@example.com' },
    userRole: 'PURCHASES:PURCHASES_AGENT',
    dbUser: 'purchases_user',
    ip: '203.0.113.7',
    userAgent: null,
    isSuccessful: true,
    errorMessage: null,
    createdAt: '2026-12-15T10:00:00.000Z',
    ...overrides,
  };
}

describe('groupByTransaction', () => {
  it('joins consecutive rows of one transaction under the parent record', () => {
    const line = logbookEntry({
      id: '2',
      affectedTable: 'purchase_order_lines',
      recordId: 'order-1:line-1',
    });
    const order = logbookEntry({ id: '1' });
    const failure = logbookEntry({
      id: '3',
      transactionId: null,
      isSuccessful: false,
      action: 'ORDER_SUBMIT_FAILED',
    });
    const otherFailure = logbookEntry({ id: '4', transactionId: null });

    const groups = groupByTransaction([line, order, failure, otherFailure]);

    expect(groups.map((group) => group.entries.length)).toEqual([2, 1, 1]);
    expect(groups[0].primary).toBe(order);
  });

  it('does not join rows of different origins', () => {
    const groups = groupByTransaction([
      logbookEntry({ id: '1' }),
      logbookEntry({ id: '2', source: 'DATABASE' }),
    ]);
    expect(groups).toHaveLength(2);
  });
});

describe('fieldChanges', () => {
  it('pairs the values before and after an update', () => {
    const changes = fieldChanges(
      logbookEntry({
        operation: 'UPDATE',
        previousData: { stock_on_hand: 10, version: 1 },
        newData: { stock_on_hand: 25, version: 2 },
      }),
    );
    expect(changes).toEqual([
      {
        field: 'stock_on_hand',
        label: 'Existencias',
        before: 10,
        after: 25,
        changed: true,
      },
      {
        field: 'version',
        label: 'Versión',
        before: 1,
        after: 2,
        changed: true,
      },
    ]);
  });
});

describe('formatValue', () => {
  it('formats values for people', () => {
    expect(formatValue('active', true)).toBe('Sí');
    expect(formatValue('second_surname', null)).toBe('—');
    expect(formatValue('status', 'SUBMITTED')).toBe('Enviada');
    expect(formatValue('total_amount', 2500.5)).toBe('$2,500.50');
    expect(formatValue('quantity', 1200)).toBe('1,200');
  });

  it('reads PostgreSQL and MySQL timestamps as UTC', () => {
    const postgres = formatValue('created_at', '2026-12-15T10:00:00.123+00:00');
    const mysql = formatValue('created_at', '2026-12-15 10:00:00.123000');
    expect(postgres).toBe(mysql);
    expect(postgres).not.toContain('2026-12-15');
  });
});

describe('labels', () => {
  it('names actions, roles and people', () => {
    expect(actionLabel('ORDER_SUBMITTED')).toBe('Envío de orden de compra');
    expect(actionLabel('UPDATE')).toBe('Modificación directa');
    expect(actionLabel('SOMETHING_NEW')).toBe('Something new');
    expect(fieldLabel('familyId')).toBe('Identificador de la sesión');
    expect(fieldLabel('attemptCount')).toBe('Attempt count');
    expect(roleLabel('PURCHASES:PURCHASES_AGENT')).toBe(
      'Compras · Agente de compras',
    );
    expect(roleLabel('ADMIN')).toBe('Administrador');
    expect(personLabel(logbookEntry())).toEqual({
      name: 'Ana López',
      detail: 'ana@example.com',
    });
    expect(
      personLabel(
        logbookEntry({
          user: null,
          source: 'DATABASE',
          dbUser: 'root@10.0.0.5',
        }),
      ),
    ).toEqual({ name: 'root@10.0.0.5', detail: 'Conexión directa' });
    expect(
      personLabel(
        logbookEntry({
          user: null,
          action: 'LOGIN_FAILED',
          newData: { email: 'intruso@example.com' },
        }),
      ),
    ).toEqual({ name: 'intruso@example.com', detail: 'Sin sesión iniciada' });
  });

  it('describes the browser', () => {
    expect(
      describeUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      ),
    ).toBe('Chrome en Windows');
    expect(describeUserAgent(null)).toBeNull();
    expect(parentRecordId('order-1:line-1')).toBe('order-1');
  });
});

describe('periodRange', () => {
  const now = new Date('2026-12-15T18:00:00.000Z');

  it('counts relative periods back from now', () => {
    expect(periodRange('7d', {}, now)).toEqual({
      from: '2026-12-08T18:00:00.000Z',
    });
    expect(periodRange('all', {}, now)).toEqual({});
  });

  it('covers whole local days in a custom range', () => {
    const range = periodRange(
      'custom',
      { from: '2026-12-01', to: '2026-12-02' },
      now,
    );
    expect(new Date(range.from as string).getHours()).toBe(0);
    expect(new Date(range.to as string).getHours()).toBe(23);
  });
});

describe('logbook filters in the URL', () => {
  it('round-trips and drops the defaults', () => {
    const filters = parseLogbookFilters(
      new URLSearchParams(
        'system=PURCHASES&page=2&success=false&source=DATABASE&from=2026-12-01&recordId=order-1',
      ),
    );
    expect(filters).toMatchObject({
      system: 'PURCHASES',
      page: 2,
      period: '7d',
      success: false,
      source: 'DATABASE',
      recordId: 'order-1',
    });
    // Las fechas solo cuentan con el periodo personalizado.
    expect(serializeLogbookFilters(filters).toString()).toBe(
      'system=PURCHASES&page=2&source=DATABASE&success=false&recordId=order-1',
    );
    expect(
      parseLogbookFilters(new URLSearchParams('system=OTRO&source=X&page=-1')),
    ).toMatchObject({ system: undefined, source: undefined, page: 1 });
  });

  it('drops the service-specific filters when switching systems', () => {
    const next = switchSystem(
      {
        system: 'PURCHASES',
        page: 3,
        period: '30d',
        action: 'ORDER_CREATED',
        recordId: 'order-1',
        userId: 'user-1',
      },
      'INVENTORY',
    );
    expect(next).toEqual({
      system: 'INVENTORY',
      page: 1,
      period: '30d',
      action: undefined,
      recordId: undefined,
      requestId: undefined,
      userId: 'user-1',
    });
  });
});

describe('legacy audit rows', () => {
  const legacy = logbookEntry({
    operation: 'UPDATE',
    affectedTable: 'users',
    previousData: null,
    newData: {
      changes: ['assignments', 'consoleAccess'],
      assignments: [
        { role: 'INVENTORY_MANAGER', system: 'INVENTORY' },
        { role: 'ADMIN', system: 'PURCHASES' },
      ],
      consoleAccess: true,
    },
  });

  it('recognizes rows moved from the previous audit', () => {
    expect(isLegacyEntry(legacy)).toBe(true);
    expect(
      isLegacyEntry(
        logbookEntry({
          operation: 'UPDATE',
          previousData: { active: true },
          newData: { active: false },
        }),
      ),
    ).toBe(false);
    expect(
      isLegacyEntry(
        logbookEntry({ operation: 'INSERT', newData: { id: 'u-1' } }),
      ),
    ).toBe(false);
  });

  it('formats their fields in readable terms', () => {
    expect(
      fieldChanges(legacy).map((change) => [
        change.label,
        formatValue(change.field, change.after),
      ]),
    ).toEqual([
      ['Campos modificados', 'Accesos a los sistemas, Acceso a la consola'],
      [
        'Accesos a los sistemas',
        'Inventario · Gestor de inventario, Compras · Administrador',
      ],
      ['Acceso a la consola', 'Sí'],
    ]);
    expect(formatValue('assignments', [])).toBe('Sin accesos');
  });
});

describe('reconstructRecord', () => {
  const created = logbookEntry({
    id: '1',
    newData: { id: 'order-1', status: 'DRAFT', supplier_name: 'Mayorista' },
  });
  const renamed = logbookEntry({
    id: '2',
    operation: 'UPDATE',
    previousData: { supplier_name: 'Mayorista' },
    newData: { supplier_name: 'Distribuidora' },
  });
  const line = logbookEntry({
    id: '3',
    affectedTable: 'purchase_order_lines',
    recordId: 'order-1:line-1',
    newData: { id: 'line-1', quantity: 2 },
  });
  const submitted = logbookEntry({
    id: '4',
    operation: 'UPDATE',
    previousData: { status: 'DRAFT' },
    newData: { status: 'SUBMITTED' },
  });
  // Como las devuelve el servicio: de la más reciente a la más antigua.
  const history = [submitted, line, renamed, created];

  it('applies the changes up to the requested operation', () => {
    const snapshot = reconstructRecord(history, renamed);
    expect(snapshot?.state).toEqual({
      id: 'order-1',
      status: 'DRAFT',
      supplier_name: 'Distribuidora',
    });
    expect(snapshot?.complete).toBe(true);
    expect([...(snapshot?.changed ?? [])]).toEqual(['supplier_name']);

    expect(reconstructRecord(history, submitted)?.state).toEqual({
      id: 'order-1',
      status: 'SUBMITTED',
      supplier_name: 'Distribuidora',
    });
  });

  it('reports partial state when the record predates the logbook', () => {
    const snapshot = reconstructRecord([submitted, renamed], submitted);
    expect(snapshot?.complete).toBe(false);
    expect(snapshot?.state).toEqual({
      supplier_name: 'Distribuidora',
      status: 'SUBMITTED',
    });
    expect(reconstructRecord([created], submitted)).toBeNull();
  });
});
