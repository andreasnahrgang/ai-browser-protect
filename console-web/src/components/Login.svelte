<script>
  import { LOGIN_URL } from '../lib/api.js';
  import { mapError } from '../lib/errors.js';

  let { error = '' } = $props();
  const notice = $derived(error ? mapError(0, error) : null);

  function redirect() {
    // Full-page navigation into the OIDC authorization code flow.
    window.location.assign(LOGIN_URL);
  }
</script>

<section class="card" aria-labelledby="login-title">
  <h2 id="login-title">Anmeldung erforderlich</h2>
  <p class="muted">Die Konsole meldet über den OIDC-Anbieter des Kunden an.</p>
  {#if notice}
    <p class="error" role="alert">{notice.message}</p>
  {/if}
  <button type="button" onclick={redirect}>Anmelden</button>
</section>
