/**
 * Exact-origin matching for the curated chat sites.
 *
 * `startsWith` on the raw URL treats `https://chatgpt.com.evil.tld` as a
 * supported site. This matcher compares the parsed origin instead:
 *
 * - protocol must match exactly (`https` is not `http`)
 * - hostname is compared case-insensitively and without a trailing dot
 * - port must match (the default port is normalised to an empty string)
 * - userinfo (`user:pass@`) is rejected
 * - a curated path is a prefix with a boundary (`/app` matches `/app/x`,
 *   not `/application`); `/` matches every path on that origin
 */
export function isUrlOnCuratedSite(url: string | undefined, curatedUrls: readonly string[]): boolean {
  if (!url) return false;

  let candidate: URL;
  try {
    candidate = new URL(url);
  } catch {
    return false;
  }

  if (!isHttpUrl(candidate)) return false;
  if (candidate.username || candidate.password) return false;

  const candidateHost = normalizeHost(candidate.hostname);
  if (!candidateHost) return false;

  for (const curatedUrl of curatedUrls) {
    let curated: URL;
    try {
      curated = new URL(curatedUrl);
    } catch {
      continue;
    }

    if (!isHttpUrl(curated)) continue;
    if (curated.username || curated.password) continue;
    if (curated.protocol !== candidate.protocol) continue;
    if (normalizeHost(curated.hostname) !== candidateHost) continue;
    if (curated.port !== candidate.port) continue;
    if (!pathMatches(candidate.pathname, curated.pathname)) continue;

    return true;
  }

  return false;
}

function isHttpUrl(url: URL): boolean {
  return url.protocol === 'https:' || url.protocol === 'http:';
}

function normalizeHost(hostname: string): string {
  return hostname.toLowerCase().replace(/\.+$/, '');
}

function pathMatches(candidatePath: string, curatedPath: string): boolean {
  const base = curatedPath || '/';
  if (base === '/') return true;
  return candidatePath === base || candidatePath.startsWith(`${base}/`);
}
