// Meta-tests that turn the documented classes of rot into permanent suite
// failures.
//
// 1. Repo-URL rule: the canonical repository URL is origin's
//    (andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets). Every
//    tracked `git@github.com:` URL must equal that SSH form, so a fork or a
//    stale copy-paste fails the suite. Exactly two docs may still mention the
//    future public mirror (dfki-dsa/pii-guardrail-browser-extension) —
//    public-source-boundary.md and github-repo-settings.md — because they frame
//    it as the mirror home once publication is approved. Any new dfki-dsa
//    reference anywhere else fails the suite.
// 2. Dead-reference rule: every relative link inside a tracked markdown file
//    must resolve to a tracked file (anchors and external URLs are ignored).
//
// The checker works off `git ls-files`, so generated/untracked trees
// (dist/, coverage/, .opencode plans) never leak in as false positives.

import { execFileSync } from 'child_process';
import { resolve } from 'path';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { dirname, join, normalize, sep } from 'path';

const ROOT = resolve(__dirname, '..', '..');
const CANONICAL_REPO_SSH =
  'git@github.com:andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets.git';
const MIRROR_REPO_FRAGMENT = 'dfki-dsa/pii-guardrail-browser-extension';

/** Files that may still mention the future public mirror. */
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

/**
 * Every TypeScript source file in the worktree, repo-relative.
 *
 * The documentation scan above works off `git ls-files`; source comments are
 * scanned from the filesystem instead because new modules can be present and
 * untracked while their comments are already the reader's map of the code.
 */
function sourceFiles(): string[] {
  return readdirSync(join(ROOT, 'src'), { recursive: true, encoding: 'utf8' })
    .map(toPosix)
    .filter((entry) => entry.endsWith('.ts'))
    .map((entry) => `src/${entry}`);
}

describe('doc-references — canonical repo URL', () => {
  const tracked = trackedFiles();

  test('no tracked source file references the mirror repo outside the exceptions', () => {
    const scanList = tracked.filter(
      (file) => /\.(md|ts|js|yml|yaml|json|html)$/.test(file) && file !== GUARD_SELF_PATH,
    );
    const offenders: string[] = [];
    for (const file of scanList) {
      if (MIRROR_EXCEPTIONS.has(file)) continue;
      // `git ls-files` still lists a deletion until it is committed; there is
      // no content left to scan for a path that is gone from the worktree.
      if (!existsSync(join(ROOT, file))) continue;
      const text = readFileSync(join(ROOT, file), 'utf8');
      if (text.includes(MIRROR_REPO_FRAGMENT)) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });

  test('every tracked git@github.com URL is the canonical repository', () => {
    const urlPattern = /git@github\.com:[^\s'"`)]+/g;
    const offenders: string[] = [];
    for (const file of tracked) {
      if (MIRROR_EXCEPTIONS.has(file)) continue;
      if (!existsSync(join(ROOT, file))) continue;
      const text = readFileSync(join(ROOT, file), 'utf8');
      for (const match of text.matchAll(urlPattern)) {
        const url = match[0].replace(/[.,;]+$/, '');
        if (url !== CANONICAL_REPO_SSH) offenders.push(`${file} → ${url}`);
      }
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

  test('github-repo-settings keeps its documented mirror mention', () => {
    // The exception list must keep at least one intentional mirror mention of
    // the "future public mirror" framing — deleting the exceptions silently
    // would also silently change the decision shape.
    const mentions = [...MIRROR_EXCEPTIONS].filter(
      (file) =>
        existsSync(join(ROOT, file)) &&
        readFileSync(join(ROOT, file), 'utf8').includes(MIRROR_REPO_FRAGMENT),
    );
    expect(mentions).toContain('docs/release/github-repo-settings.md');
  });
});

describe('doc-references — src paths inside tracked docs resolve', () => {
  // Ownership sentences ("the descriptors live in `src/...`") are not links,
  // so the link checker above cannot see them and a module move leaves them
  // stale. Every `src/...` path in backticks must name something that still
  // exists; directories are valid mentions too.
  test('every src path named in tracked documentation exists', () => {
    const offenders: string[] = [];
    for (const mdFile of trackedFiles()) {
      if (!mdFile.startsWith(`docs${sep}`) || !mdFile.endsWith('.md')) continue;
      if (!existsSync(join(ROOT, mdFile))) continue;
      const text = readFileSync(join(ROOT, mdFile), 'utf8');
      for (const match of text.matchAll(/`(src\/[^`\s]+)`/g)) {
        const raw = match[1];
        const target = raw.replace(/[.,:;]+$/, '').replace(/\/+$/, '');
        if (target.includes('*') || target.includes('#')) continue;
        if (!existsSync(join(ROOT, ...target.split('/')))) {
          offenders.push(`${mdFile} → ${raw}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('doc-references — source paths named in src comments resolve', () => {
  // A comment that names a moved module is a dead pointer for the next
  // reader, and module reorganisation is exactly when it happens. Every
  // `src/...` or `scripts/...` path with a source extension mentioned in a
  // TypeScript source file must still exist. The scan reads the worktree
  // rather than `git ls-files`, because new modules can be untracked while
  // their comments already describe the layout.
  test('every src or scripts path named in a src source file exists', () => {
    const offenders: string[] = [];
    const pathPattern = /(?:src|scripts)\/[A-Za-z0-9_@./-]+\.(?:ts|js|svelte|json|css|html)/g;
    for (const file of sourceFiles()) {
      const text = readFileSync(join(ROOT, file), 'utf8');
      for (const match of text.matchAll(pathPattern)) {
        const target = match[0].replace(/[.,:;]+$/, '');
        if (!existsSync(join(ROOT, ...target.split('/')))) {
          offenders.push(`${file} → ${target}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('doc-references — architecture contract statements', () => {
  // The architecture doc states the rules the ESLint table and module layout
  // implement. These assertions pin the statements that used to overclaim or
  // omit an owner, so a later edit cannot quietly restore the drift.
  const architecture = readFileSync(join(ROOT, 'docs', 'developer', 'architecture.md'), 'utf8');

  test('narrows the root exceptions to the modules every layer imports', () => {
    expect(architecture).toMatch(
      /Two root\s+exceptions stay at the root because every layer consumes them: `logging\.ts`/,
    );
    expect(architecture).toMatch(
      /`project-links\.ts` also stays at the root, but it is a UI-facing/,
    );
  });

  test('names where cross-context policy lives, which parts stay pure, and the exception', () => {
    expect(architecture).toMatch(/`src\/shared\/protocol\/` also owns the policy/);
    expect(architecture).toMatch(/validation, catalog and\s+policy modules stay pure/);
    expect(architecture).toMatch(/no\s+`chrome`, storage or DOM access/);
    expect(architecture).toMatch(
      /Sender authorization is the one module here\s+that needs runtime state/,
    );
  });

  test('names the review-span owner and the narrowed feedback module', () => {
    expect(architecture).toMatch(
      /`src\/shared\/detection\/review-spans\.ts` owns review-span\s+preparation/,
    );
    expect(architecture).toMatch(/`feedback\.ts` owns only the\s+adaptive threshold adjustments/);
  });

  test('states the content subpackage bans the ESLint blocks enforce', () => {
    // The widget leaf loses more than the runtime packages: its block also
    // rejects site-adapters, and the MAIN-world page patch is the one content
    // module that may import no subpackage at all.
    expect(architecture).toMatch(
      /`src\/content\/ui\/` imports none of the three runtime\s+packages and no `site-adapters\/`/,
    );
    expect(architecture).toMatch(
      /`clipboard-interceptor-page\.ts` is the MAIN-world page\s+patch[\s\S]{0,260}?it imports no content\s+subpackage and no browser-layer module/,
    );
  });

  test('allows a role package of one that owns a browser resource', () => {
    // Without this sentence the role-package rule reads "multi-module", which
    // `src/background/offscreen-documents/` (one module) has always violated.
    expect(architecture).toMatch(
      /One single-module package is allowed: a package of\s+one is right when the module owns a distinct browser resource/,
    );
    expect(architecture).toMatch(
      /`offscreen-documents\/offscreen-lifecycle\.ts` sits\s+in a package of its own/,
    );
  });
});

describe('doc-references — relative links inside tracked markdown resolve', () => {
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
