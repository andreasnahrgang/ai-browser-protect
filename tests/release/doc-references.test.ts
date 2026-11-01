// Phase T5 (plan §3 T5, per approved decision Q2): meta-tests that turn the
// documented classes of rot into permanent suite failures.
//
// 1. Q2 repo-URL rule: the canonical repository URL is origin's
//    (andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets). Exactly two
//    docs may still mention the future public mirror
//    (dfki-dsa/pii-guardrail-browser-extension) — public-source-boundary.md
//    and github-repo-settings.md — because they frame it as the mirror home
//    once publication is approved. Any new dfki-dsa reference anywhere else
//    fails the suite.
// 2. Dead-reference rule: every relative link inside a tracked markdown file
//    must resolve to a tracked file (anchors and external URLs are ignored).
//
// The checker works off `git ls-files`, so generated/untracked trees
// (dist/, coverage/, .opencode plans) never leak in as false positives.

import { execFileSync } from 'child_process';
import { resolve } from 'path';
import { existsSync, readFileSync } from 'fs';
import { dirname, join, normalize, sep } from 'path';

const ROOT = resolve(__dirname, '..', '..');
const CANONICAL_REPO_SSH =
  'git@github.com:andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets.git';
const MIRROR_REPO_FRAGMENT = 'dfki-dsa/pii-guardrail-browser-extension';

/** Files that may still mention the future public mirror (decision Q2). */
const MIRROR_EXCEPTIONS = new Set([
  join('docs', 'release', 'public-source-boundary.md'),
  join('docs', 'release', 'github-repo-settings.md'),
]);

/** This guard quotes the mirror fragment itself as test data. */
const GUARD_SELF_PATH = join('tests', 'release', 'doc-references.test.ts');

function trackedFiles(): string[] {
  return execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((line) => line.length > 0);
}

function toPosix(value: string): string {
  return value.split(sep).join('/');
}

describe('T5 doc-references — canonical repo URL (decision Q2)', () => {
  const tracked = trackedFiles();

  test('no tracked source file references the mirror repo outside the exceptions', () => {
    const scanList = tracked.filter(
      (file) => /\.(md|ts|js|yml|yaml|json|html)$/.test(file) && file !== GUARD_SELF_PATH,
    );
    const offenders: string[] = [];
    for (const file of scanList) {
      if (MIRROR_EXCEPTIONS.has(file)) continue;
      const text = readFileSync(join(ROOT, file), 'utf8');
      if (text.includes(MIRROR_REPO_FRAGMENT)) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });

  test('the runtime project links point at the canonical repository', () => {
    const text = readFileSync(join(ROOT, 'src', 'shared', 'project-links.ts'), 'utf8');
    expect(text.includes(MIRROR_REPO_FRAGMENT)).toBe(false);
    expect(text).toContain('github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets');
  });

  test('the issue-template contact links point at the canonical repository', () => {
    const text = readFileSync(join(ROOT, '.github', 'ISSUE_TEMPLATE', 'config.yml'), 'utf8');
    expect(text.includes(MIRROR_REPO_FRAGMENT)).toBe(false);
    expect(text).toContain('github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets');
  });

  test('github-repo-settings keeps its documented mirror mention (Q2 framing)', () => {
    // The exception list must keep at least one intentional mirror mention of
    // the "future public mirror" framing — deleting the exceptions silently
    // would also silently change the Q2 decision shape.
    const mentions = [...MIRROR_EXCEPTIONS].filter(
      (file) =>
        existsSync(join(ROOT, file)) &&
        readFileSync(join(ROOT, file), 'utf8').includes(MIRROR_REPO_FRAGMENT),
    );
    expect(mentions).toContain('docs/release/github-repo-settings.md');
  });
});

describe('T5 doc-references — relative links inside tracked markdown resolve', () => {
  const tracked = new Set(trackedFiles().map(toPosix));
  // Directory targets ("./docs/user/") are valid links too: a tracked path is
  // valid if it is itself a tracked file or a directory containing one.
  const trackedDirs = new Set<string>();
  for (const file of tracked) {
    let dir = dirname(file);
    while (dir && dir !== '.') {
      trackedDirs.add(dir);
      dir = dirname(dir);
    }
  }

  test('every relative markdown link target exists among the tracked files', () => {
    const offenders: string[] = [];
    const mdFiles = [...tracked].filter(
      (file) => file.endsWith('.md') && !MIRROR_EXCEPTIONS.has(file),
    );
    for (const mdFile of mdFiles) {
      const text = readFileSync(join(ROOT, mdFile), 'utf8');
      const linkPattern = /\[[^\]]*\]\(([^()\s]+)(\s+"[^"]*")?\)/g;
      for (const match of text.matchAll(linkPattern)) {
        const rawTarget = match[1].trim();
        // Traling punctuation is common in prose ("see (./x.md)."); directory
        // links carry a trailing slash ("./docs/user/").
        const target = rawTarget.replace(/[).,]+$/, '').replace(/\/+$/, '');
        if (/^(https?:|mailto:|chrome-extension:|ftp:)/.test(target) || target.startsWith('#')) {
          continue;
        }
        if (target.startsWith('/')) {
          // Repo-root relative reference.
          const rooted = toPosix(target).replace(/^\//, '');
          if (!tracked.has(rooted) && !trackedDirs.has(rooted)) {
            offenders.push(`${mdFile} → ${rawTarget}`);
          }
          continue;
        }
        const pathPart = target.split('#')[0];
        if (!pathPart) continue; // pure in-document anchor
        const resolved = normalize(toPosix(join(dirname(mdFile), pathPart)));
        if (!tracked.has(resolved) && !trackedDirs.has(resolved)) {
          offenders.push(`${mdFile} → ${rawTarget}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
