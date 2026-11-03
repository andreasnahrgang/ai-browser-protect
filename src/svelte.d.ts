/**
 * Plain `tsc` cannot read `.svelte` files, so it needs some module shape for
 * them. Each component's real props are checked by `svelte-check`; the `any`
 * is deliberate — declaring a concrete props shape here would be a promise
 * this file cannot keep and would mislead `mount()` call sites.
 */
declare module '*.svelte' {
  import type { Component } from 'svelte';
  const component: Component<any>;
  export default component;
}

declare module '*.css' {
  const css: string;
  export default css;
}
