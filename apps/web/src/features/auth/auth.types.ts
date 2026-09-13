export type Role = 'ADMIN' | 'MANAGER' | 'SUPPORT' | 'ANALYST';

export interface SessionWorkspace {
  id: string;
  name: string;
  slug: string;
  role: Role;
}

export interface SessionResponse {
  user: { id: string; name: string; email: string };
  workspaces: SessionWorkspace[];
  activeWorkspace: { id: string; name: string; slug: string } | null;
  role: Role | null;
  permissions: string[];
}

export interface InvitationValidation {
  email: string;
  role: Role;
  workspace: { id: string; name: string; slug: string };
  expiresAt: string;
  existingUser: boolean;
}
