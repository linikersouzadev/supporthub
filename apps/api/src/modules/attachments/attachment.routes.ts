import { ATTACHMENT_LIMITS } from '@supporthub/domain';
import type { DatabaseClient } from '@supporthub/db';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '../../config/env.js';
import type { AuthGuards } from '../auth/guards.js';
import { AppError } from '../../shared/errors/app-error.js';
import { requestMetadata } from '../../shared/security/request-metadata.js';
import { createFixedWindowRateLimiter } from '../../shared/security/rate-limit.js';
import { attachmentListQuery, attachmentParams, uploadQuery } from './attachment.schemas.js';
import {
  cancelAttachment,
  createDownload,
  failUpload,
  finishUpload,
  listAttachments,
  reserveUpload,
  type AttachmentScope,
  type UploadReservation,
} from './attachment.service.js';
import { parseUpload } from './attachment.validation.js';
import type { ObjectStorage } from './object-storage.js';
import { storageUnavailable } from './storage.config.js';

export async function registerAttachmentRoutes(
  app: FastifyInstance,
  deps: {
    db: DatabaseClient;
    guards: AuthGuards;
    config: AppConfig;
    storage: ObjectStorage | null;
  },
) {
  const { db, guards, config, storage } = deps;
  await app.register(async (router) => {
    const limiter = createFixedWindowRateLimiter(
      ATTACHMENT_LIMITS.uploadAttempts,
      ATTACHMENT_LIMITS.uploadWindowMs,
    );
    let occupied = 0;
    const inflight = new Map<
      FastifyRequest,
      { scope: AttachmentScope; reservation?: UploadReservation; complete: boolean }
    >();
    const rateKeys = new Map<string, number>();
    const timer = setInterval(() => {
      for (const [key, expires] of rateKeys)
        if (expires <= Date.now()) {
          limiter.clear(key);
          rateKeys.delete(key);
        }
    }, ATTACHMENT_LIMITS.uploadWindowMs);
    timer.unref();
    router.addHook('onClose', async () => {
      clearInterval(timer);
    });
    const scopeOf = (request: FastifyRequest): AttachmentScope => ({
      workspaceId: request.auth!.workspaceId!,
      userId: request.auth!.userId,
      sessionId: request.auth!.sessionId,
      ticketId: z.object({ ticketId: z.string().uuid() }).parse(request.params).ticketId,
    });
    const common = [guards.requireAuth, guards.requireWorkspace, guards.requireTrustedOrigin];
    const abandon = async (request: FastifyRequest) => {
      const state = inflight.get(request);
      if (state?.reservation && !state.complete && storage) {
        try {
          await failUpload(db, storage, state.reservation);
        } catch {
          request.log.warn(
            { attachmentId: state.reservation.attachment.id },
            'Attachment cleanup deferred to lease expiration',
          );
        }
      }
    };
    const release = (request: FastifyRequest) => {
      if (inflight.delete(request)) occupied--;
    };
    router.addHook('onError', async (request) => {
      await abandon(request);
    });
    router.addHook('onRequestAbort', async (request) => {
      await abandon(request);
      release(request);
    });
    router.addHook('onTimeout', async (request) => {
      await abandon(request);
      release(request);
    });
    router.addHook('onResponse', async (request) => {
      release(request);
    });

    // Authentication, process concurrency and DB reservations run in onRequest BEFORE buffering.
    // Native Node Request.formData handles parsing; the entire HTTP body is strictly bounded.
    router.addContentTypeParser(
      /^multipart\/form-data(?:;.*)?$/i,
      {
        parseAs: 'buffer',
        bodyLimit: ATTACHMENT_LIMITS.fileBytes + 16_384,
      },
      (_request, body, done) => {
        done(null, body);
      },
    );

    router.post(
      '/tickets/:ticketId/attachments',
      {
        bodyLimit: ATTACHMENT_LIMITS.fileBytes + 16_384,
        onRequest: [
          ...common,
          guards.requirePermission('tickets.attachments.create'),
          async (request, reply) => {
            if (!storage) throw storageUnavailable();
            if (request.headers.origin !== config.WEB_ORIGIN)
              throw new AppError('FORBIDDEN', 403, 'Origem obrigatória e não permitida.');
            if (!/^multipart\/form-data;/i.test(request.headers['content-type'] ?? ''))
              throw new AppError('ATTACHMENT_TYPE_INVALID', 415, 'Use multipart/form-data.');
            const input = uploadQuery.parse(request.query);
            const scope = scopeOf(request);
            const key = `${scope.workspaceId}:${scope.userId}`;
            const rate = limiter.consume(key);
            if (!rateKeys.has(key) || rateKeys.get(key)! <= Date.now())
              rateKeys.set(key, Date.now() + ATTACHMENT_LIMITS.uploadWindowMs);
            if (!rate.allowed) {
              reply.header('Retry-After', rate.retryAfterSeconds);
              throw new AppError(
                'RATE_LIMITED',
                429,
                'Limite de uploads atingido. Aguarde para tentar novamente.',
              );
            }
            if (occupied >= 4) {
              reply.header('Retry-After', 2);
              throw new AppError(
                'RATE_LIMITED',
                429,
                'Há uploads em andamento. Tente novamente em instantes.',
              );
            }
            occupied++;
            const state: {
              scope: AttachmentScope;
              reservation?: UploadReservation;
              complete: boolean;
            } = { scope, complete: false };
            inflight.set(request, state);
            state.reservation = await reserveUpload(db, storage, scope, input);
          },
        ],
      },
      async (request, reply) => {
        const state = inflight.get(request)!;
        if (!Buffer.isBuffer(request.body))
          throw new AppError('VALIDATION_ERROR', 400, 'Corpo de upload inválido.');
        const file = await parseUpload(request.headers['content-type']!, request.body);
        const result = await finishUpload(
          db,
          storage!,
          state.scope,
          state.reservation!,
          file,
          requestMetadata(request),
        );
        state.complete = true;
        reply.header('Cache-Control', 'no-store');
        return reply.status(result.replayed ? 200 : 201).send(result);
      },
    );

    router.get(
      '/tickets/:ticketId/attachments',
      { onRequest: [...common, guards.requirePermission('tickets.attachments.read')] },
      async (request, reply) => {
        reply.header('Cache-Control', 'private, no-store');
        return listAttachments(db, scopeOf(request), attachmentListQuery.parse(request.query));
      },
    );
    router.post(
      '/tickets/:ticketId/attachments/:attachmentId/download-url',
      { onRequest: [...common, guards.requirePermission('tickets.attachments.download')] },
      async (request, reply) => {
        if (!storage) throw storageUnavailable();
        const { attachmentId } = attachmentParams.parse(request.params);
        const { audience } = z
          .object({ audience: z.enum(['INTERNAL', 'PUBLIC']).default('INTERNAL') })
          .strict()
          .parse(request.query);
        reply.header('Cache-Control', 'private, no-store');
        return createDownload(
          db,
          storage,
          scopeOf(request),
          attachmentId,
          audience,
          requestMetadata(request),
        );
      },
    );
    router.delete(
      '/tickets/:ticketId/attachments/:attachmentId',
      { onRequest: [...common, guards.requirePermission('tickets.attachments.delete_pending')] },
      async (request, reply) => {
        const { attachmentId } = attachmentParams.parse(request.params);
        await cancelAttachment(db, scopeOf(request), attachmentId, requestMetadata(request));
        return reply.status(204).send();
      },
    );
  });
}
