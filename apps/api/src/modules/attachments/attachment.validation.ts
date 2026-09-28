import { createHash } from 'node:crypto';
import {
  ATTACHMENT_FORMATS,
  ATTACHMENT_LIMITS,
  attachmentExtension,
  attachmentInputError,
} from '@supporthub/domain';
import { AppError } from '../../shared/errors/app-error.js';

export interface ValidatedFile {
  name: string;
  declaredMime: string;
  mimeType: string;
  size: number;
  sha256: string;
  bytes: Buffer;
}

export function validateFile(name: string, declaredMime: string, bytes: Buffer): ValidatedFile {
  const extension = attachmentExtension(name);
  const error = attachmentInputError(name, bytes.length);
  if (error)
    throw new AppError(
      bytes.length > ATTACHMENT_LIMITS.fileBytes
        ? 'ATTACHMENT_TOO_LARGE'
        : !Object.hasOwn(ATTACHMENT_FORMATS, extension)
          ? 'ATTACHMENT_TYPE_INVALID'
          : 'VALIDATION_ERROR',
      bytes.length > ATTACHMENT_LIMITS.fileBytes
        ? 413
        : !Object.hasOwn(ATTACHMENT_FORMATS, extension)
          ? 415
          : 400,
      error,
    );
  let detected = '';
  if (
    bytes.length >= 24 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    bytes.toString('ascii', 12, 16) === 'IHDR'
  )
    detected = 'image/png';
  else if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    detected = 'image/jpeg';
  else if (
    bytes.length >= 16 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP' &&
    bytes.readUInt32LE(4) + 8 === bytes.length
  )
    detected = 'image/webp';
  else if (
    /^%PDF-\d\.\d/.test(bytes.toString('ascii', 0, 8)) &&
    bytes.subarray(Math.max(0, bytes.length - 1024)).includes(Buffer.from('%%EOF'))
  )
    detected = 'application/pdf';
  else if (['txt', 'log'].includes(extension)) {
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (!bytes.some((byte) => byte < 32 && ![9, 10, 13].includes(byte))) detected = 'text/plain';
    } catch {
      /* Invalid UTF-8 is not accepted as text. */
    }
  }
  const declared = declaredMime.toLowerCase().split(';')[0]!.trim();
  if (
    !detected ||
    detected !== ATTACHMENT_FORMATS[extension] ||
    (declared && declared !== 'application/octet-stream' && declared !== detected)
  )
    throw new AppError(
      'ATTACHMENT_TYPE_INVALID',
      415,
      'Extensão, tipo declarado e conteúdo do arquivo são incompatíveis.',
    );
  return {
    name,
    declaredMime: declared,
    mimeType: detected,
    size: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    bytes,
  };
}

/** Native Node/Undici multipart parser, after Fastify's bounded body reader and authentication.
 * At most four uploads are admitted per API instance, limiting memory independently of user quotas.
 */
export async function parseUpload(contentType: string, body: Buffer): Promise<ValidatedFile> {
  try {
    // Check the first file header before the native parser normalizes filenames/paths.
    const end = body.indexOf('\r\n\r\n');
    if (end < 0 || end > 8192) throw new Error('Invalid header');
    const header = body.toString('utf8', 0, end);
    const filename = /filename="([^"\r\n]*)"/i.exec(header)?.[1];
    if (filename && /[/\\]|%0[ad]/i.test(filename)) throw new Error('Invalid filename');
    const form = await new Request('http://multipart.invalid', {
      method: 'POST',
      headers: { 'content-type': contentType },
      body: new Uint8Array(body),
    }).formData();
    const parts = [...form.entries()];
    if (parts.length !== 1 || parts[0]![0] !== 'file' || typeof parts[0]![1] === 'string')
      throw new Error('One file required');
    const file = parts[0]![1];
    return validateFile(file.name, file.type, Buffer.from(await file.arrayBuffer()));
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Envie somente um arquivo no campo file, com nome e multipart válidos.',
    );
  }
}
