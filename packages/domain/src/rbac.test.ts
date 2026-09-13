import { describe, expect, it } from 'vitest';
import { isRole, permissionsForRole, roleHasPermission } from './rbac.js';

describe('workspace RBAC', () => {
  it('ADMIN owns every current permission', () => {
    expect(permissionsForRole('ADMIN')).toEqual([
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
    ]);
  });

  it('MANAGER can operate client records but keeps limited identity administration', () => {
    expect(permissionsForRole('MANAGER')).toEqual([
      'workspace.read',
      'members.read',
      'clients.read',
      'clients.write',
      'clients.disable',
    ]);
  });

  it('SUPPORT can read/write clients but cannot disable them or change member roles', () => {
    expect(roleHasPermission('SUPPORT', 'clients.read')).toBe(true);
    expect(roleHasPermission('SUPPORT', 'clients.write')).toBe(true);
    expect(roleHasPermission('SUPPORT', 'clients.disable')).toBe(false);
    expect(roleHasPermission('SUPPORT', 'members.change_role')).toBe(false);
  });

  it('ANALYST can only read client context', () => {
    expect(roleHasPermission('ANALYST', 'clients.read')).toBe(true);
    expect(roleHasPermission('ANALYST', 'clients.write')).toBe(false);
    expect(roleHasPermission('ANALYST', 'clients.disable')).toBe(false);
    expect(roleHasPermission('ANALYST', 'members.invite')).toBe(false);
  });

  it('rejects invalid roles', () => {
    expect(isRole('OWNER')).toBe(false);
  });
});
