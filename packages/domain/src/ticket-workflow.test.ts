import { describe, expect, it } from 'vitest';
import { PERMISSIONS, ROLES, roleHasPermission } from './rbac.js';
import {
  allowsMessage,
  mayTransition,
  requiresResolutionCause,
  transitionNeedsReason,
  transitionPermission,
  TICKET_STATUSES,
} from './ticket-workflow.js';

describe('ticket workflow policy', () => {
  it('allows only documented ordinary transitions, including controlled legacy recovery', () => {
    const pairs = new Set([
      'NEW:TRIAGE',
      'TRIAGE:IN_PROGRESS',
      'IN_PROGRESS:WAITING_CUSTOMER',
      'WAITING_CUSTOMER:IN_PROGRESS',
      'ESCALATED:TRIAGE',
    ]);
    for (const from of TICKET_STATUSES)
      for (const to of TICKET_STATUSES) {
        expect(transitionPermission(from, to, 'transition') !== null, `${from} -> ${to}`).toBe(
          pairs.has(`${from}:${to}`),
        );
      }
  });

  it('requires specialized lifecycle commands and administrative closed reopening', () => {
    expect(mayTransition('SUPPORT', 'IN_PROGRESS', 'RESOLVED', 'resolve')).toBe(true);
    expect(mayTransition('SUPPORT', 'RESOLVED', 'CLOSED', 'close')).toBe(true);
    expect(mayTransition('SUPPORT', 'RESOLVED', 'TRIAGE', 'reopen')).toBe(true);
    expect(mayTransition('SUPPORT', 'CLOSED', 'TRIAGE', 'reopen')).toBe(false);
    expect(mayTransition('MANAGER', 'CLOSED', 'TRIAGE', 'reopen')).toBe(true);
    expect(mayTransition('ANALYST', 'NEW', 'TRIAGE', 'transition')).toBe(false);
    expect(mayTransition('SUPPORT', 'ESCALATED', 'TRIAGE', 'transition')).toBe(false);
    expect(mayTransition('MANAGER', 'ESCALATED', 'TRIAGE', 'transition')).toBe(true);
    expect(mayTransition('ADMIN', 'WAITING_CUSTOMER', 'RESOLVED', 'resolve')).toBe(false);
  });

  it('limits messages by lifecycle, including notes on resolved tickets', () => {
    for (const status of TICKET_STATUSES) {
      expect(allowsMessage(status, 'PUBLIC_REPLY')).toBe(
        ['NEW', 'TRIAGE', 'IN_PROGRESS', 'WAITING_CUSTOMER'].includes(status),
      );
      expect(allowsMessage(status, 'CUSTOMER_MESSAGE')).toBe(allowsMessage(status, 'PUBLIC_REPLY'));
      expect(allowsMessage(status, 'INTERNAL_NOTE')).toBe(
        status !== 'CLOSED' && status !== 'ESCALATED',
      );
    }
  });

  it('identifies mandatory reasons and resolution causes', () => {
    expect(transitionNeedsReason('IN_PROGRESS', 'WAITING_CUSTOMER', 'transition')).toBe(true);
    expect(transitionNeedsReason('WAITING_CUSTOMER', 'IN_PROGRESS', 'transition')).toBe(true);
    expect(transitionNeedsReason('RESOLVED', 'TRIAGE', 'reopen')).toBe(true);
    expect(transitionNeedsReason('NEW', 'TRIAGE', 'transition')).toBe(false);
    expect(requiresResolutionCause('ERROR')).toBe(true);
    expect(requiresResolutionCause('INCIDENT')).toBe(true);
    expect(requiresResolutionCause('QUESTION')).toBe(false);
  });

  it('enforces the entire conversation permission matrix', () => {
    const newPermissions = PERMISSIONS.filter(
      (p) =>
        p.startsWith('tickets.') &&
        !p.startsWith('tickets.attachments.') &&
        !['tickets.read', 'tickets.create', 'tickets.update', 'tickets.assign'].includes(p),
    );
    expect(newPermissions).toHaveLength(10);
    for (const role of ROLES)
      for (const permission of newPermissions) {
        const expected =
          role === 'ADMIN' ||
          role === 'MANAGER' ||
          (role === 'SUPPORT' &&
            !['tickets.reopen_closed', 'tickets.recover_escalated'].includes(permission)) ||
          (role === 'ANALYST' && permission === 'tickets.notes.read');
        expect(roleHasPermission(role, permission), `${role}: ${permission}`).toBe(expected);
      }
  });
});
