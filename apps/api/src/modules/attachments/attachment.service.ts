import { randomUUID } from 'node:crypto';
import type { DatabaseClient, Prisma } from '@supporthub/db';
import {
  ATTACHMENT_LIMITS,
  allowsMessage,
  MESSAGE_PERMISSIONS,
  type MessageKind,
  type Permission,
} from '@supporthub/domain';
import { AppError } from '../../shared/errors/app-error.js';
import type { RequestMetadata } from '../../shared/security/request-metadata.js';
import { lockTicket, requireTicketPermission } from '../tickets/ticket-history.js';
import type { AttachmentListQuery, UploadInput } from './attachment.schemas.js';
import type { ValidatedFile } from './attachment.validation.js';
import type { ObjectStorage } from './object-storage.js';
import { storageUnavailable } from './storage.config.js';

export type StoredAttachment = Prisma.AttachmentGetPayload<Record<string, never>>;
export interface AttachmentScope {
  workspaceId: string;
  ticketId: string;
  userId: string;
  sessionId: string;
}
export interface UploadReservation {
  attachment: StoredAttachment;
  replay: boolean;
}
const conflict = () =>
  new AppError(
    'ATTACHMENT_STATE_CONFLICT',
    409,
    'Anexo indisponível para esta operação. Remova-o e envie novamente.',
  );

export const attachmentSelect = {
  id: true,
  name: true,
  mimeType: true,
  size: true,
  attachedAt: true,
} as const;
export function attachmentDto(row: Pick<StoredAttachment, keyof typeof attachmentSelect>) {
  return {
    id: row.id,
    name: row.name!,
    mimeType: row.mimeType!,
    size: row.size!,
    attachedAt: row.attachedAt,
  };
}
function uploadDto(row: StoredAttachment) {
  return {
    ...attachmentDto(row),
    kind: row.kind,
    state: row.state,
    expiresAt: row.state === 'ATTACHED' ? null : row.expiresAt,
  };
}

async function requireSession(
  tx: Prisma.TransactionClient,
  scope: AttachmentScope,
  permission: Permission,
) {
  const session = await tx.session.findFirst({
    where: {
      id: scope.sessionId,
      userId: scope.userId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
      user: { status: 'ACTIVE' },
    },
    select: { activeWorkspaceId: true },
  });
  if (!session) throw new AppError('SESSION_EXPIRED', 401, 'Sessão inválida ou expirada.');
  if (session.activeWorkspaceId !== scope.workspaceId)
    throw new AppError('WORKSPACE_CHANGED', 409, 'O Workspace mudou. Atualize a página.');
  await requireTicketPermission(tx, scope.workspaceId, scope.userId, 'tickets.read');
  await requireTicketPermission(tx, scope.workspaceId, scope.userId, permission);
}

async function audit(
  tx: Prisma.TransactionClient,
  row: StoredAttachment,
  action: string,
  actor: string | null,
  metadata: RequestMetadata,
) {
  await tx.auditLog.create({
    data: {
      workspaceId: row.workspaceId,
      actorUserId: actor,
      action,
      entityType: 'Attachment',
      entityId: row.id,
      ipAddress: metadata.ipAddress,
      userAgent: metadata.userAgent,
      requestId: metadata.requestId,
      metadata: {
        ticketId: row.ticketId,
        ...(row.messageId ? { messageId: row.messageId } : {}),
        kind: row.kind,
        size: row.size,
      },
    },
  });
}

export async function reserveUpload(
  db: DatabaseClient,
  storage: ObjectStorage,
  scope: AttachmentScope,
  input: UploadInput,
): Promise<UploadReservation> {
  return db.$transaction(async (tx) => {
    const ticket = await lockTicket(tx, scope.workspaceId, scope.ticketId);
    await requireSession(tx, scope, 'tickets.attachments.create');
    await requireTicketPermission(
      tx,
      scope.workspaceId,
      scope.userId,
      MESSAGE_PERMISSIONS[input.kind],
    );
    const existing = await tx.attachment.findUnique({
      where: {
        workspaceId_ticketId_clientUploadId: {
          workspaceId: scope.workspaceId,
          ticketId: scope.ticketId,
          clientUploadId: input.clientUploadId,
        },
      },
    });
    if (existing) {
      if (existing.uploadedByUserId !== scope.userId || existing.kind !== input.kind)
        throw new AppError('UPLOAD_ID_CONFLICT', 409, 'Esta chave de upload já foi utilizada.');
      if (existing.bucket !== storage.bucket) throw storageUnavailable();
      if (existing.state === 'UPLOADING' && existing.expiresAt > new Date())
        throw new AppError(
          'UPLOAD_IN_PROGRESS',
          409,
          'Upload em andamento. Aguarde e tente novamente com a mesma chave.',
        );
      if (
        existing.state === 'ATTACHED' ||
        (existing.state === 'READY' && existing.expiresAt > new Date())
      )
        return { attachment: existing, replay: true };
      throw conflict();
    }
    if (!allowsMessage(ticket.status, input.kind))
      throw new AppError(
        'TICKET_STATE_CONFLICT',
        409,
        'O chamado não permite este tipo de interação.',
      );
    const count = await tx.attachment.count({
      where: {
        workspaceId: scope.workspaceId,
        ticketId: scope.ticketId,
        uploadedByUserId: scope.userId,
        state: { in: ['UPLOADING', 'READY'] },
        expiresAt: { gt: new Date() },
      },
    });
    if (count >= ATTACHMENT_LIMITS.pendingFiles)
      throw new AppError(
        'ATTACHMENT_LIMIT',
        409,
        'Limite de 10 uploads pendentes neste chamado. Cancele os arquivos não utilizados.',
      );
    const id = randomUUID();
    const attachment = await tx.attachment.create({
      data: {
        id,
        workspaceId: scope.workspaceId,
        ticketId: scope.ticketId,
        uploadedByUserId: scope.userId,
        clientUploadId: input.clientUploadId,
        kind: input.kind,
        bucket: storage.bucket,
        objectKey: `workspaces/${scope.workspaceId}/tickets/${scope.ticketId}/attachments/${id}`,
        expiresAt: new Date(Date.now() + ATTACHMENT_LIMITS.uploadLeaseMs),
      },
    });
    return { attachment, replay: false };
  });
}

/** Finalizes only its own reservation. Failure never overwrites an existing successful upload. */
export async function finishUpload(
  db: DatabaseClient,
  storage: ObjectStorage,
  scope: AttachmentScope,
  reservation: UploadReservation,
  file: ValidatedFile,
  metadata: RequestMetadata,
) {
  const original = reservation.attachment;
  if (!reservation.replay) await storage.put(original.objectKey, file.bytes, file.mimeType);
  return db.$transaction(async (tx) => {
    const ticket = await lockTicket(tx, scope.workspaceId, scope.ticketId);
    await requireSession(tx, scope, 'tickets.attachments.create');
    await requireTicketPermission(
      tx,
      scope.workspaceId,
      scope.userId,
      MESSAGE_PERMISSIONS[original.kind],
    );
    const row = await tx.attachment.findUniqueOrThrow({ where: { id: original.id } });
    if (reservation.replay) {
      if (
        row.name !== file.name ||
        row.size !== file.size ||
        row.sha256 !== file.sha256 ||
        row.mimeType !== file.mimeType
      )
        throw new AppError(
          'UPLOAD_ID_CONFLICT',
          409,
          'A chave de upload não corresponde a este arquivo.',
        );
      if (!(row.state === 'ATTACHED' || (row.state === 'READY' && row.expiresAt > new Date())))
        throw conflict();
      return { attachment: uploadDto(row), replayed: true };
    }
    if (!allowsMessage(ticket.status, row.kind))
      throw new AppError(
        'TICKET_STATE_CONFLICT',
        409,
        'O estado do chamado mudou durante o upload.',
      );
    if (row.state !== 'UPLOADING' || row.expiresAt <= new Date()) throw conflict();
    const updated = await tx.attachment.update({
      where: { id: row.id },
      data: {
        state: 'READY',
        name: file.name,
        declaredMime: file.declaredMime,
        mimeType: file.mimeType,
        size: file.size,
        sha256: file.sha256,
        completedAt: new Date(),
        expiresAt: new Date(Date.now() + ATTACHMENT_LIMITS.pendingTtlMs),
      },
    });
    await audit(tx, updated, 'ATTACHMENT_UPLOADED', scope.userId, metadata);
    return { attachment: uploadDto(updated), replayed: false };
  });
}

/** A delayed PUT may finish after cancellation. Clear the tombstone so cleanup retries it.
 * The upload lease keeps GC from declaring a canceled in-flight object deleted too early.
 */
export async function failUpload(
  db: DatabaseClient,
  storage: ObjectStorage,
  reservation: UploadReservation,
) {
  if (reservation.replay) return;
  const original = reservation.attachment;
  const failed = await db.$transaction(async (tx) => {
    await lockTicket(tx, original.workspaceId, original.ticketId);
    const row = await tx.attachment.findUniqueOrThrow({ where: { id: original.id } });
    if (row.state === 'ATTACHED' || row.state === 'READY') return false;
    await tx.attachment.update({
      where: { id: row.id },
      data: {
        state: row.state === 'UPLOADING' ? 'FAILED' : row.state,
        cleanupAfter: original.expiresAt,
        objectDeletedAt: null,
      },
    });
    return true;
  });
  if (!failed) return;
  // Cleanup is deliberately allowed to fail: the DB retains a retriable record.
  try {
    await storage.remove(original.objectKey);
  } catch {
    /* next cleanup batch retries */
  }
}

export async function attachFiles(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  ticketId: string,
  userId: string,
  messageId: string,
  kind: MessageKind,
  ids: string[],
  metadata: RequestMetadata,
) {
  if (ids.length === 0) return [];
  await requireTicketPermission(tx, workspaceId, userId, 'tickets.attachments.create');
  if (ids.length > ATTACHMENT_LIMITS.messageFiles || new Set(ids).size !== ids.length)
    throw conflict();
  // Caller already holds the ticket lock. Cancellation and cleanup use the same lock order.
  const rows = await tx.attachment.findMany({
    where: { workspaceId, ticketId, id: { in: ids } },
    orderBy: { id: 'asc' },
  });
  if (
    rows.length !== ids.length ||
    rows.some(
      (r) =>
        r.uploadedByUserId !== userId ||
        r.kind !== kind ||
        r.state !== 'READY' ||
        r.expiresAt <= new Date(),
    )
  )
    throw conflict();
  if (rows.reduce((total, row) => total + row.size!, 0) > ATTACHMENT_LIMITS.messageBytes)
    throw new AppError('ATTACHMENT_LIMIT', 409, 'Os anexos da mensagem excedem 25 MiB.');
  const result = [];
  for (const row of rows) {
    const updated = await tx.attachment.update({
      where: { id: row.id },
      data: { state: 'ATTACHED', messageId, attachedAt: new Date() },
    });
    await audit(tx, updated, 'ATTACHMENT_ATTACHED', userId, metadata);
    result.push(attachmentDto(updated));
  }
  return result;
}

async function requireReadable(
  db: DatabaseClient,
  scope: AttachmentScope,
  audience: 'INTERNAL' | 'PUBLIC',
) {
  await requireSession(db, scope, 'tickets.attachments.read');
  if (audience === 'INTERNAL')
    await requireTicketPermission(db, scope.workspaceId, scope.userId, 'tickets.notes.read');
  const ticket = await db.ticket.findFirst({
    where: { workspaceId: scope.workspaceId, id: scope.ticketId },
    select: { id: true },
  });
  if (!ticket) throw new AppError('TICKET_NOT_FOUND', 404, 'Chamado não encontrado.');
}

export async function listAttachments(
  db: DatabaseClient,
  scope: AttachmentScope,
  query: AttachmentListQuery,
) {
  await requireReadable(db, scope, query.audience);
  const where: Prisma.AttachmentWhereInput = {
    workspaceId: scope.workspaceId,
    ticketId: scope.ticketId,
    state: 'ATTACHED',
    ...(query.audience === 'PUBLIC'
      ? { message: { is: { kind: { in: ['PUBLIC_REPLY', 'CUSTOMER_MESSAGE'] } } } }
      : {}),
  };
  let after: Prisma.AttachmentWhereInput = {};
  if (query.before) {
    const cursor = await db.attachment.findFirst({
      where: { ...where, id: query.before },
      select: { id: true, attachedAt: true },
    });
    if (!cursor)
      throw new AppError('ATTACHMENT_CURSOR_INVALID', 400, 'Cursor inválido para esta lista.');
    after = {
      OR: [
        { attachedAt: { lt: cursor.attachedAt! } },
        { attachedAt: cursor.attachedAt, id: { lt: cursor.id } },
      ],
    };
  }
  const rows = await db.attachment.findMany({
    where: { ...where, ...after },
    orderBy: [{ attachedAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    select: { ...attachmentSelect, kind: true, messageId: true },
  });
  const page = rows.slice(0, query.limit);
  return {
    items: page.map((r) => ({ ...attachmentDto(r), kind: r.kind, messageId: r.messageId })),
    pagination: {
      hasMore: rows.length > query.limit,
      before: rows.length > query.limit ? page.at(-1)!.id : null,
    },
  };
}

export async function createDownload(
  db: DatabaseClient,
  storage: ObjectStorage,
  scope: AttachmentScope,
  id: string,
  audience: 'INTERNAL' | 'PUBLIC',
  metadata: RequestMetadata,
) {
  await requireReadable(db, scope, audience);
  await requireTicketPermission(
    db,
    scope.workspaceId,
    scope.userId,
    'tickets.attachments.download',
  );
  const row = await db.attachment.findFirst({
    where: {
      id,
      workspaceId: scope.workspaceId,
      ticketId: scope.ticketId,
      state: 'ATTACHED',
      ...(audience === 'PUBLIC'
        ? { message: { is: { kind: { in: ['PUBLIC_REPLY', 'CUSTOMER_MESSAGE'] } } } }
        : {}),
    },
  });
  if (!row) throw new AppError('ATTACHMENT_NOT_FOUND', 404, 'Anexo não encontrado.');
  if (row.kind === 'INTERNAL_NOTE')
    await requireTicketPermission(db, scope.workspaceId, scope.userId, 'tickets.notes.read');
  if (row.bucket !== storage.bucket) throw storageUnavailable();
  if (!(await storage.exists(row.objectKey)))
    throw new AppError(
      'ATTACHMENT_OBJECT_MISSING',
      503,
      'Arquivo temporariamente indisponível. Informe o identificador da requisição ao administrador.',
    );
  await requireSession(db, scope, 'tickets.attachments.download');
  const result = storage.downloadUrl(row.objectKey, row.name!, row.mimeType!);
  await audit(db, row, 'ATTACHMENT_DOWNLOAD_URL_ISSUED', scope.userId, metadata);
  return result;
}

export async function cancelAttachment(
  db: DatabaseClient,
  scope: AttachmentScope,
  id: string,
  metadata: RequestMetadata,
) {
  return db.$transaction(async (tx) => {
    await lockTicket(tx, scope.workspaceId, scope.ticketId);
    await requireSession(tx, scope, 'tickets.attachments.delete_pending');
    const row = await tx.attachment.findFirst({
      where: {
        id,
        workspaceId: scope.workspaceId,
        ticketId: scope.ticketId,
        uploadedByUserId: scope.userId,
      },
    });
    if (!row) throw new AppError('ATTACHMENT_NOT_FOUND', 404, 'Anexo não encontrado.');
    if (row.state === 'ATTACHED') throw conflict();
    if (['CANCELED', 'EXPIRED', 'FAILED'].includes(row.state)) return;
    const updated = await tx.attachment.update({
      where: { id },
      data: {
        state: 'CANCELED',
        cleanupAfter: row.state === 'UPLOADING' ? row.expiresAt : new Date(),
      },
    });
    await audit(tx, updated, 'ATTACHMENT_CANCELED', scope.userId, metadata);
  });
}

async function deletePendingObject(db: DatabaseClient, storage: ObjectStorage, id: string) {
  const row = await db.attachment.findUniqueOrThrow({ where: { id } });
  if (
    !['FAILED', 'CANCELED', 'EXPIRED'].includes(row.state) ||
    !row.cleanupAfter ||
    row.cleanupAfter > new Date() ||
    row.objectDeletedAt ||
    row.bucket !== storage.bucket
  )
    return false;
  const expected = `workspaces/${row.workspaceId}/tickets/${row.ticketId}/attachments/${row.id}`;
  if (row.objectKey !== expected) throw new Error('Attachment key integrity violation.');
  await storage.remove(row.objectKey);
  await db.attachment.updateMany({
    where: { id, state: row.state, cleanupAfter: row.cleanupAfter, objectDeletedAt: null },
    data: { objectDeletedAt: new Date() },
  });
  return true;
}

export async function cleanupAttachments(
  db: DatabaseClient,
  storage: ObjectStorage,
  execute: boolean,
  limit = 100,
) {
  const now = new Date();
  const rows = await db.attachment.findMany({
    where: {
      bucket: storage.bucket,
      OR: [
        { state: { in: ['UPLOADING', 'READY'] }, expiresAt: { lte: now } },
        {
          state: { in: ['FAILED', 'CANCELED', 'EXPIRED'] },
          cleanupAfter: { lte: now },
          objectDeletedAt: null,
        },
      ],
    },
    orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }],
    take: Math.min(Math.max(limit, 1), 100),
  });
  const result = { candidates: rows.length, expired: 0, deleted: 0, failures: 0, dryRun: !execute };
  if (!execute) return result;
  for (const candidate of rows) {
    try {
      await db.$transaction(async (tx) => {
        await lockTicket(tx, candidate.workspaceId, candidate.ticketId);
        const current = await tx.attachment.findUniqueOrThrow({ where: { id: candidate.id } });
        if (['UPLOADING', 'READY'].includes(current.state) && current.expiresAt <= new Date()) {
          const row = await tx.attachment.update({
            where: { id: current.id },
            data: { state: 'EXPIRED', cleanupAfter: new Date() },
          });
          await audit(tx, row, 'ATTACHMENT_EXPIRED', null, {
            ipAddress: null,
            userAgent: 'attachment-cleanup',
            requestId: randomUUID(),
          });
          result.expired++;
        }
      });
      if (await deletePendingObject(db, storage, candidate.id)) result.deleted++;
    } catch {
      result.failures++;
    }
  }
  return result;
}
