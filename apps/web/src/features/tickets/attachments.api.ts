import { apiRequest } from '../../shared/api/http.js';
import type { MessageKind } from './conversation.api.js';

export interface AttachmentItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  attachedAt: string | null;
}
export interface UploadedAttachment extends AttachmentItem {
  kind: MessageKind;
  state: 'READY' | 'ATTACHED';
  expiresAt: string | null;
}
export interface AttachmentPage {
  items: Array<AttachmentItem & { kind: MessageKind; messageId: string }>;
  pagination: { hasMore: boolean; before: string | null };
}
export function uploadAttachment(
  ticketId: string,
  workspaceId: string,
  kind: MessageKind,
  clientUploadId: string,
  file: File,
  signal: AbortSignal,
) {
  const form = new FormData();
  form.append('file', file);
  const query = new URLSearchParams({ kind, clientUploadId });
  return apiRequest<{ attachment: UploadedAttachment; replayed: boolean }>(
    `/tickets/${ticketId}/attachments?${query}`,
    { method: 'POST', body: form, workspaceId, signal },
  );
}
export function cancelAttachment(ticketId: string, workspaceId: string, id: string) {
  return apiRequest<void>(`/tickets/${ticketId}/attachments/${id}`, {
    method: 'DELETE',
    workspaceId,
  });
}
export function listAttachments(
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
  return apiRequest<AttachmentPage>(`/tickets/${ticketId}/attachments?${query}`, {
    workspaceId,
    signal,
  });
}
export function attachmentDownload(ticketId: string, workspaceId: string, id: string) {
  return apiRequest<{ url: string; expiresAt: string }>(
    `/tickets/${ticketId}/attachments/${id}/download-url`,
    { method: 'POST', workspaceId },
  );
}
