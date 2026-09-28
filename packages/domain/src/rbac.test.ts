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
      'tickets.read',
      'tickets.create',
      'tickets.update',
      'tickets.assign',
      'tickets.attachments.read',
      'tickets.attachments.download',
      'tickets.notes.read',
      'tickets.messages.create',
      'tickets.attachments.create',
      'tickets.attachments.delete_pending',
      'tickets.notes.create',
      'tickets.customer_messages.create',
      'tickets.transition',
      'tickets.resolve',
      'tickets.close',
      'tickets.reopen',
      'tickets.reopen_closed',
      'tickets.recover_escalated',
    ]);
  });

  it('MANAGER can operate client records and the ticket queue', () => {
    expect(permissionsForRole('MANAGER')).toEqual([
      'workspace.read',
      'members.read',
      'clients.read',
      'clients.write',
      'clients.disable',
      'tickets.read',
      'tickets.create',
      'tickets.update',
      'tickets.assign',
      'tickets.attachments.read',
      'tickets.attachments.download',
      'tickets.notes.read',
      'tickets.messages.create',
      'tickets.attachments.create',
      'tickets.attachments.delete_pending',
      'tickets.notes.create',
      'tickets.customer_messages.create',
      'tickets.transition',
      'tickets.resolve',
      'tickets.close',
      'tickets.reopen',
      'tickets.reopen_closed',
      'tickets.recover_escalated',
    ]);
  });

  it('SUPPORT can operate clients and tickets without identity administration', () => {
    expect(roleHasPermission('SUPPORT', 'clients.write')).toBe(true);
    expect(roleHasPermission('SUPPORT', 'clients.disable')).toBe(false);
    expect(roleHasPermission('SUPPORT', 'tickets.create')).toBe(true);
    expect(roleHasPermission('SUPPORT', 'tickets.update')).toBe(true);
    expect(roleHasPermission('SUPPORT', 'tickets.assign')).toBe(true);
    expect(roleHasPermission('SUPPORT', 'members.change_role')).toBe(false);
  });

  it('ANALYST can read ticket and client context but cannot mutate the support queue', () => {
    expect(roleHasPermission('ANALYST', 'clients.read')).toBe(true);
    expect(roleHasPermission('ANALYST', 'tickets.read')).toBe(true);
    expect(roleHasPermission('ANALYST', 'tickets.create')).toBe(false);
    expect(roleHasPermission('ANALYST', 'tickets.update')).toBe(false);
    expect(roleHasPermission('ANALYST', 'tickets.assign')).toBe(false);
  });

  it('rejects invalid roles', () => {
    expect(isRole('OWNER')).toBe(false);
  });
});
