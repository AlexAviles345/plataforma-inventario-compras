import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Server } from 'node:http';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { createAuthApplication } from '../src/bootstrap';
import {
  UsersService,
  type UserView,
} from '../src/modules/users/services/users.service';

const PASSWORD = 'Admin-Seguro-2026';

interface Envelope<T = unknown> {
  error: boolean;
  statusCode: number;
  code?: string;
  message: string;
  data: T;
  meta?: { page: number; limit: number; total: number; totalPages: number };
  details?: { field?: string; code: string; message: string }[];
}

interface UserBody {
  id: string;
  email: string;
  givenNames: string;
  firstSurname: string;
  secondSurname: string | null;
  fullName: string;
  phone: string | null;
  jobTitle: string | null;
  employeeNumber: string | null;
  active: boolean;
  consoleAccess: boolean;
  version: number;
  assignments: { system: string; role: string }[];
  createdAt: string;
  updatedAt: string;
}

type LogbookPage = {
  action: string;
  newData: Record<string, unknown> | null;
  [field: string]: unknown;
}[];

const body = <T = unknown>(response: request.Response) =>
  response.body as Envelope<T>;

const fields = (response: request.Response) =>
  (body(response).details ?? []).map(({ field, code }) => `${field}:${code}`);

describe('Admin endpoints (HTTP)', () => {
  let app: NestExpressApplication;
  let server: Server;
  let users: UsersService;
  let dataSource: DataSource;
  let admin: UserView;
  let adminToken: string;
  let managerToken: string;

  const login = async (email: string, system = 'INVENTORY') => {
    const response = await request(server)
      .post('/api/auth/login')
      .send({ email, password: PASSWORD, system });
    expect(response.status).toBe(200);
    return body<{ accessToken: string }>(response).data.accessToken;
  };

  const as = (token: string) => ({
    get: (url: string) =>
      request(server).get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string) =>
      request(server).post(url).set('Authorization', `Bearer ${token}`),
    put: (url: string) =>
      request(server).put(url).set('Authorization', `Bearer ${token}`),
  });

  const newUser = (overrides: Record<string, unknown> = {}) => ({
    email: 'nuevo@techdistribution.com',
    givenNames: 'Usuario',
    firstSurname: 'Nuevo',
    password: PASSWORD,
    assignments: [{ system: 'PURCHASES', role: 'PURCHASES_AGENT' }],
    ...overrides,
  });

  beforeAll(async () => {
    app = await createAuthApplication(AppModule);
    await app.init();
    server = app.getHttpServer();
    users = app.get(UsersService);
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    admin = await users.createUser(
      {
        email: 'admin@techdistribution.com',
        givenNames: 'Administrador',
        firstSurname: 'Prueba',
        password: PASSWORD,
        assignments: [
          { system: 'INVENTORY', role: 'ADMIN' },
          { system: 'PURCHASES', role: 'ADMIN' },
        ],
        consoleAccess: true,
      },
      { actorUserId: null },
    );
    await users.createUser(
      {
        email: 'gestor@techdistribution.com',
        givenNames: 'Gestor',
        firstSurname: 'Prueba',
        password: PASSWORD,
        assignments: [{ system: 'INVENTORY', role: 'INVENTORY_MANAGER' }],
      },
      { actorUserId: null },
    );
    adminToken = await login('admin@techdistribution.com');
    managerToken = await login('gestor@techdistribution.com');
  });

  afterEach(async () => {
    await dataSource.query(
      'TRUNCATE users, user_systems, logbook, outbox_events CASCADE',
    );
    await dataSource.query(
      'UPDATE systems SET access_token_ttl_seconds = 900, version = 1',
    );
  });

  afterAll(async () => {
    await app?.close();
  });

  describe.each([
    ['POST', '/api/auth/users'],
    ['GET', '/api/auth/users'],
    ['GET', '/api/auth/users/stats'],
    ['GET', `/api/auth/users/${randomUUID()}`],
    ['PUT', `/api/auth/users/${randomUUID()}`],
  ])('%s %s', (method, url) => {
    const call = () =>
      method === 'GET'
        ? request(server).get(url)
        : method === 'POST'
          ? request(server).post(url).send({})
          : request(server).put(url).send({});

    it('requires a token', async () => {
      const response = await call();
      expect(response.status).toBe(401);
      expect(body(response).code).toBe('AUTHENTICATION_REQUIRED');
    });

    it('forbids non-admin tokens', async () => {
      const response = await call().set(
        'Authorization',
        `Bearer ${managerToken}`,
      );
      expect(response.status).toBe(403);
      expect(body(response).code).toBe('FORBIDDEN');
    });
  });

  describe('POST /api/auth/users', () => {
    it('creates the user, returns 201 with Location and audits the admin as actor', async () => {
      const response = await as(adminToken)
        .post('/api/auth/users')
        .send(newUser({ email: ' Nuevo@TechDistribution.com ' }));

      expect(response.status).toBe(201);
      const created = body<UserBody>(response);
      expect(created).toMatchObject({
        error: false,
        statusCode: 201,
        message: 'Usuario creado exitosamente',
        data: {
          email: 'nuevo@techdistribution.com',
          givenNames: 'Usuario',
          firstSurname: 'Nuevo',
          secondSurname: null,
          fullName: 'Usuario Nuevo',
          phone: null,
          jobTitle: null,
          employeeNumber: null,
          active: true,
          version: 1,
          assignments: [{ system: 'PURCHASES', role: 'PURCHASES_AGENT' }],
        },
      });
      expect(response.headers.location).toBe(
        `/api/auth/users/${created.data.id}`,
      );
      expect(Object.keys(created.data).sort()).toEqual([
        'active',
        'assignments',
        'consoleAccess',
        'createdAt',
        'email',
        'employeeNumber',
        'firstSurname',
        'fullName',
        'givenNames',
        'id',
        'jobTitle',
        'phone',
        'secondSurname',
        'updatedAt',
        'version',
      ]);

      const [entry] = await dataSource.query<
        {
          source: string;
          action: string;
          user_application: string;
          user_role: string;
          request_id: string;
          new_data: Record<string, unknown>;
        }[]
      >(
        `SELECT source, action, user_application, user_role, request_id, new_data
           FROM logbook
          WHERE affected_table = 'users' AND operation = 'INSERT' AND record_id = $1`,
        [created.data.id],
      );
      expect(entry).toMatchObject({
        source: 'SYSTEM',
        action: 'USER_CREATED',
        user_application: admin.id,
        request_id: response.headers['x-request-id'],
      });
      expect(entry.new_data.password_hash).toBe('[protegido]');
    });

    it('reports DTO and domain validation with client paths', async () => {
      const response = await as(adminToken)
        .post('/api/auth/users')
        .send(
          newUser({
            givenNames: undefined,
            phone: 52,
            assignments: [{ system: 'INVENTORY', role: 7 }],
          }),
        );
      expect(response.status).toBe(400);
      expect(fields(response)).toEqual(
        expect.arrayContaining([
          'givenNames:IS_STRING',
          'phone:IS_STRING',
          'assignments[0].role:IS_STRING',
        ]),
      );

      const domain = await as(adminToken)
        .post('/api/auth/users')
        .send(
          newUser({
            email: 'no-es-email',
            password: 'qwertyuiop',
            assignments: [{ system: 'INVENTORY', role: 'PURCHASES_AGENT' }],
          }),
        );
      expect(domain.status).toBe(400);
      expect(fields(domain)).toEqual([
        'email:INVALID_EMAIL',
        'password:COMMON_PASSWORD',
        'assignments[0].role:ROLE_NOT_ALLOWED_FOR_SYSTEM',
      ]);
      expect(JSON.stringify(domain.body)).not.toContain('qwertyuiop');
    });

    it('rejects undeclared fields such as passwordHash or version', async () => {
      const response = await as(adminToken)
        .post('/api/auth/users')
        .send(newUser({ passwordHash: 'x', version: 9 }));
      expect(response.status).toBe(400);
      expect(fields(response)).toEqual([
        'passwordHash:UNKNOWN_FIELD',
        'version:UNKNOWN_FIELD',
      ]);
    });

    it('rejects a duplicated email with 409', async () => {
      const response = await as(adminToken)
        .post('/api/auth/users')
        .send(newUser({ email: 'GESTOR@techdistribution.com' }));
      expect(response.status).toBe(409);
      expect(body(response).code).toBe('EMAIL_ALREADY_EXISTS');
    });

    it('stores the person data and rejects a duplicated employee number', async () => {
      const response = await as(adminToken)
        .post('/api/auth/users')
        .send(
          newUser({
            givenNames: ' María   Fernanda ',
            secondSurname: 'Hernández',
            phone: '+52 777 123 4567',
            jobTitle: 'Jefa de almacén',
            employeeNumber: 'emp-0042',
          }),
        );
      expect(response.status).toBe(201);
      expect(body<UserBody>(response).data).toMatchObject({
        givenNames: 'María Fernanda',
        firstSurname: 'Nuevo',
        secondSurname: 'Hernández',
        fullName: 'María Fernanda Nuevo Hernández',
        phone: '+52 777 123 4567',
        jobTitle: 'Jefa de almacén',
        employeeNumber: 'EMP-0042',
      });

      const duplicated = await as(adminToken)
        .post('/api/auth/users')
        .send(
          newUser({
            email: 'otro@techdistribution.com',
            employeeNumber: 'EMP-0042',
          }),
        );
      expect(duplicated.status).toBe(409);
      expect(body(duplicated).code).toBe('EMPLOYEE_NUMBER_ALREADY_EXISTS');
      expect(fields(duplicated)).toEqual([
        'employeeNumber:EMPLOYEE_NUMBER_ALREADY_EXISTS',
      ]);
    });
  });

  describe('GET /api/auth/users', () => {
    it('paginates by email, excludes the authenticated admin and never exposes the hash', async () => {
      for (const name of ['carla', 'beto', 'diana'])
        await users.createUser(
          {
            email: `${name}@techdistribution.com`,
            givenNames: name,
            firstSurname: 'Prueba',
            password: PASSWORD,
            assignments: [],
          },
          { actorUserId: admin.id },
        );

      const first = await as(adminToken).get('/api/auth/users?page=1&limit=2');
      expect(first.status).toBe(200);
      expect(body(first).meta).toEqual({
        page: 1,
        limit: 2,
        total: 4,
        totalPages: 2,
      });
      expect(body<UserBody[]>(first).data.map((u) => u.email)).toEqual([
        'beto@techdistribution.com',
        'carla@techdistribution.com',
      ]);

      const last = await as(adminToken).get('/api/auth/users?page=2&limit=2');
      expect(body<UserBody[]>(last).data.map((u) => u.email)).toEqual([
        'diana@techdistribution.com',
        'gestor@techdistribution.com',
      ]);
      expect(JSON.stringify([first.body, last.body])).not.toMatch(
        /argon2|password/i,
      );
    });

    it('uses page 1 and limit 20 by default and validates the query', async () => {
      const response = await as(adminToken).get('/api/auth/users');
      expect(body(response).meta).toMatchObject({ page: 1, limit: 20 });
      const invalid = await as(adminToken).get('/api/auth/users?limit=101');
      expect(invalid.status).toBe(400);
      expect(fields(invalid)).toEqual(['limit:MAX']);
    });
  });

  describe('GET /api/auth/users/stats', () => {
    it('returns aggregated counts for users and system assignments', async () => {
      const response = await as(adminToken).get('/api/auth/users/stats');
      expect(response.status).toBe(200);
      expect(body(response).data).toEqual({
        totalUsers: 2,
        activeUsers: 2,
        inactiveUsers: 0,
        inventoryUsers: 2,
        purchasesUsers: 1,
        adminUsers: 1,
      });
    });
  });

  describe('GET /api/auth/users/:id', () => {
    it('returns the user', async () => {
      const response = await as(adminToken).get(`/api/auth/users/${admin.id}`);
      expect(response.status).toBe(200);
      expect(body<UserBody>(response).data).toMatchObject({
        id: admin.id,
        email: 'admin@techdistribution.com',
      });
    });

    it.each([randomUUID(), 'no-es-uuid'])('returns 404 for %p', async (id) => {
      const response = await as(adminToken).get(`/api/auth/users/${id}`);
      expect(response.status).toBe(404);
      expect(body(response).code).toBe('RESOURCE_NOT_FOUND');
    });
  });

  describe('PUT /api/auth/users/:id', () => {
    const put = (id: string, payload: Record<string, unknown>) =>
      as(adminToken).put(`/api/auth/users/${id}`).send(payload);

    it('updates with expectedVersion and returns the new version', async () => {
      const created = await users.createUser(newUser(), { actorUserId: null });
      const response = await put(created.id, {
        expectedVersion: 1,
        givenNames: 'Renombrado',
        phone: '777 100 2000',
        assignments: [
          { system: 'PURCHASES', role: 'PURCHASES_AGENT' },
          { system: 'INVENTORY', role: 'INVENTORY_MANAGER' },
        ],
      });
      expect(response.status).toBe(200);
      expect(body(response)).toMatchObject({
        message: 'Usuario actualizado exitosamente',
        data: {
          givenNames: 'Renombrado',
          fullName: 'Renombrado Nuevo',
          phone: '777 100 2000',
          version: 2,
          assignments: [
            { system: 'INVENTORY', role: 'INVENTORY_MANAGER' },
            { system: 'PURCHASES', role: 'PURCHASES_AGENT' },
          ],
        },
      });
    });

    it('answers a stale version with 409 VERSION_CONFLICT', async () => {
      const created = await users.createUser(newUser(), { actorUserId: null });
      await put(created.id, { expectedVersion: 1, active: false });
      const response = await put(created.id, {
        expectedVersion: 1,
        active: true,
      });
      expect(response.status).toBe(409);
      expect(body(response).code).toBe('VERSION_CONFLICT');
    });

    it('refuses to deactivate the last active ADMIN', async () => {
      const response = await put(admin.id, {
        expectedVersion: 1,
        active: false,
      });
      expect(response.status).toBe(409);
      expect(body(response).code).toBe('LAST_ACTIVE_ADMIN');
    });

    it.each<[string, Record<string, unknown>, string[]]>([
      [
        'a missing expectedVersion',
        { active: false },
        ['expectedVersion:IS_INT', 'expectedVersion:MIN'],
      ],
      [
        'a string boolean',
        { expectedVersion: 1, active: 'false' },
        ['active:IS_BOOLEAN'],
      ],
      [
        'three assignments',
        {
          expectedVersion: 1,
          assignments: [
            { system: 'INVENTORY', role: 'ADMIN' },
            { system: 'PURCHASES', role: 'ADMIN' },
            { system: 'INVENTORY', role: 'ADMIN' },
          ],
        },
        ['assignments:ARRAY_MAX_SIZE'],
      ],
    ])('rejects %s with 400', async (_case, payload, expected) => {
      const response = await put(admin.id, payload);
      expect(response.status).toBe(400);
      expect(fields(response).sort()).toEqual([...expected].sort());
    });

    it('returns 404 for an unknown user', async () => {
      const response = await put(randomUUID(), {
        expectedVersion: 1,
        active: false,
      });
      expect(response.status).toBe(404);
    });
  });

  describe('GET /api/auth/logbook', () => {
    it('lists the latest entries first and combines filters', async () => {
      const created = await as(adminToken)
        .post('/api/auth/users')
        .send(newUser({ email: 'bitacora@techdistribution.com' }));
      expect(created.status).toBe(201);
      const id = body<UserBody>(created).data.id;

      const all = await as(adminToken).get('/api/auth/logbook?limit=100');
      expect(all.status).toBe(200);
      const entries = body<LogbookPage>(all).data;
      expect(entries[0]).toMatchObject({
        module: 'Usuarios y accesos',
        source: 'SYSTEM',
        action: 'USER_CREATED',
      });
      expect(entries.some((entry) => entry.action === 'LOGIN_SUCCEEDED')).toBe(
        true,
      );

      const filtered = await as(adminToken).get(
        `/api/auth/logbook?table=users&recordId=${id}&action=USER_CREATED`,
      );
      const [entry] = body<LogbookPage>(filtered).data;
      expect(body<LogbookPage>(filtered).data).toHaveLength(1);
      expect(entry).toMatchObject({
        affectedTable: 'users',
        operation: 'INSERT',
        recordId: id,
        description: 'Alta del usuario bitacora@techdistribution.com',
        user: { email: 'admin@techdistribution.com' },
        userRole: 'INVENTORY:ADMIN',
        isSuccessful: true,
      });
      expect(entry.newData).toMatchObject({ password_hash: '[protegido]' });

      // El id del usuario trae también sus asignaciones («usuario:SISTEMA»).
      const history = body<LogbookPage>(
        await as(adminToken).get(`/api/auth/logbook?recordId=${id}`),
      ).data;
      expect(history.map((item) => item.affectedTable).sort()).toEqual([
        'user_systems',
        'users',
      ]);

      // Una operación: la entrada y las demás filas de su misma transacción.
      const operation = body<LogbookPage>(
        await as(adminToken).get(
          `/api/auth/logbook?operationOf=${String(entry.id)}`,
        ),
      ).data;
      expect(operation.map((item) => item.affectedTable).sort()).toEqual([
        'user_systems',
        'users',
      ]);
      expect(new Set(operation.map((item) => item.transactionId)).size).toBe(1);
      // Un evento sin transacción (el inicio de sesión) es una operación por sí solo.
      const signIn = entries.find((item) => item.action === 'LOGIN_SUCCEEDED');
      const alone = body<LogbookPage>(
        await as(adminToken).get(
          `/api/auth/logbook?operationOf=${String(signIn?.id)}`,
        ),
      ).data;
      expect(alone.map((item) => item.id)).toEqual([signIn?.id]);
    });

    it('validates filters', async () => {
      const response = await as(adminToken).get(
        '/api/auth/logbook?source=OTRO&success=quizas',
      );
      expect(response.status).toBe(400);
      expect(body(response).code).toBe('VALIDATION_ERROR');
      const operation = await as(adminToken).get(
        '/api/auth/logbook?operationOf=abc',
      );
      expect(operation.status).toBe(400);
    });

    it('is reserved to administrators with console access', async () => {
      await users.createUser(
        {
          email: 'solo-compras@techdistribution.com',
          givenNames: 'Solo',
          firstSurname: 'Compras',
          password: PASSWORD,
          assignments: [{ system: 'PURCHASES', role: 'ADMIN' }],
        },
        { actorUserId: null },
      );
      const token = await login(
        'solo-compras@techdistribution.com',
        'PURCHASES',
      );
      const response = await as(token).get('/api/auth/logbook');
      expect(response.status).toBe(403);
      expect(body(response).message).toBe(
        'La bitácora solo se consulta desde la consola',
      );
    });
  });

  describe('alcance por sistema', () => {
    let purchasesAdminToken: string;

    const userRow = async (email: string) => {
      const [row] = await dataSource.query<{ id: string; version: string }[]>(
        'SELECT id, version FROM users WHERE email = $1',
        [email],
      );
      // version es bigint: el driver de PostgreSQL lo devuelve como texto.
      return row && { id: row.id, version: Number(row.version) };
    };

    beforeEach(async () => {
      await users.createUser(
        {
          email: 'compras-admin@techdistribution.com',
          givenNames: 'Admin de Compras',
          firstSurname: 'Prueba',
          password: PASSWORD,
          assignments: [
            { system: 'INVENTORY', role: 'INVENTORY_MANAGER' },
            { system: 'PURCHASES', role: 'ADMIN' },
          ],
        },
        { actorUserId: null },
      );
      purchasesAdminToken = await login(
        'compras-admin@techdistribution.com',
        'PURCHASES',
      );
    });

    it('lists users and creates accounts only for the administered system', async () => {
      expect(
        (await as(purchasesAdminToken).get('/api/auth/users')).status,
      ).toBe(200);

      const outside = await as(purchasesAdminToken)
        .post('/api/auth/users')
        .send(
          newUser({
            assignments: [
              { system: 'INVENTORY', role: 'ADMIN' },
              { system: 'PURCHASES', role: 'PURCHASES_AGENT' },
            ],
          }),
        );
      expect(outside.status).toBe(403);
      expect(body(outside).code).toBe('FORBIDDEN');
      expect(fields(outside)).toEqual(['assignments:SYSTEM_NOT_ADMINISTERED']);
      expect(await userRow('nuevo@techdistribution.com')).toBeUndefined();

      const inside = await as(purchasesAdminToken)
        .post('/api/auth/users')
        .send(newUser());
      expect(inside.status).toBe(201);
    });

    it('without console access sees only its system, except an exact email lookup', async () => {
      await users.createUser(newUser(), { actorUserId: null });
      const emails = async (url: string) =>
        body<UserBody[]>(await as(purchasesAdminToken).get(url)).data.map(
          (user) => user.email,
        );
      expect(await emails('/api/auth/users')).toEqual([
        'admin@techdistribution.com',
        'nuevo@techdistribution.com',
      ]);
      // Un filtro de otro sistema no amplía lo visible sin acceso a la consola.
      expect(await emails('/api/auth/users?system=INVENTORY')).toEqual([
        'admin@techdistribution.com',
        'nuevo@techdistribution.com',
      ]);
      expect(
        await emails('/api/auth/users?email=%20GESTOR@techdistribution.com'),
      ).toEqual(['gestor@techdistribution.com']);

      const gestor = await userRow('gestor@techdistribution.com');
      expect(
        (await as(purchasesAdminToken).get(`/api/auth/users/${gestor.id}`))
          .status,
      ).toBe(404);
      expect(
        (await as(adminToken).get(`/api/auth/users/${gestor.id}`)).status,
      ).toBe(200);
      expect(await emails('/api/auth/users?system=PURCHASES')).toEqual([
        'admin@techdistribution.com',
        'nuevo@techdistribution.com',
      ]);
      const consoleView = body<UserBody[]>(
        await as(adminToken).get('/api/auth/users?system=INVENTORY'),
      ).data.map((user) => user.email);
      expect(consoleView).toEqual([
        'compras-admin@techdistribution.com',
        'gestor@techdistribution.com',
      ]);
      const invalid = await as(adminToken).get('/api/auth/users?system=OTRO');
      expect(invalid.status).toBe(400);
    });

    it('reserves console access and console accounts to console users', async () => {
      const denied = await as(purchasesAdminToken)
        .post('/api/auth/users')
        .send(newUser({ consoleAccess: true }));
      expect(denied.status).toBe(403);
      expect(fields(denied)).toEqual([
        'consoleAccess:CONSOLE_NOT_ADMINISTERED',
      ]);

      const consoleUser = await users.createUser(
        newUser({ email: 'consola@techdistribution.com', consoleAccess: true }),
        { actorUserId: null },
      );
      const takeover = await as(purchasesAdminToken)
        .put(`/api/auth/users/${consoleUser.id}`)
        .send({ expectedVersion: 1, password: 'Robada-Segura-2026' });
      expect(takeover.status).toBe(403);
      expect(fields(takeover)).toEqual(['account:USER_OUTSIDE_ADMIN_SCOPE']);
      const revoke = await as(purchasesAdminToken)
        .put(`/api/auth/users/${consoleUser.id}`)
        .send({ expectedVersion: 1, consoleAccess: false });
      expect(fields(revoke)).toEqual([
        'consoleAccess:CONSOLE_NOT_ADMINISTERED',
      ]);

      // Su acceso a Compras sí lo administra el ADMIN de Compras.
      const promoted = await as(purchasesAdminToken)
        .put(`/api/auth/users/${consoleUser.id}`)
        .send({
          expectedVersion: 1,
          assignments: [{ system: 'PURCHASES', role: 'ADMIN' }],
        });
      expect(promoted.status).toBe(200);

      const gestor = await userRow('gestor@techdistribution.com');
      const granted = await as(adminToken)
        .put(`/api/auth/users/${gestor.id}`)
        .send({ expectedVersion: gestor.version, consoleAccess: true });
      expect(granted.status).toBe(200);
      expect(body<UserBody>(granted).data).toMatchObject({
        consoleAccess: true,
        version: gestor.version + 1,
      });
      const [entry] = await dataSource.query<
        {
          previous_data: Record<string, unknown>;
          new_data: Record<string, unknown>;
        }[]
      >(
        `SELECT previous_data, new_data FROM logbook
          WHERE affected_table = 'users' AND record_id = $1
            AND action = 'USER_UPDATED'`,
        [gestor.id],
      );
      // Solo se guardan las columnas que cambiaron.
      expect(entry.previous_data).toMatchObject({ console_access: false });
      expect(entry.new_data).toMatchObject({ console_access: true });
      expect(entry.new_data).not.toHaveProperty('email');
    });

    it('changes only the administered assignments of a user from another system', async () => {
      const gestor = await userRow('gestor@techdistribution.com');
      const keepInventory = { system: 'INVENTORY', role: 'INVENTORY_MANAGER' };

      const promote = await as(purchasesAdminToken)
        .put(`/api/auth/users/${gestor.id}`)
        .send({
          expectedVersion: gestor.version,
          assignments: [{ system: 'INVENTORY', role: 'ADMIN' }],
        });
      expect(promote.status).toBe(403);
      expect(fields(promote)).toEqual(['assignments:SYSTEM_NOT_ADMINISTERED']);

      const takeover = await as(purchasesAdminToken)
        .put(`/api/auth/users/${gestor.id}`)
        .send({
          expectedVersion: gestor.version,
          password: 'Nueva-Clave-2026',
        });
      expect(takeover.status).toBe(403);
      expect(fields(takeover)).toEqual(['account:USER_OUTSIDE_ADMIN_SCOPE']);

      const grant = await as(purchasesAdminToken)
        .put(`/api/auth/users/${gestor.id}`)
        .send({
          expectedVersion: gestor.version,
          assignments: [
            keepInventory,
            { system: 'PURCHASES', role: 'PURCHASES_AGENT' },
          ],
        });
      expect(grant.status).toBe(200);
      expect(body<UserBody>(grant).data.assignments).toEqual([
        keepInventory,
        { system: 'PURCHASES', role: 'PURCHASES_AGENT' },
      ]);
    });

    it('manages the account of users that only belong to the administered system', async () => {
      const created = await as(purchasesAdminToken)
        .post('/api/auth/users')
        .send(newUser());
      const user = body<UserBody>(created).data;
      const updated = await as(purchasesAdminToken)
        .put(`/api/auth/users/${user.id}`)
        .send({
          expectedVersion: user.version,
          givenNames: 'Agente renombrado',
          password: 'Nueva-Clave-2026',
          active: false,
        });
      expect(updated.status).toBe(200);
      expect(body<UserBody>(updated).data.active).toBe(false);
    });

    it('keeps full admins unrestricted', async () => {
      const gestor = await userRow('gestor@techdistribution.com');
      const response = await as(adminToken)
        .put(`/api/auth/users/${gestor.id}`)
        .send({
          expectedVersion: gestor.version,
          password: 'Nueva-Clave-2026',
          assignments: [{ system: 'INVENTORY', role: 'ADMIN' }],
        });
      expect(response.status).toBe(200);
    });
  });

  describe('OpenAPI', () => {
    it('documents every admin path with the envelope and error examples', async () => {
      const response = await request(server).get('/api/auth/openapi.json');
      const document = response.body as {
        servers: { url: string }[];
        paths: Record<string, Record<string, Record<string, unknown>>>;
      };
      expect(document.servers).toEqual([{ url: '/' }]);
      expect(Object.keys(document.paths)).toEqual(
        expect.arrayContaining([
          '/api/auth/login',
          '/api/auth/users',
          '/api/auth/users/{id}',
        ]),
      );
      expect(document.paths['/api/auth/systems']).toBeUndefined();
      expect(document.paths['/api/auth/systems/{code}']).toBeUndefined();
      const put = JSON.stringify(document.paths['/api/auth/users/{id}'].put);
      for (const code of [
        'VALIDATION_ERROR',
        'AUTHENTICATION_REQUIRED',
        'INVALID_TOKEN',
        'FORBIDDEN',
        'RESOURCE_NOT_FOUND',
        'VERSION_CONFLICT',
        'EMAIL_ALREADY_EXISTS',
        'LAST_ACTIVE_ADMIN',
      ])
        expect(put).toContain(`"${code}"`);
      const list = JSON.stringify(document.paths['/api/auth/users'].get);
      expect(list).toContain('PaginationMetaDto');
      expect(list).toContain('UserResponseDto');
    });
  });
});
