import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { S3Storage } from './s3-storage.js';
import { loadTestStorageConfig } from './storage.config.js';

const configured = Boolean(process.env.TEST_S3_ENDPOINT);
if (process.env.REQUIRE_ATTACHMENT_INTEGRATION === 'true' && !configured)
  throw new Error('Real TEST_S3 storage is required for the Block 6 gate.');
const integration = configured ? describe : describe.skip;

integration('Block 06 real private S3 provider', () => {
  it('writes, downloads exact bytes privately, rejects unsigned/tampered/expired URLs and cleans its own object', async () => {
    const config = loadTestStorageConfig();
    const storage = new S3Storage(config);
    const key = `integration/${randomUUID()}/diagnóstico.txt`;
    const bytes = Buffer.from('Evidência privada de teste\n', 'utf8');
    await storage.check();
    try {
      await storage.put(key, bytes, 'text/plain');
      expect(await storage.exists(key)).toBe(true);
      const signed = storage.downloadUrl(key, 'diagnóstico.txt', 'text/plain');
      const response = await fetch(signed.url);
      expect(response.status).toBe(200);
      expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
      expect(response.headers.get('content-disposition')).toMatch(/^attachment;/);
      expect(response.headers.get('cache-control')).toContain('no-store');
      const unsigned = new URL(signed.url);
      unsigned.search = '';
      const anonymous = await fetch(unsigned);
      expect(anonymous.ok).toBe(false);
      await anonymous.body?.cancel();
      const changed = new URL(signed.url);
      changed.searchParams.set('response-content-type', 'text/html');
      const tampered = await fetch(changed);
      expect(tampered.ok).toBe(false);
      await tampered.body?.cancel();
      // A previously issued capability must really expire at the provider, not just in the UI.
      let expired: string;
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2000-01-01T00:00:00Z'));
      try {
        expired = storage.downloadUrl(key, 'diagnóstico.txt', 'text/plain').url;
      } finally {
        vi.useRealTimers();
      }
      const old = await fetch(expired);
      expect(old.ok).toBe(false);
      await old.body?.cancel();
    } finally {
      await storage.remove(key);
    }
    expect(await storage.exists(key)).toBe(false);
    await storage.remove(key); // DeleteObject is idempotent.
  }, 30000);
});
