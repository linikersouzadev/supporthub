import { apiRequest } from '../../shared/api/http.js';

export interface AuditItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  metadata: unknown;
  createdAt: string;
  actor: { id: string; name: string; email: string } | null;
}

export function listAuditLogs(signal?: AbortSignal) {
  return apiRequest<{ items: AuditItem[]; page: number; pageSize: number; total: number }>(
    '/audit-logs?page=1&pageSize=50',
    { signal },
  );
}
