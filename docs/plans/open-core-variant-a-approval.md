<!-- doc-face: internal -->
# Variante A – Metalama-artiges Open-Core-Modell für ai browser protect

**Status: ENTSCHEIDUNGSVORLAGE / NICHT UMGESETZT**  
**Datum:** 2027-01-01  
**Produktstand:** 0.7.0 (Apache-2.0, CWS-Einreichung durch Owner am 2026-12-31 erklärt)  
**Zweck:** Freigabe durch den Owner vor jeglicher Lizenz-, Code-, Website- oder CWS-Änderung.

## 1. Kurzentscheidung

Empfohlen wird **Variante A: Metalama-artiges Open-Core-Modell** mit strikter Trennung zwischen:

1. **Community Core (Apache-2.0, kostenlos):** der bestehende öffentliche Code und alle bereits unter Apache-2.0 veröffentlichten 0.7.0-Funktionen.
2. **Commercial Enterprise Edition (neu, kostenpflichtig, neue Owned-Module):** neue, klar abgegrenzte Enterprise-Module ab Version **0.8.0**, die ausschließlich unter einer neuen kommerziellen Source-Available-Lizenz bereitgestellt werden.

**Wichtigste rechtliche Leitplanke:** Apache-2.0 ist für bereits überlassene Kopien der 0.7.0 **nicht widerrufbar**. Eine neue Lizenz kann nur **neue, noch nicht überlassene Versionen/Module** erfassen. Deshalb werden **keine bestehenden 0.7.0-Funktionen nachträglich kostenpflichtig gemacht** und **keine bestehenden Apache-2.0-Dateien umlizenziert**. Die öffentliche 0.7.0-Repo-Historie, Tags und Release-Artefakte bleiben erhalten.

---

## 2. Rechtliche und produktische Ausgangslage

| Punkt | Befund | Konsequenz |
| --- | --- | --- |
| Bestehende 0.7.0 | Repository und ausgelieferte Artefakte stehen unter Apache-2.0; GitHub-Repo ist öffentlich, Clone-Traffic vorhanden | Rechte der Empfänger an 0.7.0 bleiben bestehen; kein Re-Lizenzieren, kein Löschen/Privatisieren als Umgehung |
| DFKI-Upstream | `Privacy Guardrail` von DFKI unter Apache-2.0; `NOTICE`/`THIRD_PARTY_NOTICES` dokumentieren Herkunft und Änderungen | Urheber-/Lizenzhinweise erhalten; neue kommerzielle Lizenz nur für eigene neue Module; keine DFKI-/DSA-Marken als Produktbranding |
| Drittkomponenten | u. a. Transformers.js, ONNX Runtime Web, BardsAI-Modell unter ihren jeweiligen Lizenzen | Drittlizenzen unverändert; Kompatibilität und Notice-Pflichten je Modul prüfen |
| Laufende CWS-Einreichung | 0.7.0 wurde am 2026-12-31 eingereicht; Google-Ergebnis steht aus | 0.7.0-Listing, ZIP und Manifest während des Reviews **einfrieren**; keine Lizenz-/Claim-Änderung im laufenden Review |
| Variante B (Metabase/AGPL) | AGPL-Kern + kommerzielle Enterprise-Lizenz | Für diesen Code mit Apache-2.0-Historie, DFKI-Upstream und KRITIS-Zielgruppe **abgelehnt**: starke Copyleft-/Offenlegungspflichten, höheres Compliance- und Vertriebsrisiko |
| Variante A (Metalama) | Offener Core + proprietäre/kommerzielle Premium-Module und bezahlte Editionen | **Empfohlen**; passt zur bestehenden ADR-0009-Richtung und erlaubt neue Monetarisierung ohne Rückwirkung |

> **Keine Lizenzkopie:** Der Metalama-Lizenztext wird nicht kopiert oder als eigene Lizenz ausgegeben. Übernommen wird ausschließlich das **Lizenzmodell** (Open-Core, kommerzielle Premium-Module). Der neue Vertragstext (`ENTERPRISE-LICENSE.md`/EULA) ist durch österreichische Rechtsberatung zu erstellen und muss mit Apache-2.0, DFKI-Upstream, Drittlizenzen, CWS-Regeln, DSGVO und KRITIS-Anforderungen abgeglichen werden.

---

## 3. Lizenzarchitektur (Zielbild ab 0.8.0)

### 3.1 Community Core — Apache-2.0, frei

- Bleibt unter der bestehenden Root-`LICENSE` (Apache License 2.0).
- Enthält die bereits veröffentlichten 0.7.0-Funktionen einschließlich Detection-Core, Paste-Review, Review-Overlay, Placeholder/Synthese, Site-Adapter, lokaler Vault, lokales Audit-Log, Managed-Policy-Grundmechanik, Native-Messaging-Host und Company-Rules-Grundfunktionen, soweit sie in 0.7.0 Apache-2.0 waren.
- Wird weiterhin als öffentliches Quellcode-Repository und Community-Build gepflegt.
- Keine nachträgliche Einschränkung bestehender Dateien; neue Core-Verbesserungen können weiterhin Apache-2.0 sein.

### 3.2 Commercial Enterprise Edition — neue Lizenz für neue Owned-Module

- Neue, getrennte Quellcodebereiche (Vorschlag: `enterprise/`), die **nicht** Teil des Apache-2.0-Community-Archivs sind.
- **Source-Available Commercial License** (Arbeitstitel `AI Browser Protect Enterprise License`) für zahlende Kunden:
  - Nutzung nur mit gültigem Vertrag/Lizenzschlüssel;
  - Lesen/Prüfen des Quellcodes für Sicherheits- und Compliance-Zwecke erlaubt, soweit vertraglich bestimmt;
  - interne Nutzung im lizenzierten Unternehmen/Mandanten erlaubt;
  - keine Weiterverteilung, kein Sublicensing, kein Hosting als Fremdleistung/SaaS, keine Umgehung von Lizenz-/Nutzungsgrenzen;
  - keine Nutzung der Enterprise-Module ohne kostenpflichtige Lizenz;
  - Open-Source-Komponenten darin bleiben unter ihren jeweiligen Lizenzen.
- **Kommerzielle Editionen** (Vorschlag, noch vom Owner zu bestätigen):
  - **Professional:** Enterprise-Module für ein Unternehmen/eine Organisation, Supportfenster;
  - **Enterprise:** erweiterte Flotten-/Compliance-/SIEM-Module, Prioritätssupport/SLA, Rollout-Unterstützung (gesonderter Vertrag).
- **Lizenzschlüssel:** Offline signierte Ed25519-Lizenzdatei/-token, keine Telemetrie, keine Online-Aktivierungspflicht; der öffentliche Schlüssel wird im Enterprise-Build eingebettet. Details erst nach Rechts-/Produktfreigabe.

### 3.3 Was ausdrücklich Apache-2.0 bleibt

- Der gesamte existierende 0.7.0-Quellcode und die 0.7.0-Release-Artefakte.
- Alle DFKI-/Upstream-Dateien und `NOTICE`, `THIRD_PARTY_NOTICES`, `LICENSE`.
- Bestehende öffentliche Dokumentation und Community-Funktionen, soweit sie 0.7.0 entsprechen.
- Keine Marke/kein Name wird durch die kommerzielle Lizenz umgewidmet; Markenrechte separat prüfen.

---

## 4. Inhalt der neuen Version 0.8.0 — Planung

### 4.1 Editionsschnitt

| Edition | Lizenz | Build-Ziel | Enthaltene Inhalte |
| --- | --- | --- | --- |
| Community 0.8.0 | Apache-2.0 | öffentlicher Core-Build | 0.7.0-Funktionen + allgemeine Core-Verbesserungen, Fehler-/Security-Fixes, Abhängigkeitsupdates, Doku; **ohne** neue Enterprise-Module |
| Enterprise 0.8.0 | Apache-2.0 Core + Commercial License für `enterprise/` | separater Enterprise-Build | Community Core + neue kommerzielle Enterprise-Module + Support-/Deployment-Paket |

### 4.2 Neue kommerzielle Module (Vorschlag für 0.8.0)

Priorität P0 = für ersten 0.8.0-Commercial-Release erforderlich; P1 = schnell danach; P2 = optional.

| Modul | Inhalt / Nutzen | Abgrenzung zu Apache-2.0-Bestand | Prio |
| --- | --- | --- | --- |
| **Enterprise Control Plane / Fleet Console** | Zentrale Policy-Authoring-, Rollout-, Health- und Compliance-Übersicht für mehrere Geräte/Mandanten; Staged Rollout, Policy-Versionierung, Gerätegruppen | Neue Server-/Admin-Komponente; die lokale Policy-Anwendung aus 0.7.0 bleibt Apache | P0 |
| **Signierte Policy- & Rule-Distribution** | Verteilung, Rotation, Widerruf und Ablaufsteuerung signierter Company-Packs/Policy-Bundles über verwaltete Endpunkte; Integritäts-/Inventarübersicht | Neue Distributions-/Verwaltungsebene; lokale Ed25519-Verifikation und NMH bleiben Apache | P0 |
| **SIEM-/Compliance-Connectoren** | Neue Konnektoren (z. B. Splunk, Microsoft Sentinel, Elastic/CEF/Syslog) und Retention-/Archiv-Orchestrierung; Metadaten-only | Bestehender lokaler Audit-Log und opt-in Webhook/mTLS-Export bleiben Apache | P0 |
| **Compliance Evidence & Audit Archive** | Signierte Evidence-Pakete, langfristige Archivierung, Legal Hold, Export-/Prüfberichte, Audit-Readiness-Dashboards | Bestehende lokale Hash-Chain/HMAC-Anker bleiben Apache | P0 |
| **Enterprise Deployment Automation** | Intune-/GPO-/Chrome-/Edge-Deployment-Paketgeneratoren, signierte Installer-Orchestrierung, Rollout-Checks | Neue Automatisierungs-/Paketierungsschicht; Basis-NMH/MSI-Skripte aus 0.7.0 bleiben Apache | P1 |
| **Enterprise Licensing & Offline Activation** | Signierte Offline-Lizenzdatei, Modul-/Mengenprüfung, Audit der Lizenznutzung ohne Telemetrie | Neue Kommerzialisierungskomponente; kein Phone-Home | P0 |
| **Advanced Vault Administration** | Break-Glass-/Escrow-Workflow, administrative Aufbewahrungsregeln, Policy-gebundene Vault-Freigaben | Bestehende AES-256-GCM-Vault-Implementierung bleibt Apache | P1 |
| **Support, SLA & Update Service** | Priorisierter Support, definierte Reaktionszeiten, Update-Kanal, Security-Advisories, Rollout-Workshops | Vertrags-/Serviceleistung, kein Core-Code | P0 (Vertrag) |

### 4.3 Nicht für 0.8.0 geplant / bewusst offen

- Kein nachträgliches Paywallen bestehender 0.7.0-Funktionen.
- Kein Zwangs-Telemetrie- oder Cloud-Zwang; Datenschutzversprechen (lokale Verarbeitung, keine Inhaltsübertragung) bleibt Produktversprechen.
- Keine AGPL-/Copyleft-Übernahme in den Core.
- Keine Änderung an der laufenden 0.7.0-CWS-Einreichung.
- Keine Copy-Paste-Übernahme fremder EULA-/Lizenztexte (rechtliche Erstellung erforderlich).
- Keine Marken-/Namensänderung ohne gesonderte Markenprüfung.

### 4.4 Technische Umsetzung des Schnitts (Plan)

1. **Verzeichnisgrenze:** Neuer Ordner `enterprise/` (oder separates privates Repo/Submodule) nur für neue kommerzielle Module; keine Apache-2.0-Dateien verschieben.
2. **Build-Flags:** klare Edition-Flags (Vorschlag `--edition community` / `--edition enterprise-commercial`; bestehende `--enterprise`-Managed-Policy-Flags nicht stillschweigend umdeuten). Community-Build enthält keine `enterprise/`-Dateien.
3. **Schnittstellen:** kommerzielle Module importieren Core über stabile Interfaces; Core darf nicht von `enterprise/` abhängen.
4. **Lizenzgate:** Enterprise-Build prüft signierte Lizenzdatei; ohne gültige Lizenz bleiben Enterprise-Module deaktiviert, Core bleibt funktionsfähig.
5. **SBOM:** getrennte SBOMs für Community- und Commercial-Build; `docs/release/sbom.md` und CI-Artefakte entsprechend erweitern; keine kommerziellen Secrets im SBOM.
6. **Tests:** Core-Tests bleiben Apache; neue Commercial-Tests nur im Enterprise-Build; Lizenz-/Gate-Tests, Abwesenheit von `enterprise/` im Community-ZIP, keine unerlaubten Abhängigkeiten.
7. **Release-Artefakte:** getrennte Dateinamen und Checksummen (z. B. Community `ai-browser-protect-community-0.8.0.zip`; Commercial `ai-browser-protect-enterprise-0.8.0.zip`), signierte SBOMs, keine Vermischung.
8. **CI/CD:** separater Workflow/Pfadfilter; Commercial-Build nur mit geschütztem Branch/Secret-Zugriff; öffentliche CI darf keine kommerziellen Quellen leaken.

---

## 5. CWS-/Google-Sequenz (kritisch)

**Ausgangslage:** 0.7.0 wurde am 2026-12-31 eingereicht; Google hat voraussichtlich noch nicht entschieden.

1. **Jetzt bis Google-Entscheidung:** 0.7.0-Listing, ZIP, Manifest, Website-Lizenzaussagen und Rechtstexte **nicht ändern**. Keine neue Version mit geänderter Lizenz im laufenden Review einreichen. Keine rückwirkende Behauptung, 0.7.0 sei kostenpflichtig.
2. **Nach Google-Entscheidung:**
   - **Approved:** 0.7.0 bleibt als Apache-2.0-Version veröffentlicht und einfrierbar; 0.8.0-Vorbereitung beginnt als neue Version im separaten Branch. CWS-Listing-Update auf 0.8.0 erst nach fertiger Lizenz-/Rechtsprüfung; klar kommunizieren, welche Funktionen frei (Apache-Core) und welche kostenpflichtig (Commerical Enterprise) sind. Prüfen, ob ein Update auf 0.8.0 eine transparente EULA-Zustimmung/Lizenzaktivierung außerhalb von CWS benötigt.
   - **Änderungsauflagen/Ablehnung:** zuerst 0.7.0-Review klären; keine parallele Lizenz-Störung.
3. **CWS und Bezahlung:** Chrome Web Store bietet für Erweiterungen kein allgemein verfügbares eingebautes Bezahlsystem; kommerzielle Lizenzierung muss über einen externen Vertrag/Lizenzschlüssel erfolgen. Vor 0.8.0-Einreichung mit Google-Policy/Reviewer-Unterlagen prüfen:
   - Extension muss ohne Enterprise-Lizenz nachvollziehbar funktionieren (Community-Core).
   - Keine irreführenden „Open Source“-Claims für das Gesamtpaket, wenn Commercial-Module proprietär sind; Website/CWS-Listing müssen die Editionen klar unterscheiden.
   - Keine versteckte Aktivierung/Telemetrie; Offline-Lizenzschlüssel datenschutzfreundlich dokumentieren.
4. **Repo-Veröffentlichung:** 0.7.0-Historie bleibt öffentlich; neue kommerzielle Quellen nur in privatem `enterprise/`-Repo/Submodul oder getrenntem Branch, nicht im Apache-2.0-Release-ZIP. Ein öffentliches Repo mit kommerziellen Dateien unter neuer Lizenz ist möglich (source-available), muss aber klar gekennzeichnet sein; keine Apache-2.0-Dateien umetikettieren.

---

## 6. Dokumente und Oberflächen, die in Phase 2 (nach Freigabe) geändert werden müssen

- **Lizenzdateien:** `LICENSE` bleibt Apache-2.0; neu `ENTERPRISE-LICENSE.md`/`ENTERPRISE-EULA.md` (englisch, deutsche Übersetzung für Verbraucher/Österreich prüfen), `NOTICE`/`THIRD_PARTY_NOTICES` unverändert bzw. ergänzt.
- **ADRs:** neuer ADR „Open-Core-Lizenzmodell 0.8.0“ (ersetzt/ergänzt ADR 0009); ADR 0008 bleibt historisch.
- **README:** klare Editionsmatrix, Lizenzhinweise, keine pauschale „Open Source“-Aussage für Commercial-Module; Apache-2.0-Core weiter benannt.
- **Website:** `https://ai-browser-protect.com/` Produktseite, Preise/Lizenzseite, Terms, Datenschutz/Impressum, FAQ; Hinweis „0.7.0 Apache-2.0, 0.8.0 Enterprise-Module kommerziell“; DFKI-Attribution positiv und korrekt; keine „komplett Open Source“-Aussage für 0.8.0 EE.
- **CWS-Unterlagen:** `CWS-REGISTRATION-1TO1.md`, `chrome-web-store-listing.md`, Reviewer-Testguide, Single Purpose, Permission Justifications, Remote-Code-Statement; erst nach Google-Entscheidung und Lizenzfinalisierung.
- **Rechtstexte:** `TERMS.md`/`terms.html`, `PRIVACY.md`, `IMPRESSUM.md`, `SUPPORT.md`; EULA, DPA, SLA/Support-Policy, Lizenzaktivierungs-/Widerrufsprozess, Exportkontrolle.
- **Release/SBOM:** getrennte SBOM-Workflows, Lizenzprüfung, `docs/release/sbom.md` erweitern, Signierung beider Editionen.
- **Support/Vertrieb:** Support-Portal, Lizenzschlüssel-Ausgabe (offline), Upgrade-/Ablaufprozess, Widerruf bei Vertragsende, keine Sperrung bereits erworbener Perpetual-Rechte ohne Rechtsgrundlage.

---

## 7. Freigabephasen (Vorschlag)

| Gate | Inhalt | Freigabe durch | Darf vor Freigabe nicht passieren |
| --- | --- | --- | --- |
| **G0 – Entscheidung** | Variante A, Editionsschnitt, Lizenzmodell, Preis-/Vertriebsmodell, CWS-Strategie | Owner | Keine Code-/Lizenz-/Website-Änderung |
| **G1 – Freeze** | 0.7.0/CWS unverändert lassen; Google-Entscheidung abwarten; Clone-/Fork-Lage dokumentieren | Owner/Review | Keine Änderung am eingereichten 0.7.0-Paket |
| **G2 – Legal Design** | EULA/Commercial License, DPA, SLA, Contributor-/CLA-Fragen, Marken-/Exportprüfung, CWS-Policy-Check durch Counsel | Owner + Rechtsberatung | Keine neuen Lizenztexte veröffentlichen |
| **G3 – Code Boundary** | `enterprise/`-Struktur, Edition-Builds, Lizenzgate, SBOM-Trennung, Tests | Technische Freigabe | Kein Re-Lizenzieren bestehender Apache-Dateien |
| **G4 – Commercial Modules** | P0-Module Implementierung/Reviews: Control Plane, Distribution, SIEM Connectors, Compliance Archive, Licensing | Product/Technical Review | Keine Telemetrie/Cloud-Pflicht ohne Datenschutzprüfung |
| **G5 – Docs/Website** | README, Website, Terms, CWS-Unterlagen, SBOM, Release-Doku | Owner + Counsel | Keine falschen „Open Source“-Claims |
| **G6 – Release 0.8.0** | CE- und EE-Build, Checksummen, SBOM, Signatur, Store-Update/New Listing, Supportprozess | Owner | Kein Release ohne fertige EULA/Rechteprüfung und CWS-Freigabe |

---

## 8. Risiko-Register (Auszug)

| ID | Risiko | Schwere | Gegenmaßnahme |
| --- | --- | --- | --- |
| L1 | Rückwirkende Re-Lizenzierung von 0.7.0 wäre unwirksam | Kritisch | 0.7.0 als Apache-2.0 archivieren; nur neue 0.8.0-Module kommerziell lizenzieren |
| L2 | Clone-/Fork-Empfänger von 0.7.0 behalten Apache-Rechte | Hoch | Rechtlich akzeptieren; kein Lösch-/Privatisierungsversuch; Wettbewerbsdifferenzierung über neue Module/Support/SLA |
| L3 | DFKI-/Drittlizenz-Konflikte | Hoch | `NOTICE`/`THIRD_PARTY_NOTICES` erhalten; Commercial-Module nur aus eigenem Code; Counsel prüfen |
| L4 | CWS-Review wird durch Lizenz-/Claim-Änderung während laufendem Review gestört | Hoch | 0.7.0 einfrieren; 0.8.0 erst nach Entscheidung |
| L5 | CWS-Nutzer akzeptieren kein Update mit Paywall | Mittel/Hoch | Community-Core frei lassen; Enterprise-Update transparent als Edition kennzeichnen; ggf. separater Enterprise-Vertriebsweg/Listing prüfen |
| L6 | „Open Source“-Claims für Commercial-Module irreführend | Hoch | Editionsmatrix und klare Lizenztexte; Website/CWS nur für Apache-Core „Open Source“ nennen |
| L7 | Lizenzschlüssel/Offline-Aktivierung wird als Tracking wahrgenommen | Mittel | Keine Telemetrie; Ed25519-Offline-Token; Datenschutzfolgenabschätzung |
| L8 | Contributor-Rechte ohne CLA/DCO unklar | Mittel | CLA/DCO vor Commercial-Beiträgen klären; externe Contributions getrennt regeln |
| L9 | Commercial-Module verletzen Apache-/Kopyleft- oder Exportrecht | Hoch | Lizenzscan, SBOM je Edition, Counsel/Exportprüfung |
| L10 | Preis-/Supportmodell ohne SLA unterversorgt | Mittel | SLA/Support-Policy und Betriebsprozess vor Verkauf definieren |

---

## 9. Offene Entscheidungen des Owners (vor G0)

1. **Lizenzmodell bestätigen:** Metalama-artiges Open-Core (Apache-2.0-Core + Commercial-Source-Available-Module) ja/nein.
2. **Wortlaut/Name der Commercial License:** eigene Österreich-/EU-taugliche Lizenz (englisch + deutsche Übersetzung) durch Counsel; keine Kopie fremder Texte.
3. **Editionen/Preise:** Professional/Enterprise; Zielkunden (KMU vs. KRITIS-Konzern), Preis pro Nutzer/Gerät/Organisation, Mindestlaufzeit, Support-SLA.
4. **Modulpriorisierung:** Welche P0-Module müssen in 0.8.0 enthalten sein? Vorschlag: Control Plane, Policy/Rule Distribution, SIEM Connectors, Compliance Archive, Offline Licensing, Support/SLA.
5. **CWS-Strategie:** 0.7.0 nach Google-Freigabe als Apache-Edition weiterführen und 0.8.0 als Update mit klarer Editionskennzeichnung oder separaten Enterprise-Vertriebsweg/Listing? (Empfehlung: 0.7.0 unangetastet lassen; 0.8.0 erst nach Rechts-/CWS-Review; Community-Funktionalität kostenlos erhalten.)
6. **Transparenzgrad:** Commercial-Module source-available für Kunden oder rein binär/proprietär? (Empfehlung: source-available unter Commercial License für Audit/KRITIS-Kunden, aber nicht Apache-2.0.)
7. **Contributor-Policy:** CLA/DCO, ob externe Beiträge in Commercial-Module erlaubt werden.
8. **Lizenzgate:** Offline-Ed25519-Lizenzdatei, keine Telemetrie; Ablauf/Erneuerung/Widerruf und Graduated Grace Period.
9. **Marke/Name:** „ai browser protect“ für Community und Commercial zulässig? Markenprüfung/Trademark-Clearance vor Verkauf.

---

## 10. Ausdrückliche Nicht-Behauptungen

- Dieses Dokument ist **keine Rechtsberatung** und keine Zusage, dass die spätere Commercial License wirksam oder CWS-konform ist.
- Es wird **keine** rückwirkende Änderung der Apache-2.0-Rechte an 0.7.0 behauptet.
- Es werden **keine** fremden Lizenztexte (Metalama, Metabase oder andere) kopiert; die konkrete Lizenz muss juristisch erstellt und geprüft werden.
- Es wird **keine** CWS-Änderung vorgenommen, solange die 0.7.0-Einreichung nicht entschieden ist.
