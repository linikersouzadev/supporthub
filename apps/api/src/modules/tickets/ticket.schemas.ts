import { z } from 'zod';

export const ticketTypeSchema = z.enum([
  'QUESTION',
  'PROCEDURE',
  'ERROR',
  'INCIDENT',
  'REQUEST',
  'IMPROVEMENT',
  'TRAINING',
  'RETRAINING',
]);
export type TicketTypeInput = z.infer<typeof ticketTypeSchema>;

export const ticketPrioritySchema = z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']);
export type TicketPriorityInput = z.infer<typeof ticketPrioritySchema>;

export const ticketChannelSchema = z.enum([
  'WHATSAPP_GROUP',
  'WHATSAPP_DIRECT',
  'PHONE',
  'EMAIL',
  'TRAINING',
  'OTHER',
]);
export type TicketChannelInput = z.infer<typeof ticketChannelSchema>;

export const ticketStatusSchema = z.enum([
  'NEW',
  'TRIAGE',
  'IN_PROGRESS',
  'WAITING_CUSTOMER',
  'ESCALATED',
  'RESOLVED',
  'CLOSED',
]);
export type TicketStatusInput = z.infer<typeof ticketStatusSchema>;

const nullableUuid = z.preprocess(
  (value) => (value === '' ? null : value),
  z.string().uuid().nullable(),
);

const optionalNullableUuid = z.preprocess(
  (value) => (value === '' ? null : value),
  z.string().uuid().nullable().optional(),
);

const optionalNullablePriority = z.preprocess(
  (value) => (value === '' ? null : value),
  ticketPrioritySchema.nullable().optional(),
);

export const ticketParamsSchema = z.object({ ticketId: z.string().uuid() });

export const ticketListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
  q: z.string().trim().min(1).max(160).optional(),
  organizationId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  contactId: z.string().uuid().optional(),
  type: ticketTypeSchema.optional(),
  priority: ticketPrioritySchema.optional(),
  channel: ticketChannelSchema.optional(),
  status: ticketStatusSchema.optional(),
  assignedToUserId: z.string().uuid().optional(),
  unassigned: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

export const ticketCreateSchema = z
  .object({
    organizationId: z.string().uuid(),
    projectId: optionalNullableUuid,
    contactId: optionalNullableUuid,
    type: ticketTypeSchema,
    channel: ticketChannelSchema,
    subject: z.string().trim().min(3).max(200),
    description: z.string().trim().min(3).max(8000),
    priority: optionalNullablePriority,
    assignedToUserId: optionalNullableUuid,
  })
  .strict();

export const ticketUpdateSchema = z
  .object({
    subject: z.string().trim().min(3).max(200).optional(),
    type: ticketTypeSchema.optional(),
    channel: ticketChannelSchema.optional(),
    priority: optionalNullablePriority,
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'Informe ao menos um campo.' });

export const ticketAssignmentSchema = z.object({ userId: nullableUuid }).strict();
