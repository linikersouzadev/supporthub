import { roleHasPermission, type Permission } from '@supporthub/domain';
import type { DatabaseClient } from '@supporthub/db';
import type { FastifyRequest } from 'fastify';
import type { AppConfig } from '../../config/env.js';
import { AppError } from '../../shared/errors/app-error.js';
import { readCookie } from './cookie.js';
import { resolveSession } from './session.service.js';

export function createAuthGuards(db: DatabaseClient, config: AppConfig) {
  async function requireAuth(request: FastifyRequest): Promise<void> {
    const token = readCookie(request.headers.cookie, config.SESSION_COOKIE_NAME);
    if (!token) throw new AppError('AUTHENTICATION_REQUIRED', 401, 'Autenticação necessária.');
    const resolved = await resolveSession(db, token);
    if (!resolved) throw new AppError('SESSION_EXPIRED', 401, 'Sessão inválida ou expirada.');
    request.auth = resolved;
  }

  async function requireWorkspace(request: FastifyRequest): Promise<void> {
    if (!request.auth?.workspaceId || !request.auth.role || !request.auth.membershipId) {
      throw new AppError('WORKSPACE_REQUIRED', 409, 'Selecione um Workspace para continuar.');
    }
    const expectedWorkspace = request.headers['x-workspace-id'];
    if (expectedWorkspace !== undefined && expectedWorkspace !== request.auth.workspaceId) {
      throw new AppError(
        'WORKSPACE_CHANGED',
        409,
        'O Workspace da sessão mudou. Atualize a página antes de continuar.',
      );
    }
  }

  function requirePermission(permission: Permission) {
    return async function permissionGuard(request: FastifyRequest): Promise<void> {
      const role = request.auth?.role;
      if (!role || !roleHasPermission(role, permission)) {
        throw new AppError('FORBIDDEN', 403, 'Você não possui permissão para esta ação.');
      }
    };
  }

  async function requireTrustedOrigin(request: FastifyRequest): Promise<void> {
    const method = request.method.toUpperCase();
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return;
    const origin = request.headers.origin;
    if (origin && origin !== config.WEB_ORIGIN) {
      throw new AppError('FORBIDDEN', 403, 'Origem da requisição não permitida.');
    }
  }

  return { requireAuth, requireWorkspace, requirePermission, requireTrustedOrigin };
}

export type AuthGuards = ReturnType<typeof createAuthGuards>;
