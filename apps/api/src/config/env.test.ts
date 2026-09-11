import { describe, expect, it } from 'vitest';
import { EnvironmentConfigurationError, loadConfig } from './env.js';

describe('environment configuration', () => {
  it('rejects an invalid configuration', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'development',
        PORT: 'not-a-number',
        WEB_ORIGIN: 'invalid-origin',
        DATABASE_URL: 'sqlite://wrong-database',
      }),
    ).toThrow(EnvironmentConfigurationError);
  });

  it('parses a valid configuration and applies defaults', () => {
    const config = loadConfig({
      WEB_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: 'postgresql://supporthub:supporthub@localhost:5432/supporthub',
    });

    expect(config.PORT).toBe(3333);
    expect(config.NODE_ENV).toBe('development');
    expect(config.BODY_LIMIT).toBe(1024 * 1024);
  });
});
