import type { Role } from '@supporthub/domain';
import type { DatabaseClient } from '@supporthub/db';
import type { AppConfig } from '../../config/env.js';
import { AppError } from '../../shared/errors/app-error.js';
import type { RequestMetadata } from '../../shared/security/request-metadata.js';
import { normalizeEmail } from './email.js';
import { hashPassword } from './password.service.js';
import { createOpaqueToken, hashOpaqueToken } from './token.service.js';

function invitationState(invitation: {
  acceptedAt: Date | null;
  revokedAt: Date | null;
  expiresAt: Date;
}): 'valid' | 'accepted' | 'revoked' | 'expired' {
  if (invitation.acceptedAt) return 'accepted';
  if (invitation.revokedAt) return 'revoked';
  if (invitation.expiresAt <= new Date()) return 'expired';
  return 'valid';
}

function throwInvitationState(state: ReturnType<typeof invitationState>): never {
  if (state === 'expired') {
    throw new AppError('INVITATION_EXPIRED', 410, 'Este convite expirou.');
  }
  if (state === 'accepted') {
    throw new AppError('INVITATION_ALREADY_USED', 409, 'Este convite já foi utilizado.');
  }
  throw new AppError('INVITATION_INVALID', 400, 'Convite inválido ou revogado.');
}

export async function createInvitation(
  db: DatabaseClient,
  config: AppConfig,
  workspaceId: string,
  actorUserId: string,
  emailInput: string,
  role: Role,
  metadata: RequestMetadata,
) {
  const email = normalizeEmail(emailInput);
  const existingMembership = await db.workspaceMembership.findFirst({
    where: { workspaceId, user: { email } },
  });
  if (existingMembership) {
    throw new AppError('CONFLICT', 409, 'Este usuário já possui vínculo com o Workspace.');
  }

  const activeInvitation = await db.workspaceInvitation.findFirst({
    where: {
      workspaceId,
      email,
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
  });
  if (activeInvitation) {
    throw new AppError('CONFLICT', 409, 'Já existe um convite pendente para este e-mail.');
  }

  const token = createOpaqueToken();
  const tokenHash = hashOpaqueToken(token);
  const expiresAt = new Date(Date.now() + config.INVITATION_TTL_HOURS * 60 * 60 * 1000);

  const invitation = await db.$transaction(async (tx) => {
    const created = await tx.workspaceInvitation.create({
      data: { workspaceId, email, role, tokenHash, invitedByUserId: actorUserId, expiresAt },
    });
    await tx.auditLog.create({
      data: {
        workspaceId,
        actorUserId,
        action: 'MEMBER_INVITED',
        entityType: 'WorkspaceInvitation',
        entityId: created.id,
        after: { email, role, expiresAt: expiresAt.toISOString() },
        ipAddress: metadata.ipAddress,
        userAgent: metadata.userAgent,
        requestId: metadata.requestId,
      },
    });
    return created;
  });

  return {
    invitation: { id: invitation.id, email, role, expiresAt },
    activationToken: token,
    activationUrl: `${config.APP_URL.replace(/\/$/, '')}/activate?token=${encodeURIComponent(token)}`,
  };
}

export async function validateInvitation(db: DatabaseClient, token: string) {
  const tokenHash = hashOpaqueToken(token);
  const invitation = await db.workspaceInvitation.findUnique({
    where: { tokenHash },
    include: { workspace: true },
  });
  if (!invitation) throw new AppError('INVITATION_INVALID', 400, 'Convite inválido.');
  const state = invitationState(invitation);
  if (state !== 'valid') throwInvitationState(state);
  const existingUser = await db.user.findUnique({ where: { email: invitation.email }, select: { id: true } });
  return {
    email: invitation.email,
    role: invitation.role as Role,
    workspace: { id: invitation.workspace.id, name: invitation.workspace.name, slug: invitation.workspace.slug },
    expiresAt: invitation.expiresAt,
    existingUser: Boolean(existingUser),
  };
}

export async function acceptInvitationForNewUser(
  db: DatabaseClient,
  token: string,
  name: string,
  password: string,
  metadata: RequestMetadata,
) {
  const tokenHash = hashOpaqueToken(token);
  const passwordHash = await hashPassword(password);

  return db.$transaction(async (tx) => {
    const invitation = await tx.workspaceInvitation.findUnique({ where: { tokenHash } });
    if (!invitation) throw new AppError('INVITATION_INVALID', 400, 'Convite inválido.');
    const state = invitationState(invitation);
    if (state !== 'valid') throwInvitationState(state);

    const existingUser = await tx.user.findUnique({ where: { email: invitation.email } });
    if (existingUser) {
      throw new AppError(
        'CONFLICT',
        409,
        'Este e-mail já possui conta. Autentique-se para aceitar o convite.',
      );
    }

    const claimed = await tx.workspaceInvitation.updateMany({
      where: {
        id: invitation.id,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { acceptedAt: new Date() },
    });
    if (claimed.count !== 1) {
      throw new AppError('INVITATION_ALREADY_USED', 409, 'Este convite não está mais disponível.');
    }

    const user = await tx.user.create({
      data: { name: name.trim(), email: invitation.email, passwordHash, status: 'ACTIVE' },
    });
    const membership = await tx.workspaceMembership.create({
      data: {
        userId: user.id,
        workspaceId: invitation.workspaceId,
        role: invitation.role,
        status: 'ACTIVE',
      },
    });
    await tx.auditLog.create({
      data: {
        workspaceId: invitation.workspaceId,
        actorUserId: user.id,
        action: 'INVITATION_ACCEPTED',
        entityType: 'WorkspaceMembership',
        entityId: membership.id,
        after: { userId: user.id, role: invitation.role },
        ipAddress: metadata.ipAddress,
        userAgent: metadata.userAgent,
        requestId: metadata.requestId,
      },
    });
    return { user: { id: user.id, name: user.name, email: user.email } };
  });
}

export async function acceptInvitationForExistingUser(
  db: DatabaseClient,
  token: string,
  userId: string,
  metadata: RequestMetadata,
) {
  const tokenHash = hashOpaqueToken(token);
  return db.$transaction(async (tx) => {
    const invitation = await tx.workspaceInvitation.findUnique({ where: { tokenHash } });
    if (!invitation) throw new AppError('INVITATION_INVALID', 400, 'Convite inválido.');
    const state = invitationState(invitation);
    if (state !== 'valid') throwInvitationState(state);

    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.status !== 'ACTIVE' || normalizeEmail(user.email) !== invitation.email) {
      throw new AppError('FORBIDDEN', 403, 'Este convite pertence a outra identidade.');
    }

    const existingMembership = await tx.workspaceMembership.findUnique({
      where: { userId_workspaceId: { userId, workspaceId: invitation.workspaceId } },
    });
    if (existingMembership) {
      throw new AppError('CONFLICT', 409, 'Sua conta já possui vínculo com este Workspace.');
    }

    const claimed = await tx.workspaceInvitation.updateMany({
      where: {
        id: invitation.id,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { acceptedAt: new Date() },
    });
    if (claimed.count !== 1) {
      throw new AppError('INVITATION_ALREADY_USED', 409, 'Este convite não está mais disponível.');
    }

    const membership = await tx.workspaceMembership.create({
      data: {
        userId,
        workspaceId: invitation.workspaceId,
        role: invitation.role,
        status: 'ACTIVE',
      },
    });
    await tx.auditLog.create({
      data: {
        workspaceId: invitation.workspaceId,
        actorUserId: userId,
        action: 'INVITATION_ACCEPTED',
        entityType: 'WorkspaceMembership',
        entityId: membership.id,
        after: { userId, role: invitation.role },
        ipAddress: metadata.ipAddress,
        userAgent: metadata.userAgent,
        requestId: metadata.requestId,
      },
    });
    return { workspaceId: invitation.workspaceId };
  });
}
