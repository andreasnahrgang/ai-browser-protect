<script>
  import Login from './components/Login.svelte';
  import LogoutButton from './components/LogoutButton.svelte';
  import SessionGate from './components/SessionGate.svelte';
  import StatusPanel from './components/StatusPanel.svelte';
  import { createSessionStore } from './lib/session-store.js';

  // One in-memory store per page; `session` mirrors it for rendering only.
  const store = createSessionStore();

  /** @type {'checking' | 'ready' | 'anonymous'} */
  let gate = $state('checking');
  let session = $state(null);
  let reason = $state('');

  /** @param {NonNullable<ReturnType<typeof createSessionStore>['get']>} next */
  function accept(next) {
    store.set(next);
    session = next;
    gate = 'ready';
  }

  /** @param {string} nextReason */
  function anonymous(nextReason) {
    store.clear();
    session = null;
    reason = nextReason;
    gate = 'anonymous';
  }

  function signedOut() {
    anonymous('signed-out');
  }
</script>

<main class="console-shell">
  <h1>Privacy Guardrail Konsole</h1>

  {#if gate === 'checking'}
    <SessionGate {store} onsession={accept} onanonymous={anonymous} />
  {:else if gate === 'ready' && session}
    <StatusPanel {session} />
    <LogoutButton csrfToken={session.csrfToken} onlogout={signedOut} />
  {:else}
    <Login error={reason} />
  {/if}
</main>
