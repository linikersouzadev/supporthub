import { apiRequest } from '../../shared/api/http.js';
import type { InvitationValidation, Role, SessionResponse } from './auth.types.js';

export function getSession(signal?: AbortSignal) {
  return apiRequest<SessionResponse>('/auth/session', { signal });
}

export function login(email: string, password: string) {
  return apiRequest<SessionResponse>('/auth/login', {
    method: 'POST',
    body: { email, password },
  });
}

export function logout() {
  return apiRequest<{ status: 'ok' }>('/auth/logout', { method: 'POST' });
}

export function selectWorkspace(workspaceId: string) {
  return apiRequest<SessionResponse>('/auth/select-workspace', {
    method: 'POST',
    body: { workspaceId },
  });
}

export function validateInvitation(token: string, signal?: AbortSignal) {
  return apiRequest<InvitationValidation>('/auth/invitations/validate', {
    method: 'POST',
    body: { token },
    signal,
  });
}

export function acceptNewUserInvitation(token: string, name: string, password: string) {
  return apiRequest<{ user: { id: string; name: string; email: string } }>(
    '/auth/invitations/accept',
    { method: 'POST', body: { token, name, password } },
  );
}

export function acceptExistingUserInvitation(token: string) {
  return apiRequest<SessionResponse>('/auth/invitations/accept-existing', {
    method: 'POST',
    body: { token },
  });
}

export const roleLabels: Record<Role, string> = {
  ADMIN: 'Administrador',
  MANAGER: 'Gestor',
  SUPPORT: 'Suporte',
  ANALYST: 'Analista/Desenvolvedor',
};
