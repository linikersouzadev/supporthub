import type { DatabaseClient } from '@supporthub/db';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '../../config/env.js';
import { writeAudit } from '../audit/audit.service.js';
import { AppError } from '../../shared/errors/app-error.js';
import { createFixedWindowRateLimiter } from '../../shared/security/rate-limit.js';
import { requestMetadata } from '../../shared/security/request-metadata.js';
import { authenticateCredentials } from './auth.service.js';
import { expiredSessionCookie, readCookie, sessionCookie } from './cookie.js';
import type { AuthGuards } from './guards.js';
import {
  acceptInvitationForExistingUser,
  acceptInvitationForNewUser,
  validateInvitation,
} from './invitation.service.js';
import {
  buildSessionView,
  createSession,
  resolveSession,
  revokeSession,
  selectActiveWorkspace,
} from './session.service.js';
import { hashIdentifier } from './token.service.js';

const loginSchema = z.object({
  email: z.string().email().max(320),
  password: z.string().min(1).max(128),
});
const selectWorkspaceSchema = z.object({ workspaceId: z.string().uuid() });
const invitationTokenSchema = z.object({ token: z.string().min(20).max(512) });
const acceptInvitationSchema = invitationTokenSchema.extend({
  name: z.string().trim().min(2).max(120),
  password: z.string().min(10).max(128),
});

export interface AuthRouteOptions {
  db: DatabaseClient;
  config: AppConfig;
  guards: AuthGuards;
}

export async function registerAuthRoutes(
  app: FastifyInstance,
  { db, config, guards }: AuthRouteOptions,
): Promise<void> {
  const loginLimiter = createFixedWindowRateLimiter(
    config.LOGIN_RATE_LIMIT_MAX,
    config.LOGIN_RATE_LIMIT_WINDOW_SECONDS * 1000,
  );

  async function safeAudit(
    input: Parameters<typeof writeAudit>[1],
    metadata: ReturnType<typeof requestMetadata>,
  ): Promise<void> {
    try {
      await writeAudit(db, input, metadata);
    } catch (error) {
      app.log.warn({ err: error }, 'Failed to write authentication audit event');
    }
  }

  app.post('/auth/login', { preHandler: [guards.requireTrustedOrigin] }, async (request, reply) => {
    const rate = loginLimiter.consume(request.ip);
    if (!rate.allowed) {
      reply.header('retry-after', String(rate.retryAfterSeconds));
      throw new AppError('RATE_LIMITED', 429, 'Muitas tentativas. Aguarde antes de tentar novamente.');
    }

    const body = loginSchema.parse(request.body);
    const metadata = requestMetadata(request);
    const user = await authenticateCredentials(db, body.email, body.password);
    if (!user) {
      await safeAudit(
        {
          action: 'AUTH_LOGIN_FAILED',
          entityType: 'Session',
          metadata: { emailHash: hashIdentifier(body.email.trim().toLowerCase()) },
        },
        metadata,
      );
      throw new AppError('INVALID_CREDENTIALS', 401, 'E-mail ou senha inválidos.');
    }

    loginLimiter.clear(request.ip);
    const session = await createSession(db, config, user.id);
    await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const view = await buildSessionView(db, user.id, session.sessionId);
    await safeAudit(
      {
        workspaceId: view.activeWorkspace?.id ?? null,
        actorUserId: user.id,
        action: 'AUTH_LOGIN_SUCCEEDED',
        entityType: 'Session',
        entityId: session.sessionId,
      },
      metadata,
    );

    reply.header('set-cookie', sessionCookie(config, session.token, session.expiresAt));
    return view;
  });

  app.get('/auth/session', { preHandler: [guards.requireAuth] }, async (request) => {
    return buildSessionView(db, request.auth!.userId, request.auth!.sessionId);
  });

  app.post(
    '/auth/logout',
    { preHandler: [guards.requireTrustedOrigin] },
    async (request, reply) => {
      const token = readCookie(request.headers.cookie, config.SESSION_COOKIE_NAME);
      const auth = token ? await resolveSession(db, token) : null;
      if (auth) {
        await revokeSession(db, auth.sessionId);
        await safeAudit(
          {
            workspaceId: auth.workspaceId,
            actorUserId: auth.userId,
            action: 'AUTH_LOGOUT',
            entityType: 'Session',
            entityId: auth.sessionId,
          },
          requestMetadata(request),
        );
      }
      reply.header('set-cookie', expiredSessionCookie(config));
      return { status: 'ok' };
    },
  );

  app.post(
    '/auth/select-workspace',
    { preHandler: [guards.requireTrustedOrigin, guards.requireAuth] },
    async (request) => {
      const body = selectWorkspaceSchema.parse(request.body);
      const auth = request.auth!;
      const previousWorkspaceId = auth.workspaceId;
      const selected = await selectActiveWorkspace(db, auth.sessionId, auth.userId, body.workspaceId);
      if (!selected) {
        throw new AppError('WORKSPACE_ACCESS_DENIED', 403, 'Você não possui acesso a este Workspace.');
      }
      await safeAudit(
        {
          workspaceId: body.workspaceId,
          actorUserId: auth.userId,
          action: 'ACTIVE_WORKSPACE_CHANGED',
          entityType: 'Session',
          entityId: auth.sessionId,
          before: { workspaceId: previousWorkspaceId },
          after: { workspaceId: body.workspaceId },
        },
        requestMetadata(request),
      );
      return buildSessionView(db, auth.userId, auth.sessionId);
    },
  );

  app.post(
    '/auth/invitations/validate',
    { preHandler: [guards.requireTrustedOrigin] },
    async (request) => {
      const body = invitationTokenSchema.parse(request.body);
      return validateInvitation(db, body.token);
    },
  );

  app.post(
    '/auth/invitations/accept',
    { preHandler: [guards.requireTrustedOrigin] },
    async (request) => {
      const body = acceptInvitationSchema.parse(request.body);
      return acceptInvitationForNewUser(
        db,
        body.token,
        body.name,
        body.password,
        requestMetadata(request),
      );
    },
  );

  app.post(
    '/auth/invitations/accept-existing',
    { preHandler: [guards.requireTrustedOrigin, guards.requireAuth] },
    async (request) => {
      const body = invitationTokenSchema.parse(request.body);
      const auth = request.auth!;
      const accepted = await acceptInvitationForExistingUser(
        db,
        body.token,
        auth.userId,
        requestMetadata(request),
      );
      await selectActiveWorkspace(db, auth.sessionId, auth.userId, accepted.workspaceId);
      return buildSessionView(db, auth.userId, auth.sessionId);
    },
  );
}
