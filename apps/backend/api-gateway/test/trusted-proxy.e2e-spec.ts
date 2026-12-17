import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';

describe('Authentication quotas behind a trusted proxy', () => {
  let app: NestExpressApplication;
  let upstream: Server;
  let server: Server;

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(req.headers));
    });
    await new Promise<void>((resolve) =>
      upstream.listen(0, '127.0.0.1', resolve),
    );
    const url = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    Object.assign(process.env, {
      NODE_ENV: 'test',
      JWT_SECRET: 'trusted-proxy-tests-with-more-than-32-bytes',
      AUTH_SERVICE_URL: url,
      INVENTORY_SERVICE_URL: url,
      PURCHASES_SERVICE_URL: url,
      TRUSTED_PROXY_IPS: '127.0.0.1,::1',
    });
    const { createGateway } = await import('../src/bootstrap');
    app = await createGateway();
    await app.listen(0, '127.0.0.1');
    server = app.getHttpServer();
  });

  afterAll(async () => {
    delete process.env.TRUSTED_PROXY_IPS;
    server?.closeAllConnections();
    await app?.close();
    upstream?.closeAllConnections();
    if (upstream)
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
  });

  it('keeps distinct client quotas and never forwards the proxy headers', async () => {
    const login = (ip: string) =>
      request(server)
        .post('/api/auth/login')
        .set('X-Forwarded-For', ip)
        .send({});
    for (let index = 0; index < 10; index++) {
      const response = await login('198.51.100.1').expect(200);
      const headers = response.body as Record<string, unknown>;
      expect(headers['x-forwarded-for']).toBeUndefined();
      expect(headers['x-client-ip']).toBe('198.51.100.1');
    }
    await login('198.51.100.1').expect(429);
    await login('198.51.100.2').expect(200);
  });

  it('ignores forged client addresses when the peer is not trusted', async () => {
    app.set('trust proxy', ['192.0.2.1']);
    for (let index = 0; index < 10; index++)
      await request(server)
        .post('/api/auth/login')
        .set('X-Forwarded-For', `203.0.113.${index + 1}`)
        .send({})
        .expect(200);
    await request(server)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.100')
      .send({})
      .expect(429);
  });
});
