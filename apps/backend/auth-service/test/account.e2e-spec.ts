import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { createAuthApplication } from '../src/bootstrap';
import { UsersService } from '../src/users/users.service';
import { PasswordHasher } from '../src/users/password-hasher';

function gate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release: () => release() };
}

const body = (response: request.Response) =>
  response.body as { data: { accessToken: string } | null; details?: unknown };
const PASSWORD = 'Cuenta-Segura-2026';
describe('Cuenta central (HTTP)', () => {
  let app: NestExpressApplication;
  let database: DataSource;
  let userId: string;
  let token: string;
  beforeAll(async () => {
    app = await createAuthApplication(AppModule);
    await app.init();
    database = app.get(DataSource);
  }, 60000);
  beforeEach(async () => {
    const user = await app.get(UsersService).createUser(
      {
        email: 'cuenta@example.com',
        displayName: 'Cuenta operativa',
        password: PASSWORD,
        assignments: [
          { system: 'INVENTORY', role: 'INVENTORY_MANAGER' },
          { system: 'PURCHASES', role: 'PURCHASES_AGENT' },
        ],
        // El login sin sistema abre una sesión de consola.
        consoleAccess: true,
      },
      { actorUserId: null },
    );
    userId = user.id;
    token = body(await login(PASSWORD)).data!.accessToken;
  });
  afterEach(async () => {
    await database?.query(
      'TRUNCATE users, user_systems, auth_audit_log, outbox_events CASCADE',
    );
  });
  afterAll(async () => {
    await app?.close();
  });
  function login(password: string) {
    return request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'cuenta@example.com', password });
  }
  function change(
    currentPassword = PASSWORD,
    newPassword = 'Cuenta-Nueva-2026',
  ) {
    return request(app.getHttpServer())
      .put('/api/auth/me/password')
      .auth(token, { type: 'bearer' })
      .send({ currentPassword, newPassword });
  }
  it('permite consultar el perfil sin rol ADMIN y sin campos internos', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/auth/me')
      .auth(token, { type: 'bearer' })
      .expect(200);
    expect(body(response).data).toEqual({
      id: userId,
      email: 'cuenta@example.com',
      displayName: 'Cuenta operativa',
      assignments: [
        { system: 'INVENTORY', role: 'INVENTORY_MANAGER' },
        { system: 'PURCHASES', role: 'PURCHASES_AGENT' },
      ],
    });
    expect(response.headers['cache-control']).toBe('no-store');
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('x-user-id', userId)
      .expect(401);
    await database.query('UPDATE users SET active = false WHERE id = $1', [
      userId,
    ]);
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .auth(token, { type: 'bearer' })
      .expect(401);
  });
  it('rechaza la contraseña anterior incorrecta y las entradas inválidas sin revocar sesiones', async () => {
    const response = await change('incorrecta').expect(400);
    expect(body(response).details).toContainEqual(
      expect.objectContaining({
        field: 'currentPassword',
        code: 'INVALID_CURRENT_PASSWORD',
      }),
    );
    await change(PASSWORD, 'password').expect(400);
    await request(app.getHttpServer())
      .put('/api/auth/me/password')
      .auth(token, { type: 'bearer' })
      .send({
        currentPassword: PASSWORD,
        newPassword: 'Cuenta-Nueva-2026',
        userId,
      })
      .expect(400);
    const sessions = await database.query<{ id: string }[]>(
      'SELECT id FROM refresh_sessions WHERE revoked_at IS NULL',
    );
    expect(sessions.length).toBeGreaterThan(0);
    await login(PASSWORD).expect(200);
  });
  it('serializa cambios concurrentes, revoca todas las familias, audita sin secretos y no emite eventos', async () => {
    await login(PASSWORD).expect(200);
    const [{ count: before }] = await database.query<{ count: string }[]>(
      'SELECT count(*) FROM outbox_events',
    );
    const responses = await Promise.all([change(), change()]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(body(responses.find((r) => r.status === 200)!).data).toBeNull();
    expect(
      await database.query(
        'SELECT id FROM refresh_sessions WHERE revoked_at IS NULL',
      ),
    ).toHaveLength(0);
    const [{ count: after }] = await database.query<{ count: string }[]>(
      'SELECT count(*) FROM outbox_events',
    );
    expect(after).toBe(before);
    const [audit] = await database.query<{ details: unknown }[]>(
      "SELECT details FROM auth_audit_log WHERE details->>'selfService' = 'true'",
    );
    expect(audit.details).toEqual({ changes: ['password'], selfService: true });
    await login(PASSWORD).expect(401);
    await login('Cuenta-Nueva-2026').expect(200);
  });

  it('rechaza un login que verificó la contraseña anterior antes del cambio', async () => {
    const verified = gate();
    const resume = gate();
    const hasher = app.get(PasswordHasher);
    const original = hasher.verify.bind(hasher);
    const spy = jest
      .spyOn(hasher, 'verify')
      .mockImplementationOnce(async (hash, password) => {
        const matches = await original(hash, password);
        verified.release();
        await resume.promise;
        return matches;
      });
    try {
      const pending = login(PASSWORD).then((response) => response);
      await verified.promise;
      await change().expect(200);
      resume.release();
      expect((await pending).status).toBe(401);
      expect(
        await database.query(
          'SELECT id FROM refresh_sessions WHERE revoked_at IS NULL',
        ),
      ).toHaveLength(0);
    } finally {
      resume.release();
      spy.mockRestore();
    }
  });

  it('revoca también el hijo de una rotación que aún no había confirmado su transacción', async () => {
    const response = await login(PASSWORD).expect(200);
    const cookies = (response.headers['set-cookie'] as unknown as string[]).map(
      (value) => value.split(';', 1)[0],
    );
    const csrf = cookies
      .find((value) => value.startsWith('td_csrf_console='))!
      .slice('td_csrf_console='.length);
    const ready = gate();
    const resume = gate();
    const createRunner = database.createQueryRunner.bind(database);
    const spy = jest
      .spyOn(database, 'createQueryRunner')
      .mockImplementationOnce((mode) => {
        const runner = createRunner(mode);
        const commit = runner.commitTransaction.bind(runner);
        jest.spyOn(runner, 'commitTransaction').mockImplementation(async () => {
          ready.release();
          await resume.promise;
          return commit();
        });
        return runner;
      });
    try {
      const refresh = request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set('Cookie', cookies)
        .set('X-CSRF-Token', csrf)
        .then((value) => value);
      await ready.promise;
      const passwordChange = change().then((value) => value);
      const deadline = Date.now() + 5000;
      let waiting = false;
      while (Date.now() < deadline && !waiting) {
        const [state] = await database.query<
          { waiting: boolean }[]
        >(`SELECT EXISTS (
          SELECT 1 FROM pg_stat_activity WHERE datname = current_database()
          AND wait_event_type = 'Lock' AND pid <> pg_backend_pid()
        ) AS waiting`);
        waiting = state.waiting;
        if (!waiting) await new Promise((resolve) => setTimeout(resolve, 20));
      }
      expect(waiting).toBe(true);
      resume.release();
      expect((await refresh).status).toBe(200);
      expect((await passwordChange).status).toBe(200);
      expect(
        await database.query(
          'SELECT id FROM refresh_sessions WHERE revoked_at IS NULL',
        ),
      ).toHaveLength(0);
    } finally {
      resume.release();
      spy.mockRestore();
    }
  });
  describe('preferencias de la consola', () => {
    const preferences = () =>
      request(app.getHttpServer())
        .get('/api/auth/me/preferences')
        .auth(token, { type: 'bearer' });
    const save = (theme: unknown) =>
      request(app.getHttpServer())
        .put('/api/auth/me/preferences')
        .auth(token, { type: 'bearer' })
        .send({ theme });

    it('responde el tema del sistema mientras no haya preferencias guardadas', async () => {
      const response = await preferences().expect(200);
      expect(body(response).data).toEqual({ theme: 'system', updatedAt: null });
      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('guarda y reemplaza el tema por usuario', async () => {
      const first = await save('dark').expect(200);
      expect(body(first).data).toEqual({
        theme: 'dark',
        updatedAt: expect.any(String) as unknown,
      });
      await save('light').expect(200);
      expect(body(await preferences().expect(200)).data).toMatchObject({
        theme: 'light',
      });
      expect(
        await database.query(
          'SELECT theme FROM console_preferences WHERE user_id = $1',
          [userId],
        ),
      ).toEqual([{ theme: 'light' }]);
    });

    it('rechaza temas desconocidos', async () => {
      const response = await save('blue').expect(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_ERROR' });
    });

    it('exige acceso a la consola', async () => {
      await database.query(
        'UPDATE users SET console_access = false WHERE id = $1',
        [userId],
      );
      await preferences().expect(403);
      const response = await save('dark').expect(403);
      expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
    });

    it('exige autenticación', async () => {
      await request(app.getHttpServer())
        .get('/api/auth/me/preferences')
        .expect(401);
    });
  });
});
