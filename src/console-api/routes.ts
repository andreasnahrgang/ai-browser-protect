/**
 * Route table of the console API (ADR 0022, step 3.2b).
 *
 * Every route calls the shared console core and nothing else: policy
 * validation, diff, simulation, the lifecycle state machine, and the fleet
 * snapshot whitelist. This module owns the whole decision path — route match,
 * method, session, CSRF, authz, four eyes — so every outcome is audited in one
 * place as metadata only.
 *
 * Data boundary: policy, rule IDs, hashes, ledger metadata and self-reported
 * fleet metadata may pass. Simulator corpus text is accepted, used in memory
 * for match counts, and never audited, logged, stored, or returned. Responses
 * and errors never echo request values.
 */
import {
  can,
  checkFourEyes,
  type AuthzAction,
  type AuthzActor,
  type AuthzResource,
  type FourEyesStep,
} from '../console-core/authz';
import {
  applyRuleTransition,
  emptyRuleLedger,
  RuleLifecycleError,
  type RuleLifecycleAction,
  type RuleLifecycleLedger,
} from '../console-core/lifecycle-core';
import { diffPolicies, simulatePolicy, validatePolicy, type CorpusText } from '../console-core/policy-core';
import { isFleetStatusStale, validateFleetStatus, type FleetStatusSnapshot } from '../shared/fleet-status';
import { equalsSecret } from './http';
import { isSessionExpired, type ConsoleSession } from './auth';
import { clearedSessionCookie, type SessionStore } from './session';
import type { MemoryAuditHook } from './audit';
import { FileLockError, LedgerConflictError, type LedgerStore } from './persist';
import {
  parseSignerSignature,
  type SignerClient,
  type SignerSignature,
} from './signer';

export interface RouterOptions {
  audit: MemoryAuditHook;
  /** Self-reported fleet snapshots; validated at construction, served as metadata. */
  fleet?: readonly FleetStatusSnapshot[];
  /** In-memory ledger when no metadata directory is configured. */
  ledger?: RuleLifecycleLedger;
  /** File-backed ledger; wins over `ledger` so a restart keeps the history. */
  ledgerStore?: LedgerStore;
  /** Separate signer process; without it a publish fails closed. */
  signer?: SignerClient;
  /** Key id the signer must answer with; without it a publish fails closed. */
  signerKeyId?: string;
  /** Exact console-web origins allowed to send a POST; empty means no browser origin. */
  allowedOrigins?: readonly string[];
  /** Cookie session store; enables the logout route. */
  sessions?: SessionStore;
}

export interface ApiRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  /** Parsed JSON object body; only POST requests carry one. */
  body?: Record<string, unknown>;
  session: ConsoleSession | null;
  /** Server-side session ID behind the cookie; absent with a header authenticator. */
  sessionId?: string;
  /** Raw `x-csrf-token` header. */
  csrfToken?: string;
  /** Raw `origin` header, for the CSRF origin check. */
  origin?: string;
}

export interface ApiResult {
  status: number;
  body: unknown;
  /** Extra response headers; only the logout route uses one (`Set-Cookie`). */
  headers?: Record<string, string>;
}

export type ConsoleRouter = (request: ApiRequest) => Promise<ApiResult>;

const ROUTES: Readonly<Record<string, readonly string[]>> = {
  '/api/session': ['GET'],
  '/api/auth/logout': ['POST'],
  '/api/policy/validate': ['POST'],
  '/api/policy/diff': ['POST'],
  '/api/policy/simulate': ['POST'],
  '/api/rules/lifecycle': ['GET', 'POST'],
  '/api/fleet': ['GET'],
  '/api/audit': ['GET'],
};

/**
 * Normalize an origin to the serialization a browser sends. Anything that is
 * not an http(s) URL (including the literal `null`) becomes null and is denied.
 */
function normalizeOrigin(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  return url.origin;
}

/** Audit labels for routes that are not an authz action. */
type AuditAction = AuthzAction | 'session.read' | 'session.logout';

/** Lifecycle transition to the authz action it requires. */
const LIFECYCLE_AUTHZ: Readonly<Record<RuleLifecycleAction, AuthzAction>> = {
  draft: 'draft.create',
  review: 'draft.review',
  approve: 'draft.approve',
  publish: 'bundle.publish',
  retire: 'bundle.retire',
};

const FOUR_EYES_STEP: Partial<Record<AuthzAction, FourEyesStep>> = {
  'draft.review': 'review',
  'draft.approve': 'approve',
  'bundle.publish': 'publish',
};

const MAX_CORPUS_TEXTS = 50;
const MAX_CORPUS_BYTES = 64 * 1024;
const MAX_CORPUS_NAME = 128;

interface Decision {
  allowed: boolean;
  reason: string;
}

/**
 * Role gate plus four-eyes gate. The four-eyes check runs first so a denial
 * names the separation rule ("approver must differ from the reviewer") instead
 * of a generic "forbidden"; the core reasons never contain subject IDs.
 */
export function authorize(actor: AuthzActor, action: AuthzAction, resource?: AuthzResource): Decision {
  const step = FOUR_EYES_STEP[action];
  if (step) {
    const four = checkFourEyes({
      step,
      actorId: actor.id,
      authorId: resource?.authorId ?? '',
      reviewerId: resource?.reviewerId,
    });
    if (!four.allowed) return { allowed: false, reason: four.reason ?? 'four-eyes-denied' };
  }
  if (!can(actor, action, resource)) return { allowed: false, reason: 'forbidden' };
  return { allowed: true, reason: 'ok' };
}

/** Separation evidence already in the ledger for one bundle. */
function separationResource(ledger: RuleLifecycleLedger, bundleHash: unknown): AuthzResource {
  if (typeof bundleHash !== 'string') return {};
  const history = ledger.records.filter((record) => record.bundleHash === bundleHash);
  return {
    authorId: history.find((record) => record.action === 'draft')?.actor,
    reviewerId: history.find((record) => record.action === 'review')?.actor,
  };
}

/**
 * Simulator corpus: transient, capped, and never persisted. Null means the
 * shape is rejected; the caller answers 400 without echoing it.
 */
function parseCorpus(raw: unknown): CorpusText[] | null {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX_CORPUS_TEXTS) return null;
  const corpus: CorpusText[] = [];
  let bytes = 0;
  for (const entry of raw) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const { name, text } = entry as Record<string, unknown>;
    if (typeof name !== 'string' || name.length > MAX_CORPUS_NAME) return null;
    if (typeof text !== 'string') return null;
    bytes += Buffer.byteLength(text);
    if (bytes > MAX_CORPUS_BYTES) return null;
    corpus.push({ name, text });
  }
  return corpus;
}

export function createConsoleRouter(options: RouterOptions): ConsoleRouter {
  const audit = options.audit;
  const fleet = (options.fleet ?? []).map((snapshot) => validateFleetStatus(snapshot));
  const ledgerStore = options.ledgerStore;
  const signer = options.signer;
  const signerKeyId = options.signerKeyId;
  let ledger = ledgerStore ? ledgerStore.read() : options.ledger ?? emptyRuleLedger();
  const sessions = options.sessions;
  // Configured origins only; an unparsable entry can never widen the list.
  const allowedOrigins = new Set(
    (options.allowedOrigins ?? []).map(normalizeOrigin).filter((origin): origin is string => origin !== null),
  );

  return async (request) => {
    const method = request.method.toUpperCase();
    const now = Date.now();
    const session = request.session;
    const actor = session?.actor.id ?? 'anonymous';
    // Route labels come from the table, never from the raw URL: a query string
    // may carry caller input and must not reach the audit trail.
    const route = ROUTES[request.path];
    const label = route ? `${method} ${request.path}` : `${method} unknown`;

    const deny = (status: number, reason: string, action: string = 'request'): ApiResult => {
      audit.record({ at: now, actor, action, decision: 'deny', reason, route: label });
      return { status, body: { error: reason } };
    };

    if (!route) return deny(404, 'not-found');
    if (!route.includes(method)) return deny(405, 'method-not-allowed');
    if (!session) return deny(401, 'unauthenticated');
    if (isSessionExpired(session, now)) return deny(401, 'session-expired');
    if (method !== 'GET') {
      // Fail closed: no mutation via GET, and every POST needs the per-session
      // token even where it only reads, so a cross-site form post cannot probe.
      // A browser sends an Origin; only a configured console-web origin is
      // accepted. A request without Origin (curl, some native clients) is still
      // bound by the session CSRF token.
      if (request.origin !== undefined) {
        const origin = normalizeOrigin(request.origin);
        if (origin === null || !allowedOrigins.has(origin)) return deny(403, 'origin-rejected');
      }
      if (!request.csrfToken || !equalsSecret(request.csrfToken, session.csrfToken)) {
        return deny(403, 'csrf-invalid');
      }
    }

    const grant = (body: unknown, action: AuditAction, headers?: Record<string, string>): ApiResult => {
      audit.record({ at: now, actor, action, decision: 'allow', reason: 'ok', route: label });
      return headers ? { status: 200, body, headers } : { status: 200, body };
    };

    const body = request.body ?? {};

    switch (request.path) {
      case '/api/session': {
        // Bootstrap view for console-web: who the cookie belongs to and the
        // token every mutation must present. Metadata only, no content.
        return grant(
          { actor: session.actor.id, roles: session.actor.roles, csrfToken: session.csrfToken },
          'session.read',
        );
      }

      case '/api/auth/logout': {
        if (!sessions || !request.sessionId) return deny(404, 'not-found');
        sessions.revoke(request.sessionId);
        return grant({ revoked: true }, 'session.logout', { 'set-cookie': clearedSessionCookie() });
      }

      case '/api/policy/validate': {
        const decision = authorize(session.actor, 'policy.read');
        if (!decision.allowed) return deny(403, decision.reason, 'policy.read');
        return grant(validatePolicy(body.policy), 'policy.read');
      }

      case '/api/policy/diff': {
        const decision = authorize(session.actor, 'policy.read');
        if (!decision.allowed) return deny(403, decision.reason, 'policy.read');
        return grant(diffPolicies(body.before, body.after), 'policy.read');
      }

      case '/api/policy/simulate': {
        const decision = authorize(session.actor, 'policy.read');
        if (!decision.allowed) return deny(403, decision.reason, 'policy.read');
        const corpus = parseCorpus(body.corpus);
        if (corpus === null) return deny(400, 'invalid-corpus', 'policy.read');
        return grant(simulatePolicy(body.policy, corpus), 'policy.read');
      }

      case '/api/rules/lifecycle': {
        if (method === 'GET') {
          const decision = authorize(session.actor, 'ledger.read');
          if (!decision.allowed) return deny(403, decision.reason, 'ledger.read');
          try {
            if (ledgerStore) ledger = ledgerStore.read();
          } catch {
            return deny(503, 'ledger-unavailable', 'ledger.read');
          }
          const bundleHash = request.query.get('bundleHash');
          const records = bundleHash === null
            ? ledger.records
            : ledger.records.filter((record) => record.bundleHash === bundleHash);
          return grant({ schemaVersion: ledger.schemaVersion, records }, 'ledger.read');
        }

        const action = body.action;
        if (typeof action !== 'string' || !(action in LIFECYCLE_AUTHZ)) {
          return deny(400, 'invalid-action');
        }
        const authzAction = LIFECYCLE_AUTHZ[action as RuleLifecycleAction];
        const bundleHash = body.bundleHash;
        const ruleIds = body.ruleIds;
        if (typeof bundleHash !== 'string') return deny(400, 'invalid-bundle-hash', authzAction);
        if (!Array.isArray(ruleIds) || !ruleIds.every((id): id is string => typeof id === 'string')) {
          return deny(400, 'invalid-rule-ids', authzAction);
        }
        // Decisions use the history on disk, not the copy from boot, so a
        // second instance on the same directory sees every earlier approval.
        try {
          if (ledgerStore) ledger = ledgerStore.read();
        } catch {
          return deny(503, 'ledger-unavailable', authzAction);
        }
        const decision = authorize(session.actor, authzAction, separationResource(ledger, bundleHash));
        if (!decision.allowed) return deny(403, decision.reason, authzAction);

        try {
          const next = await applyRuleTransition(ledger, {
            bundleHash,
            ruleIds,
            action: action as RuleLifecycleAction,
            actor: session.actor.id,
            at: now,
          });

          // Fail closed before the new record is persisted: a publish without a
          // configured signer must leave no published record behind.
          let signature: SignerSignature | undefined;
          if (action === 'publish') {
            if (!signer || !signerKeyId) {
              return deny(503, 'signer-unavailable', authzAction);
            }
            // Only the hash, the key id, and the ledger approval leave the API;
            // the signer returns a signature and never the key. A failed call
            // or a malformed answer aborts the publish (fail closed).
            // `prevHash` is the on-disk approval record this publish builds on.
            try {
              const answer = await signer.sign({
                action: 'publish',
                bundleHash,
                keyId: signerKeyId,
                ledgerRecordHash: next.record.prevHash,
                at: now,
              });
              signature = parseSignerSignature(answer, signerKeyId);
            } catch {
              return deny(502, 'signer-failed', authzAction);
            }
          }

          if (ledgerStore) {
            ledger = ledgerStore.append(next.record);
          } else {
            ledger = next.ledger;
          }
          return grant(
            signature ? { record: next.record, signature } : { record: next.record },
            authzAction,
          );
        } catch (error) {
          // A rejected transition is a bad request for this bundle state; the
          // core message stays internal, so no ledger value is echoed.
          if (error instanceof LedgerConflictError) return deny(409, 'ledger-conflict', authzAction);
          if (error instanceof FileLockError) return deny(503, 'ledger-locked', authzAction);
          const known = error instanceof RuleLifecycleError;
          return deny(known ? 400 : 500, known ? 'lifecycle-rejected' : 'internal-error', authzAction);
        }
      }

      case '/api/fleet': {
        const decision = authorize(session.actor, 'fleet.read');
        if (!decision.allowed) return deny(403, decision.reason, 'fleet.read');
        return grant(
          {
            verification: 'self-reported',
            entries: fleet.map((snapshot) => ({ ...snapshot, stale: isFleetStatusStale(snapshot, now) })),
          },
          'fleet.read',
        );
      }

      case '/api/audit': {
        const decision = authorize(session.actor, 'audit.read');
        if (!decision.allowed) return deny(403, decision.reason, 'audit.read');
        // Record the access first so the view contains it; metadata only.
        audit.record({ at: now, actor, action: 'audit.read', decision: 'allow', reason: 'ok', route: label });
        return { status: 200, body: { entries: audit.entries() } };
      }

      default:
        return deny(404, 'not-found');
    }
  };
}
