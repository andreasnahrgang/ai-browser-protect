<script lang="ts">
  import type { Snippet } from 'svelte';
  import DFKILogo from './DFKILogo.svelte';
  import PGLogo from './PGLogo.svelte';

  // The brand row is identical on every extension surface; only the subtitle
  // and the optional right-side control differ. Keeping one copy stops the
  // heading typography and badge sizing from drifting between popup and options.
  let {
    subtitle,
    byline = false,
    children,
  }: { subtitle: string; byline?: boolean; children?: Snippet } = $props();
</script>

<div class="brand-row">
  <div class="logo-box"><PGLogo size={24} /></div>
  <div class="brand-copy">
    <h1>
      Privacy Guardrail
      <span class="beta-badge" title="Public beta — features may change">BETA</span>
    </h1>
    <p>{subtitle}</p>
  </div>
  {#if children}
    {@render children()}
  {/if}
  <a
    class="dfki-mark"
    href="https://www.dfki.de"
    target="_blank"
    rel="noopener noreferrer"
    aria-label="by DFKI"
    title="by DFKI"
  >
    {#if byline}<span class="dfki-by">by</span>{/if}
    <DFKILogo height={32} />
  </a>
</div>

<style>
  .brand-row {
    display: flex;
    align-items: center;
    gap: 11px;
  }
  .logo-box {
    width: 36px;
    height: 36px;
    display: grid;
    place-items: center;
    border-radius: 8px;
    flex-shrink: 0;
  }
  .brand-copy {
    flex: 1;
    min-width: 0;
  }
  .brand-copy h1 {
    margin: 0;
    font-size: 18px;
    font-weight: 300;
    letter-spacing: -0.1px;
    white-space: nowrap;
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }
  .beta-badge {
    display: inline-block;
    padding: 1px 6px;
    border-radius: 999px;
    background: var(--color-glow);
    color: var(--color-on-accent);
    text-shadow: 0 0 1px var(--color-shadow-ink);
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.6px;
    line-height: 1.4;
    text-transform: uppercase;
    vertical-align: middle;
  }
  .brand-copy p {
    margin: 1px 0 0;
    color: var(--color-muted-on-dark);
    font-size: 11px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dfki-mark {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: rgb(255 255 255 / 80%);
    text-decoration: none;
    flex-shrink: 0;
    transition: color 120ms ease;
  }
  .dfki-mark:hover,
  .dfki-mark:focus-visible {
    color: white;
    outline: none;
  }
  .dfki-by {
    font-size: 10px;
    font-weight: 400;
    letter-spacing: 0.3px;
    color: rgb(255 255 255 / 60%);
    text-transform: lowercase;
  }
</style>
