<!-- doc-face: internal -->
# MCP-Server für Privacy Guardrail Enterprise — Konzept-Report

| Field | Value |
|---|---|
| Status | Entwurf **v2** — überarbeitet: Positionierung als Risiko-Reduktion + Nachweisbarkeit (statt „Zaun"), MCP-Marketing-Claim-Matrix, optimierter Build, Schritt-für-Schritt-Bauanleitung; nicht für externe Verteilung freigegeben |
| Datum | 2026-12-10 |
| Auftrag | Konzept-Report zu (1) Aufwand, (2) Vorteilen je Kundengruppe, (3) Funktionalitäten; v2-Überarbeitung gemäß Besprechung: Vergleichsmaßstab „Status quo ohne Controls", Art.-32-Framing, optimierte Bauanleitung |
| Bezug | [mcp-server-vs-plugin-evaluierung.md](mcp-server-vs-plugin-evaluierung.md) (2026-12-07) · [master-weiterentwicklungsplan.md](../management/master-weiterentwicklungsplan.md) §8 (S9) · [executive-summary-weiterentwicklung-cto.md](../management/executive-summary-weiterentwicklung-cto.md) · [executive-summary-weiterentwicklung-ceo.md](../management/executive-summary-weiterentwicklung-ceo.md) · [claim-matrix](../status/claim-matrix.md) |
| Vertraulichkeit | Enthält Wettbewerbs- und Schwächenanalyse. Marktfakten Stand 2026-12; vor externer Verwendung erneut prüfen. |

> Es gilt die Claim-Disziplin der [Claim-Matrix](../status/claim-matrix.md): keine Aussage ohne
> Eintrag/Evidenz. Erlaubte Verben: erkennt · unterstützt · ersetzt · redigiert · blockt (nur mit
> Gate-Scope) · reduziert Risiko · dokumentiert. Zertifikats- und Vollständigkeitsphrasen entfallen.

---

## 1. Kernurteil

1. **Kanal ja, Produkt nein — präzisiert:** Der MCP-Server ist das Policy-Gehirn und die
   Adoption-Schicht; deterministische Gates (A2) sind die Nachweis-Schicht. Verkaufseinheit ist
   **A1 + A2 als Paket**: A1 macht die Hilfe nutzbar, A2 macht sie belegbar.
2. **Vergleichsmaßstab ist der heutige Zustand**, in dem Agenten ohne jedes Control laufen.
   „Nicht umgehbar" war nie das Ziel; Ziel ist messbare Reduktion der PII-Exposition in
   definierten Flüssen plus dokumentierte Reste (§2). So lässt sich das Produkt verkaufen, ohne
   Konformität zu beanspruchen — es entspricht der eigenen Claim-Disziplin (Claim 12 der
   Kanal-Evaluierung).
3. **Marginal-spezifischer Aufwand ist überschaubar** (10–14 PW für A1–A4); die größeren Posten
   sind das geteilte Phase-0-Fundament, das als Portfolio-Investment auch VS-Code-, JetBrains-
   und Gateway-Kanal bedient (CTO W1: „EINE Engine bedient Extension, MCP-Server, IDE-Plugins,
   AI-Gateway").
4. **Differenzierung gegen OSS-Commodity und GitGuardian** bleibt das Vierer-Merkmal:
   (a) local-first ohne Telemetrie, (b) inhaltsbewusste PII-Erkennung statt nur Secrets und
   statt pfad-basierter Ignore-Listen, (c) typisierte Redaktion/Synthese mit Cross-Channel-Vault
   (gleiche Platzhalter im Chat und im Repo/CLI), (d) EU/DACH-Begleitung (DPIA-Entwurf,
   DPO-Paket, offene Bypass-Dokumentation) statt Konformitätsversprechen.

Positionierung im Portfolio: einer von vier neuen Kanälen unter Ein-Stream-Regel, G0-Pilot-Gate
und 8-Wochen-Kill-Kriterien — kein Parallelbau.

---

## 2. Positionierung: Risiko-Reduktion und Nachweisbarkeit statt „Zaun"

### 2.1 Rechtsrahmen (keine Rechtsberatung)

DSGVO Art. 32 ist ein **Angemessenheits- und Nachweisregime**, kein Garantieregime: Maßnahmen
müssen dem Risiko angemessen und dem „Stand der Technik" entsprechend sein — gemessen am
heutigen Zustand, in dem Agenten bereits ohne Controls laufen. Jede Schicht, die die
Exposition messbar senkt UND Nachweis-Artefakte erzeugt (Audit, Exit-Status, Bypass-Doku),
verbessert die Art.-32-Position des Betreibers. Verantwortung bleibt beim Betreiber; das Tool
liefert die Belege, kein Zertifikat (Claim-Matrix: „Compliance certification" MISSING — so bleibt es).

### 2.2 Schichtenmodell mit dokumentierten Resten

| Schicht | Träger | Leistet | Dokumentiertes Restrisiko |
|---|---|---|---|
| Klebe-Texte (.md, A1) | Modell entscheidet zu kooperieren | die Masse der normalen Fälle, niedrige Reibung | Ignorieren, Context Rot, Prompt-Injection |
| Hooks (A2) | Client-Runtime — Code-Pfad **ohne Modellbeteiligung** | deckt Modellversagen ab; High-Severity blockt | Hook-Matcher-Lücken; Dev als lokaler Admin |
| CI (A2) | Versionsystem, außerhalb der Maschine | was lokal durchrutscht, wird am Repo-Eintritt deterministisch gefunden | nur nie committete Inhalte |
| Gateway (konditional, Strang G) | Infrastruktur-Ebene | API-/Agenten-Traffic | eigener Strang, separat bewertet |

Jede Schicht senkt die Eintrittswahrscheinlichkeit; keine behauptet Vollständigkeit. Die
Konsequenz für die Kommunikation:„.md = Einladung, Hooks = Zaun, CI = einziges lokal nicht
umgehbares Gate" — als Zuspitzung erlaubt, als Pauschal-„Schutz" verboten.

### 2.3 Prompt-Injection und warum das Konzept daran nicht zerbricht

Prompt-Injection ist ein Angriff auf die **Modellebene**; die Kontrollpunkte dieses Stacks
liegen bewusst außerhalb des Modells. Ein `PreToolUse`-Hook wird von der Client-Runtime
ausgeführt, bevor der Tool-Call passiert — ihn kann kein Inhalt „überreden", weil kein Modell
an der Entscheidung beteiligt ist. Was Injection im Rückweg treffen könnte (gescannte Inhalte
in Tool-Ergebnissen) ist durch das metadata-only-Design abgeschnitten: Rückgabe nur
Typ/Span/Count, nichts Injizierbares (GA1-Kernbeweis). Das FP/FN-Risiko der Detection bleibt
(„Laborkorpus, keine Feldgarantie") — ein Kalibrierungsproblem, kein Bypass-Problem.

### 2.4 Verkaufslogik

- **Adoption-Pull (A1):** weniger Handarbeit für die Dev — Redaktion per Tool-Call statt
  manuell; local-first; ein Server für Claude Code, Codex, Cursor, Junie.
- **Nachweis-Push (A2):** für CISO/DPO deterministische Gates mit Exit-Status, metadata-only
  Audit, öffentliche Bypass-Matrix — die Belege, die man in DSFA und SOC-Review legen kann.
- **Haupt-Verkaufsclaim** wird M4 (§3): „Reduziert das Risiko von PII-Lecks in definierten
  Flüssen — Coverage- und Bypass-Dokumentation inklusive" statt jedes „Schutz"-Etiketts.

---

## 3. Marketing-Claim-Matrix (MCP-Produkt, überarbeitet)

Legende: ✅ Belegbar (mit angegebener Einschränkung) · ⚠️ Nur mit Scope · ❌ Nicht behaupten.
Regel R3: kein Claim ohne Claim-Matrix-Eintrag + Evidenz; `check-docs`-Guard auf die
MCP-Doku ausweiten, bevor extern kommuniziert wird.

| # | Claim (kritische Prüfung) | Status | Basis / Evidenz | Kommunikation |
|---|---|---|---|---|
| M1 | „Erkennt personenbezogene Daten lokal, bevor der Agent sie sendet." | ⚠️ | A1: nur wenn der Agent das Tool ruft (Klebe-Texte erhöhen Befolgensquote, garantieren sie nicht); A2: deterministisch in konfigurierten Hooks | Kanalweise formulieren: „erkennt und unterstützt beim Entfernen" (A1); Gate-Aussagen erst ab GA2 |
| M2 | „Alle Daten bleiben auf dem Gerät." | ✅/⚠️ | A1/A2-Local: metadata-only; `check-privacy-boundary`-Guard muss VOR dem Claim auf das neue Paket erweitert sein (R5); A3 Remote = opt-in, EU-Hosting, AVV | „Standardmäßig verlässt nichts Ihr Gerät"; Remote als benannte Enterprise-Ausnahme mit AVV |
| M3 | „Blockiert das Versenden/Committen von PII." | ⚠️ | Erst ab GA2 (Hooks/CI); Umgehungen dokumentiert (Terminal, `--no-verify`, lokaler Admin) | „in konfigurierten Gates", Bypass-Matrix verlinken; nie „verhindert Leaks" |
| M4 | „Reduziert das Risiko von PII-Lecks in definierten Flüssen." | ✅ | Schichtenmodell §2.2; Vergleichsmaßstab = Status quo ohne Controls; Zahlen erst aus Pilot (S0.3-Baseline + Audit/SIEM) | **Haupt-Claim.** „definierte Flows" immer nennen; keine Prozent- oder Vollständigkeits-Anmutung |
| M5 | „Messbar besser als der heutige Zustand ohne Controls." | ⚠️ | Argumentativ zulässig (Art.-32-Angemessenheit); Quantifizierung erst nach Pilot-Daten; Laborkennzahlen sind keine Feldgarantie (Claims 11/16 der Kanal-Evaluierung) | „besser dokumentiert und nachweisbar"; keine Laborkennzahlen als Feldgarantie |
| M6 | „Unterstützt die Art.-32-/DSFA-Nachweisführung." | ✅ (Artefakte) | metadata-only Audit (Hash-Chain, HMAC-Checkpoint), Hook-Exit-Status, öffentliche Bypass-Matrix, [DPIA-Entwurf](../security/dpia-draft.md), [DPO-Paket](../security/dpo-review-package.md) | „liefert Nachweis-Artefakte; Verantwortung bleibt beim Betreiber" — nie „konform" |
| M7 | „Ein Server für alle gängigen CLI-Agenten." | ⚠️ | Native MCP-Clients: Claude Code, Codex, Cursor, Junie (Belege Stand 2026-12 in der Kanal-Evaluierung, Anhang C); je Client per One-Line-Install nachweisen (GA4) | Client-Liste mit Nachweisstand führen; nicht pauschal „alle" |
| M8 | „Schützt vor Prompt-Injection." | ❌ | Kein Injection-Produkt (Claim 15 der Kanal-Evaluierung); Kontrollpunkte liegen außerhalb des Modells — das ist Härtung, kein Injection-Schutz | Nur auf Nachfrage: „Hooks/CI sind modellunabhängig; Tool-Outputs metadata-only" |
| — | Verbote (unverändert): konform · zertifiziert · garantiert · non-bypassable · 100 % · sicher (absolut) · enterprise-grade · unveränderlich · „einziger am Markt" | ❌ | `check-docs`-Guard; historische Removals der Claim-Matrix gelten weiter | — |

Ableitung für Website/Sales: Kernsatz = M4 + M6 („reduziert Risiko in definierten Flüssen und
liefert die Nachweis-Artefakte dafür"); M1–M3 nur kanalweise mit Scope; M8 nur reaktiv.

---

## 4. Funktionalitäten

### 4.1 Tool-Katalog (Stufe A1 — stdio, lokal)

| Tool | Eingabe | Ausgabe | Vertrag |
|---|---|---|---|
| `scan_text` | Text | Findings: Typ, Span, Count | ausschließlich Metadaten; nie Originalwerte (GA1-Test belegt das) |
| `scan_files` | Datei-/Ordnerpfade | Findings je Datei (metadata-only) | Size-/Zeit-Budget, Partial-Scan-Flag bei Überschreitung |
| `redact` | Text + übernommene Findings | Text mit typisierten Platzhaltern (`[PERSON_1]`) oder Synthese | vault-konsistent — identische Platzhalter wie in der Browser-Extension (Cross-Channel-Restore) |
| `policy_check` | Text/Findings | Policy-Entscheidung inkl. Severity | Enforcement-Modes (assistive/warn/block) greifen deterministisch erst über die A2-Gates |

Dazu: Klebe-Texte für die Agenten-Konfiguration (CLAUDE.md/AGENTS.md-Snippets), Latenz-Budget
je Tool dokumentiert, „Assistenz, kein Gate"-Satz verankert in der Kanal-Doku.

### 4.2 Deterministische Gates (Stufe A2 — Rampe nach Deckungs-Rendite)

Priorität nach erreichbarer Abdeckung: (1) Claude-Code `PreToolUse` → (2) GitHub-CI-Action →
(3) Pre-Commit → (4) `Stop`/`PreCompact`; Fail-open/fail-closed je Hook schriftlich.
CI bleibt das einzige Gate, das der lokale Akteur nicht umgehen kann (Terminal-Bypass lokal
weiter möglich, dokumentiert).

### 4.3 Enterprise und Distribution (Stufen A3/A4, konditional)

Remote-MCP (Streamable HTTP, OAuth 2.1, **opt-in**) mit EU-Hosting + AVV; Policy-Distribution
über bestehende signierte Bundles (Vier-Augen-Lifecycle); SIEM-Export über das bestehende
metadata-only-Schema; Pen-Test vor GA3. A4: Registry-Listings inkl. Junie-Registry (deckt
JetBrains-Agenten mit ab), One-Line-Install je Client, Versioning-/Deprecation-Policy.

### 4.4 Bewusste Nicht-Ziele

Kein Enforcement durch den Server selbst; kein Gating des IDE-Agenten-Kontexts (technisch
nicht abschottbar, [vscode#312890](https://github.com/microsoft/vscode/issues/312890)); kein
Netzwerk-DLP-Ersatz; kein Zertifikat. Vault-Custody in CI-/Multi-User-Kontexten in A1 bewusst
ungelöst (Schlüssel niemals auf CI-Runner) — dokumentierte Grenze.

### 4.5 Abdeckung je Leak-Pfad (Auszug aus der Coverage-Matrix)

| Leak-Pfad | MCP allein (A1) | MCP + Gates (A2) |
|---|---|---|
| CLI-Agent-Prompt & Tool-Call (Claude Code, Codex, Junie-CLI) | ⚠️ assistiv — Agent muss Tool rufen | ✔ deterministisch (Hooks/CI) |
| IDE-Agent-Kontext (Copilot, Cursor, AI Assistant) | ⚠️ | ⚠️ — Gating technisch unmöglich |
| Workspace-Dateien at rest (Fixtures, Logs, CSVs, Notebooks) | ⚠️ (`scan_files`) | ⚠️/✔ (CI-Diff-Scan) |
| Commit / PR | ✖ | ⚠️ Pre-Commit (lokal umgehbar) · ✔ CI |
| Paste in Web-Chat | ✖ — Aufgabe der bestehenden Extension | ✖ |

Pflege analog Reviewer-Regel R6: mit jedem Gate aktualisieren.

---

## 5. Aufwand — optimierter Build

### 5.1 Die fünf Optimierungen gegenüber dem Masterplan-Entwurf

- **O1 — A1 als Node-stdio-Server auf bestehendem Stack:** Der stdio-Server (TypeScript,
  offizielle MCP-SDK) wiederverwendet die existierende WASM-Detection und die TS-Rule-/Policy-
  Module direkt. Eine Rust-CLI wird für A1 nicht gebraucht (stdio-Server ist ein langlebiger
  Prozess; Startlatenz zahlt sich einmal pro Session). **Zeit bis zur ersten nutzbaren Version
    sinkt um ~2–3 Wochen.** Die Rust-CLI wird erst für A2 scharf gebraucht.
- **O2 — S0.2-Split:** S0.2a = Engine-Vertrag (JSON-IO-Schema, metadata-only-Vertrag,
  Engine-Grenze, Semver auf dem Schema) — Vorbedingung für A1, klein. S0.2b = `pgscan`-Rust-CLI
  (cdylib, Distributables, Signierung) — nur Vorbedingung für A2-Hooks (Hook-Latenz verlangt
  eine schnell startende Binary ohne Node-Runtime).
- **O3 — A2 als Rampe statt Big-Bang:** PreToolUse zuerst, dann CI, dann Pre-Commit, dann
  Stop/PreCompact; jede Stufe einzeln gatest (R2), jede mit E2E und Bypass-Doku.
- **O4 — Guards von Tag 1:** `check-privacy-boundary` und `check-docs` auf das neue Paket
  ausgeweitet, bevor irgendein Claim geführt wird (R5/R3); metadata-only-Output-Test ist der
  GA1-Kernbeweis.
- **O5 — Konversionsfenster mit lebender Messung:** Kill-/Go-Entscheidung nach GA2 + 8 Wochen
  auf Basis von Audit-/SIEM-Zahlen und Pilot-Feedback statt Bauchgefühl.

### 5.2 Stufen und Kumulation (±30 %, erfahrene Einzelperson)

| Stufe | Inhalt | Aufwand | Kumuliert | Gate |
|---|---|---|---|---|
| **Phase 0** | S0.1 Partner + Kanal-ADR (2–4 PW) ∥ S0.2a Engine-Vertrag (1–2 PW) ∥ S0.3 Code-PII-Korpus (2 PW, parallel) | **5–8 PW** | 5–8 PW | **G0: 2 schriftliche Pilot-Commits — ohne G0 kein Kanal-Code** |
| **A1 Advisory-MVP** (Node-stdio) | 3 Tools, Output-Härtung, Klebe-Texte, Latenz-Budgets | **2–3 PW** | 7–11 PW | GA1: Contract-Suite + „kein Originalwert in Output"-Test + Latenzprotokoll |
| **S0.2b `pgscan`-CLI** | Rust-CLI + Distributables + Signierung | **2–3 PW** | 9–14 PW | G1(voll): CLI-Contract-Tests identisch zum Node-Pfad |
| **A2 Gates-Rampe** | PreToolUse → GitHub-CI → Pre-Commit → Stop/PreCompact; je Hook Fail-Verhalten schriftlich | **3–4 PW** | **12–18 PW = Verkaufsmimum** | GA2: E2E je Plattform, Bypass dokumentiert, `PreToolUse`-Latenz unter Budget |
| **A3 Enterprise** (nur bei Konversion) | Remote-MCP OAuth 2.1, EU-Hosting + AVV, Bundle-Distribution, SIEM | **4–6 PW** | 16–24 PW | GA3: AVV-Entwurf, Deployment-Story, Pen-Test-Auftrag, Preis |
| **A4 Distribution** | Registry-Listings (inkl. Junie), One-Line-Install, Deprecation-Policy | **1 PW** | **17–25 PW** | GA4: One-Line-Install je Client in sauberer VM |

Gesamtgröße bleibt im ±30-%-Band des Masterplans (17–24 PW); der Gewinn ist **Kalenderzeit**:
erste nutzbare Version nach ~5 Wochen, Verkaufsmimum GA1→GA2 nach ~10 Wochen (Full-Fokus-
Annahme). Kein zahlender Pilot nach GA2 + 8 Wochen → kein A3/A4 (Kill-Regel).

### 5.3 Abweichung vom Masterplan (Vorschlag, kein Beschluss)

O1/O2 verschieben die Rust-CLI-Auslieferung aus Phase 0 in das A2-Fenster. Der Masterplan-Row
(S9) bleibt gültig, bis der Eigentümer zustimmt; Ein-Stream-Regel, G0, Kill-Kriterien und
Claim-Regeln bleiben unangetastet.

### 5.4 Laufende und versteckte Aufwände (nicht in den PW enthalten)

Hook-Plattform-Churn (Codex-Sandbox-Klärung vor GA2); FP-/FN-Kalibrierung für Code-Kontexte
(NER ist auf Chat-Text kalibriert; branchenspezifische Formate → Company Rules, Dauerlast);
Remote-Betriebslast (nur A3: Hosting, AVV, unreife OAuth-Flows); Dev-Erosion (stille
Hook-Entfernung, FP-Ermüdung); Registry-Policy-Änderungen; Vault-Custody CI/Multi-User (bewusst
ungelöst in A1); Baseline-Zahlen nur als „Laborkorpus, keine Feldgarantie" kommunizierbar.

---

## 6. Bauanleitung — Schritt für Schritt

Annahmen: 1 erfahrene:r Ingenieur:in Vollzeit (PW ≈ Woche); Partnerarbeit parallel; ±30 %.
Jeder Schritt endet mit Befehl + Exit-Status + Artefakt (R2). Neue Paket-/Test-Kommandos sind
zu schaffen; bestehende (`npm run validate:ci`, `npm run test:rust`, `npm run check:docs`)
bleiben Referenz-Regression (kein Regress im Extension-Build).

### Phase 0 — Fundament + G0 (W1–W3)

| # | Woche | Schritt | Liefergegenstand | Check |
|---|---|---|---|---|
| 0.1 | W1–W3 | Partner-Sprint: Shortlist aus DFKI-/Industrienetz, 3–5 strukturierte Interviews (Käufer UND Nutzer), Pilot-Verhandlung | 2 schriftliche Pilot-Commits (Ansprechpartner + Zeitbudget) | **G0**; Kanal-ADR mit Kill-Datum |
| 0.2 | W1–W2 ∥ | Engine-Vertrag S0.2a: JSON-IO-Schema (Eingabe Text/Pfad, Ausgabe metadata-only Findings), Engine-Grenze, Semver auf dem Schema | `schemas/engine.contract.md` + Contract-Testsuite | Contract-Suite grün; `npm run validate:ci` unverändert grün |
| 0.3 | W2–W3 ∥ | Code-PII-Korpus S0.3: Gattungen Fixtures/SQL/Logs/CSVs/Notebooks (synthetisch), Metrik-Definition, Baseline-Report | `benchmark/code-pii/` + Baseline-Report (FP/FN je Gattung) | Baseline committed; „Laborkorpus"-Hinweis für Marketing gekoppelt (R3) |

### Stufe A1 — Advisory-MVP als Node-stdio-Server (W3–W5, nach G0)

| # | Woche | Schritt | Liefergegenstand | Check |
|---|---|---|---|---|
| A1.1 | W3 | Paket-Gerüst `mcp-server/` (TypeScript, offizielle MCP-SDK, stdio-Transport); 3 Tools gegen den Engine-Vertrag | lauffähiger stdio-Server | Contract-Test mit MCP-Inspector (`npx @modelcontextprotocol/inspector`) grün |
| A1.2 | W4 | Output-Härtung: metadata-only-Filter als einzige Ausgabeschicht; Test, dass kein Originalwert in irgendeinem Response-Feld landet | Output-Härtungs-Test | GA1-Kernbeweis grün; `check-privacy-boundary` auf `mcp-server/` erweitert und grün |
| A1.3 | W4–W5 | Klebe-Texte je Client (CLAUDE.md/AGENTS.md-Snippets); p95-Latenzprotokoll je Tool (Pattern-only-Budget, NER on-demand); Doku mit „Assistenz, kein Gate"-Satz | Klebe-Text-Paket + Latenzprotokoll | **GA1** (Evidenzliste vollständig) → Pilot-Onboarding |

### Feld-Phase + S0.2b parallel (W5–W8)

| # | Woche | Schritt | Liefergegenstand | Check |
|---|---|---|---|---|
| F1 | W5–W8 | Pilot-Betrieb: 2 Teams, Mode assistive; lokales Audit (metadata-only) misst Nutzung und Findings; wöchentliches Feedback | Pilot-Dashboard-Zahlen (Audit-Aggregate) | wöchentliches Review-Protokoll |
| 0.4 | W5–W7 | `pgscan`-Rust-CLI S0.2b: cdylib + CLI-Wrapper, gleiche Contract-Tests wie Node-Pfad, Distributables macOS/Linux, Signierung analog [verifying-artifacts](../release/verifying-artifacts.md) | `pgscan`-Binaries + Signatur | `npm run test:rust` grün; CLI-Contract-Suite grün; Signierungs-Check grün |
| 0.5 | W6 ∥ | Klärungen vor GA2: Codex-Sandbox × Hook-Spawn (Spike mit Exit-Status dokumentiert); Naming/Markenschutz `pgscan` (Legal) | Spike-Protokoll + Naming-Ergebnis | beides schriftlich vor A2-Gate (Anhang B der Kanal-Evaluierung) |

### Stufe A2 — Gates-Rampe (W7–W10)

| # | Woche | Schritt | Liefergegenstand | Check |
|---|---|---|---|---|
| A2.1 | W7 | Claude-Code `PreToolUse`-Hook gegen `pgscan` (warn in W7–8, fail-closed für High-Severity ab GA2); Fail-Verhalten schriftlich | Hook + E2E-Skript | E2E: High-Severity blockt, Exit-Status 1 dokumentiert; Hook-Latenz unter Budget |
| A2.2 | W8 | GitHub-Action (Diff-Scan, fail-on-severity analog Enforcement-Modes) | Action + Test-Repo-Nachweis | Action-E2E grün (Befehl, Exit-Status) |
| A2.3 | W9 | Pre-Commit-Integration (lefthook/husky-Einbindung, Team-Consent, kein Still-Install); GitLab-Template; `--no-verify`-Bypass-Doku | Hook-Installer + Templates | E2E + Bypass-Matrix aktualisiert (R6) |
| A2.4 | W9–W10 | `Stop`/`PreCompact`-Hooks; Severity-Tuning aus Pilot-Daten (assistive→warn→block-Rampe); Coverage-Matrix-Update | Hooks + aktualisierte Matrizen | **GA2**: Evidenz je Plattform vollständig; ab hier Claim M3 freigegeben |

### Konversionsfenster (W11–W18) — Kill-Check mit lebender Messung

Messbasis: Audit-/SIEM-Aggregate, Pilot-Feedback, Severity-Tuning-Ergebnis. Konversion =
zahlender Pilot → A3/A4 starten (Enterprise-Deal verhandeln). Kein Konversion → Kanal endet
bewusst bei A2; `pgscan` und Contract-Tests bleiben als Factory-Fundament für andere Kanäle
bestehen (kein Sunk-Cost-Weiterschlachten).

### Stufe A3/A4 — Enterprise + Distribution (nach Konversion, W19+)

| # | Schritt | Liefergegenstand | Gate |
|---|---|---|---|
| A3.1 | Remote-MCP (Streamable HTTP, OAuth 2.1, opt-in), EU-Hosting-Auswahl | Deployment-Story „lokal ist Default, Remote ist opt-in" | GA3-Voraussetzung |
| A3.2 | AVV-Entwurf, Bundle-Distribution, SIEM-Anbindung, Pen-Test-Auftrag, Preis | AVV + Preis gesetzt | **GA3** |
| A4 | Registry-Listings (Claude/MCP-Registries, Junie-Registry-Assistent), One-Line-Install-Doku je Client, Versioning-/Deprecation-Policy | Listings + Doku | **GA4**: One-Line-Install je Client in sauberer VM nachgewiesen |

---

## 7. Kundengruppen und ihre Vorteile

### 7.1 Rollen im Kauf (ICP: EU-/DACH-regulierte Mittelständler und Konzerne mit laufendem AI-Coding-Rollout und zentralem Platform-Team)

| Kundengruppe | Rolle im Kauf | Konkreter Vorteil | Funktionspaket |
|---|---|---|---|
| Entwickler/-innen | Nutzer, Multiplikator | Redaktion per Tool-Call statt Handarbeit; local-first ohne Telemetrie; ein Server für Claude Code, Codex, Cursor, Junie | A1-Tools, Latenz-Budgets |
| Platform Engineering | Erstkontakt, technischer Käufer | Policy-as-Code über Kanäle: dieselben signierten Bundles, Enforcement-Modes, die eine `pgscan`-Engine für Chat UND CLI | `policy_check` + Bundle-Distribution (A3) |
| CISO / AppSec | Co-Signer | Deterministische Gates + dokumentierte Umgehungspfade statt „wir decken alles ab"; SIEM-Export metadata-only; Kill-Switch; Nachweis-Artefakte fürs SOC-Review | A2-Gates, Audit/SIEM, Claim-Matrix |
| Datenschutz (DPO) | Veto, Türöffner in DE/EU | Tool-Outputs ausschließlich Metadaten (GA1-belegt); DSFA-Unterstützung mit DPIA-Entwurf/DPO-Paket; Art.-32-Nachweisführung (M6); Remote nur opt-in mit AVV | A1-Output-Design, A3-AVV |
| Procurement | Abschluss | Open-Core: Apache-2.0-Kern, lizenzierte Enterprise-Module ([ADR 0009](../adr/0009-license-apache-2.md)); On-Prem/local-first; DFKI-Herkunft | Lizenz-/Build-Grenze |
| Entwicklungs-/Platform-Teams als neue Käuferklasse (CEO Z5) | neuer Umsatzkanal | Kanal verschiebt den Kauf vom Endgeräte-DLP-Budget zu Dev-/Platform-Budgets: Beratung/Integration statt Geräteverwaltung | Gesamtkanal A1+A2 |

### 7.2 Segmente im ICP

**Finanzen/Versicherungen:** branchenspezifische Formate (SEPA) über Company Rules; SIEM-
Anbindung ans eigene SOC. **Gesundheit:** inhaltsbewusste Erkennung von Krankendaten-IDs in
Fixtures/Logs statt gepflegter Ignore-Listen. **Öffentliche Hand/Behörden:** DPIA-/DPO-Artefakte
als Türöffner; Local-first-Default reduziert DSFA-Komplexität. **Legal-B2B:** typisierte
Platzhalter erhalten Analysierbarkeit und Wiederherstellbarkeit (Cross-Channel-Vault).

### 7.3 Ehrliche Nicht-Zielgruppen

JetBrains-only-Shops (teilabgedeckt über Junie-Registry-Listing A4); Solo-/OSS-Devs (OSS deckt
den Basisbedarf, z. B. [tabulus](https://github.com/WalkingMountain/tabulus)); Shops ohne
Privacy-Budget — per G0/Kill-Regel bewusst nicht bedient.

---

## 8. Risiken und Gegenmaßnahmen

| # | Risiko | Gegenmaßnahme (verankert) |
|---|---|---|
| 1 | Advisory-Gap: Agent ignoriert Tools; „Schutz"-Verkauf bricht Vertrauen | Haupt-Claim M4 statt „Schutz"; Verkaufsmimum A1+A2; „Assistenz, kein Gate" in der Doku (GA1) |
| 2 | Privacy-Paradox: Tool-Outputs landen im Agenten-Transkript | metadata-only-Output-Design; GA1-Kernbeweis „kein Originalwert in Output" |
| 3 | Plattform-Churn/Ironie: Hook-APIs ändern sich; Sandbox blockt Guardrail-Spawn | Codex-Sandbox-Klärung vor GA2 (Schritt 0.5); Fail-Verhalten je Hook schriftlich |
| 4 | Wettbewerb: GitGuardian AI Hooks blocken bereits agentenübergreifend; OSS-Commodity | Vierer-Merkmal statt Kategorie-Kampf; G0 vor Code; Zeitfenster ernst nehmen |
| 5 | Markendilution durch Remote-MCP („verschickt doch Daten") | Remote nur opt-in mit AVV; Deployment-Story GA3 |
| 6 | Dev-Erosion: FP-Flut → stille Deaktivierung; Hooks werden still entfernt | Severity-Tuning aus Pilot-Daten; assistive→warn→block-Rampe; Latenz-Budgets p95 |
| 7 | Opportunität: Ein-Stream-Regel — MCP verdrängt andere Stränge | Kill-Datum GA2 + 8 Wo; ohne Konversion bewusst stoppen; Fundament bleibt wiederverwendbar |

---

## 9. Empfehlung (kurz)

1. **Kein Kanal-Code vor G0** — zwei schriftliche Pilot-Commits; die Phase-0-Arbeit
   (Engine-Vertrag, Korpus) läuft parallel und ist in jedem Fall Portfolio-Ertrag.
2. **A1 + A2 als ein Produkt planen und verkaufen** (kumuliert 12–18 PW) — A1 ist die
   Adoption-Schicht, A2 die Nachweis-Schicht; erst ab GA2 ist Claim M3 freigegeben.
3. **Optimierungen O1–O5 übernehmen** (Vorschlag an den Eigentümer, §5.3): erste nutzbare
   Version ~W5, Verkaufsmimum ~W10 — bei unveränderter Gesamtgröße.
4. **Kern-Claim auf M4+M6 umstellen** (Risiko-Reduktion in definierten Flüssen + Nachweis-
   Artefakte); M1–M3 nur mit Scope; Verbote unverändert; `check-docs` vor externer
   Kommunikation auf die MCP-Doku ausweiten.
5. **Rechts-/Plattform-Klärungen vor die Gates legen:** Codex-Sandbox (vor GA2), AVV/EU-Hosting
   (vor A3), Naming `pgscan` (vor GA4), DPO/Legal #23 für alle Kanal-Claims, DPIA vor
   G1-Produktivsetzung.
6. **Kill-Disziplin ernst halten:** ohne zahlenden Pilot nach GA2 + 8 Wochen endet der Kanal
   bei A2 — das Fundament (Engine-Vertrag, `pgscan`, Korpus, Claim-Disziplin) bleibt Ertrag
   für alle anderen Kanäle.

---

## Anhang — Quellen und Verweisstände

- Konzept-Basis: [mcp-server-vs-plugin-evaluierung.md](mcp-server-vs-plugin-evaluierung.md)
  (Teil 1–3, Anhänge A–C) · Masterplan §8 S9 (2026-12-08) · CTO-Summary W1/F1–F5 ·
  CEO-Summary Z5.
- Marktfakten (Stand 2026-12, vor externer Verwendung erneut prüfen):
  [GitGuardian AI Hooks](https://docs.gitguardian.com/endpoint-protection/ai-hooks) ·
  [JetBrains AI-Assistant-MCP](https://www.jetbrains.com/help/ai-assistant/mcp.html) ·
  [Junie MCP-Config](https://junie.jetbrains.com/docs/junie-cli-mcp-configuration.html) ·
  [Pillar Security Vergleich 2026](https://www.pillar.security/blog/best-ai-coding-agent-security-tools-for-the-enterprise-2026) ·
  [tabulus](https://github.com/WalkingMountain/tabulus) ·
  [agent-guardrail-mcp](https://github.com/ss-2303/agent-guardrail-mcp).
- Interne Regelwerke: [claim-matrix](../status/claim-matrix.md) ·
  [company-rule-bundles](../security/company-rule-bundles.md) ·
  [signed-policy](../security/signed-policy.md) · [audit-log](../security/audit-log.md) ·
  [bypass-resistance](../security/bypass-resistance.md) ·
  [verifying-artifacts](../release/verifying-artifacts.md) ·
  [DPIA-Entwurf](../security/dpia-draft.md) · [DPO-Paket](../security/dpo-review-package.md).
