import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { createAuthApplication } from '../src/bootstrap';
import { UsersService } from '../src/users/users.service';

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
});
