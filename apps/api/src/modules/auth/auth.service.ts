import type { DatabaseClient } from '@supporthub/db';
import { consumeFakePasswordWork, verifyPassword } from './password.service.js';
import { normalizeEmail } from './email.js';

export async function authenticateCredentials(
  db: DatabaseClient,
  emailInput: string,
  password: string,
) {
  const email = normalizeEmail(emailInput);
  const user = await db.user.findUnique({ where: { email } });
  if (!user) {
    await consumeFakePasswordWork(password);
    return null;
  }
  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid || user.status !== 'ACTIVE') return null;
  return user;
}
