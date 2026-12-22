/**
 * Drives the full four-eyes chain against the local console-dev harness.
 *
 * Prereq: the harness is running (npm run console:dev in another terminal).
 * Expectations: draft (alice) 200, self-review rejected (alice has no reviewer
 * role), review (bob) 200, approve (carol) 200, publish (dave) 503 fail-closed
 * (no console-signer attached — by design), and the demo-admin self-review
 * four-eyes rejection 403. Exit code 0 only if every expectation holds.
 */
'use strict';

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const { createHash } = require('node:crypto');

const ORIGIN = 'https://localhost:8443';
const RULE_IDS = ['an-consult-fantasie-patent'];

async function loginAs(sub) {
  let res = await fetch(`${ORIGIN}/api/auth/login`, { redirect: 'manual' });
  if (res.status !== 302) throw new Error(`login: unexpected status ${res.status}`);
  const authorizeUrl = new URL(res.headers.get('location'), ORIGIN);
  authorizeUrl.searchParams.set('chosen', sub);

  res = await fetch(authorizeUrl, { redirect: 'manual' });
  if (res.status !== 302) throw new Error(`authorize as ${sub}: unexpected status ${res.status}`);
  const callbackUrl = new URL(res.headers.get('location'), ORIGIN);

  res = await fetch(callbackUrl, { redirect: 'manual' });
  const cookies = (res.headers.getSetCookie?.() ?? []).map((line) => line.split(';')[0]).join('; ');
  if (!cookies) throw new Error(`callback as ${sub}: no session cookie`);

  res = await fetch(`${ORIGIN}/api/session`, { headers: { cookie: cookies } });
  const session = await res.json();
  if (session.actor !== sub) throw new Error(`session actor ${session.actor} !== ${sub}`);
  return { cookie: cookies, session };
}

async function transition(identity, action, bundleHash) {
  const res = await fetch(`${ORIGIN}/api/rules/lifecycle`, {
    method: 'POST',
    headers: {
      cookie: identity.cookie,
      'content-type': 'application/json',
      origin: ORIGIN,
      'x-csrf-token': identity.session.csrfToken,
    },
    body: JSON.stringify({ action, bundleHash, ruleIds: RULE_IDS }),
  });
  const body = await res.text();
  return { status: res.status, body };
}

const results = [];
function check(step, actual, expected) {
  const ok = actual === expected;
  results.push(ok);
  console.log(`${ok ? '✓' : '✗'} ${step}`);
  return ok;
}

async function main() {
  const bundle = createHash('sha256').update(`console-demo-${Date.now()}`).digest('hex');
  const adminBundle = createHash('sha256').update(`console-demo-admin-${Date.now()}`).digest('hex');

  console.log(`[demo-chain] bundle ${bundle.slice(0, 12)}… gegen ${ORIGIN}`);

  const alice = await loginAs('alice');
  console.log(`  angemeldet: alice (Rollen: ${alice.session.roles.join(', ')})`);
  const bob = await loginAs('bob');
  const carol = await loginAs('carol');
  const dave = await loginAs('dave');
  const admin = await loginAs('demo-admin');
  console.log(`  angemeldet: bob, carol, dave, demo-admin (Rollen demo-admin: ${admin.session.roles.join(', ')})`);

  // Vollkette: jede Transition von einer eigenen Identität.
  check('draft von alice → 200', (await transition(alice, 'draft', bundle)).status, 200);

  const selfNoRole = await transition(alice, 'review', bundle);
  check('review von alice (keine Reviewer-Rolle) → 403', selfNoRole.status, 403);

  check('review von bob → 200', (await transition(bob, 'review', bundle)).status, 200);
  check('approve von carol → 200', (await transition(carol, 'approve', bundle)).status, 200);

  const publish = await transition(dave, 'publish', bundle);
  check('publish von dave → 503 (fail-closed, kein Signer)', publish.status, 503);
  if (publish.status === 503) console.log(`    Grund: ${publish.body.slice(0, 120)}`);

  // Vier-Augen-Ablehnung: demo-admin besitzt author UND reviewer.
  check('draft von demo-admin → 200', (await transition(admin, 'draft', adminBundle)).status, 200);
  const selfReview = await transition(admin, 'review', adminBundle);
  const selfReviewOk = selfReview.status === 403 && selfReview.body.includes('reviewer must differ from the author');
  results.push(selfReviewOk);
  console.log(`${selfReviewOk ? '✓' : '✗'} self-review von demo-admin → 403 "reviewer must differ from the author"`);
  if (!selfReviewOk) console.log(`    erhalten: ${selfReview.status} ${selfReview.body.slice(0, 160)}`);

  const failed = results.filter((ok) => !ok).length;
  console.log(failed === 0 ? '[demo-chain] OK — alle Erwartungen erfüllt.' : `[demo-chain] ${failed} Erwartung(en) verfehlt.`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(`[demo-chain] Fehler: ${error?.message ?? error}`);
  console.error('[demo-chain] Läuft das Harness? Start mit: npm run console:dev');
  process.exit(1);
});
