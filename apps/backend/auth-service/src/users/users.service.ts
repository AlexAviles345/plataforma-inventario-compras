import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In, QueryFailedError } from 'typeorm';
import type { SystemCode } from '../access/access-matrix';
import { AuditAction, recordAudit } from '../audit/audit-log';
import { AuthDomainError, ErrorCode, type ErrorDetail } from '../common/errors';
import { currentRequestId } from '../common/request-context';
import { UserSystemEntity } from '../database/entities/user-system.entity';
import { UserEntity } from '../database/entities/user.entity';
import type { UserEventType } from '../database/entities/outbox-event.entity';
import { enqueueUserEvent } from '../events/outbox';
import { enqueueConsoleNotification } from '../notifications/console-notifications';
import { buildUserEvent, type PublicUserSnapshot } from '../events/user-event';
import { PasswordHasher } from './password-hasher';
import {
  adminScopeViolations,
  emailViolations,
  fullName,
  hasAdminRole,
  normalizeEmail,
  normalizePerson,
  passwordViolations,
  sameAssignments,
  sortAssignments,
  throwIfInvalid,
  throwIfOutsideAdminScope,
  validateAssignments,
  PERSON_FIELDS,
  PUBLIC_PERSON_FIELDS,
  type AdminScope,
  type Assignment,
  type AssignmentInput,
  type PersonFields,
  type PersonInput,
} from './user-rules';

export interface CreateUserInput extends PersonInput {
  email: string;
  givenNames: string;
  firstSurname: string;
  password: string;
  assignments: AssignmentInput[];
  consoleAccess?: boolean;
}

/** Campos omitidos se conservan; `assignments` reemplaza la lista completa. */
export interface UpdateUserInput extends PersonInput {
  expectedVersion: number;
  email?: string;
  password?: string;
  active?: boolean;
  assignments?: AssignmentInput[];
  consoleAccess?: boolean;
}

/** Filtros del catálogo: `email` busca una coincidencia exacta. */
export interface UserListFilter {
  excludeUserId?: string;
  system?: SystemCode;
  email?: string;
}

export interface BootstrapAdminInput {
  email: string;
  givenNames: string;
  firstSurname: string;
  secondSurname?: string | null;
  password: string;
}

export type BootstrapAdminResult =
  { created: true; user: UserView } | { created: false };

/** El primer administrador gestiona ambos sistemas y entra a la consola. */
const BOOTSTRAP_ASSIGNMENTS: AssignmentInput[] = [
  { system: 'INVENTORY', role: 'ADMIN' },
  { system: 'PURCHASES', role: 'ADMIN' },
];

/** Usuario ya validado y normalizado, listo para insertar. */
interface NewUser {
  email: string;
  person: PersonFields;
  passwordHash: string;
  assignments: Assignment[];
  consoleAccess: boolean;
}

export interface ActorContext {
  /** Nulo solo para el bootstrap inicial. */
  actorUserId: string | null;
  auditAction?: AuditAction;
  /**
   * Sistemas que administra el actor. Las rutas HTTP siempre lo envían; solo
   * las llamadas internas de confianza (bootstrap, pruebas) lo omiten y no
   * quedan acotadas.
   */
  adminScope?: AdminScope;
  /** Si el actor entra a la consola; solo se considera junto con `adminScope`. */
  consoleAccess?: boolean;
}

/**
 * Vista de lectura de un usuario: nunca contiene el hash. `fullName` se arma
 * con nombre(s) y apellidos; no se guarda.
 */
export interface UserView extends PersonFields {
  id: string;
  email: string;
  fullName: string;
  active: boolean;
  consoleAccess: boolean;
  version: number;
  assignments: Assignment[];
  createdAt: Date;
  updatedAt: Date;
}

export interface UserStatsView {
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
  inventoryUsers: number;
  purchasesUsers: number;
  adminUsers: number;
}

type ChangedField =
  | 'email'
  | keyof PersonFields
  | 'password'
  | 'active'
  | 'assignments'
  | 'consoleAccess';

/** Campos que forman parte del snapshot público y por lo tanto publican evento. */
const PUBLIC_FIELDS: readonly ChangedField[] = [
  'email',
  ...PUBLIC_PERSON_FIELDS,
  'active',
  'assignments',
];

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Serializa toda operación que pueda dejar de tener un ADMIN activo. */
const ACTIVE_ADMINS_LOCK = "hashtextextended('auth.active-admins', 0)";

const notFound = () =>
  new AuthDomainError(
    404,
    ErrorCode.RESOURCE_NOT_FOUND,
    'El usuario no existe',
  );

function isUniqueViolation(error: unknown, constraint: string): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const driverError = error.driverError as {
    code?: string;
    constraint?: string;
  };
  return driverError.code === '23505' && driverError.constraint === constraint;
}

function translateWriteError(error: unknown): never {
  if (isUniqueViolation(error, 'uq_users_email'))
    throw new AuthDomainError(
      409,
      ErrorCode.EMAIL_ALREADY_EXISTS,
      'Ya existe un usuario con ese email',
      [
        {
          field: 'email',
          code: ErrorCode.EMAIL_ALREADY_EXISTS,
          message: 'Ya existe un usuario con ese email',
        },
      ],
    );
  if (isUniqueViolation(error, 'uq_users_employee_number'))
    throw new AuthDomainError(
      409,
      ErrorCode.EMPLOYEE_NUMBER_ALREADY_EXISTS,
      'Ya existe un usuario con ese número de empleado',
      [
        {
          field: 'employeeNumber',
          code: ErrorCode.EMPLOYEE_NUMBER_ALREADY_EXISTS,
          message: 'Ya existe un usuario con ese número de empleado',
        },
      ],
    );
  throw error;
}

const SYSTEM_LABELS: Record<string, string> = {
  INVENTORY: 'Inventario',
  PURCHASES: 'Compras',
};
const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Administrador',
  INVENTORY_MANAGER: 'Gestor de inventario',
  PURCHASES_AGENT: 'Agente de compras',
};

/** Aviso de consola para quien recibió acceso o cambió de rol. */
function accessChangedNotification(
  userId: string,
  assignments: Assignment[],
  consoleGranted: boolean,
) {
  const access = sortAssignments(assignments)
    .map(
      ({ system, role }) =>
        `${SYSTEM_LABELS[system] ?? system} · ${ROLE_LABELS[role] ?? role}`,
    )
    .join(', ');
  return {
    userId,
    type: 'ACCESS_CHANGED',
    title: consoleGranted
      ? 'Te dieron acceso a la consola'
      : 'Tus accesos cambiaron',
    body: access
      ? `Ahora tienes: ${access}. Si una sesión se cerró, vuelve a iniciarla.`
      : 'Ya no tienes acceso a Inventario ni a Compras.',
    link: null,
  };
}

function toView(user: UserEntity, assignments: Assignment[]): UserView {
  return {
    id: user.id,
    email: user.email,
    givenNames: user.givenNames,
    firstSurname: user.firstSurname,
    secondSurname: user.secondSurname,
    fullName: fullName(user),
    phone: user.phone,
    jobTitle: user.jobTitle,
    employeeNumber: user.employeeNumber,
    active: user.active,
    consoleAccess: user.consoleAccess,
    version: user.version,
    assignments: sortAssignments(assignments),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function toSnapshot(view: UserView): PublicUserSnapshot {
  return {
    userId: view.id,
    email: view.email,
    givenNames: view.givenNames,
    firstSurname: view.firstSurname,
    secondSurname: view.secondSurname,
    active: view.active,
    assignments: view.assignments,
  };
}

const toAssignments = (rows: UserSystemEntity[]): Assignment[] =>
  rows.map((row) => ({ system: row.systemCode, role: row.role }));

@Injectable()
export class UsersService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly hasher: PasswordHasher,
  ) {}

  /**
   * Página ordenada por email. Puede excluir al administrador en sesión,
   * limitarse a quienes tienen acceso a un sistema o buscar un email exacto.
   */
  async listUsers(
    page: number,
    limit: number,
    filter: UserListFilter = {},
  ): Promise<{ items: UserView[]; total: number }> {
    const manager = this.dataSource.manager;
    const query = manager
      .createQueryBuilder(UserEntity, 'account')
      .orderBy('account.email', 'ASC')
      .skip((page - 1) * limit)
      .take(limit);
    if (filter.excludeUserId)
      query.andWhere('account.id <> :excludeUserId', {
        excludeUserId: filter.excludeUserId,
      });
    if (filter.email !== undefined)
      query.andWhere('account.email = :email', {
        email: normalizeEmail(filter.email),
      });
    if (filter.system)
      query.andWhere(
        'EXISTS (SELECT 1 FROM user_systems us WHERE us.user_id = account.id AND us.system_code = :system)',
        { system: filter.system },
      );
    const [users, total] = await query.getManyAndCount();
    const rows =
      users.length === 0
        ? []
        : await manager.find(UserSystemEntity, {
            where: { userId: In(users.map((user) => user.id)) },
          });
    const byUser = new Map<string, Assignment[]>();
    for (const row of rows)
      byUser.set(row.userId, [
        ...(byUser.get(row.userId) ?? []),
        { system: row.systemCode, role: row.role },
      ]);
    return {
      items: users.map((user) => toView(user, byUser.get(user.id) ?? [])),
      total,
    };
  }

  /** Con `system`, un usuario sin acceso a ese sistema se trata como inexistente. */
  async findById(id: string, system?: SystemCode): Promise<UserView> {
    if (!UUID_PATTERN.test(id)) throw notFound();
    const view = await this.loadView(this.dataSource.manager, id);
    if (
      !view ||
      (system && !view.assignments.some((item) => item.system === system))
    )
      throw notFound();
    return view;
  }

  async changeOwnPassword(
    id: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    throwIfInvalid(passwordViolations(newPassword, 'newPassword'));
    const passwordHash = await this.hasher.hash(newPassword);
    await this.dataSource.transaction(async (manager) => {
      // El hash se lee bajo el mismo bloqueo que la escritura: dos cambios
      // concurrentes no pueden aceptar ambos la contraseña anterior.
      const user = await manager
        .createQueryBuilder(UserEntity, 'user')
        .addSelect('user.passwordHash')
        .where('user.id = :id', { id })
        .setLock('pessimistic_write')
        .getOne();
      if (!user?.active)
        throw new AuthDomainError(
          401,
          ErrorCode.INVALID_TOKEN,
          'Token inválido o expirado',
        );
      if (!(await this.hasher.verify(user.passwordHash, currentPassword)))
        throwIfInvalid([
          {
            field: 'currentPassword',
            code: 'INVALID_CURRENT_PASSWORD',
            message: 'La contraseña actual es incorrecta',
          },
        ]);
      await manager.update(
        UserEntity,
        { id },
        {
          passwordHash,
          version: () => 'version + 1',
          updatedAt: () => 'now()',
        },
      );
      await this.revokeRefreshSessions(manager, id);
      await recordAudit(manager, {
        actorUserId: id,
        action: AuditAction.USER_UPDATED,
        targetType: 'USER',
        targetKey: id,
        targetVersion: user.version + 1,
        requestId: currentRequestId() ?? randomUUID(),
        details: { changes: ['password'], selfService: true },
      });
    });
  }

  async getStats(): Promise<UserStatsView> {
    const [row] = await this.dataSource.query<
      {
        total_users: number;
        active_users: number;
        inactive_users: number;
        inventory_users: number;
        purchases_users: number;
        admin_users: number;
      }[]
    >(`
      SELECT
        COUNT(*)::int AS total_users,
        COUNT(*) FILTER (WHERE u.active = true)::int AS active_users,
        COUNT(*) FILTER (WHERE u.active = false)::int AS inactive_users,
        COUNT(*) FILTER (
          WHERE u.active = true AND EXISTS (
            SELECT 1 FROM user_systems us
            WHERE us.user_id = u.id AND us.system_code = 'INVENTORY'
          )
        )::int AS inventory_users,
        COUNT(*) FILTER (
          WHERE u.active = true AND EXISTS (
            SELECT 1 FROM user_systems us
            WHERE us.user_id = u.id AND us.system_code = 'PURCHASES'
          )
        )::int AS purchases_users,
        COUNT(*) FILTER (
          WHERE u.active = true AND EXISTS (
            SELECT 1 FROM user_systems us
            WHERE us.user_id = u.id AND us.role = 'ADMIN'
          )
        )::int AS admin_users
      FROM users u
    `);

    return {
      totalUsers: Number(row?.total_users ?? 0),
      activeUsers: Number(row?.active_users ?? 0),
      inactiveUsers: Number(row?.inactive_users ?? 0),
      inventoryUsers: Number(row?.inventory_users ?? 0),
      purchasesUsers: Number(row?.purchases_users ?? 0),
      adminUsers: Number(row?.admin_users ?? 0),
    };
  }

  /**
   * Crea usuario + asignaciones (`version` 1) junto con su auditoría y el
   * evento `UserCreated` en una sola transacción.
   */
  async createUser(
    input: CreateUserInput,
    actor: ActorContext,
  ): Promise<UserView> {
    const user = await this.prepareNewUser(input);
    if (actor.adminScope)
      throwIfOutsideAdminScope(
        adminScopeViolations({
          scope: actor.adminScope,
          current: [],
          next: user.assignments,
          accountFieldsChanged: false,
          console: {
            actor: actor.consoleAccess ?? false,
            current: false,
            next: user.consoleAccess,
          },
        }),
      );
    const correlationId = currentRequestId() ?? randomUUID();
    try {
      return await this.dataSource.transaction((manager) =>
        this.insertNewUser(manager, user, {
          action: actor.auditAction ?? AuditAction.USER_CREATED,
          actorUserId: actor.actorUserId,
          correlationId,
          details: {
            assignments: user.assignments,
            consoleAccess: user.consoleAccess,
          },
        }),
      );
    } catch (error) {
      translateWriteError(error);
    }
  }

  /**
   * Crea el primer ADMIN (ADMIN en ambos sistemas) solo si no existe ningún
   * ADMIN activo. Idempotente: nunca modifica, recrea ni reactiva usuarios
   * existentes. Usa el mismo candado que la protección del último ADMIN, así
   * que dos bootstraps simultáneos no crean dos administradores.
   */
  async bootstrapAdmin(
    input: BootstrapAdminInput,
  ): Promise<BootstrapAdminResult> {
    const user = await this.prepareNewUser({
      ...input,
      assignments: BOOTSTRAP_ASSIGNMENTS,
      consoleAccess: true,
    });
    const correlationId = currentRequestId() ?? randomUUID();
    try {
      return await this.dataSource.transaction(async (manager) => {
        await this.lockActiveAdmins(manager);
        if (await this.activeAdminExists(manager))
          return { created: false } as const;
        const view = await this.insertNewUser(manager, user, {
          action: AuditAction.BOOTSTRAP_ADMIN,
          actorUserId: null,
          correlationId,
          details: {
            source: 'cli',
            assignments: user.assignments,
            consoleAccess: true,
          },
        });
        return { created: true, user: view } as const;
      });
    } catch (error) {
      translateWriteError(error);
    }
  }

  /** Lectura sin candado, solo orientativa (la decisión se toma con candado). */
  hasActiveAdmin(): Promise<boolean> {
    return this.activeAdminExists(this.dataSource.manager);
  }

  /** Valida y calcula el hash antes de abrir la transacción (Argon2 es costoso). */
  private async prepareNewUser(input: CreateUserInput): Promise<NewUser> {
    const email = normalizeEmail(input.email);
    const { person, details: personDetails } = normalizePerson(input, {
      required: true,
    });
    const { assignments, details } = validateAssignments(input.assignments);
    throwIfInvalid([
      ...emailViolations(email),
      ...personDetails,
      ...passwordViolations(input.password),
      ...details,
    ]);
    const passwordHash = await this.hasher.hash(input.password);
    return {
      email,
      person: {
        givenNames: person.givenNames ?? '',
        firstSurname: person.firstSurname ?? '',
        secondSurname: person.secondSurname ?? null,
        phone: person.phone ?? null,
        jobTitle: person.jobTitle ?? null,
        employeeNumber: person.employeeNumber ?? null,
      },
      passwordHash,
      assignments,
      consoleAccess: input.consoleAccess ?? false,
    };
  }

  private async insertNewUser(
    manager: EntityManager,
    user: NewUser,
    audit: {
      action: AuditAction;
      actorUserId: string | null;
      correlationId: string;
      details: Record<string, unknown>;
    },
  ): Promise<UserView> {
    const { email, person, passwordHash, assignments, consoleAccess } = user;
    const { id } = await manager
      .insert(UserEntity, { email, ...person, passwordHash, consoleAccess })
      .then((result) => result.identifiers[0] as { id: string });
    if (assignments.length > 0)
      await manager.insert(
        UserSystemEntity,
        assignments.map(({ system, role }) => ({
          userId: id,
          systemCode: system,
          role,
        })),
      );

    const view = await this.loadView(manager, id);
    if (!view) throw new Error('El usuario recién creado no es visible');
    await this.recordChange(manager, view, {
      eventType: 'UserCreated',
      ...audit,
    });
    return view;
  }

  /**
   * Aplica los campos presentes con control optimista (`expectedVersion`). Un
   * cambio incrementa `version` una sola vez; si afecta al snapshot público
   * también publica `UserUpdated`. Sin cambios reales no escribe nada.
   */
  async updateUser(
    id: string,
    input: UpdateUserInput,
    actor: ActorContext,
  ): Promise<UserView> {
    const violations: ErrorDetail[] = [];
    if (
      !Number.isSafeInteger(input.expectedVersion) ||
      input.expectedVersion < 1
    )
      violations.push({
        field: 'expectedVersion',
        code: 'INVALID_VERSION',
        message: 'Debe ser un entero mayor o igual a 1',
      });
    const email =
      input.email === undefined ? undefined : normalizeEmail(input.email);
    if (email !== undefined) violations.push(...emailViolations(email));
    const { person, details: personDetails } = normalizePerson(input, {
      required: false,
    });
    violations.push(...personDetails);
    if (input.password !== undefined)
      violations.push(...passwordViolations(input.password));
    let assignments: Assignment[] | undefined;
    if (input.assignments !== undefined) {
      const result = validateAssignments(input.assignments);
      assignments = result.assignments;
      violations.push(...result.details);
    }
    throwIfInvalid(violations);
    if (!UUID_PATTERN.test(id)) throw notFound();

    const passwordHash =
      input.password === undefined
        ? undefined
        : await this.hasher.hash(input.password);
    const correlationId = currentRequestId() ?? randomUUID();

    try {
      return await this.dataSource.transaction(async (manager) => {
        // Bloqueo de fila: las escrituras concurrentes al mismo usuario se
        // serializan y la comparación de versión es fiable.
        const user = await manager.findOne(UserEntity, {
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!user) throw notFound();
        if (user.version !== input.expectedVersion)
          throw new AuthDomainError(
            409,
            ErrorCode.VERSION_CONFLICT,
            'El recurso fue modificado por otra operación',
          );

        const current = toAssignments(
          await manager.find(UserSystemEntity, { where: { userId: id } }),
        );
        const nextPerson: PersonFields = {
          givenNames: person.givenNames ?? user.givenNames,
          firstSurname: person.firstSurname ?? user.firstSurname,
          secondSurname:
            person.secondSurname === undefined
              ? user.secondSurname
              : person.secondSurname,
          phone: person.phone === undefined ? user.phone : person.phone,
          jobTitle:
            person.jobTitle === undefined ? user.jobTitle : person.jobTitle,
          employeeNumber:
            person.employeeNumber === undefined
              ? user.employeeNumber
              : person.employeeNumber,
        };
        const next = {
          email: email ?? user.email,
          active: input.active ?? user.active,
          assignments: assignments ?? current,
          consoleAccess: input.consoleAccess ?? user.consoleAccess,
        };
        const changes: ChangedField[] = [];
        if (next.email !== user.email) changes.push('email');
        for (const field of PERSON_FIELDS)
          if (nextPerson[field] !== user[field]) changes.push(field);
        if (passwordHash !== undefined) changes.push('password');
        if (next.active !== user.active) changes.push('active');
        if (!sameAssignments(next.assignments, current))
          changes.push('assignments');
        if (next.consoleAccess !== user.consoleAccess)
          changes.push('consoleAccess');
        if (changes.length === 0) return toView(user, current);

        if (actor.adminScope)
          throwIfOutsideAdminScope(
            adminScopeViolations({
              scope: actor.adminScope,
              current,
              next: next.assignments,
              accountFieldsChanged: changes.some(
                (change) =>
                  change !== 'assignments' && change !== 'consoleAccess',
              ),
              console: {
                actor: actor.consoleAccess ?? false,
                current: user.consoleAccess,
                next: next.consoleAccess,
              },
            }),
          );

        const wasActiveAdmin = user.active && hasAdminRole(current);
        const staysActiveAdmin = next.active && hasAdminRole(next.assignments);
        if (wasActiveAdmin && !staysActiveAdmin)
          await this.ensureAnotherActiveAdmin(manager, id);

        if (actor.actorUserId !== null && actor.actorUserId === id)
          throw new AuthDomainError(
            403,
            ErrorCode.FORBIDDEN,
            'No puedes modificar tu propia cuenta desde la administración de usuarios',
          );

        await manager.update(
          UserEntity,
          { id },
          {
            email: next.email,
            ...nextPerson,
            active: next.active,
            consoleAccess: next.consoleAccess,
            ...(passwordHash === undefined ? {} : { passwordHash }),
            version: () => 'version + 1',
            updatedAt: () => 'now()',
          },
        );
        if (changes.includes('assignments'))
          await this.replaceAssignments(manager, id, current, next.assignments);

        if (changes.includes('password') || changes.includes('active')) {
          await this.revokeRefreshSessions(manager, id);
        } else if (changes.includes('assignments')) {
          const currentBySystem = new Map(
            current.map((assignment) => [assignment.system, assignment.role]),
          );
          const nextBySystem = new Map(
            next.assignments.map((assignment) => [
              assignment.system,
              assignment.role,
            ]),
          );
          const affectedSystems = [
            ...new Set([
              ...current.map((assignment) => assignment.system),
              ...next.assignments.map((assignment) => assignment.system),
            ]),
          ].filter(
            (system) =>
              currentBySystem.get(system) !== nextBySystem.get(system),
          );
          await this.revokeRefreshSessions(manager, id, affectedSystems);
        }

        const view = await this.loadView(manager, id);
        if (!view) throw notFound();
        const publicChange = changes.some((field) =>
          PUBLIC_FIELDS.includes(field),
        );
        if (
          next.active &&
          next.consoleAccess &&
          (changes.includes('assignments') || changes.includes('consoleAccess'))
        )
          await enqueueConsoleNotification(
            manager,
            accessChangedNotification(
              id,
              next.assignments,
              !user.consoleAccess,
            ),
          );
        await this.recordChange(manager, view, {
          eventType: publicChange ? 'UserUpdated' : null,
          action: actor.auditAction ?? AuditAction.USER_UPDATED,
          actorUserId: actor.actorUserId,
          correlationId,
          details: {
            changes,
            ...(changes.includes('active') ? { active: next.active } : {}),
            ...(changes.includes('assignments')
              ? { assignments: next.assignments }
              : {}),
            ...(changes.includes('consoleAccess')
              ? { consoleAccess: next.consoleAccess }
              : {}),
          },
        });
        return view;
      });
    } catch (error) {
      translateWriteError(error);
    }
  }

  /**
   * Toma un candado de transacción global antes de contar: dos operaciones que
   * retiran administradores a la vez se ejecutan en serie y la segunda ve el
   * resultado confirmado de la primera.
   */
  private async ensureAnotherActiveAdmin(
    manager: EntityManager,
    userId: string,
  ): Promise<void> {
    await this.lockActiveAdmins(manager);
    if (!(await this.activeAdminExists(manager, userId)))
      throw new AuthDomainError(
        409,
        ErrorCode.LAST_ACTIVE_ADMIN,
        'No se puede desactivar ni retirar el rol al último administrador activo',
      );
  }

  /** Se libera solo al terminar la transacción. */
  private async lockActiveAdmins(manager: EntityManager): Promise<void> {
    await manager.query(`SELECT pg_advisory_xact_lock(${ACTIVE_ADMINS_LOCK})`);
  }

  private async activeAdminExists(
    manager: EntityManager,
    excludeUserId?: string,
  ): Promise<boolean> {
    const [{ found }] = await manager.query<{ found: boolean }[]>(
      `SELECT EXISTS (
         SELECT 1 FROM users u
         JOIN user_systems us ON us.user_id = u.id
         WHERE u.active AND us.role = 'ADMIN'
           AND ($1::uuid IS NULL OR u.id <> $1::uuid)
       ) AS found`,
      [excludeUserId ?? null],
    );
    return found;
  }

  private async replaceAssignments(
    manager: EntityManager,
    userId: string,
    current: Assignment[],
    next: Assignment[],
  ): Promise<void> {
    const nextBySystem = new Map(next.map((a) => [a.system, a.role]));
    const currentBySystem = new Map(current.map((a) => [a.system, a.role]));

    const removed = current
      .filter((a) => !nextBySystem.has(a.system))
      .map((a) => a.system);
    if (removed.length > 0)
      await manager.delete(UserSystemEntity, {
        userId,
        systemCode: In(removed),
      });

    for (const { system, role } of next) {
      const previous = currentBySystem.get(system);
      if (previous === undefined)
        await manager.insert(UserSystemEntity, {
          userId,
          systemCode: system,
          role,
        });
      else if (previous !== role)
        await manager.update(
          UserSystemEntity,
          { userId, systemCode: system },
          { role, updatedAt: () => 'now()' },
        );
    }
  }

  private async revokeRefreshSessions(
    manager: EntityManager,
    userId: string,
    systems?: SystemCode[],
  ): Promise<void> {
    await manager.query(
      `UPDATE refresh_sessions
          SET revoked_at = COALESCE(revoked_at, now())
        WHERE user_id = $1
          AND ($2::varchar[] IS NULL OR system_code = ANY($2::varchar[]))`,
      [userId, systems?.length ? systems : null],
    );
  }

  private async recordChange(
    manager: EntityManager,
    view: UserView,
    change: {
      eventType: UserEventType | null;
      action: AuditAction;
      actorUserId: string | null;
      correlationId: string;
      details: Record<string, unknown>;
    },
  ): Promise<void> {
    if (change.eventType)
      await enqueueUserEvent(
        manager,
        buildUserEvent({
          eventType: change.eventType,
          snapshot: toSnapshot(view),
          entityVersion: view.version,
          correlationId: change.correlationId,
          occurredAt: new Date(),
        }),
      );
    await recordAudit(manager, {
      actorUserId: change.actorUserId,
      action: change.action,
      targetType: 'USER',
      targetKey: view.id,
      targetVersion: view.version,
      requestId: change.correlationId,
      details: change.details,
    });
  }

  private async loadView(
    manager: EntityManager,
    id: string,
  ): Promise<UserView | null> {
    const user = await manager.findOne(UserEntity, { where: { id } });
    if (!user) return null;
    const rows = await manager.find(UserSystemEntity, {
      where: { userId: id },
    });
    return toView(user, toAssignments(rows));
  }
}
