import {
  AUTHZ_ACTIONS,
  AUTHZ_ROLES,
  can,
  checkFourEyes,
  type AuthzAction,
  type AuthzActor,
  type AuthzResource,
  type AuthzRole,
} from '../../src/console-core/authz';

// Independent restatement of the ADR 0022 role table. A typo in the matrix in
// authz.ts must fail here, so this table is not derived from the module.
const EXPECTED: Record<AuthzRole, AuthzAction[]> = {
  viewer: ['policy.read', 'ledger.read', 'fleet.read', 'audit.read'],
  author: ['policy.read', 'ledger.read', 'fleet.read', 'draft.create', 'draft.update'],
  reviewer: ['policy.read', 'ledger.read', 'fleet.read', 'draft.review'],
  approver: ['policy.read', 'ledger.read', 'fleet.read', 'draft.approve'],
  publisher: ['policy.read', 'ledger.read', 'fleet.read', 'bundle.publish', 'bundle.retire'],
  admin: ['policy.read', 'ledger.read', 'fleet.read', 'audit.read', 'user.manage', 'settings.manage'],
};

// A resource where the actor "dana" is neither author nor reviewer, so every
// four-eyes action is separable and the matrix alone decides.
const DISTINCT: AuthzResource = { authorId: 'alice', reviewerId: 'bob' };

function actor(roles: AuthzRole[], id = 'dana'): AuthzActor {
  return { id, roles };
}

const MATRIX_CASES = AUTHZ_ROLES.flatMap((role) =>
  AUTHZ_ACTIONS.map((action) => [role, action, EXPECTED[role].includes(action)] as const),
);

describe('authz matrix', () => {
  test('covers every role and every action', () => {
    expect(AUTHZ_ROLES).toHaveLength(6);
    expect(AUTHZ_ACTIONS).toHaveLength(12);
    expect(MATRIX_CASES).toHaveLength(AUTHZ_ROLES.length * AUTHZ_ACTIONS.length);
  });

  test.each(MATRIX_CASES)('%s may %s = %s', (role, action, allowed) => {
    expect(can(actor([role]), action, DISTINCT)).toBe(allowed);
  });

  test('roles combine as a union', () => {
    expect(can(actor(['author', 'publisher']), 'draft.create')).toBe(true);
    expect(can(actor(['author', 'publisher']), 'bundle.publish', DISTINCT)).toBe(true);
    expect(can(actor(['viewer', 'reviewer']), 'draft.review', DISTINCT)).toBe(true);
  });

  test('default deny: unknown role grants nothing', () => {
    const unknown = { id: 'dana', roles: ['wizard'] } as unknown as AuthzActor;
    expect(can(unknown, 'policy.read')).toBe(false);
    const mixed = { id: 'dana', roles: ['wizard', 'viewer'] } as unknown as AuthzActor;
    expect(can(mixed, 'policy.read')).toBe(true);
    expect(can(mixed, 'draft.create')).toBe(false);
  });

  test('default deny: unknown action is denied without throwing', () => {
    expect(() => can(actor(['admin']), 'policy.delete' as AuthzAction)).not.toThrow();
    expect(can(actor(['admin']), 'policy.delete' as AuthzAction)).toBe(false);
    expect(can(actor(['admin']), '' as AuthzAction)).toBe(false);
  });

  test.each([
    ['null actor', null],
    ['string actor', 'admin'],
    ['missing roles', { id: 'dana' }],
    ['roles not an array', { id: 'dana', roles: 'admin' }],
    ['invalid id', { id: '', roles: ['admin'] }],
    ['id with path characters', { id: '../admin', roles: ['admin'] }],
    ['array actor', []],
  ])('default deny: rejects a malformed actor (%s)', (_name, malformed) => {
    expect(() => can(malformed as unknown as AuthzActor, 'policy.read')).not.toThrow();
    expect(can(malformed as unknown as AuthzActor, 'policy.read')).toBe(false);
    expect(can(malformed as unknown as AuthzActor, 'user.manage')).toBe(false);
  });

  test('four-eyes actions are denied when separation evidence is missing', () => {
    expect(can(actor(['reviewer']), 'draft.review')).toBe(false);
    expect(can(actor(['approver']), 'draft.approve')).toBe(false);
    expect(can(actor(['publisher']), 'bundle.publish')).toBe(false);
    expect(can(actor(['publisher']), 'bundle.publish', {} as AuthzResource)).toBe(false);
  });
});

describe('four eyes', () => {
  test('review by a different actor is allowed', () => {
    expect(checkFourEyes({ step: 'review', actorId: 'bob', authorId: 'alice' })).toEqual({ allowed: true });
  });

  test('self-review is denied', () => {
    expect(checkFourEyes({ step: 'review', actorId: 'alice', authorId: 'alice' })).toMatchObject({
      allowed: false,
      reason: 'reviewer must differ from the author',
    });
  });

  test('approve by a third actor is allowed', () => {
    expect(
      checkFourEyes({ step: 'approve', actorId: 'carol', authorId: 'alice', reviewerId: 'bob' }),
    ).toEqual({ allowed: true });
  });

  test('approve by the author is denied', () => {
    expect(
      checkFourEyes({ step: 'approve', actorId: 'alice', authorId: 'alice', reviewerId: 'bob' }),
    ).toMatchObject({ allowed: false, reason: 'approver must differ from the author' });
  });

  test('approve by the reviewer is denied', () => {
    expect(
      checkFourEyes({ step: 'approve', actorId: 'bob', authorId: 'alice', reviewerId: 'bob' }),
    ).toMatchObject({ allowed: false, reason: 'approver must differ from the reviewer' });
  });

  test('approve without a reviewer is denied', () => {
    expect(checkFourEyes({ step: 'approve', actorId: 'carol', authorId: 'alice' })).toMatchObject({
      allowed: false,
      reason: 'reviewer id is invalid',
    });
  });

  test('publish by the author is denied, by another actor allowed', () => {
    expect(checkFourEyes({ step: 'publish', actorId: 'alice', authorId: 'alice' })).toMatchObject({
      allowed: false,
      reason: 'publisher must differ from the author',
    });
    expect(checkFourEyes({ step: 'publish', actorId: 'dana', authorId: 'alice' })).toEqual({ allowed: true });
  });

  test('invalid step and invalid ids are denied', () => {
    expect(
      checkFourEyes({ step: 'promote' as never, actorId: 'bob', authorId: 'alice' }),
    ).toMatchObject({ allowed: false, reason: 'step is invalid' });
    expect(checkFourEyes({ step: 'review', actorId: '', authorId: 'alice' })).toMatchObject({
      allowed: false,
      reason: 'actor id is invalid',
    });
    expect(checkFourEyes({ step: 'review', actorId: 'bob', authorId: 'a b' })).toMatchObject({
      allowed: false,
      reason: 'author id is invalid',
    });
    expect(() => checkFourEyes(null as never)).not.toThrow();
    expect(checkFourEyes(null as never)).toMatchObject({ allowed: false });
  });

  test('reasons never echo the subject ids', () => {
    const result = checkFourEyes({
      step: 'approve',
      actorId: 'alice',
      authorId: 'alice',
      reviewerId: 'bob',
    });
    expect(result.reason).not.toContain('alice');
    expect(result.reason).not.toContain('bob');
  });
});

describe('admin', () => {
  test('administers users and settings but never reviews, approves, or publishes', () => {
    expect(can(actor(['admin'], 'root'), 'user.manage')).toBe(true);
    expect(can(actor(['admin'], 'root'), 'settings.manage')).toBe(true);
    expect(can(actor(['admin'], 'root'), 'audit.read')).toBe(true);
    expect(can(actor(['admin'], 'root'), 'draft.create')).toBe(false);
    expect(can(actor(['admin'], 'root'), 'draft.review', DISTINCT)).toBe(false);
    expect(can(actor(['admin'], 'root'), 'draft.approve', DISTINCT)).toBe(false);
    expect(can(actor(['admin'], 'root'), 'bundle.publish', DISTINCT)).toBe(false);
  });

  test('admin role cannot give an admin who is the author a self-approval', () => {
    const selfApprover = actor(['admin', 'approver'], 'alice');
    expect(can(selfApprover, 'draft.approve', { authorId: 'alice', reviewerId: 'bob' })).toBe(false);
  });

  test('admin role neither removes nor bypasses an approver right', () => {
    const other = actor(['admin', 'approver'], 'carol');
    expect(can(other, 'draft.approve', { authorId: 'alice', reviewerId: 'bob' })).toBe(true);
    const reviewerSelfApprove = actor(['admin', 'approver'], 'bob');
    expect(can(reviewerSelfApprove, 'draft.approve', { authorId: 'alice', reviewerId: 'bob' })).toBe(false);
  });

  test('admin cannot take two steps on one bundle', () => {
    const adminAuthor = actor(['admin', 'reviewer'], 'alice');
    expect(can(adminAuthor, 'draft.review', { authorId: 'alice' })).toBe(false);
  });
});
