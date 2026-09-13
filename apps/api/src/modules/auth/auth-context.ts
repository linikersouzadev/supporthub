import type { Role } from '@supporthub/domain';

export interface AuthContext {
  sessionId: string;
  userId: string;
  workspaceId: string | null;
  membershipId: string | null;
  role: Role | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthContext | null;
  }
}
