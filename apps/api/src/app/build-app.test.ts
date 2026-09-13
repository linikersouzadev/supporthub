import { afterEach, describe, expect, it } from 'vitest';
import type { AppConfig } from '../config/env.js';
import { buildApp } from './build-app.js';

const config: AppConfig = {
  NODE_ENV: 'test',
  HOST: '127.0.0.1',
  PORT: 3333,
  LOG_LEVEL: 'silent',
  BODY_LIMIT: 1024 * 1024,
  WEB_ORIGIN: 'http://localhost:5173',
  APP_URL: 'http://localhost:5173',
  DATABASE_URL: 'postgresql://supporthub:supporthub@localhost:5432/supporthub',
  SESSION_COOKIE_NAME: 'supporthub_session',
  SESSION_TTL_HOURS: 168,
  INVITATION_TTL_HOURS: 72,
  LOGIN_RATE_LIMIT_MAX: 10,
  LOGIN_RATE_LIMIT_WINDOW_SECONDS: 60,
};

const apps: Awaited<ReturnType<typeof buildApp>>[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe('SupportHub API foundation', () => {
  it('GET /health returns success', async () => {
    const app = await buildApp({ config, database: { check: async () => undefined } });
    apps.push(app);

    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('unknown errors use the stable global error contract', async () => {
    const app = await buildApp({ config, database: { check: async () => undefined } });
    apps.push(app);
    app.get('/test/unhandled-error', async () => {
      throw new Error('sensitive implementation detail');
    });

    const response = await app.inject({ method: 'GET', url: '/test/unhandled-error' });
    const body = response.json();

    expect(response.statusCode).toBe(500);
    expect(body.error.code).toBe('INTERNAL_ERROR');
    expect(body.error.message).toBe('Ocorreu um erro inesperado.');
    expect(body.error.requestId).toBeTruthy();
    expect(response.body).not.toContain('sensitive implementation detail');
  });

  it('every request returns an x-request-id', async () => {
    const app = await buildApp({ config, database: { check: async () => undefined } });
    apps.push(app);

    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.headers['x-request-id']).toBeTruthy();
  });

  it('GET /ready reports PostgreSQL as available when the dependency check passes', async () => {
    const app = await buildApp({ config, database: { check: async () => undefined } });
    apps.push(app);

    const response = await app.inject({ method: 'GET', url: '/ready' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: 'ready',
      dependencies: { database: 'up' },
    });
  });

  it('GET /ready returns 503 when PostgreSQL is unavailable', async () => {
    const app = await buildApp({
      config,
      database: {
        check: async () => {
          throw new Error('database unavailable');
        },
      },
    });
    apps.push(app);

    const response = await app.inject({ method: 'GET', url: '/ready' });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      status: 'not_ready',
      dependencies: { database: 'down' },
    });
  });
});
