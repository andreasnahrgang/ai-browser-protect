<!-- doc-face: internal -->
<!-- Intern: Arbeitsplan zur Eigentümer-Freigabe. Keine Produktentscheidung, keine öffentliche Aussage. -->
# Umsetzungsplan Master-Weiterentwicklung — Privacy Guardrail Enterprise

| Feld | Wert |
|---|---|
| Stand | 2026-12-22 (Entwurf 1 zur Eigentümer-Freigabe) |
| Gegenstand | `docs/management/master-weiterentwicklungsplan.md` (Stand 2026-12-17/22, „Masterdokument Weiterentwicklung“) |
| Zweck | Wahrheitskorrektur des Masterdokuments, Zerlegung der Restarbeit in prüfbare Arbeitspakete, Vorlage der Eigentümer-Entscheidungen |
| Kalender | **Keine eigene Zeitachse.** Der Masterplan (W0–W5) bleibt die einzige Zeitachse (`docs/plan-register.md`: „genau eine Zeitachse"); dieser Plan ist Fach-Backlog mit Wellen-Zuordnung, ohne Kalender |
| Status | Entwurf — Freigabe durch Eigentümer erforderlich, bevor Arbeitspakete aus §7 gestartet werden |
| Nicht-Ziel | Keine Produktentscheidung (ADR 0013/0016/0019/0023/0024 bleiben unverändert wirksam), keine Neuaufnahme der Fach-Backlogs `docs/plans/privacy-guardrail-enterprise-plan.md` und `docs/plans/AI-Chat-DLP-Integrations-und-ISO-Zertifizierungsplan.md` als Ablaufplan, keine Änderung am Produktcode im Rahmen dieses Dokuments |
| Belegbasis | `docs/status/capability-matrix.md` (22 Claims, generiert, 0 drifted), `docs/status/truth-retro-ledger.md` (Truth-Pass Wave 0.1), `docs/status/plan-delivery-inventory.md`, `docs/status/plan-capacity-feeder.md`, `docs/status/plan-gate-witness-table.md`, `docs/status/plan-family-sheet.md`, `docs/adr/0012`, `0020`, `0021`, `0022`, `0023`, `0024` |

---

> **Nachtrag 2026-12-23 (Evidenz-Refresh vor Freigabe):** Distributions-Vollzug teilweise erfolgt — Commits aus W1/W1.5 sind gepusht (b2b/main = e51ef68, b2b/main..main = 0); CI-Abnahme 22.12.: alle 6 Ursachenklassen der Rot-Kette repariert, Work-Steps grün, Upload-Steps an Artefakt-Quota gescheitert (Neuberechnung 6-12 h; Rerun der Failed-Jobs 23.12. 11:12 UTC beauftragt); Browserpaket-Rauchtest durch grüne DAST-Jobs (e51ef68) belegt; Gateway-Nightly 23.12. am Step ‚Conformance against the frozen golden set' rot (Klassifikation offen, vgl. WP-18). Offen bleibt: Trust-Root-/CI-Secret-Eintrag (E-18-Rest, Owner).
> **Nachtrag 2026-12-25 — Gateway-Conformance-Diagnose (WP-18-Input):** 500-Repro auf sauberem 5cef274: `gateway-nightly.yml` baut vor `conformance:gateway` kein WASM (Step-Sequenz :60-72; `npm run build:wasm` fehlt), daher wirft `mcp-server/src/engine.ts:76` „WASM engine not found" und `/v1/analyze` mappt das auf 500 (`gateway-service/src/server.ts:552-561`; `scripts/gateway-conformance.mjs:55`). Mit `npm run build:wasm` davor: `npm run conformance:gateway` exit 0 („6 texts match the golden set"). Kein committed Code-Bug; Workflow-Dependency-Rest, Fix = Rust/wasm32 + wasm-bindgen-CLI + `npm run build:wasm` vor `build:gateway` (oder `PG_MCP_WASM_DIR`).
> **Nachtrag 2026-12-28 — Eigentümermandat / E-Sprint / Welle B+C:**
> Eigentümermandat 28.12.: Ausführung des kritischen Pfads aus der Principal-Review §2 angeordnet („setze als principal reviewer diese themen wie empfohlen um").
> Welle A: Eigentümer-Company-Pack-/Trust-Root-Arbeit delegiert committet als e66a1b2 (`feat/company-pack`; Tests 16 Suiten/95 + Bifrost-Plugin-Build/Vet/Test grün; Secrets-Sonde 0) = WP-15-Vollzug auf Gateway-Seite.
> §15: operative Freigabe für W1′-Ausführung erteilt per Eigentümermandat 28.12.; formale §15-Signatur bleibt nachholbar (offen geführt).
> E-Sprint-Stand: E-09 Richtung angenommen (Enterprise-Build off-store, Public-Build CWS); E-05 bestätigt (Typing-Rollout nach S2 1.5/1.6/1.9/1.10); E-14 bestätigt (ADR 0025 vor jedem KI-Blocker-Wiring);
> E-19 Richtung angenommen (Richtempfehlung MCP→npm, VS→Marketplace, CWS zuerst; Publisher-ID/Name/Preis/Support offen bis Account-Anlage; `update-channels.md:34,83` überarbeitungspflichtig sobald Kanal-Wahl vollzogen);
> E-18-Rest bleibt Eigentümer-Webaktion (Trust-Root-CI-Secret, Store-Capture).
> Welle B+C: diese Dokumentationswelle + WP-18-a (Nightly-WASM-Fix).
> A3 (Artefakt-Quota) bleibt Eigentümer-Aktion.

## 1. Anlass und Geltung

Das Masterdokument ist die einzige registrierte Zeitachse der Weiterentwicklung und zugleich das Dokument, das die Quell-Landschaft (§13 des Masters) konsolidiert. Der Truth-Pass vom 2026-12-22 (`docs/status/truth-retro-ledger.md`, Eintrag „Wave 0.1") hat darin Versionskopf, toten Quellverweis und zwei Statuszeilen korrigiert. Die Wellen- und Statusangaben in den Abschnitten §3 bis §8 des Masters blieben dabei unverändert.

Ergebnis der Prüfung (Abschnitt 3 und 4): **Der Masterplan ist als Konsolidierung belastbar, als Statusquelle jedoch rund eine Welle zu alt.** Er startet mit Arbeit, die ausgeliefert ist, führt einen Zustand, der an anderer Stelle im selben Repository belegt ist, als „geplant", und enthält einen einzigen echten Selbstwiderspruch (Ein-Stream-Regel gegen vier gleichzeitig vorhandene Kanäle). Die *Priorisierung* des Masters ist intakt; der *Status* ist es nicht.

Dieser Plan hat drei Aufgaben:

1. **Wahrheit herstellen (Welle W0.2):** die belegbaren Statusfehler des Masters korrigieren, ohne die ~55 Zeilenanker zu zerstören, mit denen mindestens zehn andere Dokumente das Masterdokument zitieren (Abschnitt 5).
2. **Restarbeit zerlegen:** Arbeitspakete mit Ziel, Datei-Touchpoints, Aufwand, Gate, Nachweiskommando und Abhängigkeit (Abschnitt 7), gegliedert nach der bestehenden Wellenlogik des Masters.
3. **Entscheidungen vorbereiten (Abschnitt 9):** die 21 Eigentümer-Entscheidungen (E-01…E-21) so aufbereiten, dass je Frage ein Votum, eine Empfehlung und eine No-Regret-Maßnahme vorliegen.

Geltungsbereich: Leitvariante V1 (Browser-Extension), V2 (MCP-Server), V3 (VS-Code-Erweiterung), V4 (AI-Gateway-Dienst), Verwaltungskonsole, KI Blocker (AI Site Shield), Management-Reporting, Enterprise-Betrieb (SIEM/mTLS, Distribution) sowie die marktseitige Reihe (Verteilung, Rechtspaket, Prüfungen, ISO).

---

## 2. Prüfmethodik und Evidenzbasis

**Vorgehen.** Vier parallele Prüf-Lanes mit getrennten Zuständigkeiten (Wahrheits-Audit Leitvariante/Enterprise · Audit Varianten und KI Blocker · Quellen-Abgleich und Dedupe · Governance, Entscheidungen und Risiko), alle mit Pfad-und-Zeile-Belegen; ergänzend Volltextsuche über das Repository. Eine Aussage gilt in diesem Plan nur, wenn ein Code-Artefakt, ein Testbeleg oder ein Kommandobeweis existiert.

**Zustandsmodell.**

| Status | Bedeutung |
|---|---|
| `VERIFIED` | Implementiert und belegt (Artefakt plus Test-/Kommandobeleg) |
| `PARTIAL` | Kern vorhanden, benannte Restteile fehlen |
| `ABSENT` | Nicht vorhanden, im Master auch nicht behauptet |
| `STALE` | Das Masterdokument behauptet einen veralteten Zustand |
| `WIDERSPRUCH` | Zwei Aussagen innerhalb oder zwischen den Dokumenten widersprechen sich |
| `UNVERIFIERBAR` | Behauptung ohne prüfbaren Beleg (nicht automatisch falsch) |

**Belegebene Instanzen (Stand 2026-12-22).** Capability-Matrix (22 Claims, 0 drifted, generiert durch `scripts/checks/check-capability-claims.js`), Truth-Retro-Ledger (Wave 0.1), Delivery-Inventur (Commit `5b1a9e8`, upstream `b2b/main`), Kapazitäts-Feeder (aus Git-Historie), Gate-Zeugen-Tabelle, Familienblatt, ADRs 0012/0020/0021/0022/0023/0024.

**Grenzen dieser Prüfung (bewusst offen gelassen).**

- Die Testsuites wurden in diesem Durchlauf **nicht** selbst ausgeführt; Testzahlen sind aus den Audit-Artefakten vom 2026-12-22 übernommen und in Abschnitt 12 mit lauffähigen Kommandos hinterlegt.
- Die Board-Zahl (187 Arbeitspakete / 78 erledigt / 12 bereit) ist **extern nicht verifizierbar**: das Repository ist über die verfügbare GitHub-Schnittstelle nicht auffindbar (privat, kein Token-Zugriff). Belegquelle sind ausschließlich `docs/management/cto-technical-roadmap.md:10,:185` und `docs/management/executive-summary.md:9,:104`.
- Der Quelltext der Check-Skripte unter `scripts/checks/` und von `scripts/validate.js` wurde nicht im Volltext geprüft; die Aussagen darüber stützen sich auf `package.json` (Skriptzuordnung), Claim-Matrix und Audit-Ledger. Ausgenommen sind `scripts/check-docs.js`, `scripts/check-doc-metrics.mjs` und `scripts/check-doc-ids.mjs` — diese wurden gelesen und im Rahmen dieses Plans ausgeführt (Abschnitt 12).
- Datumsvorschläge für Gate-Checkpoints (2027-01-31) sind im Repository ausdrücklich Empfehlungen und Owner-Entscheid (`docs/status/plan-gate-witness-table.md`).

---

## 3. Principal-Verdikt

**Kernsatz.** Es ist kein Neubau nötig. Es sind drei Dinge nötig: (a) das Masterdokument auf den belegten Stand bringen, (b) den begonnenen Distributionsstrang zu Ende bringen, (c) die Gate-Logik schließen, damit nicht vier Kanäle um denselben Nachweis wetteifern.

**Was das Repository gut macht (ausdrücklich unbeanstandet).**

- Die Kernerkennung ist durchgängig getestet und drift-frei belegt (22 Capability-Claims, 0 Abweichungen, generiertes Dokument).
- Die Claim-Disziplin ist als Mechanik etabliert: `docs/status/claim-matrix.md` (Belegzeilen), `docs/status/marketing-claim-matrix.md` (Freigabewortlaut), `docs/status/truth-retro-ledger.md` (Korrekturprotokoll).
- Der Board-, DoD- und Prozessrahmen ist ungewöhnlich vollständig: 14 DoD-Kriterien mit Evidenzpflicht, Ausnahmenregel mit Risiko-Eigentümer und Ablaufdatum, Phasen-Exit-Gates 0–10.
- Die Kapazitätswahrheit ist gemessen, nicht geschätzt (Feeder 3,6 PW/Quartal aus der Git-Historie), inklusive der unbequemen Folgerung, dass die Großpläne der Vorgänger-Ära Kalenderwerte sind, die den gemessenen Durchsatz um Größenordnungen übersteigen.
- Die Governance-Entscheidungen ADR 0016/0019/0023/0024 sind datiert, mit Status versehen und im Kern (Owner-Deklaration vs. externer Zeuge) ehrlich.

**Die fünf schärfsten Befunde.**

| ID | Befund | Tragweite | Beleg |
|---|---|---|---|
| **B-01** | §4 Stufe A steht als „geplant · erste Priorität · 2–3 Wo → Release 0.7.0" — die Fähigkeit ist im Code aktiv (ohne Feature-Flag), aber **nicht released**: `CHANGELOG.md:7-9` führt sie unter `[Unreleased]`, 0.7.0 (2026-12-14) enthält sie nicht | hoch: falsche Zielversion und falscher Status zugleich; zwei Teilpakete (A1 Fixtures, A5 Round-Trip) sind offen, der Rest ist fertig | `docs/status/capability-matrix.md` (paste-table-html, table-cellscan, table-callbacks, table-failclosed alle VERIFIED PRESENT); `src/content/paste-interceptor.ts:19,238-253,377-385,566-571`; `src/content/content-script.ts:634-637`; `crate/src/regex_recognizers.rs:402`; `docs/adr/0012-structured-paste-detection.md:4` (Angenommen 2026-12-14); `CHANGELOG.md:9`; `README.md:45` |
| **B-02** | §6 Kopfzeile „Status: geplant · 4–6 PW + Pilot" widerspricht dem Ist-Stand-Absatz derselben Sektion („implementiert und getestet, Go 216 PASS, siem 47 PASS") | hoch: die Sektion widerspricht sich selbst; die Aufwandszusage richtet sich nach erledigter Arbeit | `docs/adr/0021-siem-mtls.md`; `native-messaging-host/siem/config.go` (AuthModeMTLS); `native-messaging-host/siem/http.go` (`tls.LoadX509KeyPair`); `docs/status/capability-matrix.md` (siem-mtls-implemented VERIFIED PRESENT) |
| **B-03** | §5 S2 führt „10–14 PW" Neubau mit Schritt 1.1 „ADR Typing Review" und 1.4 „Pre-Send-Gate (Kerngewinn)" — beides existiert und ist getestet (ADR 0020, Pre-Send-Gate default off) | hoch: der Kerngewinn des Strangs wird als offen geführt; der Rest (Rich-Editor, DnD-Parität, Default-on-Entscheid) verschwindet in der Aufwandssumme | `docs/adr/0020-typing-review.md`; `src/content/composer-observer.ts`; `src/content/send-gate.ts`; `src/content/typing-review.ts`; `src/shared/constants.ts:126` (Typing-Review standardmäßig aus); `docs/status/capability-matrix.md` (typing-composer, typing-sendgate VERIFIED PRESENT); `docs/plans/s2-1.0-typing-capability-matrix.md` (Stand 2026-12-14, laut Capability-Matrix veraltet) |
| **B-04** | §8 Ein-Stream-Regel („nur ein Adapter/Kanal gleichzeitig aktiv") steht gegen vier gleichzeitig vorhandene Kanäle (MCP, VS-Code, Gateway, KI Blocker); das neuere ADR 0023 (2026-12-14) mit Kanaldefinition, Gate-Register GA1/GA2/GB1/GB2/G2/G3/I0 und Quartals-Review ist im Master nicht referenziert, obwohl ADR 0023 die Angleichung des Masters ausdrücklich verlangt | sehr hoch: es fehlt ein verbindliches Vorrang- und Stoppmechanismus; Nachweise können parallel in vier Kanälen entstehen | `docs/adr/0023-channel-sequencing.md`; `mcp-server/src/`, `vs-plugin/src/`, `gateway-service/src/`, `tests/shared/ai-site-shield/`; `docs/status/plan-gate-witness-table.md` |
| **B-05** | §4/§11 führen C-2 (Datei-Interceptor/Dokumenten-Gateway) als „bewusst **nicht** geplant", §9.1 führt dieselbe Frage als „offen — braucht Votum + eigene ADR" | mittel bis hoch: die negativ abgrenzende Entscheidung ist nicht getroffen, wirkt aber im Plan bereits wie beschlossen (2–3 Monate Scope) | `docs/management/master-weiterentwicklungsplan.md` §4 Stufe C-2, §9 Ziffer 1, §11 erster Spiegelstrich |

**Weitere belegte Befunde (Rangfolge).**

| ID | Befund | Status |
|---|---|---|
| B-06 | §13 Fußnote „ADR 0012 (geplant) ist Voraussetzung für §4" — ADR 0012 ist seit 2026-12-14 angenommen | STALE |
| B-07 | §3 Wellenmodell: W1 beginnt mit Stufe A (erledigt), W2 mit SIEM-mTLS (implementiert), W3 mit der Konsole (ADR 0022 und Backend-Kern vorhanden) — die Welle ist eine Stufe zurück | STALE |
| B-08 | §4 Stufe A „2–3 Wo" gegen die Summe der Schritte A1–A6 (18–24 T ≈ 4–5 Wochen bei einer Person); Einheiten T/PW/PM werden ohne Umrechnung und ohne Summenzeile gemischt | INKONSISTENT |
| B-09 | §2 „Erkennung läuft lokal, deterministisch (RE2-Muster + NER, 50-ms-Budget)" — NER ist modellbasiert und damit nicht deterministisch; das 50-ms-Budget der Extension steht ungetrennt neben einem im Gateway gemessenen p95 von rund 148 ms | CLAIM-PRÜFBEDARF |
| B-10 | §8/§12: der Gateway ist als „Spike umgesetzt" geführt; die P1-Härtung (SLO/Alerting/On-Call, Upgrade-/ABI-Tests, SBOM/Signierung, Security-Review) fehlt vollständig | PARTIAL |
| B-11 | §12 KI Blocker: P0/P1-Fundament belegt (sieben Testdateien unter `tests/shared/ai-site-shield/`), aber ADR 0025 fehlt (Capability-Claim `adr0025-exists` = ABSENT), die Produktfamilie-ADR 0017 kennt das Produkt nicht, und der Status lautet „P0/P1-Fundament → Pilot → kein GA" ohne Gate-Registereintrag | PARTIAL + Governance-Lücke |
| B-12 | §8/§9: ADR 0024 (Shared-Core-Paketierung, angenommen 2026-12-14) ist im Master nicht referenziert; die Schritte 1–5, 7, 8 sind offen (`packages/core` existiert nicht), Schritt 6 (pgscan-Konsolidierung) ist erledigt; daraus folgen sieben Versionswerte und zwei doppelte Quellen | PARTIAL, im Master nicht geführt |
| B-13 | §2/§12 „Verteilungswege am 4.12. maschinell bewiesen" und „nächste Phase Betrieb & Integration" gegen die Delivery-Inventur: 🟡 Commits seit 22.12. gepusht (b2b/main = e51ef68); Trust-Root-/CI-Secret-Eintrag bleibt offen | PARTIAL — in Arbeit |
| B-14 | §12 ISO-Kennzahlen: „206–330 PM / 24 Mo" neben Teilzahlen 53–90 PM (27001) und 38–62 PM (42001); der Kapazitäts-Feeder rechnet die Summe als 892–1429 PW, also 248–397 Quartale bei 3,6 PW pro Quartal | UNVERIFIERBAR als Termin, belastbar als Backlog-Größe |
| B-15 | §3/§8 Kopfzeile „187 Arbeitspakete, 78 erledigt" — die Quelle nennt zusätzlich „12 bereit"; die „12 bereit" sind die tatsächliche Warteschlange und fehlen im Master | AUSLASSUNG |
| B-16 | §11/§12 Claim 17 „Dokumenten-Scan nur mit Wortlaut ‚geplant'" gegen `docs/status/marketing-claim-matrix.md:78` („OK … auditiert 2026-12-22") | WIDERSPRUCH |
| B-17 | §13 führt `docs/strategy/ai-gateway-plugin-evaluierung.md` als Quelle; die Datei ist ein Zusammenführungs-Stub | STALE Verweis |
| B-18 | §4 verweist den C-2-Pivot auf „ADR 0013", das die Doc-Face-Klassifikation regelt (`docs/adr/0013-doc-face-declaration.md`) | IRREFÜHRENDER Verweis |
| B-19 | §5 zitiert „iso-plan C.2 (6–10 PM)" als deckt sich mit der Bypass-Resistenz des Typing-Strangs — der Typing-Strang ist aber bereits umgesetzt, die 6–10 PM also Restarbeit ohne Abgrenzung | DOPPELTE Zählung |
| B-20 | Testzahlen im Master (2.283), in der Teststrategie (1.648 Jest in 179 Suiten + 93 Rust + 170 Go + 18 Playwright, Stand 2026-12-12) und in der Executive-Summary (1.539 + 167) sind unvereinbar; keine Zahl ist als veraltet gekennzeichnet | UNVEREINBAR |
| B-21 | §7 führt „RBAC-Rollen" als offen aus DLP-7 — sie sind in `src/console-core/authz.ts:17,68-75,129-174` implementiert (6 Rollen, 12 Aktionen, Vier-Augen ohne Admin-Bypass) | WIDERSPRUCH |
| B-22 | §7 verlangt „Audit-Ansicht mit Hash-Chain-Verify" — `src/console-api/audit.ts:1-118` ist ein Metadaten-Ring/JSONL **ohne** Hash-Kette; `scripts/audit-verify.js` ist nicht eingebunden | ABSENT |
| B-23 | §7 verlangt „Signieren/Publizieren" — das `console-signer`-Programm fehlt vollständig, Publish liefert 503 (`src/console-api/signer.ts:69-135`) | ABSENT |
| B-24 | §7 verlangt „Fleet-Ansicht via status.json-Import" — existiert nur als In-Memory-Snapshot (`src/console-api/routes.ts:45-46,192`) | PARTIAL |
| B-25 | §7 verlangt AuthN/AuthZ/CSRF — verdrahtet und abgesichert, aber OIDC ist nur injizierbar und im Dev-Mock (`src/console-api/oidc.ts:149`, `scripts/console-dev/dev-console.cjs:96-117`); kein Produkt-Entrypoint | PARTIAL |
| B-26 | §2 sagt „UI nur Englisch" — die Konsole ist deutsch (`console-web/src/components/Login.svelte:14-18`); die Aussage gilt nur für die Extension | WIDERSPRUCH |
| B-27 | §6 verlangt „Settings-UI ohne Secrets" — in der Extension existiert **keine** SIEM-Settings-/Status-Oberfläche (`src/shared/managed-policy.ts:454-457`); die Host-Handler `GET_SIEM_STATUS`/`VALIDATE_SIEM_CONFIG` sind implementiert und getestet, werden aber nie aufgerufen | PARTIAL |
| B-28 | §6 führt „ACL-Custody" als Schritt — host-seitig ist sie umgesetzt (PKI-/Config-ACL), das Managed-Policy-Schema führt aber weiterhin `endpoint` + `authToken` für SIEM (`src/shared/managed-policy.ts:246-287`, `schemas/managed-policy.json`), obwohl ADR 0021 §2 nur `enabled`/`authMode` per Host zulässt | WIDERSPRUCH |
| B-29 | §8 führt signierte Bundles und den SIEM-Seam als offene A3-/A4-Arbeit — sie sind implementiert (`mcp-server/src/enterprise.ts:287-320`, `mcp-server/src/siem.ts:1-35`, A4-Tarball + E2E-Skript). Offen ist der produktive Teil von A3 (Remote-MCP/Streamable-HTTP/OAuth 2.1/EU-Hosting/AVV) | WIDERSPRUCH |
| B-30 | §8 nennt für B1 „ADR WASM-vs-CLI, Empfehlung CLI" — ADR 0015 entscheidet **WASM in-process** für den Editor, `pgscan` nur für Gates; zusätzlich ist das GB1-Leistungsziel verfehlt (p95 168,3 ms statt <150 ms; 1208,4 ms bei 49,6 KB/48 Funden) | WIDERSPRUCH + LEISTUNGSZIEL |
| B-31 | §8 nennt „G2 Bifrost via Presidio-Provider" — Bifrost ist ein eigenes **Go-Plugin** (`bifrost-plugin/main.go`); Response-Restore, MCP-Hook und Build-Matrix fehlen, das Workflow-Scaffold ist nie gelaufen | WIDERSPRUCH + PARTIAL |
| B-32 | Der Policy-Compiler ist Modul + Test, aber **nicht laufzeitverdrahtet** (`gateway-service/src/policy-compiler.ts:62-114`); externes KMS/HSM fehlt (`vault.ts:6-8`), Cache-Isolation existiert nur als Anforderung | PARTIAL |
| B-33 | Der Gateway-Ist-Stand ist teilweise **nicht versioniert**: `git status` zeigt uncommittete Änderungen an `bifrost-plugin/main.go`, `gateway-service/src/{audit-emitter,server}.ts` sowie neue `company-pack.ts` + Test | ABWEICHUNG |
| B-34 | Management-Reporting: „Retention 13 Monate" existiert nur in der Spezifikation ohne Löschlogik; die ε-Angabe driftet zwischen Code/Master (0,1 je Metrik) und Katalog (0,12/0,08, Summe 1,00) | DOKU-CODE-DRIFT |
| B-35 | ID-Namenskollisionen im Master: `G1/G2/G3` stehen für Gateway-Gates, für die Adapter LiteLLM/Bifrost/Kong und für Benchmark-Gates; `D1/D2` doppelt; `C-2` (Master) gegen `C2` (Privacy-IDs) | VERWEIRREND |
| B-36 | Die Board-Zahl 187 lässt sich nicht auflösen: ent-plan nennt 125 Issues (#3–#127), das iso-plan-Anhang 46 Arbeitspakete — 171, Differenz 16 unerklärt; die „12 bereit" fehlen im Master ganz | UNVERIFIERT + LÜCKE |
| B-37 | Nicht konsolidierte Quelleninhalte: S9-Gate-Definitionen GA1/GA3/GA4, GB1/GB3, GC0–GC3; Gateway H1–H6, I1/I2, K1–K6, E1–E6, Phase 5; iso-plan Phasen A.1–D.4, ISO27-1..12, ISO42-1..11, DOC-1..8; ent-plan Phasen 0–10 und Feature-IDs A1–M5; Owner-Testplan Phasen A–G mit sieben Drills | LÜCKE |
| B-38 | Dokumentationsdrift außerhalb des Masters: `README.md:37` gegen `README.md:299` („No SIEM forwarding" gegen „Implemented"); `CHANGELOG.md:22` („mTLS remains open") gegen ADR 0021; `docs/plans/s2-1.0-typing-capability-matrix.md:18-23` („Tippen: Nein"/„Senden: Nein"); `docs/plans/cto-decision-file-ownership-and-adr-numbers.md:19,43` („0012 fehlt"); `docs/strategy/ai-endpoint-shield-concept.md:137` gegen Seed-Katalog | DOKU-DRIFT |

---

## 4. Wahrheitsmatrix Ist-Stand gegen Masterdokument

| Bereich | Aussage im Master | Belegter Ist-Stand | Status |
|---|---|---|---|
| Stufe A (A1–A7) | „geplant · erste Priorität" (§4) | Code aktiv (kein Feature-Flag), 7 Test-Suiten grün, `check-structured-tables` Exit 0; **nicht released** (CHANGELOG `[Unreleased]`); A1 (Fixtures ≥4 Quellsysteme) offen, A5 Round-Trip mit `# `-Marker offen | WIDERSPRUCH + PARTIAL (B-01) |
| ADR 0012 | „geplant" (§13 Fußnote) | angenommen 2026-12-14 | STALE (B-06) |
| Stufe B (Word/HTML) | geplant | keine Implementierung bekannt | geplant (konsistent) |
| Stufe C-1 (PDF-Vorprüfung) | konditional | kein Codebeleg | konditional (konsistent) |
| Stufe C-2 (Datei-Interceptor) | „bewusst nicht geplant" (§4) vs. „offen, braucht Votum" (§9.1) | kein Code; Entscheidung nicht belegt | WIDERSPRUCH (B-05) |
| Typing: Composer-Erkennung (1.2/1.3) | geplant (§5) | `composer-observer.ts`, `content-script.ts:707`; Claim VERIFIED PRESENT | STALE |
| Typing: Pre-Send-Gate (1.4) | geplant (§5, „Kerngewinn") | `send-gate.ts`, `content-script.ts:797`; Claim VERIFIED PRESENT; standardmäßig aus | STALE (B-03) |
| Typing: IME-Umgang | nicht ausgewiesen | `paste-interceptor.ts:320-343` (IME block/warn + Drosselung), Claims VERIFIED PRESENT | unbelegt im Master |
| Text-Drag&Drop | „vollständig geprüft und aktiv" (§2) | `handleDrop` → `processPaste`, `paste-interceptor.ts:142,288-318`; Claims drop-text-review/drop-failclosed VERIFIED PRESENT | bestätigt |
| Tabellen im Drag&Drop-Pfad | nicht abgedeckt (§2) | Claim drop-tables-parity = ABSENT (Lücke); `handleDrop` liest nur `text/plain` | bestätigte Lücke |
| Datei-/Bild-Drag&Drop | nicht abgedeckt (§2) | Claim file-image-drop = ABSENT: seit 6a037f5 zählt `handleDrop` nur `DataTransfer.files.length` für die sichtbare Warnung (`paste-interceptor.ts:345-351`); kein Content-Zugriff, kein Scan, kein Block | bestätigte Lücke (Warnung ≠ Schutz) |
| SIEM-mTLS | „geplant" (§6 Kopf) vs. „implementiert und getestet" (§6 Ist-Stand) | ADR 0021; Go-Suite 216 PASS, siem 47 PASS; `AuthModeMTLS`, `tls.LoadX509KeyPair`; Rotation-Warnung <30 Tage host-seitig (`siem/status.go:39-105`) | WIDERSPRUCH (B-02) |
| SIEM Settings-/Status-UI | Schritt „Settings-UI ohne Secrets" (§6) | **fehlt in der Extension**: `src/shared/managed-policy.ts:454-457` („no local settings surface"); Host-Handler `GET_SIEM_STATUS`/`VALIDATE_SIEM_CONFIG` existieren und sind getestet (`native-messaging-host/main.go:512-556`), werden aber von der Extension nie aufgerufen | PARTIAL (B-27) |
| SIEM Custody | „ACL-Custody" (§6) | host-seitig umgesetzt (PKI-/Config-ACL, `install.ps1:161-215`), **aber** `src/shared/managed-policy.ts:246-287` und `schemas/managed-policy.json` führen im Managed-Policy-Schema weiterhin `endpoint` + `authToken` für SIEM, obwohl ADR 0021 §2 nur `enabled`/`authMode` per Host zulässt | WIDERSPRUCH (B-28) |
| Konsole | „geplant" (§7 Kopf) vs. „rudimentär vorhanden" (§7 Ist-Stand) | ADR 0022 (Status: **„Vorgeschlagen"**, nicht angenommen); `src/console-api/` (auth, oidc, session, signer, audit, persist, routes), `src/console-core/` (authz, lifecycle-core, policy-core, signing-core); `console-web` nur Login/StatusPanel; 13 Suiten/210 Tests + 15 node-Tests | WIDERSPRUCH (B-02 analog) |
| Konsole RBAC/Vier-Augen | „Heute aus DLP-7 offen: RBAC-Rollen" (§7) | **bereits umgesetzt**: `src/console-core/authz.ts:17,68-75,129-174` — 6 Rollen, 12 Aktionen, Vier-Augen ohne Admin-Bypass | WIDERSPRUCH (B-21) |
| Konsole Audit-Hash-Kette | „Audit-Ansicht mit Hash-Chain-Verify" (§7 Schritt 3.8) | **fehlt**: `src/console-api/audit.ts:1-118` ist Metadaten-Ring/JSONL ohne Hash-Kette; `scripts/audit-verify.js` nicht eingebunden | ABSENT (B-22) |
| Konsole Publisher | „Signieren/Publizieren" (§7) | `console-signer`-Programm fehlt vollständig; Publish liefert 503 (`src/console-api/signer.ts:69-135`) | ABSENT (B-23) |
| Konsole Fleet | „Fleet-Ansicht via status.json-Import" (§7) | nur In-Memory-Snapshots, kein `status.json`-Import (`src/console-api/routes.ts:45-46,192`) | PARTIAL (B-24) |
| Konsole OIDC | „3.2–3.4 Backend/AuthN/AuthZ/CSRF" (§7) | verdrahtet und abgesichert (Session-Cookie `__Host-`, HttpOnly, Secure, SameSite=Strict; CSRF/Origin-Prüfung; RBAC-Routen), aber **kein echter OIDC-Provider** — nur Mock in `scripts/console-dev/dev-console.cjs:96-117`; kein Produkt-Entrypoint | PARTIAL (B-25) |
| Konsole Sprache | „UI nur Englisch" (§2) | gilt nur für die Extension; die Konsole ist deutsch (`console-web/src/components/Login.svelte:14-18`) | WIDERSPRUCH (B-26) |
| MCP-Server (A1) | „A1 läuft" (§8) | `mcp-server/src/` (detector, engine, enterprise, findings, perf, policy, redact, server, siem), `pg-hook-claude.mjs`; Familienblatt: A1 läuft, GA2 offen | konsistent; Gate GA2 ohne externen Zeugen |
| MCP A2–A4 | geplant | **Bereits umgesetzt und im Master falsch geführt**: signierte Bundles mit Ed25519/Trust-Root/Revocation/fail-closed (`mcp-server/src/enterprise.ts:287-320`), SIEM-Seam (`mcp-server/src/siem.ts:1-35`); A4-Tarball + `scripts/mcp-tarball-e2e.mjs` vorhanden. Offen ist der produktive Teil von A3: Remote-MCP/Streamable-HTTP/OAuth 2.1/EU-Hosting/AVV (0 Treffer im Code, einziger Transport `StdioServerTransport`, `server.ts:599-602`) sowie `pgscan` als signiertes Binary (`docs/release/pgscan-handover.md:107-111`) | WIDERSPRUCH (B-29) |
| VS-Code (B0–B2) | „B0–B2 umgesetzt" (§8 Update) | `vs-plugin/src/`; VSIX gebaut, nicht veröffentlicht; GB2 offen (Editor-E2E fehlt) | konsistent |
| VS-Code B1 Leistungsziel | B1-Text „ADR WASM-vs-CLI, Empfehlung CLI" (§8) | **falsch**: ADR 0015 entscheidet WASM in-process für den Editor, `pgscan` nur für Gates (`docs/adr/0015-stream-b-aktivierung-architektur.md:12-14`); **GB1 nicht erfüllt**: Ziel on-save p95 <150 ms, gemessen p95 168,3 ms (47,6 KB) und 1208,4 ms (49,6 KB/48 Funde, `vs-plugin/README.md:26`); kein inkrementeller Scan (`vs-plugin/src/extension.ts:297-301`) | WIDERSPRUCH + PARTIAL (B-30) |
| VS-Code B3 | geplant | kein Managed-Settings-/Intune-/Fork-Matrix-Beleg | geplant (konsistent) |
| JetBrains | Startbedingung „≥2 Design-Partner-Commits" | keine Kotlin-/JetBrains-Artefakte im Repository | Startbedingung nicht erfüllt (konsistent) |
| AI-Gateway | „Spike umgesetzt" (§2/§8) | `gateway-service/src/` 13 Module (vault, sse-restorer, stream-restorer, mcp-hooks, policy-compiler, audit-emitter, presidio, ner, ner-thresholds, circuit-breaker, company-pack, http-utils, server); Familienblatt: Dienst 0.1.0-spike, Chart appVersion 0.6.0 | PARTIAL — P1-Härtung fehlt (B-10) |
| AI-Gateway Bifrost | „G2 Bifrost via Presidio-Provider" (§8) | **falsch**: Bifrost ist ein eigenes **Go-Plugin** (`bifrost-plugin/{main.go,main_test.go,verify/main.go,go.mod}`) mit Request-Policy, Company-Secret-Block, Input-Cap, fail-closed, Stream-Chunk-Hook, Verdict-JSONL; Response-Restore, MCP-Hook und Build-Matrix fehlen, Workflow-Scaffold nie gelaufen (`.github/workflows/bifrost-plugin-matrix.yml:4-6`) | WIDERSPRUCH + PARTIAL (B-31) |
| AI-Gateway Verdrahtung | Policy-Compiler als Komponente | Modul + Test vorhanden (`gateway-service/src/policy-compiler.ts:62-114`), aber **nicht laufzeitverdrahtet** (nur Test-Import); externes KMS/HSM fehlt (nur `vault.ts:6-8`), Cache-Isolation nur als Anforderung | PARTIAL (B-32) |
| AI-Gateway Arbeitsstand | — | `git status` zeigt **uncommittete** Änderungen an `bifrost-plugin/main.go`, `gateway-service/src/{audit-emitter,server}.ts` sowie neue `company-pack.ts` + Test — der belegte Ist-Stand ist teilweise nicht versioniert | ABWEICHUNG (B-33) |
| KI Blocker (P0/P1) | „umgesetzt" (§12) | Implementierung in `src/shared/ai-site-shield/{registry,fingerprint,policy,dnr,rollout}.ts`, Seed-Katalog `packs/ai-site-shield/seed.json` mit 35 Einträgen (20 aktiv, 15 Kandidaten), Schema `schemas/ai-site-shield-registry.schema.json`, 7 Testdateien (28 Fälle) — **P1 ist nur teilweise gedeckt** (Crawler/Katalog-Ingestion fehlen); ADR 0025 fehlt; Extension-Verdrahtung (Manifest ohne `declarativeNetRequest`), Interstitial, Sync-Scheduler, Registry-Dienst, Paket-Transport und NMH-Typen fehlen | PARTIAL (B-11) |
| Management-Reporting | „umgesetzt" (§12) | `src/shared/reporting/` (metric-catalog, privacy, suppression, secure-aggregation, management-report), Schema, Katalog, Partner-Test-Guide; **ε-Angabe driftet**: Code und Master nennen 0,1 je Metrik (`src/shared/reporting/metric-catalog.ts:35-125`), der Katalog nennt 0,12/0,08 (Summe 1,00, `docs/management/management-reporting-katalog.md:129,132`); „Retention 13 Monate" existiert nur in der Spezifikation, ohne Löschlogik im Code; keine Produkt-Telemetrie (kein Importer außerhalb des Moduls) | konsistent, aber mit zwei Doku-/Code-Drifts (B-34) |
| Shared-Core (ADR 0024) | nicht erwähnt | `packages/core` existiert nicht; Schritt 6 (pgscan-Konsolidierung) erledigt, Schritt 5 teilweise (nur `SERVER_VERSION` manuell) | PARTIAL, nicht geführt (B-12) |
| Distribution | „Verteilungswege maschinell bewiesen" (§12) | 🟡 gepusht 22.12. (b2b/main = e51ef68); Upload-Quota-Abbuchung/Rerun offen; Trust-Root/CI-Secret offen | PARTIAL (B-13) |
| Board-Zahl | 187 / 78 | nur Altquellen; „12 bereit" fehlt; extern nicht prüfbar | UNVERIFIERBAR + Auslassung (B-15) |
| Claim-Wortlaut Stufe A | „geplant" (§11/§12) | Marketing-Matrix führt Claim 17 als freigegeben (auditiert 2026-12-22) | WIDERSPRUCH (B-16) |
| Testzahlen (§12 „2283 Tests grün") | Gesamtsuite 2283 | Teststrategie: 1.648 Jest-Tests in 179 Suiten, 93 Rust, 170 Go, 18 Playwright; Executive-Summary: 1.539 + 167 | unvereinbar (B-20) |

---

## 5. Welle W0.2 — Wahrheitskorrektur am Masterdokument (K-Paket)

### 5.1 Zwei Regeln, bevor das Masterdokument angefasst wird

**R-1 Ankersicherheit.** Das Masterdokument wird von zwölf Dateien über **Zeilenanker** zitiert (55 Fundstellen). Die zitierenden Stellen sind: ADR 0012 (`:44`, `:46-69`, `:71-73`, `:75`, `:137`), ADR 0020 (`:81`, `:141`), ADR 0021 (`:100-102`), ADR 0022 (`:25`, `:38`, `:104-106`, `:143`), ADR 0023 (`:18`, `:40`, `:118`, `:124-127`), ADR 0024 (`:115`, `:127`), `docs/plans/cto-decision-file-ownership-and-adr-numbers.md` (`:34`, `:40`, `:44`, `:46`, `:58`, `:83-96`, `:141`), `docs/plans/s2-1.0-typing-capability-matrix.md` (`:79-93`, `:158`), `docs/status/plan-capacity-feeder.md` (`:79`, `:100`, `:106`, `:118-129`), `docs/status/plan-family-sheet.md` (`:108-142`, `:176`), `docs/status/plan-gate-witness-table.md` (`:118-128`), `docs/status/truth-retro-ledger.md` (`:25`).
→ **Jede Korrektur am Masterdokument ist entweder zeilenzahl-neutral (Text-in-place) oder alle genannten Anker werden im selben Commit nachgezogen.** Vor dem Commit: `grep -rn "master-weiterentwicklungsplan\.md:" docs/ | wc -l` als Vorher-Zahl festhalten, nach dem Commit denselben Wert prüfen.

**R-2 Konfliktregel.** Das Masterdokument (Stand 2026-12-17/22) ist **neuer** als ADR 0016/0023 (2026-12-14) und als alle übrigen Quellen. Die Regel „neueres Dokument gewinnt" (§1) bedeutet deshalb: **die Korrektur muss im Masterdokument stehen** — die ADRs bleiben unverändert und werden nicht „nachgezogen". Ausnahmen sind ausschließlich ADR 0022 (Status „Vorgeschlagen" → Annahme ist Owner-Akt, E-07) und ADR 0025 (fehlt, E-14).

### 5.2 Korrekturliste (zeilenzahl-neutral, sofern nicht anders vermerkt)

| ID | Ort | Ist (Wortlaut/Aussage) | Soll | Beleg | Zeileneffekt |
|---|---|---|---|---|---|
| K-01 | Kopf (`:7-8`) | Stand 2026-12-17, „Basis 0.7.0" | Stand auf den Tag der letzten Audit-Inserts heben; Basis bleibt 0.7.0 | `package.json:3` | neutral (Text-in-place) |
| K-02 | Kopf (`:8`) | „Board 187 Arbeitspakete, 78 erledigt" | „…, 78 erledigt, **12 bereit**"; Zahl 187 mit „nicht auflösbar (125 + 46 = 171)" kennzeichnen | `roadmap:10`, `exec-summary:104-105`, `ent-plan:11` | neutral |
| K-03 | §2 (`:25`) | „SIEM-mTLS und die grafische Konsole sind implementiert und getestet" | bleibt; ergänzen: „ohne Settings-Oberfläche in der Extension, ohne Konsole-UI" | `managed-policy.ts:454-457`, `console-web/src` | neutral |
| K-04 | §2 (`:25`) | „UI nur Englisch" | „Extension-Oberfläche nur Englisch; Konsolen-Oberfläche deutsch" | `console-web/src/components/Login.svelte:14-18` | neutral |
| K-05 | §3 (`:34-38`) | Wellentabelle führt W1 „Stufe A (geplant)", W2 „SIEM-mTLS (geplant)", W3 „Konsole (geplant)" | Wellen neu belegen: W1 Stufe-A-Rest + Distribution, W2 Gate-Schließung, W3 Typing-Rest/Siem-Rest (Tabelle in §6 dieses Plans als Vorlage) | `capability-matrix.md`, `plan-delivery-inventory.md:31` | **neutral, wenn Zeilenzahl der Tabelle unverändert bleibt** (Text-in-place je Zelle) |
| K-06 | §4 (`:44`, `:200`) | „ADR 0012 (geplant) ist Voraussetzung für §4" | „ADR 0012 angenommen 2026-12-14" | `docs/adr/0012-structured-paste-detection.md:4` | neutral |
| K-07 | §4 (`:46`) | „Status: geplant · erste Priorität · 2–3 Wo → Release 0.7.0" | „Status: **im Code aktiv, Release offen** — A1/A5 offen, 0.7.0 enthält Stufe A nicht (Stand `[Unreleased]`)" | `CHANGELOG.md:7-12` | neutral |
| K-08 | §4 (`:50-56`) | A1 „Clipboard-Fixtures ≥4 Quellsysteme", A5 „Zellredaktion + Round-Trip" | je Schritt den Teilstand ergänzen (A1 offen, A2–A4/A6 belegt, A5 teilweise) | `docs/adr/0012-structured-paste-detection.md:144`, `src/content/structured/table-redaction.ts:20-27` | neutral |
| K-09 | §5 (`:79`) | „Status: geplant · 10–14 PW" | „Status: Kern umgesetzt (1.0–1.4, ADR 0020), Rest 1.5–1.11 ≈ 7–10 PW" | `adr/0020:4`, `send-gate.ts`, `constants.ts:126` | neutral |
| K-10 | §6 (`:100`) | „Status: geplant · 4–6 PW + Pilot" | „Status: **implementiert und getestet**, Rest: Settings-/Status-UI, Schema-Custody, Pilot" | `adr/0021`, `native-messaging-host/siem` | neutral |
| K-11 | §7 (`:106`) | „Status: geplant, 10–16 PW" | „Status: Backend-Kern vorhanden (RBAC umgesetzt), UI-Ausbau und Abschlussgates offen; ADR 0022 **vorgeschlagen**" | `console-core/authz.ts:17`, `adr/0022:5` | neutral |
| K-12 | §7 (`:108`) | „Heute aus DLP-7 offen: RBAC-Rollen, Publish-UI, Fleet-Ansicht, Audit-Ansicht" | „RBAC-Rollen **umgesetzt**; offen: Publish-UI, Fleet-Import, Audit-Hash-Kette" | `console-core/authz.ts:129-174`, `console-api/signer.ts:69-135`, `console-api/audit.ts:1-118` | neutral |
| K-13 | §8 (`:122`) | Ein-Stream-Regel ohne ADR-Bezug | ADR-0023-Bezug, Definition „aktiver Kanal", Gate-Register GA1/GA2/GB1/GB2/G2/G3/I0 | `docs/adr/0023-channel-sequencing.md` | neutral |
| K-14 | §8 (`:131`) | B1 „ADR WASM-vs-CLI, Empfehlung CLI" | „ADR 0015: WASM in-process für den Editor, `pgscan` nur für Gates" | `docs/adr/0015-stream-b-aktivierung-architektur.md:12-14` | neutral |
| K-15 | §8 (`:131`) | „B0–B2 umgesetzt" | „B0/B2 umgesetzt; B1-Teile umgesetzt, **GB1-Leistungsziel offen** (p95 <150 ms)" | `vs-plugin/README.md:26` | neutral |
| K-16 | §8 (`:124`) | Update 2026-12-10 (Stand) | Update-Zeile um Stand 2026-12-22 ergänzen | `plan-family-sheet.md` | **nur wenn die Zeilenzahl unverändert bleibt** — sonst entfällt K-16 und der Stand wird im Kopf geführt |
| K-17 | §9 (`:141-148`) | Acht offene Entscheidungen | Status je Zeile ergänzen (bereits entschieden: Typing-Modell → ADR 0020; mTLS-Custody → ADR 0021 A für Pilot; Kanalwahl → ADR 0023) | `adr/0020:4`, `adr/0021:102`, `adr/0023:55-60` | neutral |
| K-18 | §11 (`:168`) | „Dokumenten-Scan nur mit Wortlaut ‚geplant' (Claim 17 GEPLANT)" | Verweis auf die **aktuelle** Marketing-Matrix (Claim 17 OK mit Scope) statt auf einen veralteten Matrixstand | `marketing-claim-matrix.md:78` | neutral |
| K-19 | §12 (`:176`) | „iso-plan-Gesamtsumme 206–330 PM / 24 Mo" | Als Backlog-Größe kennzeichnen, nicht als Termin; „5–8 FTE Eng + 2–4 GRC + 1–2 Product" als Voraussetzung, nicht als Plan | `plan-capacity-feeder.md:39-45` | neutral |
| K-20 | §12 (`:179`) | „Retention 13 Monate", „ε 0,1 je Metrik" | „ε 0,1 je Metrik **im Code**; Katalog nennt 0,12/0,08 — Dokuangleichung offen"; „Retention derzeit nur spezifiziert, nicht implementiert" | `metric-catalog.ts:35-125`, `management-reporting-katalog.md:129,132` | neutral |
| K-21 | §12 (`:175`) | „Verteilungswege am 4.12. maschinell bewiesen" | „Verteilungswege maschinell geprüft; **Vollzug offen**: 6 Commits nicht gepusht, Trust-Root-Eintrag offen" | `plan-delivery-inventory.md:21-22` | neutral |
| K-22 | §13 (`:194-195`) | `ai-gateway-plugin-evaluierung.md` als eigene Quelle; Bifrost-Vorlage fehlt | Stub-Status der Gateway-Evaluierung benennen (zusammengeführt in `gateway-plugin-umsetzungsplan.md`); fehlende Bifrost-Vorlage bleibt als Lücke stehen | `docs/strategy/ai-gateway-plugin-evaluierung.md:1-6` | neutral |
| K-23 | §13 (`:183-200`) | 14 Quellen | um die belegtragenden Statusartefakte ergänzen: `docs/status/capability-matrix.md`, `plan-family-sheet.md`, `plan-gate-witness-table.md`, `plan-delivery-inventory.md`, `plan-capacity-feeder.md`, `truth-retro-ledger.md` | `docs/plan-register.md` | **zeilenzahl-neutral** (Quellenliste je Zeile, keine Leerzeilen) |

**Nachweis für W0.2:** `npm run check:docs` Exit 0 · Ankerzählung vor/nach Commit identisch · `docs/status/truth-retro-ledger.md` erhält einen Eintrag „Wave 0.2" · **genau eine** neue Zeile in `docs/plan-register.md` für dieses Dokument (Typ „Fach-Backlog (keine eigene Zeitachse — Masterplan-Wellen gilt)"; Status „Entwurf — Freigabe ausstehend" nach Freigabe auf „aktiv").

---

## 6. Korrigierte Wellenlogik (Vorschlag an den Master)

Die Wellen des Masters bleiben die einzige Zeitachse. Vorgeschlagen wird eine Umnummerierung, die der Beleglage entspricht und die Feeder-Grenze respektiert. **Wichtig:** Der Vorschlag ist eine Änderung an §3 des Masterdokuments (K-05), keine zweite Zeitachse in diesem Dokument.

| Welle (neu) | Inhalt | Umfang | Gate | Quelle der Vorrangregel |
|---|---|---|---|---|
| **W0′** Truth & Vollzug | K-Paket (§5), Distribution-Vollzug (Push, Signier-Trust-Root, Rauchtest), Doku-/Claim-Nachzug | 6–9 T + Owner-Schritte | `check:docs` Exit 0, Delivery-Inventur ohne rote Zeile | `plan-delivery-inventory.md:4,:31` (P5) |
| **W0″** Owner-Entscheide | E-01 bis E-21 (§9) — kein Dev-Aufwand, aber harte Blocker | 0 T | Unterschriften + ADR-Akte | ADR 0023, `plan-gate-witness-table.md` |
| **W1′** Gate-Schließung | GA2 (MCP), GB1/GB2 (VS-Code), ADR-0024-Schritt 5, Stufe-A-Rest A1/A5, S2-Rest, S3-Rest | 63–88 PW → **≈ 3,6 PW** je Quartalsscheibe | GA2/GB2 mit R2-Evidenz | `plan-capacity-feeder.md:27-29` |
| **W2′** Pilot-Vollzug | SIEM-Pilot (4 Rollen), MCP A3 produktiv, Gateway P1-Härtung | 10–15 PW | Pilot-Commit mit externem Zeugen | `adr/0021:102`, `gateway-plugin-umsetzungsplan.md:78-79` |
| **W3′** Konsole | ADR 0022 annehmen, OIDC real, Publisher, Audit-Hash-Kette, Fleet-Import, UI | 25–35 PW | ADR-Annahme + Pen-Test | `adr/0022:5,:112` |
| **W4′** Typing-Ausbau & KI Blocker | Rich-Editor-Adapter, KI-Blocker-Wiring, Registry-Dienst, Reporting-Telemetrie | 30–40 PW | ADR 0025 + Canary-Drill | `open-limits:253` |
| **W5′** konditional | Stufe B (Word), MSIX, Partner/Mandanten, ISO-Programm | nach E-01/E-02/E-13 | Owner-Beschluss | `master` §9, §12 |

**Feeder-Regel (übernommen, nicht neu erfunden):** Der gemessene Durchsatz beträgt 3,6 PW pro Quartal (`docs/status/plan-capacity-feeder.md:24-27`). Die Summe der Master-Stränge (63–88 PW) entspricht 17,5–24,4 Quartalen, das ISO-Programm (206–330 PM) entspricht 248–397 Quartalen. **Konsequenz für diesen Plan:** Jede Welle wird in Quartalsscheiben von ≤3,6 PW geschnitten; der Rest wird ausdrücklich zurückgestellt und bleibt Fach-Backlog. Kein Arbeitspaket in §7 verbraucht mehr als eine Scheibe, ohne dass ein zweiter Scheibenschnitt im Register sichtbar ist.

---

## 7. Arbeitspakete

Format je Paket: **Ziel · Touchpoints · Aufwand · DoD/Nachweis · Abhängigkeit · Wave.** Aufwandsangaben in Personentagen (T) bzw. Personenwochen (PW), ±30 % (Master §1). „T" = rein technisch, „D" = benötigt Eigentümerentscheid/Deklaration, „O" = benötigt externen Zeugen (Pilot, Vertrag, Prüfung).

### 7.1 W0′ — Wahrheit und Vollzug

| ID | Ziel | Touchpoints | Aufwand | DoD / Nachweis | Abhängig von | Wave |
|---|---|---|---|---|---|---|
| WP-01 | K-Paket K-01…K-23 im Master umsetzen | `docs/management/master-weiterentwicklungsplan.md` | 2–3 T | `npm run check:docs` Exit 0; Ankerzählung unverändert; Ledger-Eintrag „Wave 0.2" | — | W0′ |
| WP-02 | Anker-Nachzug in den zwölf zitierenden Dokumenten | ADR 0012/0020/0021/0022/0023/0024, `cto-decision-file-ownership-and-adr-numbers.md`, `s2-1.0-typing-capability-matrix.md`, `plan-capacity-feeder.md`, `plan-family-sheet.md`, `plan-gate-witness-table.md`, `truth-retro-ledger.md` | 1–2 T | `grep -rn "master-weiterentwicklungsplan\.md:" docs/ \| wc -l` vor = nach; alle Anker treffen weiterhin die gemeinte Stelle | WP-01 | W0′ |
| WP-03 | Register- und Familienblatt-Pflege | `docs/plan-register.md` (genau eine Zeile), `docs/status/plan-family-sheet.md` | 0,5 T | Register enthält genau eine neue Zeile, Typ „Fach-Backlog"; `check:docs` Exit 0 | WP-01 | W0′ |
| WP-04 | Distributions-Vollzug: 6 Commits `feat/w1-distribution` → `b2b/main`; CI-Secret/Trust-Root für das Signier-Schlüsselpaar eintragen; Browserpaket-Rauchtest — Push-Teil 22.12. erledigt (b2b/main=e51ef68); Rest: Trust-Root-Eintrag (D), Store-Capture-Verlängerung; Rauchtest Browserpaket via grüne DAST-Jobs belegt | `release/`, CI-Secrets, `docs/release/signing-key-custody.md` | 1–2 T + **D** (Custody-Eintrag) | `git log --oneline b2b/main..main \| wc -l` = 0; `node skills/plan-truth-pass/templates/delivery-inventory.mjs --repo .` ohne rote Zeile; Signier-/Verify-Beweis Exit 0 | Owner-Schritt | W0′ |
| WP-05 | Doku-Drift aufräumen (README, CHANGELOG, Typing-Matrix, ADR-Nummern-Vorlage) | `README.md:37,:299`, `CHANGELOG.md:22`, `docs/plans/s2-1.0-typing-capability-matrix.md:18-23`, `docs/plans/cto-decision-file-ownership-and-adr-numbers.md:19,43` | 1 T | `npm run check:docs` Exit 0; keine widersprüchlichen SIEM-/Typing-Aussagen mehr | WP-01 | W0′ |
| WP-06 | Claim-Wortlaut angleichen (Claim 17, Typing-Claims, SIEM-Claims) | `docs/status/claim-matrix.md`, `docs/status/marketing-claim-matrix.md` | 0,5 T | Claim-Matrix-Zeile trägt Code-/Test-Beleg; `check:docs` Exit 0 | WP-01 | W0′ |
| WP-07 | Testzahlen konsolidieren | `docs/status/metrics.json` (Autorität), `docs/status/test-strategy.md`, Master §12, `executive-summary.md:85-86` | 0,5 T | `npm run check:docs` Exit 0 (Doc-Metrics-Check); eine Zahl im Master, Stand im Kopf | WP-01 | W0′ |
| WP-08 | Board-Zahl auflösen (187 ↔ 171) und „12 bereit" aufnehmen | Board (extern), `ent-plan:11,:893` | 0,5 T + **D** | Board-Export liegt vor und ist im Master mit Stand zitiert | Owner-Zugriff | W0′ |

### 7.2 W1′ — Gate-Schließung (Priorität 1 der Code-Arbeit)

| ID | Ziel | Touchpoints | Aufwand | DoD / Nachweis | Abhängig von | Wave |
|---|---|---|---|---|---|---|
| WP-09 | **GA2 MCP schließen**: Owner-E2E (Phase G), Deny-Schwelle, `pgscan` als signiertes Binary, Codex-Hook | `mcp-server/src/hook/`, `scripts/mcp-tarball-e2e.mjs`, `release/`, `docs/release/pgscan-handover.md` | 3–4 T + **O** | R2-Evidenz (Befehl + Exit + Artefakt) für jeden der vier Punkte; `npm run test:mcp` Exit 0 | WP-04, E-19 | W1′ |
| WP-10 | **GB1/GB2 VS-Code schließen**: inkrementeller Save-Scan bis p95 <150 ms; Editor-E2E im echten Editor | `vs-plugin/src/extension.ts:297-301`, `vs-plugin/README.md:26` | 4–6 T + **O** | p95-Beleg <150 ms bei 47,6 KB **und** <300 ms bei 49,6 KB/48 Funden; E2E-Protokoll Phase G | WP-04, E-19 | W1′ |
| WP-11 | **ADR 0024 umsetzen**: Versionsgenerator (`scripts/version.js`, `npm run version:set`), Paket `packages/core`, Import-Boundary-Check, Packaging-Nachweis | `packages/core/**`, `tsconfig.{mcp,vs,gateway}.json`, `scripts/version.js` | 8–12 T | `npm run version:check` Exit 0; `npm run check:compatibility` Exit 0; `npm run test:mcp`, `test:vs`, `test:gateway`, `test:rust` Exit 0 | WP-07 | W1′ |
| WP-12 | **Stufe-A-Rest**: A1 Fixtures ≥4 Quellsysteme; A5 Round-Trip mit `# `-Marker; A7 Docs/Claims | `tools/clipboard-spike/`, `conformance/structured-paste-corpus.json`, `src/content/structured/table-redaction.ts:20-27` | 4–6 T | `node scripts/checks/check-structured-tables.js` Exit 0 **und** Round-Trip-Test mit partial/skipped-Zellen; Claim-Zeile aktualisiert | WP-06 | W1′ |
| WP-13 | **S2-Rest**: 1.5 Text-Ersetzung, 1.6 Datei-/Text-DnD **inklusive Tabellen-Parität**, 1.9 Policy/Settings/Audit, 1.10 Testmatrix, 1.11 Rollout/CWS | `src/content/paste-interceptor.ts` (`handleDrop`), `src/content/send-gate.ts`, `src/shared/managed-policy.ts`, `src/shared/constants.ts` | 7–10 PW | Claims `drop-tables-parity` und `file-image-drop` wechseln auf „verified present"; `npm test` Exit 0; `npm run check:permissions` Exit 0 | WP-01, E-05 | W1′ |
| WP-14 | **S3-Rest**: Extension-Settings-/Status-UI für SIEM (ohne Secrets) + `GET_SIEM_STATUS`/`VALIDATE_SIEM_CONFIG` anbinden; Managed-Policy-Schema um `endpoint`/`authToken` für SIEM bereinigen | `src/shared/managed-policy.ts:246-287,:454-457`, `schemas/managed-policy.json`, `src/shared/message-types.ts:427,445`, `src/options/**` | 3–5 T | `cd native-messaging-host && go test -count=1 ./...` Exit 0 (siem 47 PASS); Schema enthält keine SIEM-Credentials mehr; `check:privacy-boundary` Exit 0 | E-06 | W1′ |
| WP-15 | **Gateway-Arbeitsstand versionieren** (uncommittete Änderungen) | `bifrost-plugin/main.go`, `gateway-service/src/{audit-emitter,server}.ts`, `gateway-service/src/company-pack.ts` | 0,5 T | `git status` ohne uncommittete Gateway-Änderungen; `npm run test:gateway` Exit 0 | — | W1′ |

**Reihenfolge innerhalb W1′ (Nachbesserung 2026-12-23):** WP-04-Rest (Trust-Root, Owner) → WP-09/WP-10 (GA2/GB2 — geben Kanal-Slots nach ADR 0023 frei) → WP-12 (Stufe-A-Rest, schließt B-01) → WP-13 (S2-Rest inkl. DnD-Parität) → WP-14 (S3-Rest, 3–5 T, parallel zur WP-13-Scheibe möglich) → WP-11 (ADR 0024/Generator zuletzt — größtes Paket, blockiert kein vorheriges Gate).

### 7.3 W2′ — Pilot-Vollzug

| ID | Ziel | Touchpoints | Aufwand | DoD / Nachweis | Abhängig von | Wave |
|---|---|---|---|---|---|---|
| WP-16 | **SIEM-Pilot**: vier Evidenzrollen nach `siem-pilot.md` §8 unterzeichnen lassen | `docs/security/siem-pilot.md`, `docs/security/dpo-review-package.md` | 3–5 T + **O** | Vier Signaturen; Kundenpilot-Nachweis in `claim-matrix.md:63` von „ausstehend" auf belegt | E-06, E-11, WP-14 | W2′ |
| WP-17 | **MCP A3 produktiv**: Remote-MCP über Streamable-HTTP, OAuth 2.1, EU-Hosting | `mcp-server/src/server.ts:599-602`, `mcp-server/src/enterprise.ts` | 8–12 T | End-to-End-Lauf gegen echten Remote-MCP mit OAuth; AVV/EU-Hosting als Vorbedingung dokumentiert | E-10, E-03 | W2′ |
| WP-18 | **Gateway P1-Härtung**: SLO/Alerting/On-Call, Upgrade-/ABI-Tests, SBOM/Signierung, Security-Review, Policy-Compiler laufzeitverdrahten, KMS-Adapter, Cache-Isolation | `gateway-service/src/{policy-compiler,vault,server}.ts`, `gateway-service/adapters/litellm/spike/`, `.github/workflows/bifrost-plugin-matrix.yml` | 10–15 T | `npm run bench:gateway-ner`, `npm run conformance:gateway`, `npm run test:litellm` Exit 0; Nightly-Lauf grün; `npm run sbom` Exit 0 | WP-15, E-02 | W2′ |

### 7.4 W3′ — Konsole (nur nach ADR-Annahme)

| ID | Ziel | Touchpoints | Aufwand | DoD / Nachweis | Abhängig von | Wave |
|---|---|---|---|---|---|---|
| WP-19 | **ADR 0022 annehmen** und OIDC real anbinden (Authorization Code + PKCE) | `docs/adr/0022-administration-console.md:5`, `src/console-api/oidc.ts`, `src/console-api/auth.ts` | 0,5 T + **D** | ADR-Status „Angenommen"; Login gegen echten Provider getestet; `npm test` (13 Suiten/210 Tests) und `node --test console-web` (15 Tests) grün | E-07, E-08 | W3′ |
| WP-20 | **Publisher**: `console-signer` ergänzen, Publish von 503 auf echte Signatur bringen | `src/console-api/signer.ts:69-135`, `native-messaging-host` | 4–6 T | Publish liefert signierten Policy-Bundle; `npm run admin:smoke` Exit 0 | WP-19 | W3′ |
| WP-21 | **Audit-Hash-Kette** und Verifikation anschließen | `src/console-api/audit.ts:1-118`, `scripts/audit-verify.js` | 4–6 T | `npm run audit:verify` Exit 0 gegen manipulierten Log (Negativtest); Verkettung im Audit-View sichtbar | WP-19 | W3′ |
| WP-22 | **Fleet-Import** `status.json` | `src/console-api/routes.ts:45-46,:192`, `src/shared/fleet-status.ts`, `src/background/fleet-status.ts` | 3–4 T | Import einer realen `status.json`; Negativtest gegen manipulierte Datei | WP-19 | W3′ |
| WP-23 | **Konsole-UI** (deutsch, WCAG 2.2 AA) | `console-web/src/**` | 8–12 T | `npm run check:svelte` Exit 0; `node --test console-web` grün; Accessibility-Audit-Ergebnis im Ledger | WP-19…WP-22 | W3′ |

### 7.5 W4′ — Typing-Ausbau, KI Blocker, Reporting

| ID | Ziel | Touchpoints | Aufwand | DoD / Nachweis | Abhängig von | Wave |
|---|---|---|---|---|---|---|
| WP-24 | Rich-Editor-Adapter (1.7) | `src/content/composer-observer.ts`, `src/content/typing-review.ts` | 4–6 T | Adapter-Testmatrix; `npm test` Exit 0 | WP-13 | W4′ |
| WP-25 | **KI Blocker**: ADR 0025 schreiben, Extension-Verdrahtung in vier kleinen PRs, Interstitial, `declarativeNetRequest`-Permission, NMH-Envelope | `src/shared/ai-site-shield/**`, `manifest.json`, `manifest.enterprise.json`, `native-messaging-host/protocol.go:27-87` | 10–14 T + **D** | ADR 0025 angenommen; `npm run check:permissions` Exit 0; CWS-Store-Status dokumentiert | E-09, E-14 | W4′ |
| WP-26 | Registry-Dienst (Postgres + Crawler), signierter Manifest-Transport, Canary 1/10/100, Rollback-Drill <30 min, Vier-Augen | `packs/ai-site-shield/seed.json`, neuer Registry-Dienst, `schemas/ai-site-shield-registry.schema.json` | 12–16 T | Canary-Protokoll; Drill-Bericht mit RTO <30 min; Reviewer ≠ Signer belegt | WP-25 | W4′ |
| WP-27 | **Reporting**: ε-Katalog angleichen, Retention implementieren, Telemetrie-Anbindung je Variante, Aggregations-Server, Verwaltungs-UI | `src/shared/reporting/**`, `docs/management/management-reporting-katalog.md`, Konsole | 6–8 T | Schema enthält Retention; ε-Werte deckungsgleich Code ↔ Katalog; kein Rohwert verlässt das Gerät (Privacy-Boundary-Check grün) | E-11, WP-23 | W4′ |

### 7.6 W5′ — konditional (nur auf Owner-Votum)

Stufe B (Word/HTML-Dokumente, B1–B5) · MSIX-Paketierung · Mandantenfähigkeit/Partner (A10, J5) · ISO-Programm (Stufe 1) · JetBrains (Startbedingung ≥2 Design-Partner-Commits) · macOS/Linux · C-1 PDF-Vorprüfung · C-2 Datei-Interceptor.

---

## 8. Gate- und Nachweismatrix

Ein Gate gilt nur mit externem Zeugen (LOI/NDA/Konversion/CI-Lauf); eine Eigentümerdeklaration ist **selbstdeklariert** und kein Zeuge (`docs/status/plan-gate-witness-table.md:4-5`). Nachweisform nach R2: **Befehl + Exit-Status + Artefakt**.

| Strang | Gate | Nachweisinstrument | Status (2026-12-22) | WP |
|---|---|---|---|---|
| S1 Stufe A | ADR 0012 angenommen | `docs/adr/0012-structured-paste-detection.md:4` | ✅ erfüllt | — |
| | Capabilities „verified present" | `node scripts/checks/check-capability-claims.js` → `docs/status/capability-matrix.md` | ✅ 22 Claims, 0 drifted | — |
| | Ausführbares Gate | `node scripts/checks/check-structured-tables.js` (Exit 0) | ✅ | — |
| | A1/A5 Rest | Konformitätskorpus + Round-Trip-Test | 🔴 offen | WP-12 |
| S2 Typing | ADR 0020 angenommen, Default off | `docs/adr/0020-typing-review.md:4`, `src/shared/constants.ts:126` | ✅ (Modell entschieden, Rollout offen) | — |
| | Verhaltens-E2E | `docs/plans/s2-1.0-typing-capability-matrix.md` | 🟡 veraltet (2026-12-14) | WP-13 |
| | Drop-Parität/Datei-Drop | Claims `drop-tables-parity`, `file-image-drop` | 🔴 absent | WP-13 |
| S3 SIEM | ADR 0021, Go-Suite | `cd native-messaging-host && go test -count=1 ./...` → 216 PASS, `-v ./siem` → 47 PASS | ✅ | — |
| | Custody-Schema | `src/shared/managed-policy.ts:246-287`, `schemas/managed-policy.json` | 🔴 Widerspruch | WP-14 |
| | Pilot | `docs/security/siem-pilot.md` (4 Rollen) | 🔴 offen | WP-16 |
| S4 Konsole | ADR 0022 | `docs/adr/0022-administration-console.md:5` | 🔴 „Vorgeschlagen" | WP-19 |
| | Kern-Rudiment | `capability-matrix.md` console-dirs; 13 Suiten/210 Tests + 15 node-Tests | ✅ | — |
| | RBAC/Vier-Augen | `src/console-core/authz.ts:129-174` | ✅ (im Master fälschlich als offen geführt) | — |
| | Audit-Hash-Kette, Publisher, Fleet | `console-api/{audit,signer}.ts`, `routes.ts:192` | 🔴 absent | WP-20…22 |
| | Pen-Test | externer Bericht | 🔴 offen | E-12 |
| S9 V2 MCP | G0/G1 | `docs/adr/0019-eigentuemererklaerung-g0-g1.md` | 🟡 selbstdeklariert, kein externer Zeuge | E-17 |
| | GA2 | `docs/status/mcp-server-a1-status.md`, Owner-Testplan Phase G | 🔴 offen (Owner-E2E, Deny-Schwelle, pgscan-Signierung, Codex-Hook) | WP-09 |
| S9 V3 VS Code | GB1 | p95 <150 ms (`vs-plugin/README.md:26`) | 🔴 verfehlt | WP-10 |
| | GB2 | Editor-E2E (Phase G) | 🔴 offen | WP-10 |
| S9 V4 Gateway | G2/G3 | `docs/status/gateway-evidence-ledger.md`; G3 = Release-Kriterium | 🔴 offen | WP-18 |
| | P1-Härtung | `npm run bench:gateway-ner`, `conformance:gateway`, `test:litellm`, `npm run sbom` | 🔴 offen | WP-18 |
| KI Blocker | ADR 0025 | `docs/adr/` — Datei fehlt | 🔴 Blocker | WP-25 |
| | Fundament | `tests/shared/ai-site-shield/` (7 Suiten), `packs/ai-site-shield/seed.json` (35 Einträge) | ✅ P0 | — |
| | Canary/Drill/Vier-Augen | `docs/management/development-plans-open-limits.md` §6 | 🔴 offen | WP-26 |
| Reporting | Engine | `tests/shared/reporting/`, `schemas/management-report.schema.json` | ✅ | — |
| | Betrieb | Telemetrie, Server, DPIA | 🔴 offen | WP-27 |
| Querschnitt | Signier-Schlüssel | `docs/release/signing-key-custody.md`, `PG_RULES_SIGNING_KEY`/`PG_RULES_PUBLIC_KEY` | 🟡 Paar vorhanden, Trust-Root-Eintrag offen | WP-04 |
| | Distribution | `node skills/plan-truth-pass/templates/delivery-inventory.mjs --repo .` | 🟡 gepusht 22.12. (b2b/main=e51ef68); Upload-Quota-Abbuchung/Rerun 23.12. offen; Trust-Root-Eintrag 🧭 | WP-04 |
| | Doku-Wahrheit | `npm run check:docs` | ✅ (Chain Exit 0) | WP-01…WP-07 |

---

## 9. Entscheidungsvorlage für den Eigentümer

Jede Zeile: Frage · Optionen mit Risiko · Empfehlung · No-Regret (ohne Freigabe machbar) · Blocker · Signaturort · Zeitpunkt.

| ID | Frage | Optionen / Risiko | Empfehlung | No-Regret | Blocker | Signaturort | Zeitpunkt |
|---|---|---|---|---|---|---|---|
| **E-01** | C-2 Datei-Interceptor: Pivot? | A) Negativabgrenzung bestätigen (Chancenverlust) · B) Pivot mit eigener ADR (2–3 Monate, bindet 2–3 Quartale Feeder) · C) vertagen bis Tenant-Nachfrage | **A**, Wiedervorlage im Quartalsreview | Trigger C-1 (Tenant-Nachfrage + pdf.js-Go/No-Go) schriftlich festhalten | ein Ja verdrängt S9/S4/KI-Blocker | neue ADR-Nummer (CTO vergibt; **nicht** 0013) | vor jeder Diskussion um Stufe C |
| **E-02** | M1 Lizenzmodell | A) signierte Lizenzstufe (koppelt an Key-Custody) · B) Build-Variante (existiert, distributionelle Sperre) · C) Vertragsbasis ohne Sperre (Fork-/Reseller-Exposure) | **B + C**, A nur bei Missbrauchsfall | Lizenz-Durchsetzungs-ADR entwerfen; Lizenz-Boundary-Map | **jeder Partner-/ISP-Vertrag**; Publish-Preismodell | neue ADR | vor erstem Partnervertrag |
| **E-03** | Kanal-Slot (Ein-Stream) | A) ADR-0023-konform: V2 bis GA2, V3 danach (V3-Bestand liegt brach) · B) Owner-Go 11.12. als Umordnung (bricht die Regel ohne ADR-Änderung) · C) V4 vor V3 (G3 ist Release-Kriterium) | **A** + Auslegung der ADR-0023-Punkte 2 und 3 | GA2/GB2-Evidenz sammeln; Quartalsreview terminieren | Aktivierung von V3, Marketplace-Publish | ADR-0023-Änderung | vor jeder S9-Aktivierung |
| **E-04** | MSIX | A) offen bis MSI-Felderfahrung · B) jetzt parallel (dritter Paketierweg) · C) verwerfen | **A**, an Pilotkoppeln | MSI-Feldnotizen aus Owner-Testplan Phase C sammeln | nichts | §7-Doku | nach erstem Piloten |
| **E-05** | Typing-Modell / Rollout | Modell ist entschieden (ADR 0020). Offen: A) opt-in lassen (Sicherheitsgewinn bleibt aus) · B) gestaffelter Rollout mit CWS-Einreichung (Review-Laufzeit, Beschwerden) · C) sofort default-on | **B** nach Schließen von 1.5/1.6/1.9/1.10 | Typing-Claims neu belegen; Restrisiko-ADR-Negativzusage pflegen | CWS-Review-Vorlauf | ADR 0020 + Claim-Matrix | vor W4′ |
| **E-06** | mTLS-Custody | Pilot-Fall ist entschieden (ADR 0021: Datei + ACL). Offen: A) bestätigen, HSM-Paket später · B) HSM sofort (Hardware ohne Kunde) | **A** | Custody-Doku und Evidenz-Signaturen sammeln | Bank-Abschluss; Kundenpilot | ADR 0021 + eigene HSM-ADR | vor Pilotstart |
| **E-07** | Konsole-Hosting | A) kundengehostet, single-tenant (Kunde braucht IdP + Betrieb) · B) lokale Single-Admin-Pilotvariante (kein Vier-Augen-Claim) · C) SaaS/Multi-Tenant (Isolation unbelegt) | **A**, B nur als deklarierter Pilot | **ADR 0022 annehmen** | jedes W3′-Code | ADR 0022 | vor W3′ |
| **E-08** | Konsole-Auth | A) OIDC Authorization Code + PKCE gegen Kunden-IdP · B) OS-Benutzer/lokale Rollen (keine echten Identitäten → Vier-Augen nicht haltbar) | **A** | O1–O12-Liste als Entscheidungsqueue führen | wie E-07 | ADR 0022 | vor W3′-Backend |
| **E-09** | CWS-Enterprise-Build | A) off-store (MSI/Intune/Offline; `nativeMessaging` + `https://*/*` nie einreichen) · B) einreichen (Manual-Review, Datenschutzerklärung) | **A** als Owner-Beschluss; §9.8 streichen | `npm run check:permissions` + CSP-Invariantentest halten die Grenze maschinell | betrifft S2-Rollout und KI-Blocker-DNR | §9-Streichung + Release-Doku | sofort, vor jeder Enterprise-Distribution |
| **E-10** | AVV/DPA/EU-Hosting | A) Rechtspaket jetzt beauftragen (6–8 Wochen Vorlauf) · B) erst beim ersten Kunden (Abschluss-Blockade im Verkaufsmoment) · C) eigenes SaaS (kippt E-07, neue DPIA) | **A** | AVV/DPA-Entwurf; EU-Hosting-Anforderungen je Kanal dokumentieren | Enterprise-Abschluss, A3, G3 | Rechtsdokument + G3-Zeile | vor Pilotkunde |
| **E-11** | DPIA-Freigabe | A) DPO-Review jetzt mit konsolidiertem Nachtrag (Typing, mTLS, Reporting, KI-Blocker sind jünger als der Entwurf vom 26.11.) · B) warten (Blockade für G3, Reporting, Pilot) · C) Mini-DPIAs je Feature (Inkonsistenz) | **A** | Nachtrags-Entwürfe (dokumentarisch, ohne Freigabe) | G3, Reporting-Betrieb, SIEM-Pilot | DPO-Freigabevermerk auf `docs/security/dpia-draft.md` | vor Produktivsetzung V4 / Reporting-Telemetrie |
| **E-12** | Pen-Test + Whitepaper | A) jetzt für V1 + NMH, Konsole-Scope nachziehen · B) ein Test nach W3′ (verzögert den Piloten) · C) nur Whitepaper | **A**; Whitepaper parallel aus vorhandener Evidenz | Angebotsscope einholen; LGPL-Review der SBOM-Komponenten | Pilot-Commit; Konsole-Rollout | Beauftragungsnachweis + externer Bericht | vor Pilot |
| **E-13** | ISO-Reihenfolge und Tragweite | A) nur Stufe 1 (Geltungsbereich, Risikoregister, SoA) · B) Vollprogramm jetzt (5–8 FTE Eng + 2–4 GRC + 1–2 Product, 248–397 Quartale Feeder) · C) verwerfen · Kapazitätskonflikt: auch Stufe 1 (ISO27-1..12, Teilkorridor 53–90 PM) übersteigt den Solo-Feeder (3,6 PW/Q) um Größenordnungen — Stufe-1-Arbeit nur als quartalsgeschnittenes Backlog ohne Terminzusage; Personalmehrbedarf explizit ausweisen. | **A**; ISO ist Organisations-ISMS, **kein** Produktclaim; Entscheid per Eigentümermandat 2026-12-28 (Empfehlung übernommen): ISO 27001 Stufe-1 dokumentations-first (capability-truth-pass + Evidenz-Ledger als Vorleistung); Zertifikatsentscheidung an Umsatz-Gate gebunden; ISO 42001 geparkt. | Stufe-1-Dokumente abarbeiten; Plattform-/GRC-Entscheid vorbereiten | Ausschreibungsrunden | Management-Beschluss | vor Ausschreibungsrunden |
| **E-14** | ADR 0025 KI Blocker | A) ADR vor der Verdrahtung (verzögert 4 PRs) · B) erst verdrahten (neue Permission → CWS-Review ohne Entscheidung) · C) parken (Momentumverlust) | **A**; zusätzlich: DNR-Permission nur Public Build, NMH-Transport-Envelope (`company-secrets`), Registry-Dienst als eigener Betrieb | Seed-Katalog-Review; Canary-/Rollback-Metriken definieren | Schritte 8.1–8.3 | **ADR 0025** | vor den Wiring-PRs |
| **E-15** | ADR-Status-Kohärenz 0012/0020/0022 | A) Master korrigieren + 0022 annehmen · B) weiterlaufen lassen (Owner entscheidet auf falscher Basis) | **A** | Korrekturentwurf gegen `capability-matrix.md` | Glaubwürdigkeit der gesamten Vorlage | Master + ADR 0022 | sofort, vor dieser Freigabe |
| **E-16** | M1-Vorlauf vor Partnervertrag | A) harte Regel: kein Partner-/ISP-Vertrag ohne M1-Entscheid + Durchsetzungs-ADR · B) Vertrag zuerst (Lücken, Reseller ohne Durchsetzung) | **A** als verbindliche Sequenzregel | Mandanten-Scoping-Design-Sketch | M3/ISP-Gespräche, Konsole 3.9 | Regelvermerk im Master/Register + Lizenz-ADR | vor M3/ISP |
| **E-17** | Gate-/Checkpoint-Daten | alle Kill-Kalender = „Lücke"; 2027-01-31 ist Vorschlag | Quartalsreview-Termin + K1-Datum festlegen | Zeugentabelle fortschreiben (LOI/NDA/Konversion/CI-Lauf) | — | ADR 0023-Kadenz | sofort |
| **E-18** | Distributions-Vollzug | Push + Trust-Root + Rauchtest + Store-Capture | Push-Teil 22.12. erledigt; Rest sofort: Trust-Root-Eintrag + Store-Capture (Owner) | — | alles Sichtbare | Owner-Schritt | sofort |
| **E-19** | Publish-Entscheide V2/V3 | npm-Publisher/Naming, VS-Marketplace-ID, Supportzusage, NER im Erst-Release, Zertifizierungsstrategie | Vorlagen ausfüllen; ohne sie kein GA2/GB2-Abschluss | `docs/strategy/publish-decision-templates.md` ist entscheidungsfertig | GA2, GB2 | Owner | vor GA2/GB2 |
| **E-20** | Vorstandsskill-Partnerübergabe | Paket 1.0.0 gebaut/geprüft, keine Übergabe | Partnerliste/NDA freigeben (unabhängiger Schnellgewinn) | — | — | Partner | unabhängig |
| **E-21** | Datei-Eigentums-Vorlage | CTO-Vorlage ist Status „Offen", Unterschrift leer, wurde de facto angewendet | nachträglich unterzeichnen **oder** CODEOWNERS anlegen | Übergabe-PR-Nachweis nachtragen | Parallelisierungsregel S1∥S2 | signierte Vorlage/CODEOWNERS | vor W1′-Ende |

**Diese Woche entscheidbar, ohne weitere Analyse:** E-18, E-15, E-14, E-17, E-09, E-01, E-02/E-16.

---

## 10. Risiken und Gegenmaßnahmen

| # | Risiko | Wirkung × W. | Gegenmaßnahme mit Nachweis |
|---|---|---|---|
| R1 | Plan-Ist-Drift: der Owner plant auf veralteter Basis | hoch × eingetreten | K-Paket (WP-01/02) + generierte Capability-Matrix als einzige Statusquelle; `check:docs` Exit 0 |
| R2 | Aufwandsstreuung / Feeder-Überlast | hoch × hoch | Quartalsscheiben ≤3,6 PW; Überschuss explizit zurückgestellt; genau eine Zeitachse im Register |
| R3 | Scope-Creep Richtung C-2 | hoch × mittel | E-01 (A); negative Abgrenzung; Claim-Wort-Gate in `check-docs.js` |
| R4 | Claim-Drift (Claim 17, Typing, SIEM) | mittel × eingetreten | WP-06; Beförderung nur mit R2-Evidenz; `check:docs`-Kette inkl. Claims-Diff |
| R5 | Keine externen Zeugen für Pilot-Commits (G0/G1 selbstdeklariert) | hoch × mittel | E-17 Quartalsreview; Zeugentabelle je Quartal fortschreiben |
| R6 | Fehlendes AVV/DPIA blockiert Abschluss, A3, V4-Release, Reporting-Betrieb | hoch × mittel | E-10/E-11 jetzt beauftragen (externe Vorlaufzeit) |
| R7 | Board-Drift: Fortschrittszahl gegen Auslieferungsstand | mittel × eingetreten | WP-08; Delivery-Inventur ohne rote Zeile als Voraussetzung jeder Welle |
| R8 | Absorptionsrisiko Azure (Stream I) | mittel × mittel | I0 bleibt geschlossen; keine Stream-I-Arbeit ohne Partner-Commit |
| R9 | ISO als Produkt missverstanden | hoch × mittel | E-13 nur Stufe 1; Wort-Gate verbietet Zertifizierungsclaims; ISO = Organisation |
| R10 | Parallelisierung ohne signierte Eigentumsregel | mittel × mittel | E-21; `message-router.ts`-Ownership nachtragen |
| R11 | Geteilte Schreibziele (Manifest, Envelope, `message-router.ts`, pgscan-Dopplung) | hoch × mittel | Konfliktmatrix §11 als Ownership-Anhang; ADR-0024-Schritte; `check:permissions` nach jeder Manifest-Änderung |
| R12 | Store-/CWS-Blindflug (Status-Capture abgelaufen) | mittel × eingetreten | WP-04 Capture erneuern; `check-store-status.js` in `check:docs` |
| R13 | Versions-/Artefakt-Drift (7 Versionswerte, unsignierte Tarballs) | mittel × hoch | WP-11 Generator + `version:check`/`check:compatibility`; pgscan-Signierung als GA2-Voraussetzung |

**Kritischer Pfad:** E-18 (Push + Trust-Root) → Distribution/Claim 28 → GA2 (pgscan-Signierung, Owner-E2E) → Slot-Freigabe V3 → Marketplace-/npm-Publish. Parallel: E-10/E-11 (Recht + DPIA) → G3 → V4-Pilot. E-07/E-08 (ADR 0022) → W3′ → Pen-Test → Konsole-Rollout. E-14 (ADR 0025) → KI-Blocker-Wiring → CWS-Review. E-02/E-16 → Partnervertrag → Mandanten.

---

## 11. Konfliktmatrix Datei → Strang

● = schreibt, ○ = liest/betroffen.

| Datei / Pfad | S1 | S2 | S3 | S4 | Core/MCP | KI-Blocker | Reporting | Auflösung |
|---|---|---|---|---|---|---|---|---|
| `src/content/paste-interceptor.ts` | ● | ● nach Übergabe | — | — | — | ○ | — | S1 bis Merge, dann S2; Übergabe ist faktisch erfolgt, **Signatur fehlt** (E-21) |
| `src/content/content-script.ts` | ● | ● `:707`, `:797` | — | — | — | ● (DNR/Interstitial) | ○ (Telemetrie-Hooks) | KI-Blocker-Wiring erst nach ADR 0025 und eigenem Ownership-Eintrag |
| `src/content/review-overlay-controller.ts`, `src/ui/overlay/**` | ● | ○ (Preview) | — | — | — | ○ (Interstitial) | — | Overlay-Änderungen erst nach Übergabe |
| `src/background/message-router.ts` | ● | ● (Audit Typing/Paste) | ○ | — | — | — | ○ | **heute ungeklärt** — Ownership nachtragen (E-21) |
| `manifest.json`, `manifest.enterprise.json` | — | ○ (1.11) | ● | — | — | ● (`declarativeNetRequest` + Interstitial fehlen) | — | heißester CWS-Punkt; `check:permissions` + CSP-Invariantentest |
| `native-messaging-host/` (Envelope, `protocol.go`, `install.ps1`) | — | — | ● `siem/*` | ○ Fleet | — | ● Manifest-Transport | — | Envelope strikt `company-secrets` → eigenes Paket oder Host-Erweiterung (ADR 0025) |
| `src/shared/managed-policy.ts` + Schema | ○ | ● (1.9) | ● (SIEM-Block) | ○ | — | ● (Namespace fertig) | ○ | additive Schema-Änderungen; S2-1.9 und S3-Custody zusammenfassen |
| `src/shared/rule-lifecycle.ts`, `admin-policy.ts`, `signed-policy.ts`, `scripts/admin-cli.ts` | — | — | — | ● Core-Extraktion | ● ADR 0024 | — | — | erst Core-Paketierung, dann Konsole-Client — sonst zwei Wahrheiten |
| `crate/`, `src/offscreen/wasm-bridge.ts` | ● `detect_company_cells` | — | — | — | ● `pgscan`/Versionierung | — | — | ADR 0024: ein `pgscan`, Node-Shim entfernen, Contract-Tests beidseitig |
| `mcp-server/src/` | — | — | — | — | ● V2 + Core-Heimat (bidirektionale Deps) | ○ | ○ | ADR-0024-Extraktion ist Voraussetzung für S0.2 und entlastet alle Kanäle |
| `src/shared/reporting/` + Schema | — | — | — | ○ Konsole-UI | ○ Telemetrie | ○ Metrik | ● | nächste Schreiber sind die Produkte → eigener Ownership-Eintrag |

---

## 12. Verifikationsprotokoll

Vor jedem Abschluss eines Arbeitspakets. Alle Kommandos aus dem Repository-Root, Exit 0 = bestanden.

**Doku- und Wahrheitslage**
```bash
npm run check:docs            # Kette inkl. Capability-Claims-Diff, Doc-Metrics, Doc-IDs
node scripts/checks/check-capability-claims.js
git grep -n "master-weiterentwicklungsplan\.md:" -- docs | wc -l   # Ankerzählung (vor/nach K-Paket identisch)
node skills/plan-truth-pass/templates/delivery-inventory.mjs --repo .
git log --oneline b2b/main..main | wc -l                          # muss 0 sein
```

**Produkt- und Testlage**
```bash
npm test
npm run test:coverage
npm run test:rust
npm run test:mcp
npm run test:vs
npm run test:gateway
npm run test:litellm
npm run test:e2e:harness
npm run test:test6
(cd native-messaging-host && go test -count=1 ./... && go test -count=1 -v ./siem)
npm run bench:openpii
npm run bench:gateway-ner && npm run conformance:gateway
npm run audit:verify
npm run rules:validate
npm run version:check && npm run check:compatibility
npm run check:permissions
npm run check:privacy-boundary
npm run check:company-packs
npm run check:company-concepts
npm run check:svelte
npm run check:extension-id
npm run check:supply-chain && npm run check:keys
npm run lint && npx tsc --noEmit
npm run validate:ci
```

**Verpackung, Build, Übergabe**
```bash
npm run build:wasm && npm run build:ext && npm run build:ext:enterprise
npm run build:enterprise
npm run build:admin && npm run admin:smoke
npm run package:offline-bundle
npm run package:vs
npm run sbom
npm run test:report     # TEST_REPORT.md ist generiert, nicht handgepflegt
scripts/merge-gate.sh <PR>   # ADR 0011, Squash-Merge
```

**Stufe-A-spezifisch**
```bash
node scripts/checks/check-structured-tables.js
```

**Freigabe vor PR:** `npm run validate:ci` lokal grün; kein Force-Push auf offene PRs; Docs-only-PRs laufen nur das `docs`-Gate (≈1 Minute, CI-Budget 2.000 Minuten pro Zyklus).

---

## 13. Prüffragen an das Masterdokument (für die Freigabe-Sitzung)

Diese Fragen sind so formuliert, dass sie mit einem Beleg aus dem Repository beantwortet werden müssen. Eine Antwort ohne Beleg ist keine Antwort.

1. Welche der in §9 gelisteten Entscheidungen sind durch angenommene ADRs bereits gefallen (0012, 0020, 0021, 0023)? Welche sind echte Restfragen?
2. Stimmt jede Statuszeile §3–§7 mit der generierten Capability-Matrix übereit? Jede „geplant"-Zeile muss dagegen verteidigt werden.
3. Was ist die tatsächliche Wellenfront — die §3-Wellen oder die rote Zeile der Delivery-Inventur? Wer hat das entschieden?
4. Passt jede Welle in das gemessene Feeder-Budget (≤3,6 PW/Quartal)? Was wird bei Nichtpassen explizit zurückgestellt?
5. Welche Gates hängen ausschließlich an Eigentümerdeklaration ohne externen Zeugen, und was ist die Konsequenz, wenn sich eine Deklaration als falsch erweist?
6. Ist die Datei-Eigentums-Vorlage unterzeichnet? Wer entscheidet den `message-router.ts`-Konflikt?
7. Welcher Claim-Wortlaut ändert sich je Welle, und wer prüft den Scope-Wortlaut vor jeder externen Kommunikation?
8. Wo erzeugt die nächste Welle eine neue Store-Prüfung (DNR-Permission, Typing-Verhaltensänderung)? Ist die Off-Store-Entscheidung vorher gefallen?
9. Sind ADR 0025 (KI Blocker) und die ADR-0022-Annahme echte Blocker im Plan oder Fußnoten? Beide Stränge haben bereits Code.
10. Welche externen Vorlaufzeiten (Recht, Pen-Test, DPO, Store-Review, ISMS-Plattform) stehen auf dem kritischen Pfad, und sind sie beauftragt?
11. Für jedes Datum im Dokument: Ist es Audit-Datum, Beleg-Datum oder Plan-Datum?
12. Wer schreibt Plan-Register, Gate-Zeugentabelle und Familienblatt fort? Ohne Besitzer driftet die einzige Statusansicht.

### 13.1 Denkfehler, die dieser Plan abfangen muss

| Denkfehler | Konkrete Instanz im Repository | Fanginstrument in diesem Plan |
|---|---|---|
| „geplant" mit „umgesetzt" verwechseln | §4/§5 führen Stufe A und Typing als geplant, die Capability-Matrix führt sie als vorhanden | Statusmodell in §4; Statuskorrekturen K-01…K-23 |
| Aufwand addieren statt deckeln | 63–88 PW + 206–330 PM nebeneinander ohne Kapazitätsbezug | Feeder-Regel in §6; Scheiben ≤3,6 PW |
| Parallelisierung annehmen statt regeln | W1-Parallelität beruht auf einer **unsignierten** CTO-Vorlage | E-21; Konfliktmatrix §11 |
| Claim-Wortlaut ungeprüft übernehmen | §11 zitiert „Claim 17 GEPLANT", die Matrix führt Claim 17 als freigegeben | K-18; Claim-Pflichten in §7/§8 |
| Audit-Datum mit Beleg-Datum verwechseln | „auditiert 2026-12-22" ist ein Probe-Review, kein E2E-Lauf | R2-Regel in §8: Befehl + Exit + Artefakt |
| Board-Zahl mit Planfortschritt verwechseln | „78/187 erledigt" bei 6 ungepushten Auslieferungs-Commits | Delivery-Inventur als Vorrangregel (W0′) |
| ISO mit Produkt verwechseln | Das ISO-Programm liest sich wie eine Produkt-Roadmap; Zertifizierung ist Organisations-ISMS | E-13 Stufe 1; Claim-Verbot in `check-docs.js` |
| C-2 als „Erweiterung" rahmen | C-2 ist ein anderes Produkt mit anderem Privacy-Modell | E-01 Empfehlung A; negative Abgrenzung |
| Quellen-Stand mit Ist-Stand verwechseln | G0/G1 „erfüllt" per Deklaration, Nachweis vertraulich | Zeugentabelle in §8 (SELBSTDEKLARIERT ≠ Zeuge) |
| Deklarations-Illusion | ADR 0022 ist „Vorgeschlagen", während bereits Konsolen-Code existiert | Gate-Matrix §8 listet den ADR-Status |

---

## 14. Was dieser Plan nicht ist

- **Keine zweite Zeitachse.** Der Masterplan bleibt die Zeitachse; dieser Plan ist Fach-Backlog mit Wellenzuordnung (Register-Konvention).
- **Keine Produktentscheidung.** Preise, Kanäle, Lizenz, Zertifizierung und Datenschutz-Einordnung bleiben Owner-Akte (Abschnitt 9).
- **Keine Neupriorisierung gegen Belege.** Wo der Master recht behält (negative Abgrenzungen, konditionale Stufen, Reihenfolge der Markteintrittsschritte), steht er im Plan.
- **Keine Ersatzprüfung der Testsuites.** Belege stammen aus den Audit-Artefakten vom 2026-12-22; dieses Dokument hat keine Suite ausgeführt (Abschnitt 2, Grenzen).
- **Kein Ersatz für ADR 0022/0025.** Beide Entscheidungen sind Owner-Akte; dieser Plan schreibt sie nicht vor.

---

## 15. Freigabeblock (Eigentümer)

Ich bestätige, dass ich die Befunde (Abschnitt 3/4), die Wellenlogik (Abschnitt 6), die Arbeitspakete (Abschnitt 7) und die Entscheidungsvorlage (Abschnitt 9) geprüft habe.

| Entscheidung | Votum | Auflagen | Datum |
|---|---|---|---|
| Welle W0′ (Truth + Vollzug) freigeben | ☐ ja ☐ nein | | |
| Welle W1′ (Gate-Schließung) freigeben | ☐ ja ☐ neq | | |
| E-01 C-2 | ☐ A ☐ B ☐ C | | |
| E-02 / E-16 Lizenzmodell + Vertragssperre | ☐ B+C ☐ A ☐ C | | |
| E-03 Kanal-Slot | ☐ A ☐ B ☐ C | | |
| E-05 Typing-Rollout | ☐ A ☐ B ☐ C | | |
| E-07/E-08 Konsole (ADR 0022 annehmen) | ☐ A ☐ B | | |
| E-09 CWS off-store | ☐ A ☐ B | | |
| E-10/E-11 Rechtspaket + DPIA beauftragen | ☐ ja ☐ nein | | |
| E-12 Pen-Test + Whitepaper beauftragen | ☐ ja ☐ nein | | |
| E-13 ISO Stufe 1 | ☐ A ☐ B ☐ C | | |
| E-14 ADR 0025 vor Verdrahtung | ☐ A ☐ B ☐ C | | |
| E-17 Quartalsreview-Termin | Datum: ______ | | |
| E-18 Distributions-Vollzug | ☐ ja ☐ nein | | |

**Freigabe:** ____________________ · **Datum:** ____________ · **Auflagen/Anmerkungen:** ____________________

**Formalsignatur Eigentümer:** Name: ______, Datum: ______ (nachzutragen; operative Freigabe per Mandat 28.12. wirksam)

---

> **Naming note (2026-12-30):** Repository renamed to `andreasnahrgang/ai-browser-protect`; product
> formerly Privacy Guardrail Enterprise is now ai browser protect. Historical plan text is kept
> unchanged.
