import type { FastifyRequest } from 'fastify';

export interface RequestMetadata {
  ipAddress: string | null;
  userAgent: string | null;
  requestId: string;
}

export function requestMetadata(request: FastifyRequest): RequestMetadata {
  const userAgent = request.headers['user-agent'];
  return {
    ipAddress: request.ip || null,
    userAgent: typeof userAgent === 'string' ? userAgent.slice(0, 512) : null,
    requestId: request.id,
  };
}
