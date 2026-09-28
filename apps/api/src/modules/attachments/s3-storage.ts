import { createHash, createHmac } from 'node:crypto';
import { ATTACHMENT_LIMITS } from '@supporthub/domain';
import type { ObjectStorage } from './object-storage.js';
import { storageUnavailable, type StorageConfig } from './storage.config.js';

const encode = (value: string) =>
  encodeURIComponent(value).replace(
    /[!'()*]/g,
    (x) => `%${x.charCodeAt(0).toString(16).toUpperCase()}`,
  );
const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const hmac = (key: string | Buffer, value: string) =>
  createHmac('sha256', key).update(value).digest();
const timestamp = (date: Date) => date.toISOString().replace(/[:-]|\.\d{3}/g, '');

/** RFC 6266/5987: safe ASCII fallback plus the original UTF-8 name. */
export function downloadDisposition(name: string): string {
  const fallback = name.replace(/[^\x20-\x7e]|["\\;]/g, '_');
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encode(name)}`;
}

export function signS3Request(
  config: StorageConfig,
  method: string,
  u: URL,
  date: string,
  headers: Record<string, string>,
  payloadHash: string,
) {
  const names = Object.keys(headers).sort();
  const canonicalHeaders = names
    .map((name) => `${name}:${headers[name]!.trim().replace(/\s+/g, ' ')}\n`)
    .join('');
  const query = [...u.searchParams.entries()]
    .map(([k, v]) => [encode(k), encode(v)] as const)
    .sort(([ak, av], [bk, bv]) => (ak < bk ? -1 : ak > bk ? 1 : av < bv ? -1 : av > bv ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
  const canonical = [
    method,
    u.pathname,
    query,
    canonicalHeaders,
    names.join(';'),
    payloadHash,
  ].join('\n');
  const day = date.slice(0, 8);
  const scope = `${day}/${config.S3_REGION}/s3/aws4_request`;
  const signingKey = hmac(
    hmac(hmac(hmac(`AWS4${config.S3_SECRET_ACCESS_KEY}`, day), config.S3_REGION), 's3'),
    'aws4_request',
  );
  return {
    signature: hmac(
      signingKey,
      `AWS4-HMAC-SHA256\n${date}\n${scope}\n${sha256(canonical)}`,
    ).toString('hex'),
    scope,
    signedHeaders: names.join(';'),
  };
}

/** Small S3 SigV4 adapter: bounded PutObject, HeadObject/HeadBucket, DeleteObject and presigned GET.
 * Cryptographic primitives are provided by Node/OpenSSL. No credential or signed URL is logged.
 * Contract/vectors are tested independently; multipart S3, retries and credential discovery are out of scope.
 */
export class S3Storage implements ObjectStorage {
  readonly bucket: string;
  constructor(private readonly config: StorageConfig) {
    this.bucket = config.S3_BUCKET;
  }

  private url(key: string | undefined, publicEndpoint = false): URL {
    const u = new URL(
      publicEndpoint
        ? (this.config.S3_PUBLIC_ENDPOINT ?? this.config.S3_ENDPOINT)
        : this.config.S3_ENDPOINT,
    );
    const path = key === undefined ? '' : key.split('/').map(encode).join('/');
    if (this.config.S3_FORCE_PATH_STYLE === 'true')
      u.pathname = `/${this.bucket}${key === undefined ? '' : `/${path}`}`;
    else {
      u.hostname = `${this.bucket}.${u.hostname}`;
      u.pathname = `/${path}`;
    }
    return u;
  }

  private async request(
    method: 'HEAD' | 'PUT' | 'DELETE',
    key?: string,
    data?: Buffer,
    mimeType?: string,
  ) {
    const url = this.url(key);
    const date = timestamp(new Date());
    const hash = sha256(data ?? '');
    const headers: Record<string, string> = {
      host: url.host,
      'x-amz-date': date,
      'x-amz-content-sha256': hash,
    };
    if (this.config.S3_SESSION_TOKEN)
      headers['x-amz-security-token'] = this.config.S3_SESSION_TOKEN;
    if (mimeType) headers['content-type'] = mimeType;
    const sig = signS3Request(this.config, method, url, date, headers, hash);
    headers.authorization = `AWS4-HMAC-SHA256 Credential=${this.config.S3_ACCESS_KEY_ID}/${sig.scope}, SignedHeaders=${sig.signedHeaders}, Signature=${sig.signature}`;
    try {
      const response = await fetch(url, {
        method,
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(20_000),
        ...(data ? { body: new Uint8Array(data) } : {}),
      });
      await response.body?.cancel();
      if (!response.ok && !(method === 'HEAD' && key !== undefined && response.status === 404))
        throw storageUnavailable();
      return response.status;
    } catch {
      throw storageUnavailable();
    }
  }
  async check() {
    await this.request('HEAD');
  }
  async put(key: string, data: Buffer, mimeType: string) {
    await this.request('PUT', key, data, mimeType);
  }
  async exists(key: string) {
    return (await this.request('HEAD', key)) !== 404;
  }
  async remove(key: string) {
    await this.request('DELETE', key);
  }

  downloadUrl(key: string, name: string, mimeType: string) {
    const now = new Date();
    const date = timestamp(now);
    const scope = `${date.slice(0, 8)}/${this.config.S3_REGION}/s3/aws4_request`;
    const url = this.url(key, true);
    const values = {
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': `${this.config.S3_ACCESS_KEY_ID}/${scope}`,
      'X-Amz-Date': date,
      'X-Amz-Expires': String(ATTACHMENT_LIMITS.downloadTtlSeconds),
      'X-Amz-SignedHeaders': 'host',
      'response-content-type': mimeType,
      'response-content-disposition': downloadDisposition(name),
      'response-cache-control': 'private, no-store',
      ...(this.config.S3_SESSION_TOKEN
        ? { 'X-Amz-Security-Token': this.config.S3_SESSION_TOKEN }
        : {}),
    };
    for (const [k, v] of Object.entries(values)) url.searchParams.set(k, v);
    url.searchParams.set(
      'X-Amz-Signature',
      signS3Request(this.config, 'GET', url, date, { host: url.host }, 'UNSIGNED-PAYLOAD')
        .signature,
    );
    url.search = [...url.searchParams.entries()]
      .map(([k, v]) => `${encode(k)}=${encode(v)}`)
      .join('&');
    return {
      url: url.toString(),
      expiresAt: new Date(now.getTime() + ATTACHMENT_LIMITS.downloadTtlSeconds * 1000),
    };
  }
}
