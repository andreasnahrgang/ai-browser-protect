<script>
  import { logout } from '../lib/api.js';
  import { mapError } from '../lib/errors.js';

  let { csrfToken, onlogout } = $props();
  let busy = $state(false);
  let error = $state('');

  async function submit() {
    busy = true;
    const result = await logout(csrfToken);
    busy = false;
    // A 401 means the session is already gone, so the local state follows.
    if (result.ok || result.status === 401) onlogout();
    else error = mapError(result.status, result.reason).message;
  }
</script>

<div class="card">
  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}
  <button type="button" onclick={submit} disabled={busy}>Abmelden</button>
</div>
