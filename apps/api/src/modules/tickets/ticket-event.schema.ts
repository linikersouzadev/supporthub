import { MESSAGE_KINDS, RESOLUTION_CAUSES } from '@supporthub/domain';
import { z } from 'zod';
import {
  ticketChannelSchema,
  ticketPrioritySchema,
  ticketStatusSchema,
  ticketTypeSchema,
} from './ticket.schemas.js';

const snapshotSchema = z
  .object({
    subject: z.string().min(3).max(200).optional(),
    type: ticketTypeSchema.optional(),
    channel: ticketChannelSchema.optional(),
    priority: ticketPrioritySchema.nullable().optional(),
    status: ticketStatusSchema.optional(),
    organizationId: z.string().uuid().optional(),
    projectId: z.string().uuid().nullable().optional(),
    contactId: z.string().uuid().nullable().optional(),
    assignedToUserId: z.string().uuid().nullable().optional(),
    assignedToName: z.string().nullable().optional(),
    resolvedAt: z.iso.datetime().nullable().optional(),
    closedAt: z.iso.datetime().nullable().optional(),
    lastReopenedAt: z.iso.datetime().nullable().optional(),
    reopenCount: z.number().int().min(0).optional(),
    resolutionSummary: z.string().min(10).max(4000).nullable().optional(),
    resolutionCause: z.enum(RESOLUTION_CAUSES).nullable().optional(),
  })
  .strict();

/** Internal writes also validate event payloads; message content is stored only in TicketMessage. */
export const liveEventPayloadSchema = z
  .object({
    schemaVersion: z.literal(1),
    origin: z.literal('LIVE'),
    before: snapshotSchema.optional(),
    after: snapshotSchema.optional(),
    reason: z.string().min(3).max(1000).optional(),
    kind: z.enum(MESSAGE_KINDS).optional(),
    causedByMessageId: z.string().uuid().optional(),
    number: z.number().int().positive().optional(),
  })
  .strict();
