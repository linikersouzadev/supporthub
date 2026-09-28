import { describe, expect, it } from 'vitest';
import { loadStorageConfig, loadTestStorageConfig } from './storage.config.js';

describe('storage environment boundaries', () => {
  const test = {
    TEST_S3_ENDPOINT: 'http://localhost:3904',
    TEST_S3_BUCKET: 'supporthub-test',
    TEST_S3_ACCESS_KEY_ID: 'fixture-key',
    TEST_S3_SECRET_ACCESS_KEY: 'fixture-value-for-tests',
  };
  it('requires explicit test credentials and a dedicated bucket', () => {
    expect(loadTestStorageConfig(test).S3_BUCKET).toBe('supporthub-test');
    expect(() => loadTestStorageConfig({ S3_ENDPOINT: test.TEST_S3_ENDPOINT })).toThrow(
      'TEST_S3_ENDPOINT',
    );
    expect(() => loadTestStorageConfig({ ...test, TEST_S3_BUCKET: 'supporthub-dev' })).toThrow(
      'dedicated',
    );
  });
  it('rejects insecure remote endpoints and partial configuration without echoing values', () => {
    const config = loadTestStorageConfig(test);
    expect(() =>
      loadStorageConfig({ ...config, S3_ENDPOINT: 'http://objects.example.test' }),
    ).toThrow('HTTPS');
    expect(() => loadStorageConfig({ ...config, NODE_ENV: 'production' })).toThrow('HTTPS');
    expect(() =>
      loadStorageConfig({ ...config, S3_ENDPOINT: 'https://user:password@example.test' }),
    ).toThrow('S3_ENDPOINT');
    expect(loadStorageConfig({ ATTACHMENTS_ENABLED: 'false' })).toBeNull();
  });
});
