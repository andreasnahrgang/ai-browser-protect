/**
 * Build-time flags injected by webpack DefinePlugin. Tests and non-webpack
 * tooling leave them undefined, which selects the public/dev behavior.
 */
export function isEnterpriseBuild(): boolean {
  return typeof __ENTERPRISE__ !== 'undefined' && __ENTERPRISE__ === true;
}

export const PRODUCT_NAME = isEnterpriseBuild() ? 'ai browser protect' : 'Privacy Guardrail';

export const PRODUCT_SLUG = isEnterpriseBuild() ? 'ai-browser-protect' : 'privacy-guardrail';
