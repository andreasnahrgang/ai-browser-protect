/**
 * AuthZ core: role/action matrix and four-eyes separation for the console API
 * (ADR 0022, step 3.2).
 *
 * No Node, filesystem, OIDC, or HTTP APIs: data in, a boolean or a result
 * object out. The default is deny. Unknown roles grant nothing, unknown
 * actions are denied, and a four-eyes action without separation evidence is
 * denied. Reasons name the violated rule and never echo subject IDs, claims,
 * or tokens.
 *
 * The role matrix follows the ADR table, including its negative column: an
 * admin manages users, roles, mappings, and settings but holds no review,
 * approve, or publish right, so the admin role can never stand in for or skip
 * a four-eyes step.
 */

export const AUTHZ_ROLES = ['viewer', 'author', 'reviewer', 'approver', 'publisher', 'admin'] as const;
export type AuthzRole = (typeof AUTHZ_ROLES)[number];

export const AUTHZ_ACTIONS = [
  'policy.read',
  'ledger.read',
  'fleet.read',
  'audit.read',
  'draft.create',
  'draft.update',
  'draft.review',
  'draft.approve',
  'bundle.publish',
  'bundle.retire',
  'user.manage',
  'settings.manage',
] as const;
export type AuthzAction = (typeof AUTHZ_ACTIONS)[number];

/** Authenticated subject plus the roles from verified claims, never a request body. */
export interface AuthzActor {
  id: string;
  roles: readonly AuthzRole[];
}

/**
 * Separation evidence already recorded for one bundle. The IDs are OIDC
 * subject IDs from the lifecycle ledger, not display names.
 */
export interface AuthzResource {
  authorId?: string;
  reviewerId?: string;
}

export type FourEyesStep = 'review' | 'approve' | 'publish';

export interface FourEyesInput {
  step: FourEyesStep;
  actorId: string;
  authorId: string;
  reviewerId?: string;
}

export interface FourEyesResult {
  allowed: boolean;
  reason?: string;
}

/** Same pattern as the lifecycle ledger actors; subjects must be normalized before they reach authz. */
const SUBJECT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._@-]{0,63}$/;

const ROLE_ACTIONS: Record<AuthzRole, readonly AuthzAction[]> = {
  viewer: ['policy.read', 'ledger.read', 'fleet.read', 'audit.read'],
  author: ['policy.read', 'ledger.read', 'fleet.read', 'draft.create', 'draft.update'],
  reviewer: ['policy.read', 'ledger.read', 'fleet.read', 'draft.review'],
  approver: ['policy.read', 'ledger.read', 'fleet.read', 'draft.approve'],
  publisher: ['policy.read', 'ledger.read', 'fleet.read', 'bundle.publish', 'bundle.retire'],
  admin: ['policy.read', 'ledger.read', 'fleet.read', 'audit.read', 'user.manage', 'settings.manage'],
};

const ROLE_GRANTS: Record<AuthzRole, ReadonlySet<AuthzAction>> = {
  viewer: new Set(ROLE_ACTIONS.viewer),
  author: new Set(ROLE_ACTIONS.author),
  reviewer: new Set(ROLE_ACTIONS.reviewer),
  approver: new Set(ROLE_ACTIONS.approver),
  publisher: new Set(ROLE_ACTIONS.publisher),
  admin: new Set(ROLE_ACTIONS.admin),
};

const ACTION_SET: ReadonlySet<string> = new Set(AUTHZ_ACTIONS);
const ROLE_SET: ReadonlySet<string> = new Set(AUTHZ_ROLES);

const FOUR_EYES_FOR_ACTION: Partial<Record<AuthzAction, FourEyesStep>> = {
  'draft.review': 'review',
  'draft.approve': 'approve',
  'bundle.publish': 'publish',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isSubject(value: unknown): value is string {
  return typeof value === 'string' && SUBJECT_PATTERN.test(value);
}

function isRole(value: unknown): value is AuthzRole {
  return typeof value === 'string' && ROLE_SET.has(value);
}

function isAction(value: unknown): value is AuthzAction {
  return typeof value === 'string' && ACTION_SET.has(value);
}

function isActor(value: unknown): value is AuthzActor {
  return isRecord(value) && isSubject(value.id) && Array.isArray(value.roles);
}

function allow(): FourEyesResult {
  return { allowed: true };
}

function deny(reason: string): FourEyesResult {
  return { allowed: false, reason };
}

/**
 * Four-eyes rules for one step: reviewer differs from author, approver differs
 * from author and reviewer, publisher differs from author. Identity comes from
 * the authenticated subject, so holding several roles never lets one person
 * take two steps. There is no admin bypass.
 */
export function checkFourEyes(input: FourEyesInput): FourEyesResult {
  if (!isRecord(input)) return deny('input must be an object');
  const { step, actorId, authorId, reviewerId } = input as Partial<FourEyesInput>;
  if (!isSubject(actorId)) return deny('actor id is invalid');
  if (!isSubject(authorId)) return deny('author id is invalid');

  switch (step) {
    case 'review':
      if (actorId === authorId) return deny('reviewer must differ from the author');
      return allow();
    case 'approve':
      if (!isSubject(reviewerId)) return deny('reviewer id is invalid');
      if (actorId === authorId) return deny('approver must differ from the author');
      if (actorId === reviewerId) return deny('approver must differ from the reviewer');
      return allow();
    case 'publish':
      if (actorId === authorId) return deny('publisher must differ from the author');
      return allow();
    default:
      return deny('step is invalid');
  }
}

/**
 * Single authorization decision. Any role of the actor may grant the action;
 * four-eyes actions additionally need a resource that proves the separation.
 * Without that evidence the answer is deny.
 */
export function can(actor: AuthzActor, action: AuthzAction, resource?: AuthzResource): boolean {
  if (!isActor(actor)) return false;
  if (!isAction(action)) return false;

  const grants = actor.roles.filter(isRole);
  if (!grants.some((role) => ROLE_GRANTS[role].has(action))) return false;

  const step = FOUR_EYES_FOR_ACTION[action];
  if (!step) return true;
  if (!resource || typeof resource !== 'object' || Array.isArray(resource)) return false;
  const { authorId, reviewerId } = resource;
  return checkFourEyes({
    step,
    actorId: actor.id,
    authorId: typeof authorId === 'string' ? authorId : '',
    reviewerId: typeof reviewerId === 'string' ? reviewerId : undefined,
  }).allowed;
}
