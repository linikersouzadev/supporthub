import { describe, expect, it } from 'vitest';
import { parseUpload, validateFile } from './attachment.validation.js';
import { ATTACHMENT_LIMITS } from '@supporthub/domain';

describe('file boundary validation', () => {
  it('inspects actual bytes, allows UTF-8 text and rejects a declared/actual mismatch', () => {
    expect(
      validateFile('produção.log', 'application/octet-stream', Buffer.from('Execução concluída\n'))
        .mimeType,
    ).toBe('text/plain');
    expect(() => validateFile('print.png', 'image/png', Buffer.from('not a PNG'))).toThrow(
      'incompatíveis',
    );
    expect(() => validateFile('log.txt', 'image/jpeg', Buffer.from('log'))).toThrow(
      'incompatíveis',
    );
    expect(() => validateFile('log.txt', 'text/plain', Buffer.from([255, 0]))).toThrow();
    expect(() => validateFile('print.svg', 'image/svg+xml', Buffer.from('<svg/>'))).toThrow();
    expect(() => validateFile('empty.txt', 'text/plain', Buffer.alloc(0))).toThrow();
    expect(() =>
      validateFile('huge.txt', 'text/plain', Buffer.alloc(ATTACHMENT_LIMITS.fileBytes + 1, 'a')),
    ).toThrow('10 MiB');
  });
  it('uses a real multipart parser and accepts only one named file', async () => {
    const form = new FormData();
    form.append('file', new Blob(['Olá\n'], { type: 'text/plain' }), 'log.txt');
    const request = new Request('http://test.invalid', { method: 'POST', body: form });
    const parsed = await parseUpload(
      request.headers.get('content-type')!,
      Buffer.from(await request.arrayBuffer()),
    );
    expect(parsed.bytes.toString()).toBe('Olá\n');
    form.append('extra', 'not allowed');
    const bad = new Request('http://test.invalid', { method: 'POST', body: form });
    await expect(
      parseUpload(bad.headers.get('content-type')!, Buffer.from(await bad.arrayBuffer())),
    ).rejects.toThrow('somente um arquivo');
    const raw = Buffer.from(
      '--x\r\nContent-Disposition: form-data; name="file"; filename="../secret.txt"\r\nContent-Type: text/plain\r\n\r\nlog\r\n--x--\r\n',
    );
    await expect(parseUpload('multipart/form-data; boundary=x', raw)).rejects.toThrow();
    await expect(
      parseUpload('multipart/form-data; boundary=x', raw.subarray(0, 30)),
    ).rejects.toThrow();
  });
});
