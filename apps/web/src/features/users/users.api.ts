import { apiRequest } from '../../shared/api/http.js';
import type { Role } from '../auth/auth.types.js';

export interface MemberItem {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  role: Role;
  status: 'PENDING' | 'ACTIVE' | 'DISABLED';
  userStatus: 'PENDING' | 'ACTIVE' | 'DISABLED';
  createdAt: string;
}

export interface InvitationItem {
  id: string;
  email: string;
  role: Role;
  expiresAt: string;
  createdAt: string;
}

export function listMembers(signal?: AbortSignal) {
  return apiRequest<{ items: MemberItem[] }>('/users', { signal });
}

export function listInvitations(signal?: AbortSignal) {
  return apiRequest<{ items: InvitationItem[] }>('/users/invitations', { signal });
}

export function inviteMember(email: string, role: Role) {
  return apiRequest<{
    invitation: InvitationItem;
    activationToken: string;
    activationUrl: string;
  }>('/users/invitations', { method: 'POST', body: { email, role } });
}

export function revokeInvitation(invitationId: string) {
  return apiRequest<{ status: 'ok' }>(`/users/invitations/${invitationId}/revoke`, { method: 'POST' });
}

export function changeMemberRole(userId: string, role: Role) {
  return apiRequest(`/users/${userId}/role`, { method: 'PATCH', body: { role } });
}

export function disableMember(userId: string) {
  return apiRequest(`/users/${userId}/disable`, { method: 'POST' });
}

export function enableMember(userId: string) {
  return apiRequest(`/users/${userId}/enable`, { method: 'POST' });
}
