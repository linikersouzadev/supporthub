export const ROLES = ['ADMIN', 'MANAGER', 'SUPPORT', 'ANALYST'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'workspace.read',
  'workspace.manage',
  'members.read',
  'members.invite',
  'members.change_role',
  'members.disable',
  'audit.read',
  'clients.read',
  'clients.write',
  'clients.disable',
  'tickets.read',
  'tickets.create',
  'tickets.update',
  'tickets.assign',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  ADMIN: PERMISSIONS,
  MANAGER: [
    'workspace.read',
    'members.read',
    'clients.read',
    'clients.write',
    'clients.disable',
    'tickets.read',
    'tickets.create',
    'tickets.update',
    'tickets.assign',
  ],
  SUPPORT: [
    'workspace.read',
    'clients.read',
    'clients.write',
    'tickets.read',
    'tickets.create',
    'tickets.update',
    'tickets.assign',
  ],
  ANALYST: ['workspace.read', 'clients.read', 'tickets.read'],
};

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

export function permissionsForRole(role: Role): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

export function roleHasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
