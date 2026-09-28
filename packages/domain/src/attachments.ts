export const ATTACHMENT_LIMITS = {
  fileBytes: 10 * 1024 * 1024,
  messageBytes: 25 * 1024 * 1024,
  messageFiles: 5,
  pendingFiles: 10,
  uploadWindowMs: 5 * 60_000,
  uploadAttempts: 20,
  uploadLeaseMs: 10 * 60_000,
  pendingTtlMs: 24 * 60 * 60_000,
  downloadTtlSeconds: 60,
  concurrentBrowserUploads: 2,
} as const;

export const ATTACHMENT_FORMATS: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  pdf: 'application/pdf',
  txt: 'text/plain',
  log: 'text/plain',
};
export const ATTACHMENT_ACCEPT = Object.keys(ATTACHMENT_FORMATS)
  .map((x) => `.${x}`)
  .join(',');

export function attachmentExtension(name: string): string {
  return name.slice(name.lastIndexOf('.') + 1).toLowerCase();
}

/** UX preflight only. The API also inspects bytes and the actual received length. */
export function attachmentInputError(name: string, size: number): string | null {
  if (
    !name.trim() ||
    [...name].length > 255 ||
    [...name].some(
      (c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 || c === '/' || c === '\\',
    )
  )
    return 'Nome de arquivo inválido.';
  if (!Object.hasOwn(ATTACHMENT_FORMATS, attachmentExtension(name)))
    return 'Formato não aceito. Use PNG, JPEG, WebP, PDF, TXT ou LOG.';
  if (!Number.isSafeInteger(size) || size < 1 || size > ATTACHMENT_LIMITS.fileBytes)
    return 'O arquivo deve ter de 1 byte a 10 MiB.';
  return null;
}

export function formatAttachmentSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}
