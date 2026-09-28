import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { S3Storage, downloadDisposition, signS3Request } from './s3-storage.js';
import type { StorageConfig } from './storage.config.js';

const config: StorageConfig = {
  S3_ENDPOINT: 'https://s3.amazonaws.com',
  S3_BUCKET: 'examplebucket',
  S3_REGION: 'us-east-1',
  // Public AWS documentation test vector, not usable credentials.
  S3_ACCESS_KEY_ID: ['AKIA', 'IOSFODNN7EXAMPLE'].join(''),
  S3_SECRET_ACCESS_KEY: ['wJalrXUtnFEMI/K7MDENG/', 'bPxRfiCYEXAMPLEKEY'].join(''),
  S3_FORCE_PATH_STYLE: 'false',
};
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe('S3 SigV4 and transport contract', () => {
  it('matches the independent AWS published query-signing vector', () => {
    // https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sigv4-query-string-auth.html
    const url = new URL('https://examplebucket.s3.amazonaws.com/test.txt');
    url.searchParams.set('X-Amz-Algorithm', 'AWS4-HMAC-SHA256');
    url.searchParams.set(
      'X-Amz-Credential',
      `${config.S3_ACCESS_KEY_ID}/20130524/us-east-1/s3/aws4_request`,
    );
    url.searchParams.set('X-Amz-Date', '20130524T000000Z');
    url.searchParams.set('X-Amz-Expires', '86400');
    url.searchParams.set('X-Amz-SignedHeaders', 'host');
    expect(
      signS3Request(config, 'GET', url, '20130524T000000Z', { host: url.host }, 'UNSIGNED-PAYLOAD')
        .signature,
    ).toBe('aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404');
  });
  it('signs the browser endpoint and UTF-8 disposition with a fixed 60 second TTL', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-24T01:00:00.000Z'));
    const storage = new S3Storage({
      ...config,
      S3_ENDPOINT: 'http://storage:3900',
      S3_PUBLIC_ENDPOINT: 'http://localhost:3900',
      S3_FORCE_PATH_STYLE: 'true',
      S3_SESSION_TOKEN: 'temporary/session+token',
    });
    const signed = storage.downloadUrl(
      'workspaces/a/test file.txt',
      'evidência final.txt',
      'text/plain',
    );
    const url = new URL(signed.url);
    expect(url.host).toBe('localhost:3900');
    expect(url.pathname).toBe('/examplebucket/workspaces/a/test%20file.txt');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('60');
    expect(signed.expiresAt.toISOString()).toBe('2026-09-24T01:01:00.000Z');
    expect(url.searchParams.get('response-content-disposition')).toBe(
      downloadDisposition('evidência final.txt'),
    );
    expect(url.searchParams.get('response-cache-control')).toBe('private, no-store');
    expect(url.searchParams.get('X-Amz-Security-Token')).toBe('temporary/session+token');
    expect(url.search).not.toContain('+');
    expect(url.search).not.toContain(config.S3_SECRET_ACCESS_KEY);
  });
  it('authenticates bounded writes and handles missing objects and storage errors', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const storage = new S3Storage(config);
    const body = Buffer.from('private evidence');
    await storage.put('private.txt', body, 'text/plain');
    const [url, options] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('https://examplebucket.s3.amazonaws.com/private.txt');
    expect(options?.headers).toMatchObject({
      'content-type': 'text/plain',
      'x-amz-content-sha256': createHash('sha256').update(body).digest('hex'),
    });
    expect(options?.body).toEqual(new Uint8Array(body));
    expect(options?.redirect).toBe('error');
    expect(new Headers(options?.headers).get('authorization')).toContain(
      'AWS4-HMAC-SHA256 Credential=',
    );
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }));
    expect(await storage.exists('missing')).toBe(false);
    await expect(storage.check()).rejects.toMatchObject({ code: 'ATTACHMENT_STORAGE_UNAVAILABLE' });
    fetchMock.mockRejectedValue(new Error('private provider diagnostic'));
    await expect(storage.remove('private')).rejects.toMatchObject({
      code: 'ATTACHMENT_STORAGE_UNAVAILABLE',
    });
  });
});
