import { MESSAGE_KINDS, RESOLUTION_CAUSES, TICKET_STATUSES } from '@supporthub/domain';
import { z } from 'zod';

const messageFields = {
  content: z.string().trim().min(1).max(8000),
  clientMessageId: z.string().uuid(),
  attachmentIds: z
    .array(z.string().uuid())
    .max(5)
    .refine((ids) => new Set(ids).size === ids.length)
    .optional(),
};
export const messageSchema = z.discriminatedUnion('kind', [
  z.object({ ...messageFields, kind: z.literal(MESSAGE_KINDS[0]) }).strict(),
  z.object({ ...messageFields, kind: z.literal(MESSAGE_KINDS[1]) }).strict(),
  z
    .object({
      ...messageFields,
      kind: z.literal(MESSAGE_KINDS[2]),
      contactId: z.string().uuid().nullable().optional(),
    })
    .strict(),
]);
export type MessageInput = z.infer<typeof messageSchema>;

export const timelineQuerySchema = z
  .object({
    audience: z.enum(['INTERNAL', 'PUBLIC']).default('INTERNAL'),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    before: z.string().uuid().optional(),
  })
  .strict();
export type TimelineQuery = z.infer<typeof timelineQuerySchema>;

const expectedVersion = z.number().int().min(0).max(2147483647);
const reason = z.string().trim().min(3).max(1000);
export const transitionSchema = z
  .object({ toStatus: z.enum(TICKET_STATUSES), expectedVersion, reason: reason.optional() })
  .strict();
export const resolveSchema = z
  .object({
    expectedVersion,
    summary: z.string().trim().min(10).max(4000),
    cause: z.enum(RESOLUTION_CAUSES).optional(),
  })
  .strict();
export const closeSchema = z.object({ expectedVersion }).strict();
export const reopenSchema = z.object({ expectedVersion, reason }).strict();

export type StateCommand =
  | ({ action: 'transition' } & z.infer<typeof transitionSchema>)
  | ({ action: 'resolve' } & z.infer<typeof resolveSchema>)
  | ({ action: 'close' } & z.infer<typeof closeSchema>)
  | ({ action: 'reopen' } & z.infer<typeof reopenSchema>);
