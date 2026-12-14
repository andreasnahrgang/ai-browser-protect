<script>
  import { onMount } from 'svelte';

  import { fetchSession } from '../lib/api.js';

  let { store, onsession, onanonymous } = $props();

  async function check() {
    const result = await fetchSession();
    if (result.ok) onsession(result.session);
    // 401, invalid body, and network failure all end in the login view; the
    // fixed reason token decides which text Login shows.
    else onanonymous(result.reason);
  }

  onMount(() => {
    void check();
    // An idle tab re-checks on focus: the local TTL is a hint, the API's 401
    // stays authoritative because a revoked session never reaches the browser.
    const onVisible = () => {
      if (document.visibilityState === 'visible' && store.expired()) void check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  });
</script>

<p class="muted" role="status">Sitzung wird geprüft …</p>
