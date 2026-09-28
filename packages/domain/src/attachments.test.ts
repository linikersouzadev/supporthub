import { describe, expect, it } from 'vitest';
import { attachmentInputError, ATTACHMENT_LIMITS } from './attachments.js';
import { roleHasPermission, ROLES } from './rbac.js';

describe('attachment policy', () => {
  it('limits names, extensions and inclusive sizes without rejecting Unicode names', () => {
    expect(attachmentInputError('Evidência.PNG', ATTACHMENT_LIMITS.fileBytes)).toBeNull();
    for (const name of ['../../log.txt', 'a\\log.txt', 'a\r\n.txt', 'x.svg', 'x.exe', 'x.docx'])
      expect(attachmentInputError(name, 1)).not.toBeNull();
    expect(attachmentInputError('a.txt', 0)).not.toBeNull();
    expect(attachmentInputError('a.txt', ATTACHMENT_LIMITS.fileBytes + 1)).not.toBeNull();
  });
  it('keeps the analyst read-only and allows operations for the service team', () => {
    for (const role of ROLES) {
      expect(roleHasPermission(role, 'tickets.attachments.read')).toBe(true);
      expect(roleHasPermission(role, 'tickets.attachments.download')).toBe(true);
      expect(roleHasPermission(role, 'tickets.attachments.create')).toBe(role !== 'ANALYST');
      expect(roleHasPermission(role, 'tickets.attachments.delete_pending')).toBe(
        role !== 'ANALYST',
      );
    }
  });
});
