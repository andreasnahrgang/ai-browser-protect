<!-- doc-face: internal -->
# MCP Server und VS Plugin Evaluierung

| Field | Value |
|---|---|
| Status | Entwurf — interne Entscheidungsvorlage; nicht für externe Verteilung freigegeben |
| Datum | 2026-12-07 |
| Umfang | Konsolidierte Evaluierung (MCP-Server, VS-Code-Plugin, JetBrains-Option) · kritische Marketing-Claim-Matrix mit Kommunikationsempfehlungen · Schritt-für-Schritt-Entwicklungsplan aus Principal-Reviewer-Sicht |
| Bezug | Technische Claims unterliegen der [Claim-Matrix](../status/claim-matrix.md); dieses Dokument ergänzt Markt-, Kommunikations- und Umsetzungssicht. Überarbeiteter MCP-Nachfolger mit optimierter Bauanleitung: [mcp-server-konzept-report.md](mcp-server-konzept-report.md) (2026-12-10). |
| Vertraulichkeit | Enthält Wettbewerbs- und Schwächenanalyse. Vor Indexierung im README und vor Push ins öffentliche Repo freigeben lassen. |

> Dieses Dokument folgt den „Rules for new documentation" der [Claim-Matrix](../status/claim-matrix.md):
> Jede sicherheits-, privacy- oder compliance-relevante Aussage verweist auf Code, Tests, Issues
> oder — für Marktfakten — Quellen. Marktfakten sind mit Stand Dezember 2026 belegt und ändern
> sich schnell; vor jeder externen Verwendung erneut prüfen.

---

## Teil 1 — Konsolidierte Evaluierung

### 1.1 Ausgangslage und gemeinsamer Kern

Privacy Guardrail ist heute eine Chromium-Extension für lokales PII-Review beim Einfügen in
KI-Chats (`chatgpt.com`, `chat.openai.com`, `claude.ai`, `gemini.google.com`): Pattern-Recognizer
plus verpacktes lokales NER-Modell (Rust/WASM), Review-Overlay, typisierte Redaktion
(`[PERSON_1]`) oder Synthese, optionaler Identity-Vault (AES-256-GCM, optional OS-Keystore über
den Native Messaging Host), Managed Policy über Chrome Managed Storage, metadata-only Audit-Log
mit Hash-Chain und HMAC-Checkpoint, Enforcement-Modes assistive/warn/block, Fail-closed-Paste-Gate,
Kill-Switch, Fleet-Inventory für MDM, opt-in SIEM-Export. Lizenz: Apache-2.0-Kern, kommerzielle
Enterprise-Module ([ADR 0009](../adr/0009-license-apache-2.md)). Herkunft: DFKI.

**Übertragbar auf alle drei neuen Kanäle** (das ist der strategische Kernbestand):

- Detection-Core (Rust/WASM, Pattern + NER) — siehe [Claim-Matrix](../status/claim-matrix.md), „Local PII detection".
- Rule-Schema, Signierung (Ed25519), Lifecycle mit Vier Augen, Konflikt-Validierung
  ([company-rule-bundles](../security/company-rule-bundles.md), [rule-signing](../security/rule-signing.md)).
- Policy-Modell inkl. Enforcement-Modes ([enforcement-modes](../security/operations.md)),
  signierte Policy-Bundles ([signed-policy](../security/signed-policy.md)), Admin-CLI.
- Audit-Disziplin: metadata-only, Hash-Chain ([audit-log](../security/audit-log.md)).
- Claim-Matrix-Disziplin inkl. `check-docs`-CI-Guard als Kulturgut — ein Vertriebsvorteil
  gegenüber marketing-lastiger Konkurrenz.

**Nicht übertragbar** (jeder neue Kanal ist ein Neubau auf geteiltem Kern, kein Port):

- Der Interception-Layer: Paste-Events, Capture-Phase-Listener, DOM-Overlay, Site-Adapter.
- Die Policy-Zustellung über Chrome Managed Storage (`3rdparty.extensions.<id>`).
- Die Nutzerannahmen: Chat-Paste-Text statt Code, Dateien, Transkripte.

### 1.2 Marktumfeld (Belege, Stand 2026-12)

- **Kommerzieller Inkumbent:** GitGuardian liefert bereits eine VS-Code-Extension
  ([Doku](https://docs.gitguardian.com/ggshield-docs/integrations/ide-integrations/vscode)) und
  „Endpoint Protection / AI Hooks", die Prompts und Tool-Calls agentenübergreifend scannt und
  blockt — Targets: `copilot`, `claude-code`, `codex`, `cursor`, `junie`, `kiro`, `vscode`
  ([AI Hooks](https://docs.gitguardian.com/endpoint-protection/ai-hooks),
  [Core Concepts](https://docs.gitguardian.com/endpoint-protection/core-concepts)).
- **Kategorie ist besetzt:** Vergleichsartikel zählen 13+ Anbieter für „AI Coding Agent Security"
  ([Pillar Security, 2026](https://www.pillar.security/blog/best-ai-coding-agent-security-tools-for-the-enterprise-2026));
  Nightfall, SecureAuth, OX, Maxim, Permit u. a. positionieren sich im selben Feld
  ([Nightfall Guide](https://www.nightfall.ai/blog/securing-ai-agents-enterprise)).
- **Plattform-Absorption ist sichtbar:** VS Code Issue
  [#304930 „Sensitive Data Masking"](https://github.com/microsoft/vscode/issues/304930) ist offen
  (User-Forderung: PII soll nicht still an externe Dienste gehen; heutige Mitigation ist
  pfad-basiertes `.copilotignore`); Microsofts Copilot-Compliance-Doku wächst
  ([vscode-docs](https://github.com/microsoft/vscode-docs/blob/main/docs/agents/run/security.md));
  JetBrains integriert MCP in beide Richtungen
  ([AI-Assistant-MCP](https://www.jetbrains.com/help/ai-assistant/mcp.html)).
- **OSS-Commodity:** PII-redaktierende MCP-Server und Guardrail-Demos existieren als Open Source
  ([tabulus](https://github.com/WalkingMountain/tabulus),
  [guardrail-mcp](https://github.com/ss-2303/agent-guardrail-mcp)) — die Schnittstelle allein ist
  kein Alleinstellungsmerkmal.

**Konsequenz:** Der Breitmarkt („Agent-Security-Plattform") ist ein roter Ozean mit finanzierten
Anbietern und Plattformanbietern, die das Feature absorbieren können. Gewinnbar ist eine Nische
mit vier Merkmalen, die zusammen niemand sonst liefert: **(1) local-first ohne Telemetrie,
(2) inhaltsbewusste PII-Erkennung statt nur Secrets und statt pfad-basierter Ignore-Listen,
(3) typisierte Redaktion/Synthese mit Cross-Channel-Vault (gleiche Platzhalter im Chat und im
Repo), (4) EU/DACH-Compliance-Begleitung (DSFA-Entwurf, DPO-Paket, offene Bypass-Dokumentation)
statt Compliance-Versprechen.**

### 1.3 MCP-Server — verdichtetes Urteil

**Verdict: Kanal ja, Produkt nein.** Ein MCP-Server ist eine Schnittstelle, die ein Agent
aufrufen *kann* — kein Mechanismus, der durchsetzt. „Sicheres Coding mit Agenten" ist erst mit
deterministischen Gates (Hooks, CI) haltbar; der Server ist das Policy-Gehirn, nicht der Zaun.

| Pro | Contra |
|---|---|
| Ein Server deckt viele Agenten-Clients: Claude Code, Codex, Cursor, Windsurf, JetBrains/Junie konsumieren nativ MCP ([Beleg](https://www.jetbrains.com/help/ai-assistant/mcp.html), [Junie-Config](https://junie.jetbrains.com/docs/junie-cli-mcp-configuration.html)) | Enforcement-Gap: Tools sind für den Agenten freiwillig; ohne Hooks bleibt es Beratung |
| Engine-Substanz + Governance-Stack existieren getestet statt als Prototyp | Hooks sind pro Plattform zu bauen und zu pflegen (API-Churn, Sandbox-Interplay) |
| Timing: Agent-Rollouts laufen; „was darf der Agent senden" ist die Lücke zwischen DLP und Code-Scanning | GitGuardian AI Hooks scannen/blocken bereits agentenübergreifend — Zeitdruck |
| Local-first passt zur Marke — wenn Tool-Outputs metadata-only bleiben | Privacy-Paradox: Tool-Outputs landen im Agenten-Transkript und damit beim Modell-Anbieter |
| DFKI/DACH/GDFO-Story mit DPIA-/DPO-Artefakten | Optionaler Remote-MCP widerspricht der Local-first-Marke; nur opt-in, mit AVV, dokumentiert |
| Enterprise-Plumbing (signed Bundles, SIEM, Fleet) ist vorhanden | „Ein MCP-Server" ist ein Feature, kein Procurement-Posten |

**Einzigartige Jobs des MCP-Servers:** Policy-Brain und lokale Detection für CLI-Agenten;
`scan`/`redact`/`policy_check` vor Model-Calls; vault-konsistente Platzhalter; Befunde
ausschließlich als Metadaten.

### 1.4 VS-Code-Plugin — verdichtetes Urteil

**Verdict: tragfähig nur mit ehrlich umformuliertem Scope.** Ein Plugin kann nicht kontrollieren,
was Copilot, Cursor oder andere KI-Extensions an Modelle senden: Es gibt keine API, die einer
Extension den Dateizugriff einer anderen Extension verwehrt; es gibt kein Setting, das Copilot
Agent am Lesen von `.env` hindert; heutige Mitigation ist `.copilotignore` (pfad-basiert).
**Korrektur 2026-12-10:** Die früher hier zitierte Issue-Nummer #312890 war falsch — dieses Issue
betrifft Read-only-Dateien und ist geschlossen. Für die Paste-Fähigkeit ist die relevante API der
`DocumentPasteEditProvider`: stabil seit VS Code 1.97, ersetzt eingefügten Inhalt und hat keinen
Deny-/Abbruch-Pfad („blockt Paste" ist nie claimbar). Der tragfähige Scope ist daher: **Workspace-PII-Scanner + typisierte Redaktion +
Commit/CI-Gate** — Wert auch ohne jede KI, weil PII im Repo (Fixtures, Logs, CSVs, Notebooks,
SQL-Dumps) selbst ein DSGVO-Speicherminimierungs-Thema ist.

| Pro | Contra |
|---|---|
| VS Code ist Enterprise-Standard; Open VSX erreicht mit demselben Artefakt VSCodium, Cursor, Windsurf | Kein Gating gegenüber Copilot/Cursor-Kontext — aus dem „Guardrail" wird in der IDE „Scanner + Reviewer" |
| Workspace-PII ist ein Problem unabhängig von KI: Kaufstory auch ohne Agenten-Rollout | GitGuardian-Extension existiert; Microsoft kann Sensitive-Data-Masking nativ liefern ([#304930](https://github.com/microsoft/vscode/issues/304930)) — Zeitfenster |
| Inhaltsbewusst statt pfad-basiert: findet PII, die niemand auf eine Ignore-Liste gesetzt hat | Dritte Oberfläche, ein Team: Fragmentierungs- und Wartungsrisiko; Managed Settings schwächer als Chrome Managed Storage |
| Native UX (Problems, Quick Fixes, Decorations) passt aufs Overlay-Konzept, fühlt sich nativer an als DOM-Overlay | Terminal-Commit-Bypass; False-Positive-Ermüdung; Marketplace-Review-Delays |
| Cross-Channel-Vault: identische Platzhalter in Chat (Extension) und Repo (Plugin) | „Viele große Unternehmen nutzen VS Code" ist halb wahr: regulierte Java-Konzerne sitzen oft auf JetBrains |
| `.vsix`-Rollout per Skript/Intune grundsätzlich möglich | Kein natives, privates Gallery-Deployment; Fork-Divergenz (Cursor/Windsurf) |

**Einzigartige Jobs des Plugins:** PII at rest finden und typisiert redigieren; Review-UX im
Editor; pre-commit/CI-Gate; Warn-Adjazenz zu Copilot (Decoration vor dem Ask), ohne Gating-Anspruch.

### 1.5 JetBrains-Option — verdichtetes Urteil

Fakten (Stand 2026-12): Junie ist der JetBrains-Coding-Agent (CLI + IDE-Plugin) und konsumiert
MCP-Tools aus `~/.junie/mcp/mcp.json`, mit Registry-Installationsassistent
([Doku](https://junie.jetbrains.com/docs/junie-cli-mcp-configuration.html)); AI Assistant verbindet
sich zu MCP-Servern und kann die IDE selbst als MCP-Server exponieren
([MCP](https://www.jetbrains.com/help/ai-assistant/mcp.html),
[Agentic Debugging](https://www.jetbrains.com/help/idea/agentic-debugging.html)); AI Assistant
läuft in fast allen JetBrains-IDEs
([Übersicht](https://www.jetbrains.com/help/idea/ai-assistant-in-jetbrains-ides.html));
GitGuardians AI Hooks unterstützen `junie` bereits.

**Konsequenz 1:** JetBrains-Agenten (Junie, AI Assistant, aber auch Claude/Codex im IntelliJ)
sind über den MCP-Server aus Stream A abdeckbar — es braucht kein eigenes „AI-Gating", das
technisch ohnehin unmöglich wäre (gleiche Plattform-Ohnmacht wie bei VS Code).

**Konsequenz 2:** Ein JetBrains-Plugin lohnt nur für die editorseitigen Surfaces —
Inspections/Intention-Redaktion, Project-Scan und vor allem den **Intellij-CheckinHandler**, den
einzigen echten deterministischen In-IDE-Commit-Gate der drei Kanäle (VS Code kann Commits über
die SCM-API nicht zuverlässig blocken).

| Pro | Contra |
|---|---|
| Zahlende Enterprise-Kultur; Java-lastige regulierte Konzerne = DACH-Kernzielgruppe | Teuerster Adapter: JVM/Kotlin, Multi-IDE-Matrix (IDEA, PyCharm, …), Binary-Auslieferung je OS inkl. macOS-Notarisierung |
| CheckinHandler blockt Commits deterministisch in-IDE | Gleiche Gating-Ohnmacht gegenüber AI-Assistant/Junie-Kontext |
| Weniger Fork-Dynamik als das VS-Code-Ökosystem; Marketplace-Vertrieb etabliert | JetBrains-AI-Roadmap kann Guardrail-Features absorbieren (AI Pro-Bündel, eigener Agent-Markt) |
| Differenzierung in genau dem Segment, das VS Code nicht deckt | Spätester Start; Support-Last ohne garantierte Enterprise-Deals |

**Verdict: dritter Adapter, nur auf schriftliche Design-Partner-Nachfrage (mind. 2 Java-lastige
Partner). Im Portfolio als „Enterprise-Java-Lane" führen — nicht parallel spekulativ bauen.**

### 1.6 Kanal-Coverage: wer deckt welchen Leak-Pfad ab

Die ausführliche Matrix steht in [Anhang A](#anhang-a--kanal-coverage-matrix). Kernaussagen:

1. Der Web-Chat-Paste-Pfad bleibt Aufgabe der bestehenden Extension (heute, deterministisch,
   paste-only — [bypass-resistance](../security/bypass-resistance.md)).
2. CLI-Agent-Prompts und Tool-Calls werden nur über Hooks/CI deterministisch geschützt
   (Stream A), nie über MCP-Tools allein.
3. IDE-Agent-Kontext (Copilot, Cursor, Junie lesen Dateien) ist nirgends deterministisch
   schützbar; überall gilt: scannen, warnen, redigieren — nicht blocken.
4. Workspace-Dateien und Commits sind die stärkste new-channel-Story: Scanner + Redaktion +
   Gates, mit JetBrains als bestem In-IDE-Gate und CI als einzigem nicht umgehbaren Gate.

### 1.7 Sequenzierung

1. **Phase 0 (geteilt):** Design-Partner gewinnen, Kanalentscheid nach deren tatsächlichem
   Workflow (nicht nach Editor-Marktanteil), Engine-Extraktion.
2. **Genau ein Stream aktiv** — Stream A (MCP) zuerst, wenn die Partner-Devs mit Claude
   Code/Codex im Terminal arbeiten; Stream B (VS Code) zuerst, wenn sie mit Copilot im VS Code
   arbeiten. Der jeweils andere Stream folgt erst nach Konversion der Pilotkunden.
3. **Stream C (JetBrains)** nur auf ausdrückliche Nachfrage, nach erfolgreichem A oder B.
4. Kill-Kriterien je Stream mit Datum (siehe [Teil 3](#teil-3--schritt-für-schritt-entwicklungsplan-principal-reviewer)).

---

## Teil 2 — Marketing-Claim-Matrix mit Kommunikationsempfehlungen

### 2.1 Grundregel und Historie

Die [Claim-Matrix](../status/claim-matrix.md) regelt bereits die technische Dokumentation. Ihre
Historie ist ein_asset: Überclaims wie „KRITIS/BSI-compliant", „EU AI Act high-risk ready",
„enterprise-grade", „non-bypassable human oversight", „immutable audit log", „983 tests, 100 % green"
wurden entfernt; `scripts/check-docs.js` blockt Zertifikatsphrasen in CI. **Marktkommunikation
darf diese Versprechen nicht durch die Hintertür wieder einführen.** Die gleiche Disziplin gilt
für alle neuen Kanäle: kein Marketing-Claim ohne Eintrag in der Claim-Matrix und Evidenz.

Legende: **✅ Belegbar** (mit angegebener Einschränkung kommunizierbar) · **⚠️ Nur mit Scope**
(kanal- und konfigurationsabhängig) · **❌ Nicht behaupten** (Haftungs- und Reputationsrisiko).

### 2.2 Claim-Matrix

| # | Claim (kritische Prüfung) | Status | Basis / Evidenz | Empfehlung für Kommunikation |
|---|---|---|---|---|
| 1 | „Erkennt personenbezogene Daten lokal, bevor sie an ein KI-Modell gesendet werden." | ⚠️ | Belegbar für den Browser-Paste-Flow (Claim-Matrix: Local PII detection **OK**; Fail-closed paste gate **OK (paste only)**). Für MCP/IDE gilt: Agent muss das Tool nutzen; Copilot-Kontext ist nicht prüfbar (keine Kontext-Gating-API für Extensions; Korrektur zur falsch zitierten Nummer #312890 siehe Teil 1, Abschnitt 1.4). | Kanalweise formulieren. „Bevor … gesendet" nur für den Browser-Flow; sonst „erkennt und unterstützt beim Entfernen, bevor Inhalte geteilt werden". |
| 2 | „Alle Daten bleiben auf Ihrem Gerät." | ✅/⚠️ | Claim-Matrix: „No network egress for detection, telemetry, or audit" **OK** (`scripts/check-privacy-boundary.js`); SIEM-Export und Remote-MCP sind opt-in und metadata-only; NMH-HTTPS-Rules-Fetch sendet Metadaten. | „Standardmäßig verlässt nichts Ihr Gerät" plus benannte Ausnahmen (SIEM: metadata-only, opt-in). Remote-MCP immer als bewusste Enterprise-Ausnahme mit AVV kennzeichnen. |
| 3 | „Blockiert das Versenden/Committen von personenbezogenen Daten." | ⚠️ | Fail-closed-Paste-Gate (paste only), Pre-Commit/CI-Gates (geplant, Stream A/B), IntelliJ-CheckinHandler (geplant, Stream C). Text-Drag&Drop und Paste sind abgedeckt; strukturierte Tabellen sind im Paste- und Drop-Pfad aktiv (Drop-Tabellen-Parität seit 9246071, `src/content/paste-interceptor.ts:288-339`); Tippen nur über die optionale Typing-Review (Standard: aus; ADR 0020); Datei-/Bild-Drag&Drop bleibt außerhalb des Schutzes (sichtbare Warnung, nicht geprüft; `paste-interceptor.ts:345-351`) ([capability-matrix](../status/capability-matrix.md)); Terminal-Commit umgeht lokale Gates; `--no-verify` bleibt möglich. | „Blockt in konfigurierten Gates; Grenzen öffentlich dokumentiert" — nur mit Gate-Scope. Nie pauschal „verhindert Leaks". |
| 4 | „Unternehmensrichtlinien zentral verwaltet und per MDM ausgerollt." | ✅ (Chrome) / ⚠️ (neue Kanäle) | Managed Policy inkl. Locks **OK** (Chrome Managed Storage, Intune-Reader, [fleet-inventory](../security/operations.md)). Für VS Code/JetBrains existiert kein gleichwertiger Zustellungsweg. | Rollout-Matrix kommunizieren (Chrome heute, neue Kanäle roadmap-gekennzeichnet). Nicht „MDM-fähig überall" behaupten. |
| 5 | „DSGVO-konformes / EU-AI-Act-konformes Arbeiten mit KI-Agenten." | ❌ | Claim-Matrix: „Compliance certification" **MISSING**; die historischen Compliance-Claims wurden **REMOVED** und durch „unterstützt, zertifiziert nichts" ersetzt. | Niemals als Produkteigenschaft. Korrekt: „Unterstützt Ihre DSFA und Datenschutzprozesse (Vorlagen: [DPIA-Entwurf](../security/dpia-draft.md), [DPO-Paket](../security/dpo-review-package.md)). Verantwortung bleibt beim Betreiber." |
| 6 | „Zertifiziert / geprüft / auditiert." | ❌ | Keine Zertifizierung, kein Audit-Report, keine Konformitätsbewertung (Claim-Matrix: **MISSING**); `check-docs.js` blockt die Phrasen. | Statt Zertifikatsversprechen: Transparenz-Evidence — „öffentliche Testabdeckung, Coverage-Gates, Claim-Matrix, Sigstore + SBOM ([verifying-artifacts](../release/verifying-artifacts.md))". |
| 7 | „Manipulationssichere / fälschungssichere Audit-Log." | ⚠️ | Hash-Chain + HMAC-Checkpoint **OK**, Offline-Verifier existieren; aber: keine Public-Key-Signatur (Claim-Matrix). „Immutable audit log" wurde **REMOVED**. | „Tamper-evidente Audit-Spur mit HMAC-Checkpoint und Offline-Verifier; keine externe Verankerung (Lücke ist getrackt)". Wort „manipulationssicher" vermeiden. |
| 8 | „Enterprise-Grade-Verschlüsselung." | ⚠️ | Konkret belegbar: AES-256-GCM-Vault, optional DPAPI/Keychain/libsecret-Wrap über NMH ([vault-encryption](../security/vault-encryption.md)). Etikett „enterprise-grade" wurde historisch **REMOVED**. | Konkret benennen (Algorithmus, Key-Custody), kein Etikett. Passphrase-Variante als schwächere Option ausweisen. |
| 9 | „Keine Telemetrie, keine Datenübertragung durch das Werkzeug." | ✅ (als Designziel) | `scripts/check-privacy-boundary.js` erzwingt die Grenze für die Extension (Claim-Matrix: **OK**). Für neue Kanäle existiert der Guard noch nicht. | Claim erst führen, wenn der Guard je Kanal erweitert ist (Teil 3, Regel R5). Telemetry-off ist Default, nicht Option. |
| 10 | „Einziger / führender local-first PII-Guardrail für Coding-Agenten." | ❌ | GitGuardian AI Hooks ([Doku](https://docs.gitguardian.com/endpoint-protection/ai-hooks)) und OSS-MCPs ([tabulus](https://github.com/WalkingMountain/tabulus)) existieren. | Keine „einziger"-Claims, keine Konkurrenten-Nennung im Marketing. Differenzierung über Merkmale: typisierte Redaktion, Cross-Channel-Vault, EU-Policy-Begleitung, DFKI-Herkunft. |
| 11 | „Findet Kundendaten in Ihrem Repository." (VS/JetBrains) | ⚠️ | Detection kann Inhalte verfehlen oder falsch klassifizieren (README-Beta-Caveat); Code-Korpus ist noch nicht kalibriert (S0.3). | „Unterstützt beim Auffinden und Entfernen" plus Beta-Hinweis. Keine Prozent-Versprechen, keine Vollständigkeits-Anmutung. |
| 12 | „Sichereres Coding mit KI." | ⚠️ | Richtungsweise vertretbar (Reduktion von Leck-Risiken in definierten Flüssen); absolut unhaltbar (Bypass-Pfade dokumentiert). | „Reduziert das Risiko von PII-Lecks in definierten Flüssen — Coverage- und Bypass-Dokumentation inklusive." Wort „sicher" nur richtungsweise („sicherer"), nie absolut. |
| 13 | „Made in Germany / EU-Angebot." | ⚠️ | DFKI-Herkunft und EU-Betreibbarkeit belegbar; die genutzten Modelle und Agent-Plattformen sind überwiegend US-Anbieter. | Herkunft des Werkzeugs betonen, nicht implizieren, die genutzte KI sei EU-konform. Bei Remote-Diensten: EU-Hosting + AVV benennen. |
| 14 | „Open Source." | ✅/⚠️ | Apache-2.0-Kern **OK** ([ADR 0009](../adr/0009-license-apache-2.md)); Enterprise-Module sind kommerziell hinter klarer Build-Grenze. | „Open-Core: Kern unter Apache-2.0, Enterprise-Module lizenziert" — sauber trennen, kein „alles ist open source". |
| 15 | „Schützt auch vor Prompt-Injection / malicious Rules." | ⚠️ | Sender-bound message validation, Regex-Safety, Signierung + Rollback existieren (Claim-Matrix: **OK**); ein allgemeines Prompt-Injection-Produkt ist es nicht. | Nur auf Nachfrage: „härtet Regelverteilung und Validierung (Signierung, Rollback, Budgets)". Nicht als Injection-Schutz positionieren. |
| 16 | „Erkennt X % der PII-Fälle / nahezu alles." | ❌ | Keine belastbare, unabhängig geprüfte Erkennungsquote; Beta-Status. | Keine Genauigkeitszahlen ohne standardisierten, veröffentlichen Korpus und Methode. Qualität über Testabdeckung und Beispiel-Korpus belegen. |

### 2.3 Formulierungs-Leitfaden

**Erlaubte Verben:** erkennt · unterstützt · ersetzt · redigiert · blockt (nur mit Gate-Scope:
„in konfigurierten Gates") · reduziert Risiko · dokumentiert · validiert.

**Verbotene Wörter ohne Evidenz-Link** (analog den `check-docs`-Regeln): konform · zertifiziert ·
garantiert · non-bypassable · 100 % · sicher (absolut) · enterprise-grade · unveränderlich ·
„einziger am Markt".

**Beta-Framing als Schutzschild:** Der Status „public beta, assistive tool" ist kein
Marketing-Nachteil, sondern Haftungsgrenze und Glaubwürdigkeits-Beweis. Er bleibt solange
bestehen, wie die Claim-Matrix Lücken als **MISSING/PARTIAL** führt.

### 2.4 Zielgruppe und Persona-Messaging

**Ideal Customer Profile:** EU-/DACH-regulierte Mittelständler und Konzerne (Finanzen,
Versicherungen, Gesundheit, öffentliche Hand, Legal-B2B) mit laufendem AI-Coding-Rollout
(Copilot Enterprise oder Claude Code/Codex), in denen ein Platform-Team Agent-Konfiguration
zentral vorgibt. Kaufdaten: Platform Engineering führt, CISO/AppSec co-signet, Datenschutz
hat Veto. **Nicht-Zielgruppe:** JetBrains-only-Shops (bis Stream C existiert), Solo-/OSS-Devs
(OSS deckt sie), Shops ohne Privacy-Budget oder mit „gut genug"-Plattform-Governance.

| Persona | Rolle im Kauf | Kernbotschaft | Beweis-Artefakt | No-Gos |
|---|---|---|---|---|
| Entwicklerin/Entwickler | Nutzer, Multiplikator | „Local-first, keine Telemetrie, keine Bremsen ohne Grund, Redaktion per Klick statt manuell" | Demo (Overlay/Quick-Fix), Latenz-Budget | FUD, Alarmsounds, false-positive-Flut |
| Platform Engineering | Erstkontakt, technischer Käufer | „Policy-as-Code: signierte Bundles, Enforcement-Modes, Fleet-Status, MDM-Weg" | Admin-CLI, [rule-lifecycle], Fleet-Inventory | „Konfiguration im GUI pro Nutzer" |
| CISO / AppSec | Co-Signer | „Coverage- und Bypass-Dokumentation, SIEM-Export (metadata-only), Kill-Switch, SAST/DAST" | Claim-Matrix, [audit-log], [bypass-resistance] | „Wir decken alles ab" |
| Datenschutz (DPO) | Veto, Türöffner in DE/EU | „Unterstützt DSFA und Speicherminimierung; nichts verlässt standardmäßig das Gerät" | [DPIA-Entwurf](../security/dpia-draft.md), [DPO-Paket](../security/dpo-review-package.md), PRIVACY.md | Konformitäts-Zusicherungen |
| Procurement | Abschluss | „Open-Core (Apache-2.0), Enterprise-Module lizenziert, On-Prem möglich, DFKI-Herkunft" | ADR 0009, [verifying-artifacts](../release/verifying-artifacts.md) | „Open Source = kostenlos für alles" |

### 2.5 Kommunikation am Markt — Empfehlungen

1. **Ehrlichkeit als Marke:** Claim-Matrix, Coverage-Matrix und Bypass-Dokumentation öffentlich
   führen. Das ist der schärfste Kontrast zu marketing-lastigen Plattform-Anbietern — und
   billig.
2. **Kanal-Roadmap statt „wir decken alles":** Eine Tabelle „welcher Kanal schützt welchen
   Fluss heute" (Anhang A) beantwortet die einzige Frage, die CISOs wirklich stellen.
3. **Pilot-Story statt Produktkategorie:** DFKI-Herkunft, 2–3 designierte Design-Partner, EU-Betrieb.
   Keine Kategorie „AI Security Platform" mitschreiben — dort stehen finanzierte Inkumbenten.
4. **Keine FUD-Kampagnen:** Angst („Ihre Devs leaken gerade") erzeugt Klicks, aber zerstört die
   Developer-Persona, die das Produkt freiwillig behalten muss.
5. **Beweis-Artefakte vor Marketing-Claims:** Regel R3 — jeder neue Satz auf der Website braucht
   einen Claim-Matrix-Eintrag zuerst; `check-docs` analog auf die neue Kanal-Doku ausweiten.
6. **Rechtlicher Rahmen (keine Rechtsberatung):** Überclaims sind in DE ein UWG-§-5-Risiko
   (irreführende Werbung), nicht nur ein Ethik-Thema. Der EU AI Act macht Verfahren, nicht
   Werkzeuge, „konform" — ein Tool kann nicht „AI-Act-zertifiziert" sein. DSGAO-Verantwortung
   (Art. 32-Maßnahmen, ggf. AVV bei Remote-MCP/SIEM) bleibt beim Betreiber; so kommunizieren.

---

## Teil 3 — Schritt-für-Schritt-Entwicklungsplan (Principal Reviewer)

### 3.0 Review-Prinzipien

- **Rollen:** Umsetzung durch Platform Engineering; jedes Gate hat einen benannten Owner; der
  Principal Reviewer nimmt Gates ab; Security-relevante Gates zusätzlich durch Security-Engineering.
- **R1 Ein-Stream-Regel:** Nur ein Adapter (A/B/C) ist gleichzeitig in aktiver Entwicklung.
- **R2 Evidenz-Regel:** Kein Gate ohne Befehl, Exit-Status und Artefakt. „Grün sagen" zählt nicht.
- **R3 Claim-Regel:** Kein neuer Marketing-Claim ohne Claim-Matrix-Eintrag und Evidenz;
  `check-docs`-Guard auf neue Kanäle und Doku ausweiten, bevorextern kommuniziert wird.
- **R4 Kill-Regel:** Jeder Stream hat ein datiertes Kill-Kriterium (3.5).
- **R5 Privacy-Regel:** Telemetry-off ist Default je Kanal; ein `check-privacy-boundary`-Guard
  gilt für jeden neuen Kanal, bevor „local-first" kommuniziert wird.
- **R6 Bypass-Regel:** Jedes Gate dokumentiert seine Umgehungspfade; die Coverage-Matrix
  (Anhang A) ist pflichtgehaltenes Artefakt.

Aufwände sind Größenordnungen in Personen-Wochen (PW) und gelten pro erfahrenem Ingenieur.

### 3.1 Phase 0 — geteilt (Vorbedingung für alle Streams)

#### S0.1 Design-Partner und Kanalentscheid — 2–4 PW

- **Ziel:** Zwei bis drei verbindliche Design-Partner aus dem ICP; dokumentierte Entscheidung,
  welcher Stream zuerst gebaut wird (ADR).
- **Schritte:** Partner-Shortlist aus DFKI-/Industrienetz; strukturierte Interviews (Käufer UND
  Nutzer); Kanalentscheid nach Workflow der Partner-Devs; schriftliche Pilot-Vereinbarung.
- **Herausforderungen:** Zugang zu Budgethaltern, nicht nur zu begeisterten Devs; NDA-fähige
  Interviewführung; Vermeidung von Einzelkunden-Fetischisierung.
- **Gefahren:** Feature-Wunschlisten statt Schmerzvalidierung; stiller Bias zum
  Lieblingskanal des Teams; „Zusage" ohne Zeitkontingent des Partners.
- **Reviewer-Gate (G0):** Zwei schriftliche Pilot-Commits mit benanntem Ansprechpartner und
  Zeitbudget; Kanal-ADR mit Entscheidung, Alternativen, Kill-Datum. **Ohne G0: kein Code.**

#### S0.2 Engine-Extraktion — 3–4 PW

- **Ziel:** Detection-Core als eigenständiges, versioniertes Artefakt (CLI `pgscan` plus cdylib),
  unabhängig vom Browser-Build; Semver-Vertrag für alle Adapter.
- **Schritte:** WASM-Bindings hinter eine Engine-Grenze kapseln; JSON-IO-Schema (Eingabe:
  Text/Pfad; Ausgabe: metadata-only findings); Contract-Tests für das CLI; Distributables für
  macOS/Linux/Windows; Signierung analog [verifying-artifacts](../release/verifying-artifacts.md).
- **Herausforderungen:** NER-Modell ist auf Chat-Text kalibriert — Code-Kontexte (Fixtures, SQL,
  Logs, Base64, UUIDs) haben ein anderes Fehlerprofil; Modellgröße begrenzt IDE-Deployment;
  CPU-Inferenz ohne WebGPU.
- **Gefahren:** **Core-Divergenz** — wenn Adapter den Core patchen statt den Core zu ändern,
  gilt jedes Update pro Kanal einzeln (größte latente Wartungskosten); unbeabsichtigte
  Netzwerkprimitiv im CLI verletzt Local-first (R5); ReDoS-/Perf-Regressionen außerhalb der
  Browser-Laufzeit.
- **Reviewer-Gate (G1):** `npm run test:rust` grün; CLI-Contract-Testsuite grün (Fixtures für
  Code-PII); Privacy-Guard für CLI nachweisbar (kein Netzwerk im Detektionspfad, Harness-Beleg);
  Semver-Vertrag dokumentiert; `npm run validate:ci` unverändert grün (kein Regress im Extension-Build).

#### S0.3 Code-PII-Korpus und Baseline — 2 PW, parallel zu S0.2

- **Ziel:** Synthetischer Korpus für PII in Code/Dateien (kein echtes PII); messbare
  FP/FN-Baseline als Verhandlungsgrundlage mit Design-Partnern.
- **Schritte:** Korpus-Gattungen (Test-Fixtures, SQL-Dumps, CSVs, Notebooks, Log-Zeilen);
  Metrik-Definition; Baseline-Report; Aufnahme in die Test-Abdeckung.
- **Herausforderungen:** FP-Flut bei Base64/Hashes/UUIDs; branchenspezifische Formate
  (SEPA, Krankendaten-ID) erfordern Company Rules statt Kern-Recognizer.
- **Gefahren:** Optimierung auf den Korpus statt auf Partner-Realdaten (Overfitting);
  unrealistische Erwartungshaltung ausLabor-Zahlen in Marketing geleakt (Claim 11/16).
- **Reviewer-Gate (G2):** Baseline-Zahlen schriftlich (FP/FN je Gattung), mit dem Hinweis
  „Laborkorpus, keine Feldgarantie" für Marketing gekoppelt (R3).

### 3.2 Stream A — MCP-Server

#### A1 stdio-Server MVP — 2–3 PW (nach G1)

- **Ziel:** Lokaler stdio-MCP-Server mit drei Tools: `scan_text`/`scan_files`, `redact`,
  `policy_check`; Outputs ausschließlich Metadaten (Typ, Span, Count — nie Originalwerte).
- **Schritte:** Offizielle MCP-SDK (TypeScript oder Rust — zum Zeitpunkt prüfen); Tool-Schemas;
  Contract-Tests mit MCP-Inspector; Verhaltens-Klebe-Texte (CLAUDE.md/AGENTS.md-Snippets) für
  Agenten, damit Tools überhaupt gerufen werden; Latenz-Budget-Messung je Tool.
- **Herausforderungen:** **Privacy-Paradox im Output-Design** — jedes Ergebnisfeld, das Inhalte
  echoet, transportiert PII in den Transkript- und damit in den nächsten Model-Call; Token-Budget
  knapper Tool-Antworten; Prompt-Injection über gescannte Inhalte in Ergebnisfeldern.
- **Gefahren:** **Advisory-only-Shipping:** Wer das MVP als „Schutz" verkauft, erzeugt einen
  Vertrauensbruch, sobald ein Agent das Tool ignoriert; Latenz → stille Deaktivierung durch
  Devs; Vault-Custody in Multi-User- und CI-Kontexten ist ungelöst (Schlüssel niemals auf
  CI-Runner ausliegen lassen — in A1 bewusst nicht lösen, dokumentieren).
- **Reviewer-Gate (GA1):** Contract-Tests grün; beweisbarer Test, dass kein Original-PII-Wert in
  irgendeinem Tool-Output landet; Latenzmesswerte dokumentiert; „Assistenz, kein Gate"-Satz in
  der Kanal-Doku verankert.

#### A2 Deterministische Gates — 3–4 PW

- **Ziel:** Hooks und CI, die den Guardrail unabhängig vom Modell-Willen durchsetzen:
  Claude-Code-Hooks (`PreToolUse`, `Stop`, `PreCompact`), Codex-Sandbox-Interplay, Pre-Commit,
  CI-Action (GitHub/GitLab).
- **Schritte:** Hook-Implementierung gegen die `pgscan`-CLI; Cross-Platform-Pfad-Handling;
  dokumentierte Fail-open/Fail-closed-Entscheidung je Hook; E2E-Tests je Plattform.
- **Herausforderungen:** **Fail-Entscheidung:** Crash des Guardrail-Binaries — blockiert der
  Agent dann (fail-closed, Produktivität stirbt) oder läuft frei (fail-open, Schutz ist
  Fassade)? Muss pro Hook entschieden und dokumentiert werden; Hook-Latenz-Budget; Sandbox
  könnte den Spawn des Guardrail-Prozesses selbst verhindern.
- **Gefahren:** Plattform-API-Churn (Hook-Protokolle ändern sich); Devs entfernen Hooks still;
  **Ironie-Risiko:** die Sandbox, die den Agent schützen soll, blockiert den Guardrail.
- **Reviewer-Gate (GA2):** E2E je Plattform: High-Severity-PII wird geblockt, Bypass dokumentiert;
  Fail-Verhalten je Hook schriftlich; `PreToolUse`-Latenz unter Budget. **Erst ab hier darf
  „Blockt in konfigurierten Gates" kommuniziert werden (Claim 3 mit Scope).**

#### A3 Enterprise — 4–6 PW, nur bei Konversion aus A2

- **Ziel:** Optionaler Remote-MCP (Streamable HTTP, OAuth 2.1), EU-Hosting mit AVV;
  Policy-Distribution über bestehende signierte Bundles ([signed-policy](../security/signed-policy.md));
  SIEM-Export über das bestehende Schema ([audit-log](../security/audit-log.md)).
- **Herausforderungen:** Remote-Betrieb widerspricht der Local-first-Marke — nur als bewusste,
  dokumentierte Enterprise-Ausnahme; AVV-Prozesslaufzeit; OAuth-Flows in Agenten-Clients sind
  unreif.
- **Gefahren:** **Markendilution** („verschickt doch Daten"); Zertifizierungsdruck der Käufer
  → Claim-Disziplin (R3) wird kritisch; Betriebslast (Hosting, Updates) ohne entsprechende Preise.
- **Reviewer-Gate (GA3):** AVV-Entwurf vorliegen; Deployment-Story dokumentiert („lokal ist
  Default, Remote ist opt-in"); Pen-Test-Auftrag erteilt; Preis für Remote-Betrieb gesetzt.

#### A4 Distribution — 1 PW

- **Schritte:** Registry-Listings (inkl. Junie-Registry-Assistent — JetBrains-Kanalsynergie),
  One-Line-Install-Doku je Client, Versioning-/Deprecation-Policy.
- **Gefahren:** Registry-Policies ändern sich; tote Snippets brechen den Erstkontakt.
- **Reviewer-Gate (GA4):** One-Line-Install in sauberer VM je Client nachgewiesen (Befehl, Exit-Status).

### 3.3 Stream B — VS-Code-Plugin

#### B1 Extension-MVP — 4–6 PW (nach G1)

- **Ziel:** On-open/on-save-Incremental-Scan (debounced, gitignore-aware, Size-Caps), Problems-
  und Decorations-Anzeige, Quick-Fix „Ersetze mit Platzhalter/Synthese" (CodeActions),
  `Scan workspace`-Kommando; Policy über signierte Bundles; lokales Metadata-Audit.
- **Schritte:** Entscheidungs-ADR: WASM im Extension Host vs. gebündelte CLI (Empfehlung: CLI
  aus S0.2 wiederverwenden — eine Engine, ein Signaturweg); Severity-Gating gegen
  FP-Ermüdung; Hintergrund-Scans ohne UI-Blocking.
- **Herausforderungen:** NER im Node-WASM ist CPU-only (die Extension-Empfehlung „WebGPU"
  gilt nicht) → Latenz-Management über On-Demand-NER; große Repos (Watcher, Debounce); Memory-
  Budget; Marketplace-Review-Delays.
- **Gefahren:** **Scope-Creep Richtung SAST** („finden wir doch auch Secrets/Bugs") — nicht
  machen, das ist Semgrep/GitGuardland; FP-Ermüdung führt zur stillen Deinstallation und
  töten die Dev-Persona; Performance-Skandal in Riesen-Repos zerstört die Erst-Demo.
- **Reviewer-Gate (GB1):** Perf-Budget eingehalten (on-save inkrementell < 150 ms ohne NER,
  NER on-demand); FP-Rate auf S0.3-Korpus unter dokumentierter Schwelle; Quick-Fix ersetzt
  deterministisch (Test-Beleg); Audit bleibt metadata-only.

#### B2 Gates — 3 PW

- **Ziel:** Pre-Commit-Integration und CI als nicht vertrauensabhängige Gates.
- **Schritte:** Hook-Installer (Integration in etablierte Hook-Manager wie lefthook/husky statt
  Fremd-`.git/hooks` — Team-Consent, kein Still-Install); GitHub-Action und GitLab-CI-Template,
  fail-on-severity analog Enforcement-Modes; **Verifikationsschritt:** Prüfen, ob
  `DocumentPasteEditProvider` blocken kann oder nur Edits vorschlägt — Ergebnis entscheiden,
  ob „Blockt Paste in Editor" jemals behauptet werden darf.
- **Herausforderungen:** Terminal-Commits umgehen lokale Hooks — nur CI ist nicht umgehbar;
  Fork-Divergenz bei Fork-Nutzern; CI-Minuten-Kosten bei Riesen-Repos (inkrementell scannen).
- **Gefahren:** **False Sense of Security** ohne CI-Erzwingung; `--no-verify`-Kultur in Teams;
  ungetesteter Paste-Provider-Claim → Haftung (R3).
- **Reviewer-Gate (GB2):** E2E: High-Severity-PII blockt in IDE-gate und in CI; Bypass-Pfade
  dokumentiert (R6); Paste-Provider-Fähigkeit schriftlich geklärt und Claim-Matrix aktualisiert.

#### B3 Enterprise — 3–4 PW, nur bei Konversion aus B2

- **Ziel:** Managed-Settings-Rollout, `.vsix`-Deployment per Skript/Intune, Open-VSX-Publishing
  inkl. Kompatibilitätstests Cursor/Windsurf/VSCodium, Fleet-Status (redacted, Muster aus
  [fleet-inventory](../security/operations.md)), SIEM-Anbindung.
- **Herausforderungen:** Managed Settings sind schwächer als Chrome Managed Storage (kein
  gleichwertiges 3rd-party-Policy-Äquivalent); Forks behandeln Settings/Policy unterschiedlich;
  kein natives privates Gallery-Deployment.
- **Gefahren:** **Fenster schließt sich:** Microsoft liefert natives Sensitive-Data-Masking
  (Issue [#304930](https://github.com/microsoft/vscode/issues/304930) beobachten) → B3 nur
  starten, wenn Konversion vorliegt; Support-Last durch Fork-Nutzer ohne Enterprise-Deal.
- **Reviewer-Gate (GB3):** MDM-Rollout in einer Design-Partner-Org demonstriert; Fork-Matrix
  getestet; Fleet-Status ohne PII (Privacy-Guard aktiv, R5).

### 3.4 Stream C — JetBrains

#### C0 Machbarkeits-Spike — 2 PW, bewertet (nur bei Partner-Nachfrage)

- **Ziel:** Go/No-Go-ADR für das JetBrains-Plugin.
- **Schritte:** IntelliJ-Platform-Spike (Kotlin): Bundle der `pgscan`-CLI je OS, Aufruf via
  Process, `CheckinHandler`-Prototyp (Commit-Block in-IDE), Marketplace-Anforderungen klären,
  macOS-Notarisierung des CLI-Binaries klären (Gatekeeper!), Multi-IDE-Auswahl (IDEA zuerst).
- **Herausforderungen:** JVM-Build-Matrix; Plugin-Größenlimits vs. NER-Modell (ggf. on-demand —
  kollidiert mit Local-first, also: Bundle mit Size-Budget statt Download); Notarisierung
  verlängert jeden Release.
- **Gefahren:** Spike wird heimlich zum Produkt (Sunk-Cost-Falle); unterschätzte
  Multi-IDE-Varianz (Android Studio, PyCharm, Rider …).
- **Reviewer-Gate (GC0):** ADR mit explicititer Go-Empfehlung NUR bei ≥ 2 schriftlichen
  Java-lastigen Design-Partner-Commits. **Ohne Go: Stream endet hier.**

#### C1 Plugin-MVP — 5–7 PW

- **Ziel:** Inspections/Intention-Actions für Redaktion, Project-Scan im Hintergrund (EDT
  niemals blockieren), Settings + signierte Policy-Datei.
- **Herausforderungen:** Background-Task-Disziplin (EDT-Free-Scans), Plugin-Kompatibilität
  über IDE-Versionen, Ressourcenkonflikte mit Indizierung.
- **Gefahren:** JetBrains-AI-Roadmap-Absorption; Support-Last ohne Enterprise-Deal;
  Performance-Tadel in der JetBrains-Community ist laut und dauerhaft.
- **Reviewer-Gate (GC1):** Ein IDE-Produkt (IDEA) stabil; Hintergrund-Scan-Perf-Budget
  eingehalten; Redaktion via Intention deterministisch (Test-Beleg).

#### C2 Commit-Gate — 2–3 PW

- **Ziel:** `CheckinHandler` blockt High-Severity-PII deterministisch in-IDE; CI-Action identisch
  zu B2; Terminal-Bypass dokumentiert.
- **Gefahren:** False Sense of Security (nur in-IDE blockt, Terminal weiter offen);
  CheckinHandler-Verhalten über IDE-Versionen driftet.
- **Reviewer-Gate (GC2):** E2E-Commit-Block-Test inkl. Bypass-Doku; Coverage-Matrix aktualisiert.

#### C3 Marketplace & Enterprise — 3 PW

- **Ziel:** Marketplace-Approval, signierte Updates + Notarisierung, ggf. Cross-Listing des
  MCP-Servers in der Junie-Registry (Synergie mit A4).
- **Gefahren:** Approval-Delays; Update-Kanal-Pflege;.kill-Kriterium prüfen (3.5).
- **Reviewer-Gate (GC3):** Marketplace-live; Update-Roundtrip (signiert) einmal nachgewiesen.

### 3.5 Kill-Kriterien (datiert, Reviewer-verwaltet)

| Stream | Startbedingung | Kill-Kriterium | Prüfung |
|---|---|---|---|
| A (MCP) | G0 entscheidet A zuerst | Kein zahlender Pilot nach GA2 innerhalb von 8 Wochen → kein A3/A4-Ausbau | nach GA2 + 8 Wo |
| B (VS Code) | G0 entscheidet B zuerst | Kein zahlender Pilot nach GB2, oder Microsoft liefert natives Sensitive-Data-Masking (#304930) → kein B3 | nach GB2 + 8 Wo |
| C (JetBrains) | GC0-Go (nur bei ≥ 2 Java-Partner-Commits) | Keine Konversion nach GC2 → Stream einstellen, MCP-Listing (A4) als JetBrains-Abdeckung stehen lassen | nach GC2 + 8 Wo |
| Global | — | G0 scheitert (keine 2 Partner) → gesamte Initiative stoppen, Evaluation revisiten | Ende S0.1 |

---

## Anhang A — Kanal-Coverage-Matrix

Legende: ✔ deterministisch · ⚠️ assistiv (nutzt der Akteur, greift es nicht) · ✖ nicht abgedeckt

| Leak-Pfad | Browser-Ext. (heute) | MCP-Server (A) | MCP + Hooks (A2) | VS-Code (B) | JetBrains (C) | CI (alle) |
|---|---|---|---|---|---|---|
| Paste in Web-Chat (ChatGPT/Claude/Gemini) | ✔ (paste only) | ✖ | ✖ | ✖ | ✖ | ✖ |
| Typing in Web-Chat | ⚠️ (nur mit aktivierter Typing-Review, Standard aus; ADR 0020) | ✖ | ✖ | ✖ | ✖ | ✖ |
| Text-/Tabellen-Drag&Drop in Web-Chat | ✔ (`handleDrop`, `text/plain` + `text/html`-Tabellen) | ✖ | ✖ | ✖ | ✖ | ✖ |
| Datei-/Bild-Drop in Web-Chat | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ |
| CLI-Agent-Prompt & Tool-Call (Claude Code, Codex, Junie-CLI) | ✖ | ⚠️ (Agent muss Tool rufen) | ✔ | ✖ | ✖ | ⚠️ (nur Commits) |
| IDE-Agent-Kontext (Copilot, Cursor, AI Assistant lesen Dateien) | ✖ | ⚠️ | ⚠️ | ⚠️ (Scan warnt, kein Gating — Korrektur #312890 siehe Teil 1, Abschnitt 1.4) | ⚠️ (dito) | ✖ |
| Workspace-Datei at rest (Fixtures, Logs, CSVs, Notebooks) | ✖ | ⚠️ | ⚠️ | ✔ (Scan + typisierte Redaktion) | ✔ | ✔ (Diff-Scan) |
| Commit / PR | ✖ | ✖ | ⚠️ (Pre-Commit, `--no-verify` möglich) | ⚠️ (Pre-Commit + CI) | ✔ in-IDE (`CheckinHandler`, Terminal offen) | ✔ (einziges nicht umgehbares Gate) |
| Direkter Model-API-Call ohne Agent | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ (DLP-Territorium, deklariert out of scope) |

Pflege: Diese Matrix ist Bestandteil der Reviewer-Regel R6; sie wird mit jedem Gate (GA2, GB2,
GC2) aktualisiert und ist Grundlage des Marketing-Claims 12 und der CISO-Kommunikation (2.4).

## Anhang B — Offene Fragen und Verifikations-To-Dos

| # | Thema | Zuständig | Fällig |
|---|---|---|---|
| 1 | DPO-/Legal-Sign-off für Vault & Privacy-Docs (und später neue Kanäle) — bereits als offen getrackt (#23, DPO-Paket) | DPO/Legal | vor A3/GB3 |
| 2 | `DocumentPasteEditProvider`: blockend oder nur vorschlagend? | Stream B | vor GB2 |
| 3 | Codex-Sandbox × Hook-Prozess-Spawn: erlaubt die Sandbox den Guardrail-Prozess? | Stream A | vor GA2 |
| 4 | JetBrains: existiert ein policierter Settings-Weg für Plugins (Registry/config) für Enterprise? | Stream C | in GC0 |
| 5 | GitGuardian-Parität im Detail (Endpoint-Protection-Coverage) für Sales-Battlecards | Product | vor Marktkommunikation |
| 6 | Naming/Markenschutz für neue Artefakte (`pgscan`, Kanalnamen) | Product/Legal | vor GA4/GB-Publishing |
| 7 | Remote-MCP: AVV-Entwurf und EU-Hosting-Wahl | Legal/Ops | vor A3-Gate |

## Anhang C — Quellen (Stand 2026-12, vor Verwendung erneut prüfen)

- GitGuardian: [VS-Code-Extension](https://docs.gitguardian.com/ggshield-docs/integrations/ide-integrations/vscode) · [AI Hooks](https://docs.gitguardian.com/endpoint-protection/ai-hooks) · [Core Concepts](https://docs.gitguardian.com/endpoint-protection/core-concepts)
- VS Code: [Issue 304930 — Sensitive Data Masking](https://github.com/microsoft/vscode/issues/304930) · Korrektur 2026-12-10: Die früher zitierte [Issue 312890](https://github.com/microsoft/vscode/issues/312890) ist ein anderes, geschlossenes Issue (Read-only-Dateien) und wurde fälschlich als Beleg herangezogen; die Paste-API ist `DocumentPasteEditProvider` (stabil seit 1.97, ersetzt eingefügten Inhalt, kein Deny-Pfad) · [Copilot Security Docs](https://github.com/microsoft/vscode-docs/blob/main/docs/agents/run/security.md)
- JetBrains: [AI Assistant MCP](https://www.jetbrains.com/help/ai-assistant/mcp.html) · [Junie MCP-Config](https://junie.jetbrains.com/docs/junie-cli-mcp-configuration.html) · [Agentic Debugging](https://www.jetbrains.com/help/idea/agentic-debugging.html) · [AI Assistant Übersicht](https://www.jetbrains.com/help/idea/ai-assistant-in-jetbrains-ides.html)
- Markt: [Pillar Security — Tool-Vergleich 2026](https://www.pillar.security/blog/best-ai-coding-agent-security-tools-for-the-enterprise-2026) · [Nightfall — Agent-Sicherheit](https://www.nightfall.ai/blog/securing-ai-agents-enterprise)
- OSS-Referenzen: [tabulus (PII-redaktierender Postgres-MCP)](https://github.com/WalkingMountain/tabulus) · [agent-guardrail-mcp](https://github.com/ss-2303/agent-guardrail-mcp)
