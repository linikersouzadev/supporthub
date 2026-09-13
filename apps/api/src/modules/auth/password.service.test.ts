import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password.service.js';

describe('password hashing', () => {
  it('stores a versioned scrypt hash and verifies the password', async () => {
    const hash = await hashPassword('a-secure-password-123');
    expect(hash.startsWith('scrypt$v=1$')).toBe(true);
    expect(hash).not.toContain('a-secure-password-123');
    await expect(verifyPassword('a-secure-password-123', hash)).resolves.toBe(true);
    await expect(verifyPassword('wrong-password', hash)).resolves.toBe(false);
  });
});
