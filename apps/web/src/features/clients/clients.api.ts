import { apiRequest } from '../../shared/api/http.js';

export type ClientStatus = 'ACTIVE' | 'INACTIVE';

export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Organization {
  id: string;
  workspaceId: string;
  name: string;
  notes: string | null;
  status: ClientStatus;
  createdAt: string;
  updatedAt: string;
  projectCount: number;
  contactCount: number;
}

export interface Project {
  id: string;
  workspaceId: string;
  organizationId: string;
  name: string;
  code: string | null;
  notes: string | null;
  status: ClientStatus;
  createdAt: string;
  updatedAt: string;
  contactCount?: number;
}

export interface Contact {
  id: string;
  workspaceId: string;
  organizationId: string;
  projectId: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  roleTitle: string | null;
  notes: string | null;
  status: ClientStatus;
  createdAt: string;
  updatedAt: string;
  organization?: { id: string; name: string; status: ClientStatus };
  project?: { id: string; name: string; status: ClientStatus } | null;
}

function queryString(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const result = search.toString();
  return result ? `?${result}` : '';
}

export function listOrganizations(
  params: { q?: string; status?: ClientStatus; page?: number; pageSize?: number } = {},
  signal?: AbortSignal,
) {
  return apiRequest<{ items: Organization[]; pagination: Pagination }>(
    `/organizations${queryString(params)}`,
    { signal },
  );
}

export function getOrganization(organizationId: string, signal?: AbortSignal) {
  return apiRequest<Organization>(`/organizations/${organizationId}`, { signal });
}

export function createOrganization(input: { name: string; notes?: string | null }) {
  return apiRequest<Organization>('/organizations', { method: 'POST', body: input });
}

export function updateOrganization(
  organizationId: string,
  input: { name?: string; notes?: string | null },
) {
  return apiRequest<Organization>(`/organizations/${organizationId}`, {
    method: 'PATCH',
    body: input,
  });
}

export function setOrganizationActive(organizationId: string, active: boolean) {
  return apiRequest<Organization>(
    `/organizations/${organizationId}/${active ? 'enable' : 'disable'}`,
    { method: 'POST' },
  );
}

export function listProjects(
  organizationId: string,
  params: { q?: string; status?: ClientStatus; page?: number; pageSize?: number } = {},
  signal?: AbortSignal,
) {
  return apiRequest<{ items: Project[]; pagination: Pagination }>(
    `/organizations/${organizationId}/projects${queryString(params)}`,
    { signal },
  );
}

export function createProject(
  organizationId: string,
  input: { name: string; code?: string | null; notes?: string | null },
) {
  return apiRequest<Project>(`/organizations/${organizationId}/projects`, {
    method: 'POST',
    body: input,
  });
}

export function updateProject(
  projectId: string,
  input: { name?: string; code?: string | null; notes?: string | null },
) {
  return apiRequest<Project>(`/projects/${projectId}`, { method: 'PATCH', body: input });
}

export function setProjectActive(projectId: string, active: boolean) {
  return apiRequest<Project>(`/projects/${projectId}/${active ? 'enable' : 'disable'}`, {
    method: 'POST',
  });
}

export function listContacts(
  params: {
    q?: string;
    organizationId?: string;
    projectId?: string;
    status?: ClientStatus;
    page?: number;
    pageSize?: number;
  } = {},
  signal?: AbortSignal,
) {
  return apiRequest<{ items: Contact[]; pagination: Pagination }>(
    `/contacts${queryString(params)}`,
    { signal },
  );
}

export function createContact(input: {
  organizationId: string;
  projectId?: string | null;
  name: string;
  email?: string | null;
  phone?: string | null;
  roleTitle?: string | null;
  notes?: string | null;
}) {
  return apiRequest<Contact>('/contacts', { method: 'POST', body: input });
}

export function updateContact(
  contactId: string,
  input: {
    projectId?: string | null;
    name?: string;
    email?: string | null;
    phone?: string | null;
    roleTitle?: string | null;
    notes?: string | null;
  },
) {
  return apiRequest<Contact>(`/contacts/${contactId}`, { method: 'PATCH', body: input });
}

export function setContactActive(contactId: string, active: boolean) {
  return apiRequest<Contact>(`/contacts/${contactId}/${active ? 'enable' : 'disable'}`, {
    method: 'POST',
  });
}
