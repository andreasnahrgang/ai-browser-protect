<!-- doc-face: internal -->

# AI Site Shield P0: Machbarkeit

Stand: 14. Dezember 2026. Internes Arbeitsdokument. Architekturentscheidung: [ADR 0025](../adr/0025-ai-site-shield.md). Für AI Site Shield ist kein Code implementiert; dieses Dokument bewertet Machbarkeit und offene Spikes.

## 1. Auftrag

Enterprise-only KI-Site-Blockliste für die Browser-Extension: 10.000–25.000 Domains zentral pflegen, per Managed Policy aktivieren, blocken oder warnen, ohne besuchte Domains zu speichern und ohne Extension-Release pro Listenänderung. Microsoft 365 Copilot ist standardmäßig erlaubt (`m365Copilot: allow`); der Consumer-Eintrag `copilot.microsoft.com` ist standardmäßig `warn`.

## 2. Ergebnis

- **Block über DNR ist machbar.** `requestDomains` bündelt 500–1.000 Domains pro Regel; 10.000–25.000 Domains sind 10–25 sichere dynamische Regeln. Das liegt weit unter den 30.000 sicheren dynamischen Regeln (Chrome/Edge 121+).
- **Das Interstitial ist der kritische Pfad.** Ein eigenes Interstitial braucht einen Redirect, dafür Host-Permissions (praktisch `<all_urls>`) plus `web_accessible_resources`; `main_frame` muss explizit gelistet sein. Block/Allow allein käme ohne Host-Permission aus, zeigt aber nur die Browser-Fehlerseite.
- **Edge-Verteilung ist offen.** Force-Install ist dokumentiert, aber Entra-only-Join ist zwischen den Dokumenten widersprüchlich; Validierung auf echtem Intune-Gerät nötig. Fallback ist ein verstecktes Edge-Add-ons-Listing.
- **Signaturprüfung ist offen.** PG-SIG-1 nutzt Ed25519; ob WebCrypto das auf der Chrome-Untergrenze kann, ist zu testen.

## 3. Geprüfte Plattformgrenzen (2026-12-14)

| Grenze | Wert | Konsequenz |
|---|---|---|
| Statische Rulesets | max. 100 deklariert, 50 aktiviert; 30.000 statische Regeln garantiert | Kein Update-Kanal für eine gepflegte Liste |
| Dynamische Regeln | 30.000 sicher (121+); 5.000 unsicher (redirect, modifyHeaders); 5.000 Session | 10–25 Bündelregeln passen |
| Regex-Regeln | 1.000 pro Typ, kompiliert < 2 KB | Domains nie als Regex; Pfade als `urlFilter` |
| `requestDomains` | kein dokumentiertes Maximum; Subdomains matchen automatisch | 500–1.000 pro Regel; live validieren |
| Redirect-Interstitial | Host-Permissions (praktisch `<all_urls>`) plus WAR; `main_frame` explizit | Permission- und Store-Risiko |
| DNR-Grenze | greift nicht auf Service-Worker-/CacheStorage-Antworten | Kein vollständiger Netzschutz |

## 4. Architektur in Kürze

```text
Registry (Postgres) → signiertes Manifest + gzip-NDJSON
                     → Extension: Fetch, Verify, IndexedDB-Staging
                     → atomares updateDynamicRules
                     → DNR-Interstitial (block/warn)
```

- **Registry:** `(match_kind, match_value)` mit `registrable_domain|host|path`, IDNA-Kanonisierung, PSL inklusive privater Sektion, Präzedenz `path > host > registrable_domain`, Shared-Hosting-Schutz, append-only Revisionen mit Evidenz, Review-Gates und Publikationstabelle mit Vorwärts-Rollback. Zwei Lizenz-Exporte: Subscription-Feed und Kundenliste.
- **Artefakt:** kanonisches JSON-Manifest (`schemaVersion`, `feedId`, `version`, `publishedAt`, `minExtensionVersion`, `ttlSeconds`, `counts`, `lists.full/delta`, `previous`), PG-SIG-1 über die exakten Bytes, versionierte unveränderliche Pfade, ETag, gzip-NDJSON für Voll- und Delta-Listen.
- **Extension:** nächtlicher Einmal-Alarm mit frischem 0–2-Stunden-Jitter, LKG über TTL mit Stale-Badge, keine Hostname-Speicherung, metadata-only Audit, Status-UI und Interstitial, Warn-Modus mit 10-Minuten-Session-Allow.
- **Policy:** `aiSiteShield` mit `enabled`, `blocklistUrl`, `signatureUrl`, `mode`, `allowlist`, `customBlocklist`, `m365Copilot`, `syncIntervalMinutes`; Alles-oder-nichts-Validierung; Präzedenz Kill-Switch > Custom-Blocklist > Tenant-Allowlist > M365-Schalter > Registry-Status.

## 5. Machbarkeitsbewertung

| Baustein | Bewertung | Begründung |
|---|---|---|
| DNR-Blockliste | machbar | 10–25 Bündelregeln; sichere dynamische Regeln |
| Interstitial block/warn | machbar mit Vorbehalt | Host-Permission, WAR, `main_frame`; Store- und Vertrauensfolgen |
| Manifest/Signatur | machbar mit Vorbehalt | PG-SIG-1 vorhanden; Ed25519-WebCrypto offen |
| Registry/Publikation | machbar | Postgres, Review, Signierung; Betriebsaufwand |
| Edge-Verteilung | offen | Entra-only-Widerspruch; MDM-Abhängigkeit |
| CWS-Listing | offen | Single-Purpose-Ausnahme schriftlich bestätigen |

## 6. P0/P1-Spike-Plan

| ID | Spike | Exit-Kriterium |
|---|---|---|
| S1 | `requestDomains`-Bündelung | 500/1.000 pro Regel; erwartete Hosts; keine unerwartete Übermatchung |
| S2 | Interstitial block/warn | Redirect, Session-Allow, kein Loop, Allowlist frei |
| S3 | Manifest end-to-end | Signatur, Hashes, Counts, Delta, 304, Vorwärts-Rollback |
| S4 | Policy-Matrix | Alles-oder-nichts und Präzedenz |
| S5 | Edge/Intune | Entra-only bestätigt oder Fallback entschieden |

## 7. Risiken

- **Host-Permission `<all_urls>`:** breite Berechtigung nur für das Interstitial; Store-Review und Vertrauen. Gegenmaßnahme: klare Zweckbindung, keine Inhaltslesung, dokumentierte Prüfung.
- **Bypass:** DNR greift nicht auf Service-Worker-/CacheStorage-Antworten; andere Browser und unmanaged Profile bleiben erreichbar. Gegenmaßnahme: dokumentieren, nicht als vollständigen Netzschutz behaupten.
- **Veraltete Liste:** LKG plus Stale-Badge statt Fail-closed. Gegenmaßnahme: TTL, Alarm, Status-UI.
- **Überblockung durch Shared Hosting:** PSL private Sektion plus Host-/Pfad-Zwang. Gegenmaßnahme: Evidenzpflicht und Review.
- **Falsche Kanonisierung:** IDNA-/PSL-Fehler blocken fremde Sites. Gegenmaßnahme: Golden-Set-Tests.
- **Deployment-Abhängigkeit:** Edge/Intune und CWS. Gegenmaßnahme: früher Gerätetest, Fallback-Listing.
- **Signatur-Custody:** Ein kompromittierter Feed-Key könnte falsche Listen signieren. Gegenmaßnahme: Offline-Signierung, Key-Ring, Rollover.

## 8. Offene Punkte

| ID | Punkt | Nächster Schritt |
|---|---|---|
| O1 | Entra-only Edge-Deployment | Intune-Gerät testen; Fallback-Listing vorbereiten |
| O2 | `requestDomains`-Limit pro Regel | Live-Spike mit 500 und 1.000 |
| O3 | CWS-Single-Purpose-Ausnahme | Schriftliche Bestätigung einholen |
| O4 | Ed25519-WebCrypto auf der Chrome-Untergrenze | Feature-Test; sonst Mindestversion oder WASM-Verifier |
| O5 | Exakte Host-Semantik | Rule-Shape im Spike festlegen |
| O6 | Pfad-Regelbudget | Pfade nur für Shared Hosting und hohen Blockwert |

## 9. Empfehlung

P1 starten; S1–S3 sind die Gates. S5 (Entra-only) und O3 (CWS) früh klären, weil sie die Distribution bestimmen. Keine Produktaussage vor Abschluss der Spikes; die Blockliste ist kein vollständiger Netzschutz.
