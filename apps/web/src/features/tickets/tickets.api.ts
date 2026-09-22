import { apiRequest } from '../../shared/api/http.js';
import type { Pagination } from '../clients/clients.api.js';

export type TicketType =
  | 'QUESTION'
  | 'PROCEDURE'
  | 'ERROR'
  | 'INCIDENT'
  | 'REQUEST'
  | 'IMPROVEMENT'
  | 'TRAINING'
  | 'RETRAINING';
export type TicketPriority = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type TicketChannel =
  'WHATSAPP_GROUP' | 'WHATSAPP_DIRECT' | 'PHONE' | 'EMAIL' | 'TRAINING' | 'OTHER';
export type TicketStatus =
  'NEW' | 'TRIAGE' | 'IN_PROGRESS' | 'WAITING_CUSTOMER' | 'ESCALATED' | 'RESOLVED' | 'CLOSED';

export interface Ticket {
  id: string;
  workspaceId: string;
  number: number;
  organizationId: string;
  projectId: string | null;
  contactId: string | null;
  createdByUserId: string;
  assignedToUserId: string | null;
  type: TicketType;
  channel: TicketChannel;
  subject: string;
  description: string;
  priority: TicketPriority | null;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
  version: number;
  firstResponseAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  lastReopenedAt: string | null;
  reopenCount: number;
  resolutionSummary: string | null;
  resolutionCause: string | null;
  organization: { id: string; name: string; status: 'ACTIVE' | 'INACTIVE' };
  project: { id: string; name: string; code: string | null; status: 'ACTIVE' | 'INACTIVE' } | null;
  contact: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    status: 'ACTIVE' | 'INACTIVE';
  } | null;
  assignedTo: { id: string; name: string; email: string } | null;
  createdBy: { id: string; name: string };
}

export interface TicketAssignee {
  userId: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'MANAGER' | 'SUPPORT';
}

export const ticketTypeLabels: Record<TicketType, string> = {
  QUESTION: 'Dúvida',
  PROCEDURE: 'Procedimento',
  ERROR: 'Erro',
  INCIDENT: 'Incidente',
  REQUEST: 'Solicitação',
  IMPROVEMENT: 'Sugestão/Melhoria',
  TRAINING: 'Treinamento',
  RETRAINING: 'Retreinamento',
};

export const ticketPriorityLabels: Record<TicketPriority, string> = {
  CRITICAL: 'Crítica',
  HIGH: 'Alta',
  MEDIUM: 'Média',
  LOW: 'Baixa',
};

export const ticketChannelLabels: Record<TicketChannel, string> = {
  WHATSAPP_GROUP: 'Grupo de WhatsApp',
  WHATSAPP_DIRECT: 'WhatsApp direto',
  PHONE: 'Ligação',
  EMAIL: 'E-mail',
  TRAINING: 'Treinamento',
  OTHER: 'Outro',
};

export const ticketStatusLabels: Record<TicketStatus, string> = {
  NEW: 'Novo',
  TRIAGE: 'Triagem',
  IN_PROGRESS: 'Em atendimento',
  WAITING_CUSTOMER: 'Aguardando cliente',
  ESCALATED: 'Escalado',
  RESOLVED: 'Resolvido',
  CLOSED: 'Fechado',
};

function queryString(params: Record<string, string | number | boolean | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const result = search.toString();
  return result ? `?${result}` : '';
}

export function listTickets(
  params: {
    q?: string;
    organizationId?: string;
    projectId?: string;
    contactId?: string;
    type?: TicketType;
    priority?: TicketPriority;
    channel?: TicketChannel;
    status?: TicketStatus;
    assignedToUserId?: string;
    unassigned?: boolean;
    page?: number;
    pageSize?: number;
  } = {},
  signal?: AbortSignal,
  workspaceId?: string,
) {
  return apiRequest<{ items: Ticket[]; pagination: Pagination }>(`/tickets${queryString(params)}`, {
    signal,
    workspaceId,
  });
}

export function getTicket(ticketId: string, signal?: AbortSignal, workspaceId?: string) {
  return apiRequest<Ticket>(`/tickets/${ticketId}`, { signal, workspaceId });
}

export function createTicket(
  input: {
    organizationId: string;
    projectId: string | null;
    contactId: string | null;
    type: TicketType;
    channel: TicketChannel;
    subject: string;
    description: string;
    priority: TicketPriority | null;
    assignedToUserId: string | null;
  },
  workspaceId?: string,
) {
  return apiRequest<Ticket>('/tickets', { method: 'POST', body: input, workspaceId });
}

export function updateTicket(
  ticketId: string,
  input: {
    subject?: string;
    type?: TicketType;
    channel?: TicketChannel;
    priority?: TicketPriority | null;
  },
  workspaceId?: string,
) {
  return apiRequest<Ticket>(`/tickets/${ticketId}`, { method: 'PATCH', body: input, workspaceId });
}

export function assignTicket(ticketId: string, userId: string | null, workspaceId?: string) {
  return apiRequest<Ticket>(`/tickets/${ticketId}/assign`, {
    method: 'POST',
    body: { userId },
    workspaceId,
  });
}

export function listTicketAssignees(signal?: AbortSignal, workspaceId?: string) {
  return apiRequest<{ items: TicketAssignee[] }>('/tickets/assignees', { signal, workspaceId });
}
