<!-- doc-face: internal -->
# Executive Summary für den CEO

## Produktsuite im Überblick (Stand 17.12.2026)

Privacy Guardrail Enterprise ist eine Produktfamilie mit gemeinsamem Erkennungskern, nicht ein einzelnes Browser-Tool. Fünf Produktlinien sind heute relevant; KI Blocker ist ein eigenes Produkt außerhalb der ADR-0017-Varianten:

### 1. Privacy Guardrail Browser-Extension (Leitvariante V1)

Die Erweiterung prüft eingefügten Text lokal im Browser, bevor er bei ChatGPT, Claude oder Gemini landet, zeigt die Funde im Review-Overlay und ersetzt sie durch typisierte Platzhalter. Dazu kommen der verschlüsselte Identity Vault (AES-256-GCM, optional OS-Schlüsselbund), ein manipulationsgeschütztes, metadata-only Prüfprotokoll (Hash-Kette, HMAC, optional SIEM-Weiterleitung), signierte Firmenregeln (Company Secrets) und zentrale Unternehmensvorgaben über Managed Policy mit Kill-Switch und drei Betriebsarten. **Status:** Public Beta, assistiv, geräte-lokal, Einfügen und Text-Drag&Drop aktiv; Eintippen nur über die optionale Typing-Review (Standard aus; ADR 0020); kein Datei-/Bild-Drag&Drop; Chrome/Edge; Enterprise-Installation nur Windows (Stufe 1). Keine Zertifizierung.

### 2. Company Secrets

Der Enterprise-Kern: Unternehmen definieren eigene Erkennungsmuster, signieren sie kryptografisch (Ed25519, Schema v2) und verteilen sie zentral über den Native Messaging Host, Intune/MSI oder ein Offline-Bündel. Der Lebenszyklus umfasst Vier-Augen-Freigabe, Schlüsselrotation, Rollback und Kill-Switch; Änderungen werden metadata-only auditiert. Die Verwaltung läuft heute über Admin-CLI und Optionskarten; eine grafische Admin-Konsole ist als separates Produkt rudimentär vorhanden (console-api/core/web, UI Login/Status-only; auditiert 2026-12-22: 13 Suiten/210 Tests + 15 node-Tests grün), der Ausbau bleibt geplant (W3). **Ehrliche Grenze:** Die Funktion ist vorhanden, aber nicht Zeile für Zeile geprüft; Vier-Augen ist auf Lebenszyklus-Ebene belegt, ohne Quorum/Multisig.

### 3. MCP Server (V2)

Ein lokaler Server für KI-Agenten und Entwicklungswerkzeuge. Er stellt vier Werkzeuge bereit (Text scannen, Dateien scannen, redigieren, Policy prüfen), liefert ausschließlich Metadaten zurück und läuft ohne Netzzugriff. Er ist **Assistenz, kein Gate**: Ein Modell kann die Werkzeuge ignorieren. Verteilung als Paket über Partner, kein öffentlicher Paket-Store. **Status:** Stufe A1 läuft, kein Release.

### 4. VS Code Extension (V3) und AI Gateway Plugin (V4)

- **VS Code Extension:** prüft Dateien beim Öffnen und Speichern, zeigt Funde mit Ein-Klick-Korrektur, registriert den MCP-Server für Copilot und bringt optionale Hooks und CI-Vorlagen mit. **Status:** Version 0.1.0, Stufen B0–B2 umgesetzt und getestet (39/39), Paket gebaut, aber nicht veröffentlicht; Feldvalidierung im echten Editor und Marketplace-Konto stehen aus.
- **AI Gateway Plugin:** eine zusätzliche Variante für Unternehmen, die LLM-Traffic über ein selbst betriebenes Gateway routen. Der Detektionsdienst läuft im Tenant-Netz, nutzt dieselbe Engine, liefert nur Metadaten und erreicht p95 ≈ 148 ms; die NER-Qualität ist noch begrenzt (OpenPII F1 49,9 %, mit Labelraum-Einschränkung). **Status:** Spike, keine Release-Zusage; G0/G1 gelten per Eigentümerdeklaration als erfüllt (ADR 0019), G3 (Recht) bleibt Release-Kriterium.

### 5. KI Blocker (intern: AI Site Shield) – das neueste Produkt

**Die Idee:** Eine kontinuierlich gepflegte, signierte Sperrliste für KI-Sammelverzeichnisse und KI-Wrapper. Statt jede KI-Seite einzeln zu bewerten, sperrt oder warnt das Produkt nach Fähigkeit – etwa wenn eine Seite Upload, Generieren oder Chat anbietet. So sollen Firmengeheimnisse und personenbezogene Daten nicht unbemerkt an solche Oberflächen abfließen. Reine Verzeichnis-Listen ohne Eingabefläche bleiben nutzbar. Kunden können über die Managed Policy Ausnahmen setzen; Administratoren sehen nur Metadaten.

**Warum es zählt:** Die Liste wächst ständig, vollständige Handprüfung skaliert nicht. Der KI Blocker macht daraus einen beherrschbaren Betriebsprozess: Crawl, Review, Signatur, Canary, Flotte, Rollback – mit Vier-Augen-Prinzip bei kritischen Einträgen.

**Status – ehrlich:** P0/P1-Fundament → Pilot → **kein GA**. Das Fundament ist gebaut und getestet: Registrierungs- und Manifest-Validierung, Fähigkeits-Fingerprint und Risikostufen, Policy-Normalisierung, Regel-Generierung (reine Logik), Canary-/Rollout-Logik, Seed-Katalog, JSON-Schema und der Managed-Policy-Namespace `aiSiteShield`. Noch nicht gebaut: die Durchsetzung im Browser (Regel-Permission, Interstitial-Seite), der Sync-Zeitplan, der Crawler-/Registry-Dienst und der signierte Manifest-Transport. ADR 0025 ist offen, geführt in `docs/management/development-plans-open-limits.md` §6.

**Nächste Schritte:** Durchsetzung in der Extension in vier kleinen Schritten; Registry-Dienst mit Postgres; signierter Manifest-Transport; Canary 1 % → 10 % → 100 %; Rollback mit 30-Minuten-Ziel; Vier-Augen-Freigabe. Governance: Manifeste 180 Tage, Evidenz 90 Tage, Widerspruchsverfahren mit 3 Werktagen SLA.

### 6. Anonymisiertes Management-Reporting (neu, Stand 17.12.2026)

**Die Idee:** Die Geschäftsführung sieht, ob die Schutzfunktionen wirken – als zusammengefasste Kennzahlen, nicht als Einzelfälle. Die Zahlen werden technisch verrauscht (Laplace), in Stufen gebündelt (Bucketing) und kleine Gruppen unterdrückt: Die k-Schwelle liegt standardmäßig bei 20, die harte Untergrenze bei 5; Zellen mit zu wenigen Fällen erscheinen nur als „<k“. Inhalte und Geräte-IDs sind ausgeschlossen; das Datenschutz-Budget ist auf 0,1 (ε) je Metrik begrenzt und im Dashboard sichtbar. Aggregate bleiben 13 Monate, Rohbeiträge gar nicht.

**Status – ehrlich:** Die Auswertungs-Engine ist gebaut und mit 23 Tests in 4 Suiten abgesichert (Gesamtsuite 2283 Tests grün, Typprüfung sauber). Ein Dashboard-Mockup (`docs/management/management-reporting-dashboard.html`) zeigt feste Karten je Metrik, Filter erst oberhalb der k-Schwelle, „<k“ für unterdrückte Zellen, keinen Drill-down und keinen Export kleiner Zellen. Noch offen: die echte Datenerhebung in den Produkten, der Aggregations-Server, die Verwaltungsoberfläche in der Konsole und die datenschutzrechtliche Freigabe (DPIA, Betriebsvereinbarung). Ein Markttermin besteht nicht.

**Warum es zählt:** Regulierte Kunden wollen die Wirkung ihres Schutzes belegen können, ohne Einblicke in einzelne Beschäftigte zu geben – genau diese Balance ist ein Verkaufsargument gegenüber Datenschutzbeauftragten und Betriebsräten.

## Company Secrets – Kernfunktion

Company Secrets ist das Herzstück der Enterprise-Auslieferung, nicht ein Zusatzfeature. Firmenregeln werden als signierte Bundles (Ed25519, Schema v2) zentral bereitgestellt und über Intune, MSI oder ein Offline-Bundle verteilt. Der Lebenszyklus ist kontrolliert: Vier-Augen-Freigabe, Schlüsselrotation, Rollback und Kill-Switch; Änderungen werden metadata-only auditiert (Hash-Kette, HMAC, optionaler SIEM-Versand), und das Paste-Gate bleibt fail-closed.

Warum es zählt: Es macht die Regeln unternehmensweit einheitlich ausrollbar und nachvollziehbar – die Voraussetzung für Enterprise-Einsatz in regulierten Umgebungen.

Wo es liegt: src/background/company-secrets-*.ts, src/shared/company-*.ts, src/offscreen (WASM Company Rules), native-messaging-host/ und cmd/sign-rules.

Dokumentationslücke: Die Funktion war in den Management-Summaries unterrepräsentiert; der Leitfaden liegt jetzt in `docs/security/company-secrets.md`.

## Status (2026-12-13)

| Variante | Status heute | Ausgeliefert? |
|---|---|---|
| V1 Browser-Extension | Public Beta, assistiv | ja (Chrome/Edge) |
| V2 MCP-Server | Entwickler-/Assistenzwerkzeug, Claude-Hook implementiert und getestet | nein, kein Release |
| V3 VS Code Extension | Gerüst B0–B2 | nein |
| V4 AI Gateway Plugin | Spike/PoC, Umsetzung per Eigentümer-Go (2026-12-11) freigegeben | nein |

Ein Release setzt die Exit-Kriterien aus `docs/strategy/release-plans-mcp-vscode-gateway.md` voraus.

## Company Secrets – Enterprise-Kern

Company Secrets sind der Enterprise-Kern von Privacy Guardrail: Unternehmen
verwalten ihre eigenen Erkennungsregeln zentral und signiert, statt sie pro
Arbeitsplatz zu konfigurieren.

- **Signierte Regel-Bundles:** Ed25519, Schema v2, mit Key-Rotation und
  Vier-Augen-Lebenszyklus.
- **Kontrollierbar:** Rollback, Kill-Switch und Flottenstatus.
- **Prüfbar:** metadata-only Audit mit Hash-Kette und HMAC; SIEM-Forwarding
  ist opt-in.
- **Auslieferbar:** Native-Messaging-Host, Intune/MSI oder Offline-Bundle.
- **Wirksam:** Firmenregeln laufen in derselben lokalen WASM-Engine wie die
  Standarderkennung; das Paste-Gate kann fail-closed konfiguriert werden.

Das ist die Funktion, die Privacy Guardrail für regulierte Unternehmen von
einer reinen Browser-Erweiterung unterscheidet.

**Stand:** 13.12.2026

## Kurzfazit

Privacy Guardrail ist eine Produktfamilie mit gemeinsamem Erkennungskern, nicht ein einzelnes Browser-Tool. Die Browser-Extension ist die Leitvariante und im Public Beta. Das AI-Gateway-Plugin ist eine zusätzliche Produktvariante für Unternehmen, deren LLM-Traffic über ein selbst betriebenes Gateway läuft – bewertet und technisch belegt, aber ohne Release-Zusage; G0 und G1 gelten per Eigentümerdeklaration als erfüllt (ADR 0019), Nachweise vertraulich beim Eigentümer. Die größte technische offene Frage ist die NER-Qualität; G3 (Recht) bleibt Release-Kriterium.

## Was das Produkt heute ist

- **V1 Browser-Extension (Leitvariante):** lokale PII-Erkennung, Review-Overlay, Platzhalter, Identity-Vault, optional signierte Firmenregeln und metadata-only Audit. Public Beta, assistives Tool, kein Compliance-Produkt und keine Zertifizierung.
- **V2 MCP-Server:** lokaler stdio-Server für Agenten und IDEs, Assistenz, kein Gate.
- **V3 VS Code-Extension:** in Entwicklung (B0–B2).
- **V4 AI-Gateway-Plugin:** Guardrail-Engine am Gateway; derzeit Spike-Stand im eigenen Repo.

ADR 0017 hält die Produktfamilie fest; keine Variante definiert allein „das Produkt".

## Wo die Gateway-Variante steht

- Lauffähiger HTTP-Detektionsdienst im eigenen Repo, der dieselbe WASM-Engine wie Extension und MCP-Host nutzt.
- Echtes NER mit dem paketierten BardsAI-Modell läuft in Node, inklusive Warmup und fail-closed Start.
- Latenz: p95 ≈ 148 ms auf dem Referenz-Benchmark (9 DE/EN-Texte inkl. 1 KiB), deutlich unter dem 300-ms-Gate.
- Presidio-kompatible Fassade dokumentiert, vertraglich getestet und auf drei Texten live verglichen (identische Offsets und Antwortform; Presidio liefert zusätzlich überlappende Funde).
- LiteLLM-Spike: Input-Masking, Streaming-Content und gestreamte Tool-Call-Argumente maskiert; Blockieren liefert HTTP 400; nicht erreichbare Guardrail liefert HTTP 500 ohne Durchlass (fail-closed). Getestet auf drei LiteLLM-Versionen, keine pauschale Kompatibilitätsaussage.
- NER-Qualität auf OpenPII: F1 49,9 %, Precision 40,3 %, Recall 65,6 %. Wichtig: Der Korpus labelt PERSON/PHONE/ORGANIZATION nicht; die 0-%-Zeilen dieser Typen sind Typraum-Mismatch, keine gemessenen Fehlschläge. Echte Schwächen sind DATE-Recall und LOCATION-Präzision.

## Markt und Zielgruppe

ICP: EU/DACH-Unternehmen ab etwa 500 Mitarbeitenden, die bereits ein selbst betriebenes AI-Gateway (zuerst LiteLLM) einsetzen und regulierte oder PII-haltige LLM-/Agenten-Traffic haben. Buyer: Platform-/LLM-Infra-Lead, Security, CISO, DPO, Betriebsrat als Veto-Partner.

Wichtig für die Positionierung: Am Gateway entfällt der Claim „device-local". Für V4 gilt „self-hosted / verlässt das Tenant-Netz nicht" – das erfordert neue Rechtsarbeit (DPIA, AVV, Betriebsrat).

## Risiken

- **Nachfrage:** G0 und G1 gelten per Eigentümerdeklaration als erfüllt (ADR 0019), die Nachweise sind vertraulich beim Eigentümer. Das Outreach-Paket ist vorbereitet, aber nicht versendet.
- **Qualität:** NER-Präzision und Negativbeispiele sind noch nicht pilotwürdig belegt; der Labelraum des Benchmarks passt nicht vollständig zu unseren Typen.
- **Recht:** Tenant-Netz-Claim, DPIA, AVV und Betriebsrat sind ungeklärt.
- **Wettbewerb:** Presidio ist etabliert; unser Mehrwert (EU-Entities, signierte Regeln, Audit) muss am Gateway erst belegt werden.
- **Zertifizierung:** Es gibt keine. Partner und Beschaffung werden das fragen.

## Was jetzt zu entscheiden ist

1. **G0:** Gilt per Eigentümerdeklaration als erfüllt (ADR 0019), Nachweise vertraulich beim Eigentümer. Offen bleibt, ob und wann wir aktiv Design-Partner ansprechen (Kandidaten aus bestehenden Kundenbeziehungen).
2. **Preis-/Lizenzmodell:** noch offen.
3. **NER-Standardmodell:** noch offen.
4. **Zertifizierungsstrategie:** noch offen; heute nicht vorhanden.
5. **Betriebsmodell:** Entscheidung D3 ist Kundenbetrieb; ein Managed Service käme frühestens nach den dafür nötigen Kontrollen.

## Nächste 90 Tage

- Design-Partner-Kontakte versenden (G0 ist per Eigentümerdeklaration erfüllt, ADR 0019).
- NER-Qualität auf einem Korpus mit PERSON/ORG/PHONE-Labels messen und per-Entity-Schwellen validieren.
- Presidio-Benchmark vertiefen und LiteLLM-Lasttest abschließen.
- Erst danach Adapter-Produktisierung; Vault/Round-Trip per Eigentümerdeklaration freigegeben (ADR 0019).

## Was wir nicht behaupten

Nicht zertifiziert, nicht konform, nicht non-bypassable, nicht „jeder LLM-Aufruf", nicht device-local für die Gateway-Variante, nicht „Presidio-kompatibel" ohne Oberflächen-Qualifier, nicht „LiteLLM-kompatibel" ohne Versionsangabe.

Belege: `docs/status/gateway-evidence-ledger.md`, `docs/status/gateway-ner-quality.md`, `docs/developer/gateway-presidio-compatibility.md`, `gateway-service/adapters/litellm/spike/VERSION-MATRIX.md`.

## Weiterentwicklung: Zielgruppen, Empfehlungen und Aufwand

Zusammengeführt aus `executive-summary-weiterentwicklung-ceo.md` (Stand 2026-12-11). Basis: `docs/management/master-weiterentwicklungsplan.md` (Masterdokument Weiterentwicklung, v0.6.0). Charakter: Empfehlungen, keine Beschlüsse; nach außen nur als „geplant“ kommunizierbar (Claim-Disziplin).

### Lage in drei Sätzen

Privacy Guardrail ist eine Produktfamilie mit gemeinsamem Erkennungskern (ADR 0017); Leitvariante ist die Browser-Erweiterung V1 (v0.6.0, Public Beta), die das versehentliche Einfügen sensibler Daten in KI-Chats lokal im Browser verhindert. Kernfunktionen stehen; die nächste Phase ist bewusst **Betrieb & Integration**, nicht neue Erkennung. Die Gateway-Variante V4 ist als Spike umgesetzt, ohne Release-Zusage: Der Detektionsdienst läuft im Tenant-Netz als Spike; G0 und G1 gelten per Eigentümerdeklaration als erfüllt (ADR 0019). Bis zur Pilotreife der Leitvariante sind es parallel laufend **~6–8 Wochen**; die Taktgeber sind Rechtspaket, Pen-Test und ISO-Vorbereitung — nicht die Technik.

### Empfohlene zukünftige Zielgruppen

| # | Zielgruppe | Was sie kauft (Ausbaustufe) | Warum sie jetzt relevant ist | Status |
|---|---|---|---|---|
| Z1 | **Bestandskern: Enterprise-Nutzer mit Daten-/Controlling-Alltag** | Strukturierte Inhalte: Stufe A Excel (2–3 Wo), Stufe B Word (2–4 Wo) | Zell-/Blockgrenzen = präzisere Erkennung = weniger Fehlalarme = täglich sichtbarer Wert; erste Priorität | geplant, Welle 1 |
| Z2 | **Regulierte Unternehmen: Banken, Behörden, KRITIS** | SIEM-mTLS (4–6 PW), Vorfallprozess, ISO-Vorbereitung | Höchste Zahlungsbereitschaft, aber härteste Eintrittskarten: SIEM-Anbindung und Pen-Test sind Voraussetzung für diese Pilots | geplant, Welle 2 |
| Z3 | **Konzerne mit bestehender DLP/SIEM-Landschaft (Microsoft-first: Purview/Sentinel)** | Anbindungen: Policy-Mapper, Identitätsadapter, SIEM-Konnektoren (INT-1/3/4/6) | „Konzerne kaufen Anschlüsse, keine Bausätze“ — aber Aufwand hoch; nur bei Pilot-/Ausschreibungsdruck reaktivieren | geparkt |
| Z4 | **Öffentliche Hand + internationale Kunden (Horizont 2027)** | UI DE/EN, WCAG 2.2 AA, ISO 27001 → 42001 | In ~½ der Ausschreibungen ist ein undokumentiertes ISMS Ausschlusskriterium; Barriere-Arbeit zahlt sich erst später aus | geplant (Rahmen) |
| Z5 | **Entwicklungs- und Platform-Teams (neue Kanäle: MCP-Server V2, IDE-Plugin V3, AI-Gateway V4)** | Beratung/Integration statt Endgeräte-DLP; Gateway als zentrale Prüfung im Tenant | Wachsender Markt; V2/V3 haben Pilot-Zusagen (Kill-Kalender per ADR 0016 aufgehoben), V4 ist als Spike umgesetzt, ohne Release-Zusage, G0/G1 per Eigentümerdeklaration erfüllt (ADR 0019); ein Stream gleichzeitig | konditional (V4: G0/G1 per ADR 0019 erfüllt) |
| Z6 | **Vertriebspartnerschiene: ISPs (2. Gang-to-Market)** | White-Label/mandantenfähige Verteilung über ISP-Portale | Vervielfacht Reichweite ohne eigenes Sales-Team; Voraussetzungen (Mandantenfähigkeit, Lizenzmodell) sind Grundentscheidungen | geparkt, No-Regret-Arbeiten laufen |

### Empfehlungen an den CEO

- **R1 — Sequenz festhalten:** Wert im Bestandskern zuerst (Z1, Wellen 1–2), parallel Betriebsdienste für regulierte Pilots (Z2). Neukanäle (Z5): V2/V3 laufen mit Pilot-Zusagen, V4 mit G0/G1 per Eigentümerdeklaration (ADR 0019); Partnerschiene (Z6) nur gegen schriftliche Verbindlichkeit.
- **R2 — Pilotkunde aus Z2 als nächsten Meilenstein benennen:** Er validiert, welche Ausbaustufen tatsächlich bezahlt werden — Evidenz statt Annahme; seine Rückmeldung priorisiert die Wellen 4–5. Für V4 ist ein Design-Partner-Pilot aus dem Gateway-Umfeld die Validierung; G0/G1 sind per Eigentümerdeklaration erfüllt (ADR 0019).
- **R3 — Kommerz-Vorbedingungen gleichrangig mit Technik behandeln:** Rechtspaket (AVV, DSMS, EU-AI-Act-Einstufung, Exportprüfung; DPIA-Entwurf wartet auf Behörden-/DSB-Freigabe), Preismodell (ohne Preismodell kein Angebot), externer Pen-Test + Security-Whitepaper (Standard-Eintrittskarte), ISO-27001-Vorbereitung. **Ohne AVV kein Enterprise-Abschluss.**
- **R4 — Lizenzmodell M1 vor jedem Partnervertrag entscheiden:** Grundsatzentscheidung (signierte Lizenzstufe im Regelwerk / Build-Variante / rein vertraglich) ist No-Regret und blockt sonst die ISP-Schiene.
- **R5 — Schutz vor Zerstreuung:** Alles Unveröffentlichte nur als „geplant“; bewusste Nicht-Ziele (unten) nicht durch Einzelanfragen aufweichen lassen — Abweichungen sind Eigentümer-Entscheidungen.

### Was wir bewusst NICHT tun (Rückgrat der Fokusstrategie)

- Datei-Interceptor/„Dokumenten-Gateway“ (Stufe C-2): Produkt-Pivot, nur nach ausdrücklichem Eigentümer-Votum.
- LLM-basierte Klassifikation im aktuellen Zeitraum (Datenschutz-Aufklärung DPO #23 offen).
- Full-DLP-Eigenbau/Netzwerksensor; Ergänzung zu Netzwerk-DLP/CASB, kein Ersatz.
- ISP-Bausteine (Provisioning, Abrechnung, Zertifizierung) vor verbindlicher Anfrage.
- Gateway-Release ohne G3-Release-Kriterien (G0/G1 sind per ADR 0019 erfüllt).
- macOS/Linux vor Trigger (>~20 Apple-Geräte im Gespräch, Audit-Vorgabe, erster Linux-Kunde).

### Aufwand und Rhythmus (Orientierung, ±30 %)

- Wellenmodell: W1 Stufe A → W2 SIEM-mTLS + Stufe B → W3 Konsole → W4/W5 Ausbau. Typing 10–14 PW, Konsole 10–16 PW.
- ISO-Zertifizierung = Organisations-Zertifizierung (ISMS), nicht Produkt-Zertifikat: 27001 ~12 Monate (53–90 PM), 42001 danach ~9 Monate (38–62 PM).
- Gesamtkonzert des 24-Monats-Plans (206–330 PM, ~5–8 FTE Engineering + 2–4 GRC) existiert als Referenz — als Blaupause, **nicht** als zu genehmigendes Budget; der wertvollste Hebel bleibt ein zahlender Pilotkunde, der die Reihenfolge der Ausbaustufen vorgibt.

### Produktvarianten und neue Kanäle (Stand 2026-12-11)

Die Produktfamilie ist per ADR 0017 festgelegt: V1 Browser-Erweiterung bleibt Leitvariante; V2 MCP-Server/Claude-Hook, V3 VS-Code-Erweiterung und V4 AI-Gateway-Plugin sind Varianten mit eigenen Zielgruppen und Claims. V2 läuft (A1), V3 ist in den Phasen B0–B2 umgesetzt; die Editor-E2E-Validierung steht noch aus, für beide liegen Pilot-Commitments vor (Evidenz vertraulich beim Eigentümer), die Kill-Kalender sind per ADR 0016 aufgehoben. V4 ist als Spike umgesetzt, ohne Release-Zusage: Der Detektionsdienst läuft im Tenant-Netz als Spike mit echter NER; Latenz und Konformität sind gemessen, die NER-Qualität ist noch begrenzt, Kompatibilitätsaussagen gelten nur für getestete Versionen und die dokumentierte Presidio-Oberfläche. G0 und G1 gelten per Eigentümerdeklaration als erfüllt (ADR 0019), Nachweise vertraulich beim Eigentümer. Die Empfehlungen dieses Papiers bleiben Empfehlungen.
