import { z } from 'zod';

export const clientStatusSchema = z.enum(['ACTIVE', 'INACTIVE']);
export type ClientStatus = z.infer<typeof clientStatusSchema>;

export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
});

const nameSchema = z.string().trim().min(2).max(160);
const notesSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  z.string().trim().max(4000).nullable().optional(),
);
const codeSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  z.string().trim().max(80).nullable().optional(),
);
const emailSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  z.string().trim().toLowerCase().email().max(320).nullable().optional(),
);
const phoneSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  z.string().trim().max(40).nullable().optional(),
);
const roleTitleSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  z.string().trim().max(120).nullable().optional(),
);

export const organizationParamsSchema = z.object({ organizationId: z.string().uuid() });
export const projectParamsSchema = z.object({ projectId: z.string().uuid() });
export const contactParamsSchema = z.object({ contactId: z.string().uuid() });

export const organizationListQuerySchema = paginationSchema.extend({
  q: z.string().trim().min(1).max(160).optional(),
  status: clientStatusSchema.optional(),
});

export const organizationCreateSchema = z.object({
  name: nameSchema,
  notes: notesSchema,
});

export const organizationUpdateSchema = z
  .object({
    name: nameSchema.optional(),
    notes: notesSchema,
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'Informe ao menos um campo.' });

export const projectListQuerySchema = paginationSchema.extend({
  q: z.string().trim().min(1).max(160).optional(),
  status: clientStatusSchema.optional(),
});

export const projectCreateSchema = z.object({
  name: nameSchema,
  code: codeSchema,
  notes: notesSchema,
});

export const projectUpdateSchema = z
  .object({
    name: nameSchema.optional(),
    code: codeSchema,
    notes: notesSchema,
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'Informe ao menos um campo.' });

export const contactListQuerySchema = paginationSchema.extend({
  q: z.string().trim().min(1).max(160).optional(),
  organizationId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  status: clientStatusSchema.optional(),
});

export const contactCreateSchema = z.object({
  organizationId: z.string().uuid(),
  projectId: z.string().uuid().nullable().optional(),
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  roleTitle: roleTitleSchema,
  notes: notesSchema,
});

export const contactUpdateSchema = z
  .object({
    projectId: z.string().uuid().nullable().optional(),
    name: nameSchema.optional(),
    email: emailSchema,
    phone: phoneSchema,
    roleTitle: roleTitleSchema,
    notes: notesSchema,
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'Informe ao menos um campo.' });
