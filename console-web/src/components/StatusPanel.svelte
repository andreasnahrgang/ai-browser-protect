<script>
  let { session } = $props();

  const roles = $derived(session.roles.length > 0 ? session.roles.join(', ') : 'keine');
</script>

<section class="card" aria-labelledby="status-title">
  <h2 id="status-title">Angemeldete Sitzung</h2>
  <dl>
    <dt>Akteur</dt>
    <dd>{session.actor}</dd>
    <dt>Rollen</dt>
    <dd>{roles}</dd>
    <dt>Modus</dt>
    <dd>Nur Lesen — dieses Grundgerüst enthält keine Schreibaktion</dd>
  </dl>
  <p class="muted">Rechte werden in console-api geprüft; diese Ansicht ist keine Kontrolle.</p>
</section>
