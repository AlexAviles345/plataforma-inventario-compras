import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Server } from 'node:http';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { RefreshSessionService } from '../src/modules/auth/services/refresh-session.service';
import { createAuthApplication } from '../src/bootstrap';
import { UsersService } from '../src/modules/users/services/users.service';

const PASSWORD = 'Sesion-Segura-2026';

interface TokenData {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  tokens?: TokenData[];
}

interface Envelope<T = unknown> {
  error: boolean;
  statusCode: number;
  code?: string;
  data: T;
}

const body = <T = unknown>(response: request.Response) =>
  response.body as Envelope<T>;

function setCookies(response: request.Response): string[] {
  const value = response.headers['set-cookie'] as unknown;
  return Array.isArray(value) ? (value as string[]) : [String(value)];
}

function cookie(cookies: string[], name: string): string {
  const match = cookies.find((item) => item.startsWith(`${name}=`));
  if (!match) throw new Error(`No se recibió la cookie ${name}`);
  return match.split(';', 1)[0];
}

function cookieValue(pair: string): string {
  return pair.slice(pair.indexOf('=') + 1);
}

describe('Refresh sessions (HTTP)', () => {
  let app: NestExpressApplication;
  let server: Server;
  let users: UsersService;
  let dataSource: DataSource;

  beforeAll(async () => {
    app = await createAuthApplication(AppModule);
    await app.init();
    server = app.getHttpServer();
    users = app.get(UsersService);
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    await users.createUser(
      {
        email: 'sesion@techdistribution.com',
        givenNames: 'Usuario de sesión',
        firstSurname: 'Prueba',
        password: PASSWORD,
        assignments: [
          { system: 'INVENTORY', role: 'INVENTORY_MANAGER' },
          { system: 'PURCHASES', role: 'PURCHASES_AGENT' },
        ],
      },
      { actorUserId: null },
    );
  });

  afterEach(async () => {
    await dataSource.query(
      'TRUNCATE users, user_systems, logbook, outbox_events CASCADE',
    );
  });

  afterAll(async () => app?.close());

  function login(system: 'INVENTORY' | 'PURCHASES' = 'INVENTORY') {
    return request(server).post('/api/auth/login').send({
      email: 'sesion@techdistribution.com',
      password: PASSWORD,
      system,
    });
  }

  function refresh(
    refreshCookie: string,
    csrfCookie: string,
    system: 'INVENTORY' | 'PURCHASES' = 'INVENTORY',
  ) {
    return request(server)
      .post('/api/auth/refresh')
      .set('Cookie', [refreshCookie, csrfCookie])
      .set('X-CSRF-Token', cookieValue(csrfCookie))
      .send({ system });
  }

  it('mantiene sesiones y cierres independientes por sistema', async () => {
    const inventoryCookies = setCookies(await login('INVENTORY').expect(200));
    const purchaseCookies = setCookies(await login('PURCHASES').expect(200));
    const inventoryRefresh = cookie(inventoryCookies, 'td_refresh_inventory');
    const inventoryCsrf = cookie(inventoryCookies, 'td_csrf_inventory');
    const purchaseRefresh = cookie(purchaseCookies, 'td_refresh_purchases');
    const purchaseCsrf = cookie(purchaseCookies, 'td_csrf_purchases');

    expect(inventoryCookies.join()).not.toContain('td_refresh_purchases=');
    expect(purchaseCookies.join()).not.toContain('td_refresh_inventory=');

    await request(server)
      .post('/api/auth/logout')
      .set('Cookie', [inventoryRefresh, inventoryCsrf])
      .set('X-CSRF-Token', cookieValue(inventoryCsrf))
      .send({ system: 'INVENTORY' })
      .expect(200);

    await refresh(inventoryRefresh, inventoryCsrf, 'INVENTORY').expect(401);
    const purchaseResponse = await refresh(
      purchaseRefresh,
      purchaseCsrf,
      'PURCHASES',
    ).expect(200);
    expect(body<TokenData>(purchaseResponse).data.tokens).toHaveLength(1);
  });

  it('exige acceso explícito a la consola para iniciar y renovar su sesión', async () => {
    const consoleLogin = () =>
      request(server).post('/api/auth/login').send({
        email: 'sesion@techdistribution.com',
        password: PASSWORD,
      });
    const denied = await consoleLogin().expect(401);
    expect(body(denied).code).toBe('INVALID_CREDENTIALS');

    await dataSource.query(
      `UPDATE users SET console_access = true WHERE email = 'sesion@techdistribution.com'`,
    );
    const consoleCookies = setCookies(await consoleLogin().expect(200));
    const appCookies = setCookies(await login('INVENTORY').expect(200));
    const consoleRefresh = cookie(consoleCookies, 'td_refresh_console');
    const consoleCsrf = cookie(consoleCookies, 'td_csrf_console');

    await dataSource.query(
      `UPDATE users SET console_access = false WHERE email = 'sesion@techdistribution.com'`,
    );
    await request(server)
      .post('/api/auth/refresh')
      .set('Cookie', [consoleRefresh, consoleCsrf])
      .set('X-CSRF-Token', cookieValue(consoleCsrf))
      .send({})
      .expect(401);
    // La sesión de la app del sistema no depende del acceso a la consola.
    await refresh(
      cookie(appCookies, 'td_refresh_inventory'),
      cookie(appCookies, 'td_csrf_inventory'),
    ).expect(200);
  });

  it('purges only families whose absolute expiry passed the grace period', async () => {
    const expired = setCookies(await login().expect(200));
    await refresh(
      cookie(expired, 'td_refresh_inventory'),
      cookie(expired, 'td_csrf_inventory'),
    ).expect(200);
    const [{ family_id: expiredFamily }] = await dataSource.query<
      { family_id: string }[]
    >('SELECT family_id FROM refresh_sessions LIMIT 1');
    await dataSource.query(
      `UPDATE refresh_sessions SET created_at = now() - interval '9 days',
              expires_at = now() - interval '2 days'
        WHERE family_id = $1`,
      [expiredFamily],
    );
    await login().expect(200);

    const removed = await app.get(RefreshSessionService).purgeExpired();

    expect(removed).toBe(2);
    const remaining = await dataSource.query<{ family_id: string }[]>(
      'SELECT family_id FROM refresh_sessions',
    );
    expect(remaining).toHaveLength(1);
    expect(remaining[0].family_id).not.toBe(expiredFamily);
  });

  it.each(['/api/auth/login/', '/api/auth/LOGIN', '/api/auth/refresh/'])(
    'does not treat %s as an alias of a session route',
    async (path) => {
      const response = await request(server)
        .post(path)
        .send({ email: 'sesion@techdistribution.com', password: PASSWORD })
        .expect(404);
      expect(body(response)).toMatchObject({
        error: true,
        code: 'RESOURCE_NOT_FOUND',
      });
      expect(setCookies(response).join()).not.toContain('td_refresh_');
    },
  );

  it('stores only hashes and emits scoped cookies on login', async () => {
    const response = await login().expect(200);
    const cookies = setCookies(response);
    const refreshCookie = cookie(cookies, 'td_refresh_inventory');
    const csrfCookie = cookie(cookies, 'td_csrf_inventory');

    expect(body<TokenData>(response).data).toMatchObject({
      tokenType: 'Bearer',
      expiresIn: 900,
    });
    expect(
      cookies.find((item) => item.startsWith('td_refresh_inventory=')),
    ).toContain('HttpOnly');
    expect(
      cookies.find((item) => item.startsWith('td_refresh_inventory=')),
    ).toContain('Path=/api/auth');
    expect(
      cookies.find((item) => item.startsWith('td_refresh_inventory=')),
    ).toContain('SameSite=Strict');
    expect(
      cookies.find((item) => item.startsWith('td_csrf_inventory=')),
    ).toContain('Path=/');
    expect(
      cookies.find((item) => item.startsWith('td_csrf_inventory=')),
    ).not.toContain('HttpOnly');

    const [row] = await dataSource.query<
      { token_hash: string; csrf_hash: string }[]
    >('SELECT token_hash, csrf_hash FROM refresh_sessions');
    expect(row.token_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(row.csrf_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(row.token_hash).not.toContain(cookieValue(refreshCookie));
    expect(row.csrf_hash).not.toContain(cookieValue(csrfCookie));
  });

  it('rotates refresh and CSRF tokens without extending absolute expiry', async () => {
    const loginResponse = await login();
    const loginCookies = setCookies(loginResponse);
    const oldRefresh = cookie(loginCookies, 'td_refresh_inventory');
    const oldCsrf = cookie(loginCookies, 'td_csrf_inventory');
    const [{ expires_at: originalExpiry }] = await dataSource.query<
      { expires_at: Date }[]
    >('SELECT expires_at FROM refresh_sessions');

    const response = await refresh(oldRefresh, oldCsrf).expect(200);
    const rotatedCookies = setCookies(response);
    expect(cookie(rotatedCookies, 'td_refresh_inventory')).not.toBe(oldRefresh);
    expect(cookie(rotatedCookies, 'td_csrf_inventory')).not.toBe(oldCsrf);
    expect(body<TokenData>(response).data.accessToken).toMatch(/^ey/);
    expect(body<TokenData>(response).data.tokens).toHaveLength(1);

    const rows = await dataSource.query<
      { expires_at: Date; replaced_by_id: string | null }[]
    >(
      'SELECT expires_at, replaced_by_id FROM refresh_sessions ORDER BY created_at',
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].replaced_by_id).not.toBeNull();
    expect(rows[1].expires_at).toEqual(originalExpiry);
  });

  it('rejects missing CSRF proof and clears both cookies', async () => {
    const loginResponse = await login();
    const refreshCookie = cookie(
      setCookies(loginResponse),
      'td_refresh_inventory',
    );
    const response = await request(server)
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie)
      .send({ system: 'INVENTORY' })
      .expect(403);

    expect(body(response).code).toBe('CSRF_VALIDATION_FAILED');
    const cleared = setCookies(response);
    expect(
      cleared.filter((item) => /Max-Age=0|Expires=Thu, 01 Jan 1970/.test(item)),
    ).toHaveLength(2);
  });

  it('detects reuse, revokes the family and records a sanitized audit entry', async () => {
    const loginResponse = await login();
    const cookies = setCookies(loginResponse);
    const oldRefresh = cookie(cookies, 'td_refresh_inventory');
    const oldCsrf = cookie(cookies, 'td_csrf_inventory');
    await refresh(oldRefresh, oldCsrf).expect(200);

    const reused = await refresh(oldRefresh, oldCsrf).expect(401);
    expect(body(reused).code).toBe('INVALID_REFRESH_TOKEN');
    const [{ active }] = await dataSource.query<{ active: string }[]>(
      `SELECT count(*) FILTER (WHERE revoked_at IS NULL)::text AS active
         FROM refresh_sessions`,
    );
    expect(active).toBe('0');
    const [entry] = await dataSource.query<
      { is_successful: boolean; new_data: Record<string, unknown> }[]
    >(
      `SELECT is_successful, new_data FROM logbook
        WHERE action = 'REFRESH_TOKEN_REUSE'`,
    );
    expect(entry.is_successful).toBe(false);
    expect(JSON.stringify(entry.new_data)).not.toContain(
      cookieValue(oldRefresh),
    );
  });

  it('revokes the family on logout and remains idempotent', async () => {
    const loginResponse = await login();
    const cookies = setCookies(loginResponse);
    const refreshCookie = cookie(cookies, 'td_refresh_inventory');
    const csrfCookie = cookie(cookies, 'td_csrf_inventory');

    const logout = await request(server)
      .post('/api/auth/logout')
      .set('Cookie', [refreshCookie, csrfCookie])
      .set('X-CSRF-Token', cookieValue(csrfCookie))
      .send({ system: 'INVENTORY' })
      .expect(200);
    expect(setCookies(logout)).toHaveLength(2);
    await refresh(refreshCookie, csrfCookie).expect(401);
    await request(server).post('/api/auth/logout').expect(200);
  });
});
