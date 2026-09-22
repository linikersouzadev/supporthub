import { assertTestDatabaseUrl, createDatabaseClient, disconnectDatabase } from '@supporthub/db';
import { hashPassword } from '../modules/auth/password.service.js';

// This fixture is deliberately separate from the development administrator bootstrap.
const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error('Defina TEST_DATABASE_URL para preparar os testes E2E.');
assertTestDatabaseUrl(url);
const db = createDatabaseClient(url);
const password = process.env.E2E_ADMIN_PASSWORD ?? 'change-this-local-password';
const adminEmail = (process.env.E2E_ADMIN_EMAIL ?? 'admin@example.com').trim().toLowerCase();
const analystEmail = (process.env.E2E_ANALYST_EMAIL ?? 'analyst-e2e@example.test')
  .trim()
  .toLowerCase();
const analystPassword = process.env.E2E_ANALYST_PASSWORD ?? 'analyst-e2e-local-password';
if (adminEmail === analystEmail)
  throw new Error('Use contas diferentes para administrador e analista.');
if (password.length < 10 || analystPassword.length < 10)
  throw new Error('As senhas E2E precisam de pelo menos 10 caracteres.');
try {
  const workspace = await db.workspace.upsert({
    where: { slug: 'supporthub-e2e' },
    update: {},
    create: { name: 'SupportHub Local', slug: 'supporthub-e2e' },
  });
  for (const entry of [
    { email: adminEmail, name: 'Administrador E2E', password, role: 'ADMIN' as const },
    {
      email: analystEmail,
      name: 'Analista E2E',
      password: analystPassword,
      role: 'ANALYST' as const,
    },
  ]) {
    const existing = await db.user.findUnique({
      where: { email: entry.email },
      include: { memberships: true },
    });
    if (existing?.memberships.some((membership) => membership.workspaceId !== workspace.id)) {
      throw new Error(
        'A conta E2E pertence a outro Workspace. Escolha um e-mail exclusivo para os testes.',
      );
    }
    const passwordHash = await hashPassword(entry.password);
    await db.$transaction(async (tx) => {
      const user = await tx.user.upsert({
        where: { email: entry.email },
        update: { passwordHash, status: 'ACTIVE', name: entry.name },
        create: { email: entry.email, name: entry.name, passwordHash },
      });
      await tx.workspaceMembership.upsert({
        where: { userId_workspaceId: { userId: user.id, workspaceId: workspace.id } },
        update: { role: entry.role, status: 'ACTIVE' },
        create: { userId: user.id, workspaceId: workspace.id, role: entry.role },
      });
      await tx.session.deleteMany({ where: { userId: user.id } });
      await tx.auditLog.create({
        data: {
          workspaceId: workspace.id,
          actorUserId: user.id,
          action: 'E2E_IDENTITY_PREPARED',
          entityType: 'User',
          entityId: user.id,
          metadata: { fixture: true },
        },
      });
    });
  }
  process.stdout.write('Contas de teste preparadas no Workspace supporthub-e2e.\n');
} finally {
  await disconnectDatabase(db);
}
