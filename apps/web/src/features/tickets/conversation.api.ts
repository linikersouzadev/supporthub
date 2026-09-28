import type { AttachmentItem } from './attachments.api.js';
import { apiRequest } from '../../shared/api/http.js';
import type { Ticket, TicketStatus } from './tickets.api.js';

export type MessageKind = 'PUBLIC_REPLY' | 'INTERNAL_NOTE' | 'CUSTOMER_MESSAGE';
export interface TicketMessage {
  id: string;
  kind: MessageKind;
  content: string;
  createdAt: string;
  recordedBy: { id: string; name: string };
  attachments: AttachmentItem[];
  contact: { id: string; name: string | null } | null;
}
export interface TimelineEvent {
  id: string;
  type: string;
  sequence: number;
  occurredAt: string;
  recordedAt: string;
  actor: { id: string | null; name: string | null };
  payload: {
    schemaVersion: number;
    origin: string;
    reason?: string;
    before?: Record<string, string | number | null>;
    after?: Record<string, string | number | null>;
    creationRecovered?: boolean;
    importedEvents?: number;
    skippedEvents?: number;
  };
  message: TicketMessage | null;
}
export interface TimelinePage {
  items: TimelineEvent[];
  pagination: { hasMore: boolean; before: string | null };
}
export interface MessageDraft {
  kind: MessageKind;
  content: string;
  clientMessageId: string;
  contactId?: string | null;
  attachmentIds?: string[];
}
export const resolutionCauseLabels = {
  PROCEDURE: 'Procedimento',
  CONFIGURATION: 'Configuração',
  PRODUCT_DEFECT: 'Defeito do produto',
  EXTERNAL_DEPENDENCY: 'Dependência externa',
  TRAINING: 'Treinamento',
  UNDETERMINED: 'Não determinada',
} as const;
export type ResolutionCause = keyof typeof resolutionCauseLabels;
export type WorkflowRequest =
  | { action: 'transitions'; toStatus: TicketStatus; reason?: string; expectedVersion: number }
  | { action: 'resolve'; summary: string; cause?: ResolutionCause; expectedVersion: number }
  | { action: 'close'; expectedVersion: number }
  | { action: 'reopen'; reason: string; expectedVersion: number };

export function getTimeline(
  ticketId: string,
  workspaceId: string,
  before: string | null,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({
    audience: 'INTERNAL',
    limit: '20',
    ...(before ? { before } : {}),
  });
  return apiRequest<TimelinePage>(`/tickets/${ticketId}/timeline?${query}`, {
    signal,
    workspaceId,
  });
}
export function postMessage(ticketId: string, workspaceId: string, input: MessageDraft) {
  return apiRequest<{ message: TicketMessage; eventId: string; replayed: boolean }>(
    `/tickets/${ticketId}/messages`,
    { method: 'POST', body: input, workspaceId },
  );
}
export function executeWorkflow(ticketId: string, workspaceId: string, input: WorkflowRequest) {
  const { action, ...body } = input;
  return apiRequest<Ticket>(`/tickets/${ticketId}/${action}`, {
    method: 'POST',
    body,
    workspaceId,
  });
}
