import { createDatabaseClient, disconnectDatabase } from '@supporthub/db';
import { z } from 'zod';
import { loadConfig } from '../config/env.js';
import { loadRootEnvironment } from '../config/load-root-env.js';
import { normalizeEmail } from '../modules/auth/email.js';
import { hashPassword } from '../modules/auth/password.service.js';

loadRootEnvironment();
const config = loadConfig();

if (config.NODE_ENV === 'production') {
  throw new Error('bootstrap:admin is disabled in production by default. Provision production identity explicitly.');
}

const bootstrapSchema = z.object({
  BOOTSTRAP_WORKSPACE_NAME: z.string().trim().min(2).max(120),
  BOOTSTRAP_WORKSPACE_SLUG: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  BOOTSTRAP_ADMIN_NAME: z.string().trim().min(2).max(120),
  BOOTSTRAP_ADMIN_EMAIL: z.string().email().max(320),
  BOOTSTRAP_ADMIN_PASSWORD: z.string().min(10).max(128),
});

const bootstrap = bootstrapSchema.parse(process.env);
const db = createDatabaseClient(config.DATABASE_URL);

try {
  const email = normalizeEmail(bootstrap.BOOTSTRAP_ADMIN_EMAIL);
  const workspace = await db.workspace.upsert({
    where: { slug: bootstrap.BOOTSTRAP_WORKSPACE_SLUG },
    update: {},
    create: {
      name: bootstrap.BOOTSTRAP_WORKSPACE_NAME,
      slug: bootstrap.BOOTSTRAP_WORKSPACE_SLUG,
    },
  });

  const activeAdminCount = await db.workspaceMembership.count({
    where: { workspaceId: workspace.id, role: 'ADMIN', status: 'ACTIVE' },
  });
  const existingUser = await db.user.findUnique({ where: { email } });
  const existingMembership = existingUser
    ? await db.workspaceMembership.findUnique({
        where: { userId_workspaceId: { userId: existingUser.id, workspaceId: workspace.id } },
      })
    : null;

  if (activeAdminCount > 0) {
    if (existingMembership?.role === 'ADMIN' && existingMembership.status === 'ACTIVE') {
      process.stdout.write(`Bootstrap already satisfied for ${email} in ${workspace.slug}.\n`);
      process.exitCode = 0;
    } else {
      throw new Error(
        'Workspace already has an active administrator. Refusing to elevate another account through bootstrap.',
      );
    }
  } else {
    let user = existingUser;
    if (!user) {
      user = await db.user.create({
        data: {
          name: bootstrap.BOOTSTRAP_ADMIN_NAME,
          email,
          passwordHash: await hashPassword(bootstrap.BOOTSTRAP_ADMIN_PASSWORD),
          status: 'ACTIVE',
        },
      });
    } else if (user.status !== 'ACTIVE') {
      throw new Error('Bootstrap account exists but is not ACTIVE. Refusing to reactivate it implicitly.');
    }

    const membership = await db.workspaceMembership.upsert({
      where: { userId_workspaceId: { userId: user.id, workspaceId: workspace.id } },
      update: { role: 'ADMIN', status: 'ACTIVE' },
      create: { userId: user.id, workspaceId: workspace.id, role: 'ADMIN', status: 'ACTIVE' },
    });

    await db.auditLog.create({
      data: {
        workspaceId: workspace.id,
        actorUserId: user.id,
        action: 'BOOTSTRAP_ADMIN_ESTABLISHED',
        entityType: 'WorkspaceMembership',
        entityId: membership.id,
        after: { role: 'ADMIN', status: 'ACTIVE' },
        metadata: { source: 'bootstrap:admin' },
      },
    });

    process.stdout.write(`Bootstrap complete: ${email} is ADMIN of ${workspace.slug}.\n`);
  }
} finally {
  await disconnectDatabase(db);
}
