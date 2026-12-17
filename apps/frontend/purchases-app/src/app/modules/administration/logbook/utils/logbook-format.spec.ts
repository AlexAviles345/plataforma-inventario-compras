import { describe, expect, it } from 'vitest';
import {
  formatValue,
  groupByTransaction,
  periodRange,
  reconstructRecord,
  sortFields,
} from './logbook-format';
import type { LogbookEntry } from '../types/logbook.types';

const row = (overrides: Partial<LogbookEntry>): LogbookEntry => ({
  id: '1',
  source: 'SYSTEM',
  module: 'Módulo',
  entity: 'Registro',
  affectedTable: 'records',
  operation: 'INSERT',
  recordId: 'r1',
  action: 'CREATED',
  description: null,
  transactionId: 'tx-1',
  requestId: null,
  previousData: null,
  newData: null,
  user: null,
  userRole: null,
  dbUser: 'app',
  ip: null,
  userAgent: null,
  isSuccessful: true,
  errorMessage: null,
  createdAt: '2026-12-15T10:00:00.000Z',
  ...overrides,
});

describe('utilidades de la bitácora', () => {
  it('agrupa por transacción y elige como principal el registro padre', () => {
    const groups = groupByTransaction([
      row({ id: '3', transactionId: 'tx-2' }),
      row({ id: '2', recordId: 'r1:hijo' }),
      row({ id: '1' }),
      row({ id: '0', transactionId: null }),
    ]);
    expect(groups.map((group) => group.primary.id)).toEqual(['3', '1', '0']);
    expect(groups[1].entries).toHaveLength(2);
  });

  it('reconstruye el registro desde su alta y marca lo modificado', () => {
    const history = [
      row({
        id: '3',
        operation: 'UPDATE',
        newData: { name: 'C', version: 2 },
      }),
      row({ id: '2', operation: 'UPDATE', newData: { name: 'B', version: 1 } }),
      row({ id: '1', newData: { id: 'r1', name: 'A', code: 'X', version: 0 } }),
    ];
    const snapshot = reconstructRecord(history, history[1]);
    expect(snapshot?.state).toEqual({
      id: 'r1',
      name: 'B',
      code: 'X',
      version: 1,
    });
    expect(snapshot?.complete).toBe(true);
    expect([...(snapshot?.changed ?? [])]).toEqual(['name', 'version']);

    const partial = reconstructRecord(history.slice(0, 2), history[0]);
    expect(partial?.complete).toBe(false);
  });

  it('calcula los periodos y ordena las columnas', () => {
    const now = new Date('2026-12-15T12:00:00.000Z');
    expect(periodRange('7d', {}, now).from).toBe('2026-12-08T12:00:00.000Z');
    expect(periodRange('all', {}, now)).toEqual({});
    expect(sortFields(['version', 'zeta', 'id', 'created_at'])).toEqual([
      'id',
      'zeta',
      'created_at',
      'version',
    ]);
  });

  it('muestra los valores de forma legible', () => {
    expect(formatValue('active', true)).toBe('Sí');
    expect(formatValue('name', null)).toBe('—');
    expect(formatValue('created_at', '2026-12-15 10:00:00.000000')).toMatch(
      /2026/,
    );
  });
});
