import { MESSAGE_KINDS } from '@supporthub/domain';
import { z } from 'zod';

export const uploadQuery = z
  .object({ kind: z.enum(MESSAGE_KINDS), clientUploadId: z.string().uuid() })
  .strict();
export const attachmentParams = z
  .object({ ticketId: z.string().uuid(), attachmentId: z.string().uuid() })
  .strict();
export const attachmentListQuery = z
  .object({
    audience: z.enum(['INTERNAL', 'PUBLIC']).default('INTERNAL'),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    before: z.string().uuid().optional(),
  })
  .strict();
export type UploadInput = z.infer<typeof uploadQuery>;
export type AttachmentListQuery = z.infer<typeof attachmentListQuery>;
