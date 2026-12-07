<!-- doc-face: evidence -->
# Doc faces: every documentation file declares how it may be used externally

- **Status:** Accepted — 2026-12-07
- **Date:** 2026-12-07
- **Feature:** Repository process
- **Supersedes:** none (extends the claim word guard beyond `docs/release/**`)

## Context

The claim word guard in `scripts/check-docs.js` was location-based: a prefix
list (`README.md`, root public files, `docs/user/`, `docs/release/`,
`docs/developer/`) was scanned for forbidden claims and an exclude list
(`docs/status/`, `docs/adr/`, `docs/security/`) was skipped. The directory
was a proxy for "externally citable", and the proxy broke:

1. On 2026-12-07, two planning documents landed in `docs/plans/` whose titles
   contain words that are forbidden as claims ("DLP-Integration",
   "ISO-Zertifizierung"). CI was green because `docs/plans/` was in neither
   list — a silent pass-through zone. Renaming the files would break the
   159 issue bodies that cite them by local path and the README mapping.
2. Per-lane handover checklists ("run the word list over your files before
   you commit") are symptom treatment: they must be re-remembered by every
   lane for every file, and the 2026-12-07 `#261` merge showed a parallel
   lane's commits riding a branch the reviewing lane never read.

The excluded directories, meanwhile, were never *internal*: README links the
threat model, the DPIA draft, the license ADR, and the claim matrix by
design. They are public evidence that deliberately discusses false or
planned claims; what separates them from marketing copy is that they are
not claim surface, not that they are secret.

## Decision

1. **Every `.md` file under `docs/` declares its face in line 1:**
   `<!-- doc-face: external -->`, `<!-- doc-face: evidence -->`, or
   `<!-- doc-face: internal -->`. A file without a declaration fails
   `npm run check:docs`.
2. **Faces:**
   - *external* — claim surface. The forbidden-claim word guard (with the
     existing negation tolerance) applies.
   - *evidence* — publicly linkable supporting material (threat models,
     ADRs, security analyses, the claim matrix). Exempt from the word guard
     because it deliberately discusses claims; never citable as marketing.
   - *internal* — working documents (plans, strategy, management notes).
     No word guard, but **no external or evidence document may link to
     one**: the reference is what leaks a claim, so the link fails CI.
3. **Faces by definition, no marker needed:** `docs/release/**` and the
   root public files (`README.md`, `CHANGELOG.md`, `PRIVACY.md`,
   `SECURITY.md`, `TERMS.md`, `TEST_REPORT.md`) are external. An explicit
   marker on them wins.
4. **Guard scope is the repository** (`git ls-files --cached --others
   --exclude-standard`): tracked files plus untracked-but-not-ignored.
   Gitignored scratch files (the top-level `docs/*.md` ignore rule) are not
   repo content. An untracked `.md` is checked in the working tree, so its
   lane must declare a face before its pull request can go green.
5. **Zone guidance for new files** (the marker still decides): `docs/user/`
   and `docs/developer/` are expected external; `docs/adr/` and
   `docs/security/` are expected evidence; `docs/plans/`, `docs/strategy/`,
   and `docs/management/` are expected internal; `docs/status/` is mixed —
   status records are evidence, German working documents are internal — so
   each file there declares explicitly.
6. **Markdown files outside the face system** (nested tool READMEs such as
   `native-messaging-host/README.md`) keep their current treatment. Named
   limit: revisit if one becomes marketing copy.
7. **Untracked hygiene:** untracked files are work in progress, not an
   archive: at the end of a session each is landed with a face, converted
   to an issue/ADR, or deleted.

## Consequences

- The handover checklist per lane becomes obsolete: declaration, word
  guard, and reference discipline are mechanical.
- The `docs/plans/` files keep their filenames; the 159 issue-body citations
  stay stable. They carry the internal face plus one visible sentence
  stating that their vocabulary describes targets, not the product state.
- A face is a claim-discipline label, not access control: a public
  repository still serves the bytes. Internal means "never cite externally
  as a claim", enforced by the reference rule; evidence means "publicly
  linkable, never as marketing copy", enforced by the word guard.
- The word guard gains `CHANGELOG.md` as external claim surface; the former
  `docs/status/`, `docs/adr/`, `docs/security/` exclusions become evidence
  faces, preserving their role while becoming declarative.
- `check:docs` stays O(files) with no new dependencies; one `git ls-files`
  call replaces filesystem scope with repository scope.
