<!-- doc-face: internal -->
# Konzept: KI-Verzeichnis- und Wrapper-Blockliste (AI Endpoint Shield)

Status: **Entwurf v2 zur Freigabe** · Autor: Principal Review · Datum: 15.12.2026
Grundlage: DOCX „AI Tool Verzeichnisse“, ADR 0025 (AI Site Shield; offen, geführt in `docs/management/development-plans-open-limits.md` §6), bestehende Auslieferungswege (Managed Policy, Company-Rule-Packs, DNR, Gateway).

## 1. Ziel und Scope

Kontinuierlich gepflegte, signierte Datenbank von KI-Verzeichnissen und KI-Wrappern, die per Extension (und optional Gateway) gesperrt oder gewarnt werden, damit Company Secrets und PII nicht an diese Oberflächen abfließen.

- **Scope:** Die Sammelverzeichnisse bündeln zusammen **mehr als 10.000 KI-Seiten und Wrapper** (Gamma.app ist einer davon). Die Registry erfasst die 25 Verzeichnis-Domains **und** die dahinter gelisteten Ziele. Verzeichnisse sind gleichzeitig Quelle des Katalogs und Ziel der Durchsetzung.
- **Durchsetzungsmodi:** Blockieren **und** Warnen sind konfigurierbar – global im Manifest, pro Tier, pro Kunde über Managed Policy. Defaults: Wrapper mit Upload/Generate = block, Verzeichnisse/Aggregatoren = warn.
- **Nicht-Ziel:** Qualitätsbewertung einzelner KI-Tools; Blockierung allgemeiner Produktivitäts- oder Rechercheseiten ohne KI-Interaktionsfläche.

## 2. Kernprinzip: Fähigkeit statt Etikett

Gesperrt wird nicht wegen des Labels „KI-Verzeichnis“, sondern wegen der Interaktionsfläche:

| Fähigkeit | Bedeutung | Default |
|---|---|---|
| `chat` | Prompt-Eingabe an ein Modell | warn/block je Tier |
| `upload` | Datei-/Bild-/Text-Upload | block |
| `generate` | Erzeugung von Inhalten | block |
| `wrapper` | fremde Modelle hinter eigener UI | block |
| `directory-readonly` | reines Listing ohne Eingabe | warn |
| `aggregator` | Meta-Verzeichnis / Rankings | warn |

Erhebung technisch (DOM-Fingerprints: `textarea[placeholder]`, `input[type=file]`, Chat-Widgets, `fetch`-Ziele), Bestätigung im Review. Reine Listen-Seiten bleiben nutzbar.

## 3. Datenmodell (Registry)

Pro Eintrag: `domain` (eTLD+1), optional `host`; `category` (`directory`/`wrapper`/`aggregator`/`assistant`/`builder`); `capabilities[]`; `riskTier` 0–2; `status` (`candidate`/`active`/`probation`/`retired`); `evidence[]` (intern); `source` (`crawl`/`submission`/`vendor`/`customer-override`); `firstSeen`, `lastVerified`, `reviewer`, `reviewTicket`, `manifestVersion`, `signature`.

Ausgeliefert werden nur `domain`, `riskTier`, `capabilities`, `validFrom`, `validUntil`, `version`, `signature` – keine Evidenz-URLs, keine Reviewer-Namen.

## 4. Quellen und Erhebung

1. **Verzeichnis-Crawl (zweimal täglich):** öffentliche Seiten der 25 Verzeichnisse, Rate-Limits, kein Login.
2. **Wrapper-Fingerprinting:** eingebettete Chat-Widgets und Modell-Endpunkte auf gelisteten Domains.
3. **Kunden-Einreichung:** Overrides über Managed Policy, nie global.
4. **Lieferanten-/Community-Feeds:** optional, Evidenzpflicht.
5. **Manuelle Meldung:** wird `candidate`.

Pipeline: Probe → Klassifikation → Review (tierabhängig) → Signierung → Canary → Flotte.

## 5. Skalierung auf >10.000 Einträge

Vollständige manuelle Prüfung ist nicht haltbar. Deshalb:

- **Automatische DOM-Probe für alle** Einträge, Ergebnis mit Zeitstempel und Hash.
- **Vier-Augen-Review nur für Tier 0/1** sowie für jede Hochstufung von Tier 2 auf block.
- **Tier 2:** ein Reviewer plus Stichproben-Audit (z. B. 5 % pro Woche).
- **Kunden-Override** als Ventil; widersprüchliche Overrides fließen als Evidenz zurück.
- **Delta-Manifeste** statt Vollisten; Domain-Hashes statt URLs, wo möglich.
- **Priorisierung** nach Traffic, Anzahl gelisteter Wrapper und gemeldeten Vorfällen.

## 6. Aktualisierung: zweimal täglich, sicher ausgeliefert

- **Registry-Crawl:** 02:00 und 14:00 UTC – Review hat vor dem Sync Zeit.
- **Client-Sync:** 06:00 und 18:00 lokale Zeit, ±90 min Jitter pro Installation.
- **Delta-Manifeste:** monoton steigende Version, `validUntil` als Ablaufschutz.
- **Staged Rollout:** 1 % → 10 % → 100 % über zwei Zyklen; automatischer Rollback auf `N-1` bei Fehlerrate über Schwelle.
- **Offline:** letztes bekanntes gutes Manifest bleibt aktiv – kein Fail-open.
- **Signatur:** `PG-SIG-1`, Signaturschlüssel getrennt vom Build-Schlüssel, Rotation dokumentiert.
- **Idempotenz:** identische Version wird nicht erneut angewendet.

## 7. Auslieferungsmodalitäten (bestehend, wiederverwendet)

| Kanal | Rolle | Zustand |
|---|---|---|
| Company-Rule-Packs via Native Messaging Host | Transport des signierten Manifests | vorhanden für Company Rules; Pack-Envelope ist strikt `company-secrets` – AI-Shield-Payload braucht eigenes Paket oder Host-Erweiterung |
| Managed Policy (`schemas/managed-policy.json`) | Namespace `aiSiteShield`, Kill-Switch, Tier-Overrides | Namespace vorhanden seit `e51eca7` (Schema + Validierung + Merge Defaults←lokal←managed, 3 Integrationstests); Normalizer `policy.ts` fertig |
| DNR-Regelsatz (Extension) | block/warn inkl. Interstitial | **nicht vorhanden** – Compiler `dnr.ts` neu; `declarativeNetRequest`-Permission und Interstitial fehlen in beiden Manifesten |
| Gateway-Service (V4) | Netzwerk-Durchsetzung außerhalb des Browsers | vorhanden |
| Lokale Allow/Blocklist | Nutzer-Override, nur Tier 1/2 | vorhanden |
| MCP/VS-Plugin | Statusanzeige, keine Durchsetzung | vorhanden |

Kein neuer Transportweg nötig.

## 8. Startliste aus dem Dokument (Verzeichnisse)

Domains exakt aus dem DOCX; „zu verifizieren“ wird erst nach Review aktiv.

| # | Verzeichnis | Domain | Tier |
|---|---|---|---|
| 1 | There's An AI For That | theresanaiforthat.com | 2 |
| 2 | Futurepedia | futurepedia.io | 2 |
| 3 | Toolify.ai | toolify.ai | 2 |
| 4 | Future Tools | futuretools.io | 2 |
| 5 | TopAI.tools | topai.tools | 2 |
| 6 | AIxploria | aixploria.com | 2 |
| 7 | Dang.ai | dang.ai | 2 |
| 8 | ToolPilot | toolpilot.ai | 2 |
| 9 | AI Tools Directory | aitoolsdirectory.com | 2 |
| 10 | Best of AI | bestofai.io | 2 |
| 11 | BigAIList | bigailist.com | 2 |
| 12 | AgentLaunch | agentlaunch.tools | 2 |
| 13 | Tooldirectory | tooldirectory.ai | 2 |
| 14 | DeekoyaAI | deekoyaai.in | 2 |
| 15 | OpenTools | open.tools | 2 |
| 16 | AI Pure | aipure.ai | 2 |
| 17 | Creati.ai | creati.ai | 2 |
| 18 | Product Hunt | producthunt.com | 2 |
| 19 | Capterra | capterra.com | 2 |
| 20 | G2 | g2.com | 2 |
| 21 | AITopTools | zu verifizieren | 2 |
| 22 | AI Parabellum | zu verifizieren | 2 |
| 23 | RankmyAI | zu verifizieren | 2 |
| 24 | AI Valley | zu verifizieren | 2 |
| 25 | The AI Library | zu verifizieren | 2 |

## 9. Wrapper-Liste

Belegt im Dokument: **gamma.app** (Builder, `generate`, Tier 1).

Seed-Kandidaten – Aktivierung nur nach DOM-Probe und Review:
Assistant: chatgpt.com, claude.ai, gemini.google.com, copilot.microsoft.com, perplexity.ai, poe.com, you.com.
Builder/Wrapper: gamma.app, cursor.com, jasper.ai, copy.ai, writesonic.com.
Bild/Video/Audio: midjourney.com, runwayml.com, elevenlabs.io.

## 10. Governance, Qualität, Aufbewahrung

- **Vier-Augen-Gate verbindlich** für Tier 0/1 und jede Manifest-Signierung; Reviewer ≠ Signer. Tier 2: ein Reviewer plus Stichproben-Audit.
- **Evidenzpflicht:** reproduzierbare Probe pro Eintrag.
- **Aufbewahrung:** Manifeste **180 Tage**, Evidenz **90 Tage**, signierte Release-Artefakte dauerhaft unveränderlich.
- **Widerspruchsweg** für Kunden, SLA 3 Werktage.
- **Metriken:** Abdeckung, False-Positive-Rate, Sync-Frische, Rollbacks, Override-Quote.

## 11. Schritt-für-Schritt-Entwicklungsplan

### P0 – Fundament (Woche 1–2, Branch von `main`)

| # | Schritt | Lieferobjekt | Abnahmekriterium |
|---|---|---|---|
| 0.1 | Registry-Schema festlegen | `schemas/ai-site-registry.json` | Schema validiert Beispieleinträge; Evidenzfelder nicht im Manifest |
| 0.2 | Manifest-Format `PG-SIG-1` definieren | Spezifikation + Beispiel | Signatur mit Testschlüssel verifizierbar |
| 0.3 | Seed-Registry anlegen | 25 Verzeichnis-Domains + gamma.app | valide, versioniert, reviewbar |
| 0.4 | Review-Tickets und Rollen | Prozessdokument | Reviewer/Signer getrennt, Tier-Regeln abgebildet |
| 0.5 | Retention umsetzen | Aufbewahrungsregeln | 180/90 Tage technisch konfiguriert |

### P1 – Erhebung und Katalog (Woche 3–5)

| # | Schritt | Lieferobjekt | Abnahmekriterium |
|---|---|---|---|
| 1.1 | Crawler für Verzeichnisse | Script + Tests | 25 Domains crawlen, Rate-Limits, kein Login |
| 1.2 | DOM-Fingerprinting | Klassifikator | erkennt chat/upload/generate an Fixtures |
| 1.3 | Katalog-Ingestion >10.000 Ziele | Registry-Import | Dedupe auf eTLD+1, Quellen-Trace |
| 1.4 | Delta-Manifest-Generator | Builder | deterministisch, idempotent, versioniert |
| 1.5 | Stichproben-Audit | Report | 5 % Tier-2-Stichprobe pro Woche |

### P2 – Auslieferung und Durchsetzung (Woche 6–7, setzt Merge von PR #267 voraus)

| # | Schritt | Lieferobjekt | Abnahmekriterium |
|---|---|---|---|
| 2.1 | Pack-Integration Native Messaging Host | Pack + Fehlercodes | Host liefert signed Manifest, PACK-Codes korrekt |
| 2.2 | Managed-Policy-Namespace `aiSiteShield` | Schema-Erweiterung | Kill-Switch und Tier-Override wirken |
| 2.3 | DNR-Regelsatz + Interstitial | Extension-Code | block/warn unterscheidbar, Tests grün |
| 2.4 | Canary-Rollout | Rollout-Skript | 1 % → 10 % → 100 %, Rollback getestet |
| 2.5 | Gateway-Feed (optional) | Gateway-Integration | Netzwerk-Durchsetzung messbar |

### P3 – GA-Betrieb (Woche 8)

| # | Schritt | Lieferobjekt | Abnahmekriterium |
|---|---|---|---|
| 3.1 | Zweimal täglicher Sync | Betrieb | 14 Tage ohne Rollback |
| 3.2 | Metriken und Dashboards | Monitoring | Abdeckung, FP-Rate, Frische sichtbar |
| 3.3 | Rollback-Drill | Drill-Report | RTO < 30 min |
| 3.4 | Kundendokumentation | Admin-Guide | Overrides, Interstitial, Widerspruch erklärt |

**Abhängigkeiten:** P0/P1 sind unabhängig von der Extension. P2 setzt den Merge von PR #267 voraus, da Pack/Host, Managed Policy und DNR nur auf dem Hardening-Branch vorhanden sind. Rust/WASM ist in dieser Umgebung nicht verifizierbar (`cargo` fehlt).

## 12. Freigabepunkte

1. Durchsetzungsgrade: Verzeichnisse warnen, Wrapper mit Upload/Generate blockieren; beide Modi pro Kunde wählbar. **(entschieden 15.12.)**
2. Tier-0-Scope: nur Wrapper mit Upload/Generate; Assistant-Oberflächen Tier 1.
3. Aufbewahrung: Manifeste 180 Tage, Evidenz 90 Tage. **(empfohlen)**
4. Vier-Augen-Gate für Tier 0/1 und Signierung; Reviewer ≠ Signer. **(empfohlen)**
5. Zeitfenster: Crawl 02:00/14:00 UTC, Sync 06:00/18:00 lokal ±90 min. **(empfohlen)**
6. P0-Start: sofort, 2 Wochen, Branch von `main`. **(empfohlen)**
