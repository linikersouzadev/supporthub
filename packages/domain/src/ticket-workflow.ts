import { roleHasPermission, type Permission, type Role } from './rbac.js';

export const TICKET_STATUSES = [
  'NEW',
  'TRIAGE',
  'IN_PROGRESS',
  'WAITING_CUSTOMER',
  'ESCALATED',
  'RESOLVED',
  'CLOSED',
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const MESSAGE_KINDS = ['PUBLIC_REPLY', 'INTERNAL_NOTE', 'CUSTOMER_MESSAGE'] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];
export const RESOLUTION_CAUSES = [
  'PROCEDURE',
  'CONFIGURATION',
  'PRODUCT_DEFECT',
  'EXTERNAL_DEPENDENCY',
  'TRAINING',
  'UNDETERMINED',
] as const;
export type ResolutionCause = (typeof RESOLUTION_CAUSES)[number];
export type WorkflowAction = 'transition' | 'resolve' | 'close' | 'reopen';

export const MESSAGE_PERMISSIONS: Readonly<Record<MessageKind, Permission>> = {
  PUBLIC_REPLY: 'tickets.messages.create',
  INTERNAL_NOTE: 'tickets.notes.create',
  CUSTOMER_MESSAGE: 'tickets.customer_messages.create',
};

/** Policy is shared with clients; permission checks on the server remain authoritative. */
export function transitionPermission(
  from: TicketStatus,
  to: TicketStatus,
  action: WorkflowAction,
): Permission | null {
  if (action === 'resolve')
    return from === 'IN_PROGRESS' && to === 'RESOLVED' ? 'tickets.resolve' : null;
  if (action === 'close') return from === 'RESOLVED' && to === 'CLOSED' ? 'tickets.close' : null;
  if (action === 'reopen' && to === 'TRIAGE') {
    if (from === 'RESOLVED') return 'tickets.reopen';
    if (from === 'CLOSED') return 'tickets.reopen_closed';
  }
  if (action !== 'transition') return null;
  if (from === 'ESCALATED' && to === 'TRIAGE') return 'tickets.recover_escalated';
  if (
    (from === 'NEW' && to === 'TRIAGE') ||
    (from === 'TRIAGE' && to === 'IN_PROGRESS') ||
    (from === 'IN_PROGRESS' && to === 'WAITING_CUSTOMER') ||
    (from === 'WAITING_CUSTOMER' && to === 'IN_PROGRESS')
  )
    return 'tickets.transition';
  return null;
}

export function mayTransition(
  role: Role,
  from: TicketStatus,
  to: TicketStatus,
  action: WorkflowAction,
): boolean {
  const permission = transitionPermission(from, to, action);
  return (
    permission !== null &&
    roleHasPermission(role, permission) &&
    (action !== 'reopen' || roleHasPermission(role, 'tickets.reopen'))
  );
}

export function transitionNeedsReason(
  from: TicketStatus,
  to: TicketStatus,
  action: WorkflowAction,
): boolean {
  return (
    action === 'reopen' ||
    from === 'ESCALATED' ||
    to === 'WAITING_CUSTOMER' ||
    from === 'WAITING_CUSTOMER'
  );
}

export function allowsMessage(status: TicketStatus, kind: MessageKind): boolean {
  if (status === 'CLOSED' || status === 'ESCALATED') return false;
  return status !== 'RESOLVED' || kind === 'INTERNAL_NOTE';
}

export function needsOperationalAssignment(status: TicketStatus): boolean {
  return status === 'IN_PROGRESS' || status === 'WAITING_CUSTOMER';
}

export function requiresResolutionCause(ticketType: string): boolean {
  return ticketType === 'ERROR' || ticketType === 'INCIDENT';
}
