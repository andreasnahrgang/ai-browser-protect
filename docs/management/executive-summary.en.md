<!-- doc-face: internal -->
<!-- Internal: not part of the curated public repository release. -->
# Privacy Guardrail: Executive Summary for Management

| Field | Value |
|---|---|
| As of | December 10, 2026 |
| Product version | 0.6.0 (Public Beta) |
| Basis | Release state v0.6.0, main state after completion of the distribution wave; project board with 187 work packages, 78 done |
| Author | Principal Reviewer (development oversight) |
| Audience | Management; non-technical |

## Summary

Privacy Guardrail prevents employees from unintentionally inserting personal data and
trade secrets into AI chats. The software checks the text locally in the browser before
it reaches ChatGPT, Claude or Gemini, suggests protected substitute wording, and logs
incidents in a traceable way. The core mechanism works and is covered by 1,697 automated
tests. This year's enterprise build-out achieved company control via policies, signed
company rules, rollout via Microsoft Intune, and forwarding of audit logs to security
systems; Windows distribution has been complete and machine-proven since December 4 (a
silently installable MSI package for SCCM and GPO environments, an offline bundle for
air-gapped networks, a rollback runbook with a tested one-hour target). Five ordered
steps remain before market entry: the legal package, the external security test, the
ISO 27001 preparation, the licensing model, and a pilot customer. The first buyers are
organizations whose AI use carries a high data protection risk: regulated industries,
consultancies with client and customer data, research institutions. Installation starts
on Windows; macOS and Linux installation is deliberately deferred, with documented risks
and reactivation triggers.

## New Channels (December 10, 2026)

Two additional delivery forms now complement the browser extension, both running locally
on the same detection engine, with no vendor backend and metadata-only outputs (types,
counts, positions — never the found values themselves). An MCP server (stage A1,
running) registers the four tools scan_text, scan_files, redact and policy_check for CLI
coding agents such as Claude Code, Codex and Cursor via configuration, with policy read
fail-closed from an environment variable; 13 of 13 automated tests pass. A VS Code
extension v0.1.0 (stages B0–B2 implemented) scans files locally on open and save, shows
findings in the Problems panel with a one-click quick-fix to typed placeholders,
registers the same tools for GitHub Copilot, and adds optional, consent-based gates (a
Copilot hook that denies handing high-severity findings to a tool, a pre-commit check
installer, CI templates); 39 of 39 automated tests pass and the VSIX package is built,
while editor-level field validation in real editors and agents remains open and
Marketplace publication awaits owner steps on account and naming. Pilot commitments
exist (the evidence is confidential and held by the owner); the kill calendars on both
channels were lifted on December 10 per ADR 0016.

## 1. Development from the Extension to Today

Development began as an open browser extension for private protection: anyone who wanted
to insert text into an AI chat received a local check for personal data before sending, a
revision screen with suggestions, and typed placeholders such as `[PERSON_1]` instead of
real names. An optional vault ensured that the same name is replaced by the same
placeholder in every session.

This year's enterprise build-out turned that into a governable corporate tool. The key
milestones in order:

- Truth cleanup as the foundation. Exaggerated earlier marketing claims were removed and
  replaced by an evidenced claim matrix that the build enforces automatically: every
  public statement must point to code, a test or a tracked work package, otherwise the
  build fails. That discipline holds to this day.
- Central control. Company policies set by browser management override local settings,
  lock critical fields, and allow three operating modes from pure advice to hard blocking.
- Custom detection rules. Companies define their own patterns such as customer or project
  numbers. These rules are cryptographically signed, rolled out via Microsoft Intune, and
  verified by the system before use; a failed rollout can be reverted to the previous
  state. A four-eyes process separates authoring, review and approval.
- Traceability. Every protective action lands in a local audit log as a
  checksum-chained record, without ever recording a chat content or a real data record.
  Such logs can be checked automatically for tampering and, recently, forwarded on request
  to the company's security systems (SIEM).
- Vault protection. The vault is encrypted with AES-256-GCM, its key optionally kept in
  the operating system keychain. A kill switch can disable protection in a failure case
  without endangering data.
- Distribution and quality (early December). Alongside the Intune path there is a silently
  installable MSI package for SCCM and GPO environments, an offline bundle for air-gapped
  networks, a pre-check of the rule set by the host itself, a staged rollout plan with a
  rollback runbook whose one-hour target is machine-tested, and a works council briefing
  for the rollout. The release chain automatically checks code quality and the component
  list of every release.

Quality is measurable: 1,535 application and UI tests plus 162 tests of the signed
enterprise component run without errors, complemented by Rust tests in the cloud pipeline.
The test report is generated automatically and must not be written by hand. Release
packages are cryptographically signed and come with a component list (SBOM, see section
7).

Honest limits we actively communicate: the product is a beta, not a certification
product, and holds no certification today. It protects the insertion of text; typing and
drag-and-drop of content remain outside and are documented. Enterprise installation
currently runs on Windows only (stage 1); the browser extension itself is platform
neutral.

## 2. Open Steps to Market Entry

The project board tracks 187 work packages; 78 are done, 109 open, of which 12 are
immediately actionable. The order for market entry is decided:

| No. | Step | Why it comes first | Status |
|---|---|---|---|
| 1 | Complete distribution: sign release artifacts (key setup), manual smoke test of the branded browser packages | The distribution paths themselves are done: Intune, MSI for SCCM/GPO, offline bundle, rollout rings with tested rollback | Paths machine-proven on Dec 4; the rest is key setup and one manual test |
| 2 | Legal package: data processing agreement, data protection measures, EU AI Act classification, terms of use and export review | Without a data processing agreement no enterprise deal is legally possible. The data protection impact assessment draft is ready and awaiting approval by the authority or the data protection officer | Drafts exist, approval open |
| 3 | External penetration test and security whitepaper | Standard entry ticket for every security review at enterprise customers | to be commissioned |
| 4 | ISO 27001 preparation (stage 1): scope, risk register, statement of applicability, policy set | In roughly half of all tenders, an undocumented information security management system is an exclusion criterion | Work packages are ready |
| 5 | License and pricing model, support tiers | Without a pricing model there is no offer | open |
| 6 | Pilot customer from the target group | Only the pilot validates which build-out stages customers actually pay for | after steps 2 to 3 |

Timeline sketch: development is finished apart from key setup; from here external lead
times set the pace until pilot readiness — legal package, penetration test commissioning
and ISO preparation can be brought to pilot readiness in parallel in about six to eight
weeks; ISO certification itself then typically takes several months with an external
auditor. Product documentation for administrators and operations is being expanded in
parallel so that it is ready at pilot start.

## 3. How the Finished Product Will Work

From an employee's point of view: she pastes text into the chat. The software checks it
locally in the browser for personal data and company patterns, shows an overview of the
findings with suggestions, replaces the real values with placeholders on confirmation,
and inserts the cleaned version. The AI response is reversed in the browser and the
placeholders are filled with real values again if the employee wants that. For highly
critical findings, the mode requires deliberate confirmation; in the strictest mode,
inserting the unchanged original is refused in line with company policy. At no point does
a chat content or a detected data record leave the device.

From the administration's point of view: the company defines its protection goals as a
policy and its own patterns as a signed rule set. An administrator reviews and publishes
it, a second person approves. Rollout runs via Microsoft Intune to all machines; an
unreachable machine keeps its last valid rule set for seventy days offline. Administration
sees a shortened device status per device (version, last sync, error counter) and can have
audit logs forwarded to the central security system. Later build-out adds a graphical
administration dashboard and an incident reporting process (section 5).

## 4. Which Customers the Product Suits

The buying criterion is data protection risk, not the operating system. Anyone with
employees who use AI chats and thereby move personal data, trade secrets or third-party
data needs this control — regardless of the IT landscape:

- Regulated industries with particular data protection pressure: banks and insurers,
  healthcare, public administration. They need the checksum-chained log, the offline
  installation and proof of processing control.
- Consultancies, law firms and agencies that work with client and customer data and must
  not take on a data leakage risk in terms of liability.
- Research institutions that must keep personal study data and sensitive project data away
  from AI services.
- Mid-sized and large organizations from around 200 employees whose workforce uses AI
  chats in everyday work.

On installation: the first build-out stage installs on Windows — Intune for
Microsoft-managed environments, an MSI package for SCCM and GPO distribution, an offline
bundle for air-gapped networks. The browser extension itself is platform neutral.
Organizations with mixed fleets (development, product, leadership on macOS, Linux
workstations in research, trading and automotive engineering) follow with the second
installation stage; it is documented as deferred, with named reactivation triggers.

## 5. Planned Developments, Their Rationale and Target Customers

| Build-out stage | What it delivers | Why it is planned | Customers addressed |
|---|---|---|---|
| Structured content: first Excel cells, then Word paragraphs | Cell-precise checking of tables instead of running-text analysis | Enterprise employees often paste tables into chats; cell boundaries make detection more precise and reduce false alarms | practically all enterprise users; especially data and controlling teams |
| Reporting and fleet view | Graphical evaluation of audit logs and a dashboard for device status | Security and data protection teams want to see patterns, not read raw logs | Security Operations, data protection officers |
| Incident reporting process | From log entry to reported and handled incident | ISO operations require a proven incident process | regulated customers, authorities, banks |
| Connection to central security systems (Sentinel, Splunk, QRadar) and identity directories (Entra ID, Okta) | Predefined ingestion instead of individual webhook configuration | Corporations buy connectors, not construction kits | corporations with a security center |
| macOS and Linux installation | The same company control on all platforms | Deferred on Dec 3, 2026 so as not to slow the Windows entry; reactivation on the first customer conversation with more than around 20 Apple devices, on audit requirements, or with the first Linux customer. The underlying component is platform neutral and remains maintained | mixed fleets, Linux workstations |
| ISO 42001 (management system for AI) | Certifiable AI governance framework | Combined with ISO 27001 for the credibility question in public tenders | public sector, AI-governance-driven customers |
| Multilingual interface and accessibility (WCAG 2.2 AA) | German and English, tested usability | Prerequisite for international customers and public tenders | international customers, public sector |

## 6. Documentation and Security Measures for ISO Certifications, the EU AI Act and Upcoming Obligations

This section describes which evidence and protection structure is already anchored and
which is on its way. It is deliberately stricter than usual marketing: precisely this
traceability is the selling point towards auditors and data protection officers.

Already anchored:

- Evidenced statements. A central claim matrix links every public claim to code, a test
  or a work package; the build fails if a claim stands without evidence or a dead
  reference exists. Exaggerating wording is blocked.
- Works council briefing. The points relevant to co-determination (local audit log,
  retention periods, optional central forwarding, blocking modes) are openly named and
  documented with recommendations for a works agreement.
- Threat model and data protection impact assessment. A current threat model and an
  impact assessment draft exist; the review package for the data protection officer is
  ready, its legal approval is open and registered as a priority external step.
- Audit log with tamper protection. Records contain only metadata (time, action, result),
  are kept as a checksum chain, and can be verified automatically.
- Automated privacy boundary. A check step enforces that no detection, logging or
  telemetry function sends content outside. A violation fails the build.
- Signed approvals. Every release package carries a provenance signature and a component
  list; the legal files (license, notices, terms of use, third-party notices) are enforced
  by the packaging step.
- Traceable test reports. The test report is generated automatically; a manually edited
  report is excluded and would have been caught by the build.

On the way:

- ISO 27001 in stage 1 (scope, risk methodology and register, statement of applicability,
  policy set, technical measures) followed by internal audit, management review and
  certification audit. The product holds no certification today; the preparation
  documents are stored as ready work packages.
- EU AI Act: written classification of the product and of customer deployments with the
  transparency obligations; the product also supports customers in the governable use of
  third-party AI services and thus becomes part of their AI governance.
- NIS2 and BSI Grundschutz: mapping of the existing measures to the supply chain and risk
  documentation obligations that our customers must evidence there.
- GDPR: completion of the impact assessment, the technical and organizational measures and
  the data processing agreement; deletion periods and data subject access requests are
  stored as work packages in the crypto and privacy stage.
- EU Cyber Resilience Act: it is the reason we already keep the component list (SBOM)
  voluntarily and signed today; from its application phase it makes such lists mandatory
  for software products. We meet the core requirement in advance.

## 7. What an SBOM Is and Why We Keep One

SBOM stands for Software Bill of Materials, in German Komponentenliste des Produkts. It
enumerates every assembly contained in the software with name, version and license, just
as an ingredient list names every contained element of a food. Modern software consists
to a large extent of purchased components; the list makes them visible.

Three reasons why it is indispensable for an enterprise product:

1. Vulnerability response. If a security gap is reported in a widely used component, the
   component list answers the question "are we affected, and where?" in minutes instead of
   days of manual searching. For customers with reporting deadlines that is the difference
   between on time and too late.
2. Procurement and tenders. Security teams and procurement departments of companies
   require the list as a standard submission; its absence is an exclusion criterion.
3. Legal obligation. The EU Cyber Resilience Act requires maintaining and providing a
   component list for products with digital elements. Whoever reconstructs it
   retroactively later pays twice.

Our implementation: the list is generated automatically from the actual dependencies on
every release (CycloneDX format, a recognized industry standard), covers all three
technical pillars (browser components, the detection engine in Rust, the enterprise
component in Go), is cryptographically signed and published with the release. Customer
documentation explains how the signature is verified. A locally generated extract serves
quick internal viewing; the signed release artifact is authoritative.

## Annex A: Component List (SBOM), Extract of December 3, 2026

Generated against the state of version 0.6.0. The extract covers the browser components;
the authoritative release artifact (`sbom.cyclonedx.json`, format CycloneDX 1.5)
additionally covers the Rust and Go assemblies and is signed.

Composition of the browser components:

| Metric | Value |
|---|---|
| Assemblies | 68 |
| Licenses | MIT 22 · Apache-2.0 16 · BSD-3-Clause 13 · LGPL-3.0-or-later 10 · ISC 2 · open 5 |

Important contained components (extract): runtime environment for local detection
(`@huggingface/transformers` 4.2.0, Apache-2.0), execution backend for the detection model
(`onnxruntime-web`, MIT), tokenization (`@huggingface/tokenizers`, Apache-2.0),
serialization helpers (Apache-2.0, BSD-3-Clause, 0BSD).

Two notes requiring action:

- The ten LGPL-licensed assemblies come from the image processing library of the build
  chain. The planned legal package (section 2, step 2) contains the license review; until
  then no license statement is made externally.
- Five assemblies still carry no unambiguous license statement and will be clarified in
  the same review.

The complete legal breakdown of third parties including models, fonts and logos is
available as `THIRD_PARTY_NOTICES.md` in every release package; the packaging step aborts
if it is missing. The verification instructions for the signed component list are in
`docs/release/verifying-artifacts.md`.
