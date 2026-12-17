import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { createAuthApplication } from '../src/bootstrap';
import { UsersService } from '../src/modules/users/services/users.service';
import { PasswordHasher } from '../src/modules/users/services/password-hasher';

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
        givenNames: 'Cuenta',
        firstSurname: 'Operativa',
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
      'TRUNCATE users, user_systems, logbook, outbox_events CASCADE',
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
      givenNames: 'Cuenta',
      firstSurname: 'Operativa',
      secondSurname: null,
      fullName: 'Cuenta Operativa',
      phone: null,
      jobTitle: null,
      employeeNumber: null,
      consoleAccess: true,
      createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) as unknown,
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
    const [entry] = await database.query<
      {
        source: string;
        affected_table: string;
        user_application: string;
        new_data: Record<string, unknown>;
      }[]
    >(
      "SELECT source, affected_table, user_application, new_data FROM logbook WHERE action = 'PASSWORD_CHANGED'",
    );
    expect(entry).toMatchObject({ source: 'SYSTEM', affected_table: 'users' });
    // El hash nunca llega a la bitácora.
    expect(entry.new_data.password_hash).toBe('[protegido]');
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

  describe('avisos de la consola', () => {
    interface NotificationPage {
      items: { id: string; title: string; readAt: string | null }[];
      nextCursor: string | null;
      unreadCount: number;
    }
    const page = (response: request.Response) =>
      (response.body as { data: NotificationPage }).data;
    const list = (query: Record<string, string | number> = {}) =>
      request(app.getHttpServer())
        .get('/api/auth/me/notifications')
        .query(query)
        .auth(token, { type: 'bearer' });
    const post = (path: string) =>
      request(app.getHttpServer())
        .post(`/api/auth/me/notifications/${path}`)
        .auth(token, { type: 'bearer' });

    /** Aviso 1 es el más reciente; cada uno es un minuto más antiguo. */
    async function seed(count: number, owner = userId) {
      await database.query(
        `INSERT INTO console_notifications (user_id, type, title, body, created_at)
         SELECT $1, 'TEST', 'Aviso ' || g, 'Detalle ' || g,
                now() - make_interval(mins => g)
           FROM generate_series(1, $2::int) AS g`,
        [owner, count],
      );
    }

    it('responde una lista vacía sin cursor', async () => {
      const response = await list().expect(200);
      expect(page(response)).toEqual({
        items: [],
        nextCursor: null,
        unreadCount: 0,
      });
      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('pagina por cursor del más reciente al más antiguo', async () => {
      await seed(25);
      const first = page(await list({ limit: 10 }).expect(200));
      expect(first.items.map((item) => item.title)).toEqual(
        Array.from({ length: 10 }, (_, index) => `Aviso ${index + 1}`),
      );
      expect(first.unreadCount).toBe(25);
      expect(first.nextCursor).toBe(first.items[9].id);

      const second = page(
        await list({ limit: 10, cursor: first.nextCursor! }).expect(200),
      );
      expect(second.items[0].title).toBe('Aviso 11');
      const third = page(
        await list({ limit: 10, cursor: second.nextCursor! }).expect(200),
      );
      expect(third.items.map((item) => item.title)).toEqual(
        Array.from({ length: 5 }, (_, index) => `Aviso ${index + 21}`),
      );
      expect(third.nextCursor).toBeNull();

      // Sin limit se usan páginas de 20.
      expect(page(await list().expect(200)).items).toHaveLength(20);
    });

    it('marca un aviso o todos como leídos', async () => {
      await seed(3);
      const [newest] = page(await list().expect(200)).items;
      const read = await post(`${newest.id}/read`).expect(200);
      expect(body(read).data).toEqual({ unreadCount: 2 });
      // Repetirlo no cambia la fecha de lectura ni falla.
      await post(`${newest.id}/read`).expect(200);
      expect(page(await list().expect(200)).items[0].readAt).toEqual(
        expect.any(String),
      );

      const all = await post('read-all').expect(200);
      expect(body(all).data).toEqual({ unreadCount: 0 });
      expect(page(await list().expect(200)).unreadCount).toBe(0);
    });

    it('no deja leer avisos ajenos ni usar su id como cursor', async () => {
      const other = await app.get(UsersService).createUser(
        {
          email: 'otra@example.com',
          givenNames: 'Otra cuenta',
          firstSurname: 'Prueba',
          password: PASSWORD,
          assignments: [{ system: 'INVENTORY', role: 'INVENTORY_MANAGER' }],
          consoleAccess: true,
        },
        { actorUserId: null },
      );
      await seed(1, other.id);
      const [{ id }] = await database.query<{ id: string }[]>(
        'SELECT id FROM console_notifications WHERE user_id = $1',
        [other.id],
      );

      await post(`${id}/read`).expect(404);
      const cursor = await list({ cursor: id }).expect(400);
      expect(cursor.body).toMatchObject({
        code: 'VALIDATION_ERROR',
        details: [expect.objectContaining({ code: 'INVALID_CURSOR' })],
      });
    });

    it('valida el cursor, el límite y el id', async () => {
      await list({ cursor: 'no-es-uuid' }).expect(400);
      await list({ limit: 0 }).expect(400);
      await list({ limit: 51 }).expect(400);
      await post('no-es-uuid/read').expect(400);
    });

    it('envía el resumen por SSE y avisa cuando llega uno nuevo', async () => {
      const server = app.getHttpServer();
      if (!server.listening)
        await new Promise<void>((resolve) => server.listen(0, resolve));
      const { port } = server.address() as AddressInfo;
      const events: {
        unreadCount: number;
        latest: { title: string } | null;
      }[] = [];
      let buffer = '';
      const firstEvent = gate();
      const secondEvent = gate();
      const client = http.get(
        {
          port,
          path: '/api/auth/me/notifications/stream',
          headers: { authorization: `Bearer ${token}` },
        },
        (response) => {
          expect(response.statusCode).toBe(200);
          expect(response.headers['content-type']).toContain(
            'text/event-stream',
          );
          response.setEncoding('utf8');
          response.on('data', (chunk: string) => {
            buffer += chunk;
            const blocks = buffer.split('\n\n');
            buffer = blocks.pop()!;
            for (const block of blocks) {
              const data = /^event: notifications\ndata: (.*)$/m.exec(block);
              if (!data) continue;
              events.push(JSON.parse(data[1]) as (typeof events)[number]);
              (events.length === 1 ? firstEvent : secondEvent).release();
            }
          });
        },
      );
      try {
        await firstEvent.promise;
        expect(events[0]).toEqual({ unreadCount: 0, latest: null });
        await seed(1);
        await secondEvent.promise;
        expect(events[1]).toMatchObject({
          unreadCount: 1,
          latest: { title: 'Aviso 1' },
        });
      } finally {
        client.destroy();
      }
    }, 15000);

    it('avisa en la consola cuando cambian los accesos', async () => {
      await app.get(UsersService).updateUser(
        userId,
        {
          expectedVersion: 1,
          assignments: [{ system: 'INVENTORY', role: 'ADMIN' }],
        },
        { actorUserId: null },
      );
      // Cambiar solo el nombre no genera aviso.
      await app
        .get(UsersService)
        .updateUser(
          userId,
          { expectedVersion: 2, givenNames: 'Cuenta renombrada' },
          { actorUserId: null },
        );
      expect(
        await database.query(
          'SELECT type, title, body FROM console_notifications WHERE user_id = $1',
          [userId],
        ),
      ).toEqual([
        {
          type: 'ACCESS_CHANGED',
          title: 'Tus accesos cambiaron',
          body: 'Ahora tienes: Inventario · Administrador. Si una sesión se cerró, vuelve a iniciarla.',
        },
      ]);
    });

    it('exige acceso a la consola', async () => {
      await database.query(
        'UPDATE users SET console_access = false WHERE id = $1',
        [userId],
      );
      await list().expect(403);
      await post('read-all').expect(403);
      await request(app.getHttpServer())
        .get('/api/auth/me/notifications/stream')
        .auth(token, { type: 'bearer' })
        .expect(403);
    });

    it('exige autenticación', async () => {
      await request(app.getHttpServer())
        .get('/api/auth/me/notifications')
        .expect(401);
      await request(app.getHttpServer())
        .get('/api/auth/me/notifications/stream')
        .expect(401);
    });
  });
});
