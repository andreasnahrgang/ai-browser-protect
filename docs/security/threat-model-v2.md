<!-- doc-face: evidence -->
# Threat Model v2 — Enterprise-Deployment

| Feld | Wert |
|---|---|
| Status | Entwurf zum Review |
| Datum | 2026-11-26 |
| Ersetzt | `docs/security/threat-model.md` (Public-Beta-Geltungsbereich) |
| Feature | H1 |
| Methode | STRIDE pro Komponente, plus explizite Nicht-Ziele und Restrisiko |

## 1. Geltungsbereich

Dieses Modell deckt das Enterprise-Deployment der Privacy-Guardrail-Browser-Extension ab:

- Chromium-Extension (Service Worker, Content Scripts, Offscreen-Dokument, UI)
- WASM-Detektionspipeline und NER-Modell
- Identity Vault und Konversations-Storage
- Native Messaging Host (NMH)
- Managed Policy und Firmenregel-Bundles
- Audit-Log und optionale SIEM-Weiterleitung
- Installer, MDM-Templates und Update-Kanal
- Build- und Release-Supply-Chain

Es ersetzt das Beta-Threat-Model, das NMH, Managed Policy, Firmenregeln,
Audit oder Enterprise-Distribution nicht berücksichtigte.

## 2. Assets

| ID | Asset | Sensibilität |
|---|---|---|
| A1 | Original-PII in Prompts und Responses | Kritisch |
| A2 | Platzhalter-zu-Original-Mapping (Identity Vault) | Kritisch |
| A3 | Firmen-Detektionsregeln und -Patterns | Hoch (Geschäftsgeheimnis) |
| A4 | Policy: Enforcement-Modus, erlaubte Seiten, Retention | Hoch |
| A5 | Audit-Events und Tenant-/Geräte-Identifikatoren | Mittel |
| A6 | Integrität von Extension, NMH, WASM und Modell | Kritisch |
| A7 | Signing-Keys und Update-Kanal | Kritisch |

## 3. Vertrauensgrenzen

| ID | Grenze | Hinweise |
|---|---|---|
| TB1 | Web-Seite → Content Script | Page-JavaScript ist nicht vertrauenswürdig; die isolierte World trennt es |
| TB2 | Content Script → Service Worker | Nachrichten überqueren Extension-Kontexte |
| TB3 | Service Worker → Offscreen-Dokument | Hier laufen WASM und Modell |
| TB4 | Extension → NMH | Native Messaging über stdio, JSON-Protokoll |
| TB5 | NMH → Dateisystem / Registry | Regeldatei und Host-Manifest liegen hier |
| TB6 | Extension → Managed Storage | MDM-kontrolliert, für die Extension read-only |
| TB7 | Extension → SIEM (optional) | Netzwerk-Egress, nur Metadaten |
| TB8 | Build-System → Release-Artefakte | Signierung und Provenance |
| TB9 | Administrator → Policy und Regeln | Menschliche Freigabegrenze |

## 4. Bedrohungen

### 4.1 Web-Seite und Content Script (TB1)

| ID | STRIDE | Bedrohung | Mitigation | Feature |
|---|---|---|---|---|
| T1 | Spoofing | Eine bösartige Seite dispatcht synthetische `paste`/`drop`-Events oder fälscht Composer-Elemente, um die Erkennung zu beeinflussen | Events als Hinweise behandeln, den tatsächlichen Composer-Wert neu lesen, `isTrusted` prüfen wo anwendbar | D2 |
| T2 | Tampering | Page-Script greift ins Overlay und schreibt Platzhalter um oder versteckt Warnungen | UI in einem Closed Shadow Root rendern; Mapping-Daten nie an die Page World geben | D2, H4 |
| T3 | Information Disclosure | Seite liest Originalwerte aus DOM-Attributen, `data-*` oder Clipboard | Originale aus dem Page-DOM heraushalten; nur Platzhalter nutzen; Clipboard nach Wiederherstellung leeren | E1, D2 |
| T4 | Denial of Service | Seite flutet das Content Script mit Events | Rate-Limit, Debounce und Größen-Cap für Nachrichten | G7, H3 |

### 4.2 Service Worker und Messaging (TB2)

| ID | STRIDE | Bedrohung | Mitigation | Feature |
|---|---|---|---|---|
| T5 | Spoofing | Irgendein Extension-Kontext sendet `DETECT_PII` oder Admin-Nachrichten | `sender.id`, URL-abgeleiteten Kontext (content/options/popup/offscreen), erlaubte Nachrichtentypen pro Kontext und Payload-Form vor dem Dispatch validieren | H3 |
| T6 | Tampering | Ein kompromittiertes Content Script fordert Erkennung für einen fremden Tab an | Anfragen an Sender-Tab und exakt-originige unterstützte URL binden; nur-Options-Aktionen lehnen Content-Sender ab | H3 |
| T7 | Information Disclosure | Fehlerantworten enthalten Prompt-Text oder Spans jenseits des anfragenden Tabs | Nur das minimale Ergebnis zurückgeben; Fehler redigieren | C2, H3 |
| T8 | Elevation of Privilege | Content Script löst Settings-Writes oder Policy-Änderungen aus | Getrennte Nachrichtenkanäle; Settings-Writes nur von Extension-Seiten | H3 |

### 4.3 Offscreen-Dokument und Erkennung (TB3)

| ID | STRIDE | Bedrohung | Mitigation | Feature |
|---|---|---|---|---|
| T9 | Tampering | WASM- oder Modell-Datei wird auf der Platte oder in `dist/` ersetzt | Integritätsmanifest mit beim Laden verifizierten Hashes; signierte Release-Artefakte | H4, F4 |
| T10 | Denial of Service | Präparierte Eingabe oder Regex verursacht hohe CPU- oder Speichernutzung (ReDoS) | RE2-Subset, Eingabelängen-Caps, Match-Limits, Timeouts | B3, G7 |
| T11 | Information Disclosure | Modell oder WASM telefoniert nach Hause | Kein Netzwerkzugriff aus dem Offscreen-Dokument; CSP verbietet Remote-Assets | H4 |
| T12 | Repudiation / Fail-Open | Erkennung stürzt ab und der Paste geht unverändert durch | Expliziter Fehlerzustand; `failClosed`-Policy-Option; sichtbarer Status | D3 |
| T13 | Tampering | Firmenregeln verschwinden, wenn das Offscreen-Dokument geschlossen wird | Gecachte Regeln bei jedem Offscreen-Start erneut anwenden; Last-Known-Good-Bundle | P0-04, B5 |

### 4.4 Identity Vault und Storage (A2)

| ID | STRIDE | Bedrohung | Mitigation | Feature |
|---|---|---|---|---|
| T14 | Information Disclosure | Ein anderer lokaler Prozess oder ein anderes Nutzerprofil liest `chrome.storage.local` | AES-256-GCM-Envelope; Datenschlüssel nur in `chrome.storage.session`; manuelles Lock und Idle-Auto-Lock; optionaler OS-Keystore-Wrap über NMH (DPAPI/Keychain/libsecret) mit Passphrase-Fallback | E1, E2 |
| T15 | Information Disclosure | Vault-Daten lecken über Backups, Crash Dumps oder Sync | Vom Sync ausschließen; Backup-Verhalten dokumentieren; sicheres Löschen | E3, E4 |
| T16 | Tampering | Vault wird bearbeitet, um einen Platzhalter auf angreiferkontrollierten Text umzuleiten | Authentifizierte Verschlüsselung (GCM-Tag) und Integritätsprüfungen | E1 |
| T17 | Repudiation | Nutzer bestreitet, einen Wert offengelegt oder kopiert zu haben | Audit-Event für Reveal/Copy ohne Inhalt | C1, C8 |

**Implementierungsstatus (Stufe 1).** Die Vault-Verschlüsselung ist opt-in und implementiert als
AES-256-GCM-Envelope mit einem PBKDF2-SHA-256-gewrappten Datenschlüssel. Der Datenschlüssel lebt im
entsperrten Zustand in `chrome.storage.session`; die Passphrase wird nie gespeichert. Ein gesperrter Vault verweigert
das Überschreiben mit Klartext. Idle-Auto-Lock ist implementiert. Das OS-Keystore-
Wrapping ist über den NMH implementiert: DPAPI auf Windows, Keychain auf macOS,
libsecret auf Linux, mit der Passphrase als Fallback. Ein verlorener OS-Eintrag schlägt
fail-closed fehl und der Passphrase-Pfad bleibt verfügbar. Siehe
[`vault-encryption.md`](vault-encryption.md).

### 4.5 Native Messaging Host (TB4, TB5)

| ID | STRIDE | Bedrohung | Mitigation | Feature |
|---|---|---|---|---|
| T18 | Spoofing | Eine andere Extension verbindet sich mit dem NMH | `allowed_origins` auf die stabile Extension-ID gepinnt | P0-01, P0-05 |
| T19 | Tampering | Lokaler Nutzer ersetzt die Regeldatei | Signaturverifikation mit eingebettetem Public Key; ACLs auf dem Verzeichnis | B4, H9 |
| T20 | Tampering | Manifest oder Binary wird ersetzt | Authenticode/Notarisierung, ACLs, Integritätsprüfung beim Start | F4, H9 |
| T21 | Denial of Service | Überlange oder abgeschnittene Nachricht crasht den Host | `io.ReadFull`, maximale Nachrichtengröße, Schema-Validierung, Timeouts | P0-05 |
| T22 | Information Disclosure | NMH loggt Regel-Inhalte, Dateipfade oder Vault-Key-Material an einen weltlesbaren Ort | Strukturiertes Logging ohne Secrets; der Request-Logger zeichnet nur Typ/Erfolg/Dauer auf; Key-Material wird nie geloggt | P0-05 |
| T23 | Elevation of Privilege | NMH läuft mit unnötigen Privilegien | Least-Privilege-Service-Konto; read-only Regelverzeichnis; OS-Keystore-Aufrufe nutzen die eigene Keychain des aktuellen Nutzers | H9 |

### 4.6 Managed Policy und Regel-Bundles (TB6, TB9)

| ID | STRIDE | Bedrohung | Mitigation | Feature |
|---|---|---|---|---|
| T24 | Tampering | Lokaler Admin bearbeitet die Policy, um Enforcement zu deaktivieren | Policy ist MDM-owned; Policy-Änderungen auditieren; Drift melden | A4, C8, A9 |
| T25 | Spoofing | Ein gefälschtes Regel-Bundle wird akzeptiert | Signierter Envelope mit Key-ID, Ablauf und Rollback-Zähler | A5, B4 |
| T26 | Elevation of Privilege | Ein Nutzer mit wenig Privilegien veröffentlicht Regeln | Vier-Augen-Freigabe, CODEOWNERS, Trennung der Signing-Keys | B6, A8 |
| T27 | Tampering | Rollback auf eine verwundbare Policy- oder Regelversion | Monotoner Rollback-Zähler; ältere Versionen ablehnen | A5, B5 |
| T28 | Information Disclosure | Regel-Patterns offenbaren Kunden-Secrets | Regeln verlassen nie das Gerät; Audit speichert nur Regel-IDs | C2, E5 |
| T29 | Denial of Service | Eine fehlerhafte oder riesige Policy blockiert den Start | Schema-Validierung, Größenlimits, Fallback auf Last Known Good | A3, B5 |

### 4.7 Audit und SIEM (TB7)

| ID | STRIDE | Bedrohung | Mitigation | Feature |
|---|---|---|---|---|
| T30 | Tampering | Lokales Audit-Log wird bearbeitet oder abgeschnitten | SHA-256-Hash-Kette, HMAC-Checkpoint, Single-Writer-Append, Offline-Verifikations-CLI; ein vollständiger lokaler Rewrite mit dem HMAC-Key ist nicht erkennbar | C1, C4 |
| T31 | Information Disclosure | Audit-Events enthalten PII | Schema hat kein Freitext-Feld; nur Metadaten, HMAC-Identifikatoren, Content-Schmuggel-Tests | C2 |
| T32 | Spoofing | Angreifer leitet SIEM-Traffic zu einem rogue Endpoint um | Host-seitiges mTLS mit gepinnter CA und Zertifikatsvalidierung umgesetzt (ADR 0021; auditiert 2026-12-22) | C5 |
| T33 | Denial of Service | SIEM-Ausfall füllt den lokalen Storage | Begrenzter Spool, Backoff, Drop-Oldest mit Audit-Marker umgesetzt (ADR 0021; auditiert 2026-12-22) | C5 |

**Implementierungsstatus (Stufe 1).** Das lokale Audit ist implementiert: metadata-only
Events, eine SHA-256-Hash-Kette, ein HMAC-SHA-256-Checkpoint, ein einzelner Background-
Writer, Retention, JSON-Export und ein Offline-Verifier. Stufe 2a ist ebenfalls
implementiert: eine opt-in SIEM-Weiterleitung mit begrenztem Spool und Backoff im
Enterprise-Build; Stufe 2b (host-seitiges mTLS mit gepinnter CA, ADR 0021) ist implementiert
und getestet (auditiert 2026-12-22). Offen sind CEF/OCSF-Formate und ein
Incident-Reporter. Der Export ist HMAC-signiert, nicht public-key-signiert. Siehe
[`audit-log.md`](audit-log.md).
| T34 | Repudiation | Events gehen bei einem Crash verloren | Dauerhafte Queue und Flush beim Shutdown | C5, L4 |

### 4.8 Installer, Update-Kanal, Supply Chain (TB8, A7)

| ID | STRIDE | Bedrohung | Mitigation | Feature |
|---|---|---|---|---|
| T35 | Tampering | Bösartiges Extension-Update | CRX3-Signierung, geschützter Private Key, Store oder gepinnte `update_url` | F4, F3 |
| T36 | Tampering | Kompromittierte Dependency oder Build | Lockfiles, SBOM, Provenance, reproduzierbare Builds, Dependency-Scanning | H5, H8 |
| T37 | Spoofing | Typosquatteter Installer oder Download | Code-Signierung, Checksummen, dokumentierte offizielle Quellen | F4 |
| T38 | Elevation of Privilege | Installer schreibt mit erhöhten Rechten an einen nutzerbeschreibbaren Pfad | Per-Machine-Installation, strikte ACLs, keine ungequoteten Pfade | H9 |
| T39 | Denial of Service | Ein schlechtes Release legt die Flotte lahm | Ringe, Versions-Pinning, Rollback unter einer Stunde | F5, L7 |

## 5. Explizite Nicht-Ziele

Das Folgende liegt außerhalb des Geltungsbereichs und muss als Restrisiko genannt werden:

- Ein kompromittiertes Betriebssystem, Kernel oder Browser.
- Ein bösartiger oder gezwungener Administrator mit Signing-Keys.
- Physischer Zugriff auf ein entsperrtes Gerät.
- Seitenkanalangriffe auf die WASM-Runtime oder CPU.
- Modell-Inversion oder Membership Inference gegen das lokale NER-Modell.
- Rechtliche Compliance-Garantien; das Produkt unterstützt Compliance-Arbeit, zertifiziert sie aber nicht.

## 6. Restrisiken nach geplanten Mitigationen

| Risiko | Restniveau | Eigentümer |
|---|---|---|
| Lokaler Admin deaktiviert die Extension oder Policy | Mittel | Kunden-MDM / Monitoring |
| Nutzer umgeht die Erkennung durch Tippen oder einen anderen Browser | Mittel | Enforcement-Modus + DLP-Policy |
| Zero-Day in Chromium oder im OS | Mittel | Vendor-Patching |
| False Negatives in der Erkennung | Mittel | Benchmark-Gates, Tenant-Tuning |
| Kompromittierung des Signing-Keys | Hohe Wirkung, geringe Wahrscheinlichkeit | Key-Management, HSM, Rotation |
| Modell-Drift über die Zeit | Mittel | Drift-Monitoring, Model Cards |

## 7. Review-Kadenz

- Dieses Modell bei jedem Major-Release und nach jedem Sicherheitsincident reviewen.
- Es aktualisieren, wann immer ein neuer Datenfluss, ein neues Netzwerkziel oder eine privilegierte Komponente hinzukommt.
- Die Mitigations-Spalte vor jedem Enterprise-Pilot gegen die Implementierung erneut prüfen.
