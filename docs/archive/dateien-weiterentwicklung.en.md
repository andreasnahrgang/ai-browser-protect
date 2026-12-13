<!-- doc-face: internal -->
# File Format Roadmap: Word, PDF, Excel — Analysis and Roadmap

| Field | Value |
|---|---|
| Date | 2026-12-03 |
| Status | Analysis and recommendation; no implementation started |
| Basis | Privacy Guardrail 0.6.0 (tag `v0.6.0`, state after #254) |
| Recommendation | Tier A first, as its own ADR 0012 and its own feature PR |

## Starting Point and Honest Scoping

Privacy Guardrail is a **paste interceptor, not a document scanner**. The README says
so itself: "It is not a replacement for a network DLP, CASB, or proxy." The entire
architecture is built to intercept a *paste event* in a chat input — not to parse a
file, review it, and reassemble it.

Supporting Word, PDF and Excel means two different things:

1. **The user copies from Word/Excel/PDF and pastes the text** → the OS extracts
   `text/plain` (and often `text/html`). This is the **existing flow** — it works
   today, but with structural loss.

2. **The user uploads a .docx/.xlsx/.pdf as a file** → this is a **completely
   different interception point** (file input event, drag-and-drop upload) that would
   have to parse binary formats, review content, and restore the file in redacted
   form. This is a **product pivot to document DLP**.

Assessment as Principal Reviewer: path 1 is realistic and valuable. Path 2 would be a
new product identity — feasible, but with its own ADR, its own UI form (document
viewer instead of text overlay), and an extended privacy guarantee.

## Tier A — Excel (TSV from Clipboard)

**Lowest risk, highest enterprise value. Implement first.**

**Problem today:** If a user copies Excel cells and pastes them into a chat, the
extension receives `text/plain` as tab-separated values (TSV). Company rules run on
the text as a whole — cell boundaries are tabs, not semantic boundaries. A rule can
falsely match across cell boundaries.

**Approach:**

- **Detect the clipboard content type:** For Excel copies, `text/html` contains a
  `<table>` structure. The paste interceptor checks whether `text/html` is a table and
  then runs a **cell-by-cell analysis** instead of the flat text.
- **Cell-by-cell company rules:** Each cell is a natural, bounded text block. A
  `CUST-\d{5,12}` rule per cell is more precise than in running text (no false
  matches across cell boundaries).
- **Review overlay as table view:** Instead of the text overlay with spans, a table
  view with accept/reject per cell. A UI extension of the existing overlay, not a new
  architecture.
- **Redaction per cell:** Replace cell content with a placeholder, preserve the table
  structure. The user gets a TSV or Markdown table back that they can paste.
- **Rust/WASM pipeline:** The existing matcher gets a
  `detect_company_cells(cells: Vec<String>)` function that runs per cell — with the
  same RE2 engine, the same caps and the same time budget. No new dependency field.

**Why Excel first:** Enterprise users paste tables into LLMs more often than Word or
PDF content. The cell structure is the most natural detection unit. And `.xlsx` is XML
in a ZIP — if Tier B later parses files directly, Excel is the simplest format.

| Effort | Risk | Value |
|---|---|---|
| 2–3 weeks | low — extends the existing paste flow, no new permission, no new dependency | high — enterprise users paste tables |

## Tier B — Word (HTML from Clipboard)

**Medium risk. As an increment after Tier A.**

**Problem today:** If a user copies from Word, the extension receives `text/plain` —
usually sufficient, but with structural loss. Embedded objects, comments and
formatting are lost. Corporate documents may carry data in text boxes, footnotes or
headers that `text/plain` does not fully represent.

**Approach:**

- **Evaluate `text/html`:** Word copies deliver formatted HTML. The interceptor
  searches the HTML for relevant text blocks (paragraphs, tables, text boxes), not
  just the flat `text/plain`.
- **Structure awareness:** A paragraph from a Word document that contains a project
  number is detected more precisely if the interceptor knows it is a structured
  document — not just a text blob.
- **Limitation:** Word HTML is notoriously inconsistent (MSO styles, conditional
  comments). Pragmatic approach: only process the elements that the existing
  NER/regex pipeline understands anyway, and treat the rest as `text/plain`.

| Effort | Risk | Value |
|---|---|---|
| 2–4 weeks | medium — HTML parsing quality varies by Word version and document structure | medium — Word text is mostly detected already |

## Tier C-1 — PDF (File Pre-Scan)

**Deliberately the last step. Highest technical risk.**

**Why PDF is the hardest:**

- **Binary format, not XML zip.** Text extraction needs a library such as `pdf.js`
  (Mozilla) — a large dependency with CSP conflict potential (`pdf.js` needs
  `wasm-unsafe-eval`, which the existing CSP permits, but bundle size explodes).
- **Text extraction is unreliable:** ligatures, position shifts, multi-column layouts
  — extraction produces artifacts that can lead to false matches.
- **Users load PDFs as file uploads, not as pastes.** That is a different
  interception point: `input[type=file]` change events or drag-and-drop file uploads.
  The existing paste pipeline does not cover that.

**The honest approach for PDF:**

- **C-1 (realistic):** A "PDF pre-scan" as a **separate action** — not as an
  automatic interceptor. The user selects a PDF file, the extension extracts text
  (via `pdf.js` in the offscreen document), scans with the existing matcher, shows the
  findings and warns. **Redacting the PDF itself** (replacing text and restoring the
  file) is a separate, significantly larger project.
- **C-2 (long-term):** Automatic file-upload interceptor for PDFs on the supported
  chat sites. Requires: a new ADR, a new permissions discussion, document-viewer UI,
  pdf.js bundle, and an honest extension of the privacy guarantee ("the extension
  holds parsed documents in memory").

| Effort | Risk | Value |
|---|---|---|
| C-1: 4–6 weeks | medium | low — users upload PDFs, they do not paste them |
| C-2: 2–3 months | high — CSP, bundle size, text extraction reliability, product identity change | high — but product pivot |

## Roadmap

| Tier | Format | Approach | Effort | Risk | Value |
|---|---|---|---|---|---|
| A | Excel (TSV from clipboard) | Cell-by-cell company rules in the existing paste flow | 2–3 weeks | low | high — enterprise users paste tables |
| B | Word (HTML from clipboard) | Structure-aware paste review | 2–4 weeks | medium | medium — Word text is mostly detected already |
| C-1 | PDF (file pre-scan) | Separate scan action button | 4–6 weeks | medium | low — users upload PDFs, not paste |
| C-2 | All formats (file interceptor) | New product: document gateway | 2–3 months | high | high — but product pivot |

**Recommendation:** Tier A first, as its own ADR and its own feature PR. The value is
highest, the risk lowest. Tier B afterwards as an increment. Tier C-1 as an optional
next step if there is tenant demand. Tier C-2 only if the product deliberately wants
to evolve from a paste interceptor into a document reviewer.

## Impact on the Codebase (Tier A)

- `paste-interceptor.ts::processPaste`: content-type detection (`text/html` with table
  structure → per-cell path)
- `wasm-bridge.ts`: `detect_company_cells` function
- `overlay-model.ts`: table render mode
- `company-rule-bundle.ts`: cell validation (cell boundaries instead of text
  boundaries)
- The existing `context` mechanism is applied per cell (keywords in the row, not in
  running text)

## Discipline Requirements

A new **ADR 0012 "Structured paste detection"** — separating the cell/paragraph
approach from the file-parser approach, documenting the privacy guarantee for both
separately, and marking Tier C-2 as a deliberate product pivot, not a creeping
extension.

Tier C-2 is a different product with a different privacy model and must be treated as
such: its own ADR, its own permissions review, its own store listing change.

## Not Verified

- pdf.js CSP compatibility in detail (would need a spike)
- Word HTML variants across versions (would need real test files)
- Whether LLM chat interfaces usefully accept Excel tables as structured input
  (ChatGPT understands TSV, Claude understands Markdown tables — but redaction must
  preserve the output format)

## Biggest Threat

Scope creep. Tier A is a clean, bounded feature step. Starting with Tier C would mean
building a different product with a different privacy model and disguising it as an
extension.
