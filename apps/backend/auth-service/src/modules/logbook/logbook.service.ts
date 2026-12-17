import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { ListLogbookQueryDto, LogbookEntryDto } from './dto/logbook.dto';

interface LogbookRow {
  id: string;
  source: LogbookEntryDto['source'];
  module: string;
  entity: string | null;
  affected_table: string | null;
  operation: string | null;
  record_id: string | null;
  action: string;
  description: string | null;
  transaction_id: string | null;
  request_id: string | null;
  previous_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  user_application: string | null;
  user_role: string | null;
  db_user: string;
  ip: string | null;
  user_agent: string | null;
  is_successful: boolean;
  error_message: string | null;
  created_at: Date;
  full_name: string | null;
  email: string | null;
  total: string;
}

/** Consulta de la bitácora: más reciente primero y con filtros combinables. */
@Injectable()
export class LogbookService {
  constructor(private readonly dataSource: DataSource) {}

  async list(
    query: ListLogbookQueryDto,
  ): Promise<{ items: LogbookEntryDto[]; total: number }> {
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (condition: string, value: unknown) => {
      params.push(value);
      where.push(condition.replaceAll('?', `$${params.length}`));
    };
    if (query.from) add('l.created_at >= ?', query.from);
    if (query.to) add('l.created_at <= ?', query.to);
    if (query.source) add('l.source = ?', query.source);
    if (query.action) add('l.action = ?', query.action);
    if (query.module) add('l.module = ?', query.module);
    if (query.userId) add('l.user_application = ?', query.userId);
    if (query.table) add('l.affected_table = ?', query.table);
    if (query.recordId) {
      // Las asignaciones usan «usuario:SISTEMA»: el id de un usuario trae también sus accesos.
      params.push(query.recordId, `${escapeLike(query.recordId)}:%`);
      where.push(
        `(l.record_id = $${params.length - 1} OR l.record_id LIKE $${params.length})`,
      );
    }
    if (query.requestId) add('l.request_id = ?', query.requestId);
    if (query.operationOf)
      // Una operación son todas las filas de su transacción (o solo la entrada).
      add(
        `(l.id = ? OR l.transaction_id = (
           SELECT o.transaction_id FROM logbook o WHERE o.id = ?))`,
        query.operationOf,
      );
    if (query.success !== undefined) add('l.is_successful = ?', query.success);
    if (query.search)
      add(
        `(l.description ILIKE ? OR u.email ILIKE ?)`,
        `%${escapeLike(query.search)}%`,
      );

    params.push(query.limit, (query.page - 1) * query.limit);
    const rows = await this.dataSource.query<LogbookRow[]>(
      `SELECT l.id::text, l.source, l.module, l.entity, l.affected_table,
              l.operation, l.record_id, l.action, l.description,
              l.transaction_id, l.request_id, l.previous_data, l.new_data,
              l.user_application, l.user_role, l.db_user, l.ip, l.user_agent,
              l.is_successful, l.error_message, l.created_at,
              concat_ws(' ', u.given_names, u.first_surname, u.second_surname)
                AS full_name,
              u.email,
              count(*) OVER () AS total
         FROM logbook l
         LEFT JOIN users u ON u.id::text = l.user_application
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY l.created_at DESC, l.id DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return {
      items: rows.map(toEntry),
      total: rows.length ? Number(rows[0].total) : 0,
    };
  }
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function toEntry(row: LogbookRow): LogbookEntryDto {
  return {
    id: row.id,
    source: row.source,
    module: row.module,
    entity: row.entity,
    affectedTable: row.affected_table,
    operation: row.operation,
    recordId: row.record_id,
    action: row.action,
    description: row.description,
    transactionId: row.transaction_id,
    requestId: row.request_id,
    previousData: row.previous_data,
    newData: row.new_data,
    user: row.user_application
      ? {
          id: row.user_application,
          fullName: row.full_name || null,
          email: row.email,
        }
      : null,
    userRole: row.user_role,
    dbUser: row.db_user,
    ip: row.ip,
    userAgent: row.user_agent,
    isSuccessful: row.is_successful,
    errorMessage: row.error_message,
    createdAt: row.created_at.toISOString(),
  };
}
