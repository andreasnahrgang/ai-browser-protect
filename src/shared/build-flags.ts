/**
 * Build-time flags injected by webpack DefinePlugin. Tests and non-webpack
 * tooling leave them undefined, which selects the public/dev behavior.
 */
export function isEnterpriseBuild(): boolean {
  return typeof __ENTERPRISE__ !== 'undefined' && __ENTERPRISE__ === true;
}
