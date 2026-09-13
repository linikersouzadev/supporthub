import { permissionsForRole, type Role } from '@supporthub/domain';
import type { DatabaseClient } from '@supporthub/db';
import type { AppConfig } from '../../config/env.js';
import { createOpaqueToken, hashOpaqueToken } from './token.service.js';

export interface SessionView {
  user: {
    id: string;
    name: string;
    email: string;
  };
  workspaces: Array<{
    id: string;
    name: string;
    slug: string;
    role: Role;
  }>;
  activeWorkspace: {
    id: string;
    name: string;
    slug: string;
  } | null;
  role: Role | null;
  permissions: readonly string[];
}

export async function createSession(
  db: DatabaseClient,
  config: AppConfig,
  userId: string,
): Promise<{ token: string; expiresAt: Date; sessionId: string }> {
  const memberships = await db.workspaceMembership.findMany({
    where: { userId, status: 'ACTIVE' },
    select: { workspaceId: true },
    orderBy: { createdAt: 'asc' },
  });
  const activeWorkspaceId = memberships.length === 1 ? memberships[0]?.workspaceId ?? null : null;
  const token = createOpaqueToken();
  const tokenHash = hashOpaqueToken(token);
  const expiresAt = new Date(Date.now() + config.SESSION_TTL_HOURS * 60 * 60 * 1000);
  const session = await db.session.create({
    data: { userId, activeWorkspaceId, tokenHash, expiresAt },
    select: { id: true },
  });
  return { token, expiresAt, sessionId: session.id };
}

export interface ResolvedSession {
  sessionId: string;
  userId: string;
  workspaceId: string | null;
  membershipId: string | null;
  role: Role | null;
}

export async function resolveSession(
  db: DatabaseClient,
  token: string,
): Promise<ResolvedSession | null> {
  const tokenHash = hashOpaqueToken(token);
  const session = await db.session.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!session || session.revokedAt || session.expiresAt <= new Date()) return null;
  if (session.user.status !== 'ACTIVE') return null;

  let membershipId: string | null = null;
  let role: Role | null = null;
  let workspaceId = session.activeWorkspaceId;

  if (workspaceId) {
    const membership = await db.workspaceMembership.findUnique({
      where: { userId_workspaceId: { userId: session.userId, workspaceId } },
    });
    if (!membership || membership.status !== 'ACTIVE') {
      workspaceId = null;
      await db.session.update({
        where: { id: session.id },
        data: { activeWorkspaceId: null, lastSeenAt: new Date() },
      });
    } else {
      membershipId = membership.id;
      role = membership.role as Role;
      await db.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
    }
  } else {
    await db.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
  }

  return { sessionId: session.id, userId: session.userId, workspaceId, membershipId, role };
}

export async function revokeSession(db: DatabaseClient, sessionId: string): Promise<void> {
  await db.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function selectActiveWorkspace(
  db: DatabaseClient,
  sessionId: string,
  userId: string,
  workspaceId: string,
): Promise<boolean> {
  const membership = await db.workspaceMembership.findUnique({
    where: { userId_workspaceId: { userId, workspaceId } },
  });
  if (!membership || membership.status !== 'ACTIVE') return false;
  await db.session.update({ where: { id: sessionId }, data: { activeWorkspaceId: workspaceId } });
  return true;
}

export async function buildSessionView(
  db: DatabaseClient,
  userId: string,
  sessionId: string,
): Promise<SessionView> {
  const [user, session, memberships] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, name: true, email: true } }),
    db.session.findUniqueOrThrow({ where: { id: sessionId }, select: { activeWorkspaceId: true } }),
    db.workspaceMembership.findMany({
      where: { userId, status: 'ACTIVE' },
      include: { workspace: true },
      orderBy: { workspace: { name: 'asc' } },
    }),
  ]);

  const active = memberships.find((item) => item.workspaceId === session.activeWorkspaceId) ?? null;
  const role = active ? (active.role as Role) : null;
  return {
    user,
    workspaces: memberships.map((membership) => ({
      id: membership.workspace.id,
      name: membership.workspace.name,
      slug: membership.workspace.slug,
      role: membership.role as Role,
    })),
    activeWorkspace: active
      ? { id: active.workspace.id, name: active.workspace.name, slug: active.workspace.slug }
      : null,
    role,
    permissions: role ? permissionsForRole(role) : [],
  };
}
