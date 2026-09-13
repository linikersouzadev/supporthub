export type StableErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'UNAUTHORIZED'
  | 'INTERNAL_ERROR'
  | 'INVALID_CREDENTIALS'
  | 'AUTHENTICATION_REQUIRED'
  | 'SESSION_EXPIRED'
  | 'ACCOUNT_DISABLED'
  | 'WORKSPACE_REQUIRED'
  | 'WORKSPACE_ACCESS_DENIED'
  | 'INVITATION_INVALID'
  | 'INVITATION_EXPIRED'
  | 'INVITATION_ALREADY_USED'
  | 'LAST_ADMIN_REQUIRED'
  | 'MEMBER_NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'ORGANIZATION_NOT_FOUND'
  | 'ORGANIZATION_INACTIVE'
  | 'PROJECT_NOT_FOUND'
  | 'PROJECT_INACTIVE'
  | 'PROJECT_ORGANIZATION_MISMATCH'
  | 'CONTACT_NOT_FOUND'
  | 'INVALID_RELATION';

export class AppError extends Error {
  constructor(
    public readonly code: StableErrorCode,
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
