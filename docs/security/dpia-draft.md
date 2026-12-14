<!-- doc-face: evidence -->
# DPIA-Entwurf — Privacy Guardrail

| Feld | Wert |
|---|---|
| Status | **Entwurf für DPO- und Rechts-Review** |
| Datum | 2026-11-26 |
| Verantwortlicher | DFKI GmbH (siehe `PRIVACY.md`) |
| Geltungsbereich | Public-Beta-Extension und Enterprise-Deployment-Komponenten |
| Verwandt | `PRIVACY.md`, `docs/security/dpo-review-package.md`, `docs/security/threat-model-v2.md`, ADR 0006, ADR 0007 |

> Dies ist ein Arbeitsentwurf, keine abgeschlossene Datenschutz-Folgenabschätzung und
> keine Rechtsberatung. Er zeichnet die Verarbeitung, die bewerteten Risiken und die
> Kontrollen auf, die im Code existieren. Ein DPO-Review und eine Produkt-/Rechts-Freigabe
> sind weiterhin nötig, bevor das Dokument als final gilt.

## 1. Warum eine DPIA

Die Extension verarbeitet Text, der personenbezogene Daten und besondere Kategorien
(Art. 9 DSGVO) enthalten kann, und kann Originalwerte im
Identity Vault speichern. Die Verarbeitung ist lokal, aber der Umfang des Enterprise-Deployments
und die Sensibilität der Daten machen eine strukturierte Bewertung angemessen, selbst
wo eine DPIA nicht strikt verpflichtend ist.

## 2. Verarbeitungsbeschreibung

| Element | Beschreibung |
|---|---|
| Betroffene Personen | Nutzer der Extension und jede Person, deren Daten in eingefügtem Text erscheinen |
| Datenkategorien | Namen, Kontaktdaten, Finanzdaten, Netzwerk-Identifikatoren, Standorte, Zugangsdaten, Organisationsdaten, Freitext und potenziell Art.-9-Daten |
| Quelle | Text, den der Nutzer in eine unterstützte Chat-Seite einfügt oder auf einer solchen Seite kopiert |
| Zweck | Personenbezogene Daten erkennen, prüfen, ersetzen und wiederherstellen, bevor sie einen Dritt-AI-Dienst erreichen |
| Speicherung | `chrome.storage.local` (Einstellungen, Platzhalter, Vault, Feedback, System-Check) und `chrome.storage.session` (nur Session-Mappings und der Vault-Datenschlüssel) |
| Empfänger | Keine bei DFKI; optionaler kundenkontrollierter SIEM-Webhook (Enterprise, opt-in per Managed Policy; metadata-only; nicht im öffentlichen Store-Build enthalten) |
| Übermittlungen | Keine durch die Extension; eine spätere Übermittlung des Nutzers an einen AI-Provider unterliegt diesem Provider |
| Retention | Bis der Nutzer die Daten löscht; Feedback auf 1.000 Einträge begrenzt; Session-Storage am Ende der Browser-Session geleert |

## 3. Notwendigkeit und Verhältnismäßigkeit

- Erkennung und Ersetzung sind die Funktion, die der Nutzer anfordert. Daten werden
  lokal und nur für die Dauer des Reviews verarbeitet.
- Der Identity Vault ist optional. Er existiert, um Ersetzungen über Sitzungen und
  Provider hinweg konsistent zu halten, was versehentliche Offenlegung in
  Folgenachrichten reduziert. Er kann abgeschaltet werden; bei ausgeschaltetem
  Cross-Session-Memory bleiben Originale nur im Session-Storage.
- Die Vault-Verschlüsselung ist optional und standardmäßig aus. Wenn aktiviert, werden Originale
  als AES-256-GCM-Envelope gespeichert; der Datenschlüssel wird mit einem
  PBKDF2-abgeleiteten Schlüssel gewrappt und nur im Session-Speicher gehalten.
- Die Extension erstellt keine Profile, betreibt keine Analytics und überträgt
  keine Inhalte an DFKI.

## 4. Risiken und Kontrollen

| Risiko | Wahrscheinlichkeit | Auswirkung | Kontrollen | Restrisiko |
|---|---|---|---|---|
| Lokaler Prozess oder anderes Profil liest den Vault | Mittel | Hoch | Optionaler AES-256-GCM-Envelope; Session-only-Datenschlüssel; manuelles Lock; OS-Keystore-Wrap; Idle-Auto-Lock | Niedrig–Mittel; Vertrauensgrenze gleicher Nutzer |
| Verlorene Passphrase zerstört den Vault | Mittel | Mittel | Explizite Warnung vor der Verschlüsselung; Klartext-Export verfügbar; Reset-Pfad dokumentiert | Akzeptiert, für den Nutzer sichtbar |
| Page-Script liest Originale aus dem DOM | Niedrig | Hoch | Closed-Shadow-Root-UI; Originale außerhalb des Page-DOM; nur Platzhalter | Niedrig |
| Bösartige Seite fälscht Paste-/Composer-Events | Mittel | Mittel | Events als Hinweise behandelt; Composer neu gelesen; generische und fail-closed Pfade | Niedrig–Mittel |
| Extension-Update oder NMH-Binary wird ersetzt | Niedrig | Kritisch | Signierte Release-Artefakte, stabile Extension-ID, NMH-Signaturprüfungen, ProgramData-ACLs, Least-Privilege-Installer | Niedrig |
| Firmenregeln lecken | Niedrig | Hoch | Regeln bleiben lokal; signierte Bundles; Audit speichert nur Regel-IDs | Niedrig |
| Lokale Audit-Metadaten werden missbraucht oder lecken | Niedrig | Mittel | Metadata-only-Schema, HMAC-Identifikatoren, Hash-Kette, Retention, nur lokal; Export ist manuell | Niedrig |
| SIEM-Weiterleitung leckt Inhalte | Niedrig | Hoch | Metadata-only-Schema (nie Prompts, Responses oder Original-PII), opt-in per Managed Policy und standardmäßig aus, host-seitiger Bearer- oder mTLS-Webhook mit gepinnter CA und HTTPS-Zwang, größenbegrenzter Spool mit gezählten Drops, Kill-Switch, Cursor-Gap-Marker; Redaktion durch die Content-Schmuggel-Tests abgedeckt | Niedrig–Mittel; Spool-Verschlüsselung (E6) und HSM-Custody (E1) offen, Datei-ACL schützt nicht vor dem aufrufenden Nutzer |
| Nutzer fügt Daten besonderer Kategorie ein und sendet sie an einen AI-Provider | Mittel | Hoch | Review-UI, Warnungen, assistive Positionierung; der Provider bleibt ein separater Verantwortlicher | Geteilt mit Nutzer/Provider |
| Browser-Kompromittierung, während der Vault entsperrt ist | Niedrig | Kritisch | Nur Session-Speicher; Lock-Kontrolle; OS-Schutz ist Verantwortung des Nutzers/Administrators | Akzeptiert |

## 5. Rechte betroffener Personen

Da DFKI keine Nutzerinhalte hält, werden Auskunft, Berichtigung, Löschung, Einschränkung
und Portabilität lokal ausgeübt:

- Datensätze in der Vault-Karte ansehen und bearbeiten,
- eine JSON-Kopie exportieren,
- Datensätze löschen, den Vault leeren oder einen gesperrten Vault zurücksetzen,
- Einstellungen zurücksetzen und das Feedback-Log leeren,
- die Extension deinstallieren, was `chrome.storage.local` entfernt.

Die Datenschutzrichtlinie beschreibt diese Pfade in §9.

## 6. Enterprise-Komponenten

- **Managed Policy** enthält Konfiguration, keine Nutzerinhalte. Sie wird lokal
  aus Chrome Managed Storage gelesen.
- **NMH** liefert signierte Regel-Bundles und OS-Key-Wrapping (DPAPI, Keychain,
  libsecret). Er erhält keine Prompts, Responses oder Original-PII.
- **Audit** Stufe 1 ist lokal implementiert: metadata-only Events, eine Hash-Kette,
  ein HMAC-Checkpoint, Retention und ein manueller JSON-Export. Die Extension selbst
  hat keinen Audit-Egress. **SIEM-Stufe 2a/2b ist im Enterprise-Strang implementiert**
  (ADR 0007, ADR 0021): Die Extension übergibt Batches an den NMH, der die
  metadata-only Events spoolt und host-seitig per Bearer oder mTLS an den
  kundenkonfigurierten Webhook weiterleitet, opt-in und standardmäßig aus,
  kill-switch-gated. CEF/OCSF und ein Incident-Reporter bleiben offen.
- **Flottenstatus** ist ein lokaler Metadaten-Snapshot, den der NMH unter dem
  Application-Data-Verzeichnis des Nutzers schreibt: Versionen, Policy-Zählungen/-Hash, Regel-Zählungen,
  Signaturzustand und Sync-Zeitstempel. Er enthält keine Inhalte und keine Nutzer- oder
  Geräte-Identifikatoren. Das MDM eines Administrators kann ihn lokal lesen; DFKI erhält
  ihn nicht. Siehe `docs/security/fleet-inventory.md`.

### SIEM-Metadaten, Spool und mTLS

Die opt-in SIEM-Weiterleitung überträgt ausschließlich das metadata-only Audit-Schema:
Event-Typ, Severity, Zeitstempel, Zählungen und Dauer, feste Fehler-/Reason-Codes,
HMAC-Pseudonyme für Actor und Gerät, Regel-/Pack-IDs sowie Policy-Version und
Setting-Namen. Prompts, Responses, Original-PII, Platzhalter, Regel-Patterns und
Freitext haben im Schema keinen Platz; unbekannte Felder werden verworfen.

- **Transport und Authentisierung.** Endpoint, Bearer-Token, Client-Zertifikat,
  Private Key und CA liegen host-lokal in `%ProgramData%\PrivacyGuardrail`
  (`siem-host.json`, `pki\`); die Extension wählt nur `enabled` und `authMode`.
  mTLS authentisiert den Host gegenüber dem Kunden-SIEM, nicht den einzelnen Nutzer.
  HTTPS ist Pflicht, Redirects werden nicht verfolgt, die Server-CA ist gepinnt.
- **Spool.** Der Host schreibt die Events als JSONL in einen per-Nutzer-Spool unter
  `os.UserCacheDir()/PrivacyGuardrail/siem` (Windows:
  `%LOCALAPPDATA%\PrivacyGuardrail\siem\spool.jsonl`, POSIX-Modus `0600`,
  Verzeichnis `0700`), begrenzt auf 10.000 Einträge. Bei Überlauf werden die
  ältesten Events verworfen; der Verlust wird in einem persistenten Drop-Zähler
  geführt und überlebt Prozessneustarts. Der Spool wird nach bestätigtem HTTP-2xx
  atomar gekürzt. Die Verzeichnis-ACL wird explizit gesetzt (Besitzer, SYSTEM,
  Administratoren; kein `Users`-Eintrag, keine Vererbung aus `%ProgramData%`); ein
  altes maschinenweites `siem-spool.jsonl` sichert der Installer per ACL und meldet
  es. Der Spool ist weiterhin **nicht verschlüsselt** (E6 ist ein separates Paket)
  und liegt bis zur Zustellung bzw. bis zum administrativen Entfernen auf dem
  Gerät. Grenze: Für den aufrufenden Nutzer und für Geräte-Backups ist der Inhalt
  im Klartext lesbar; die ACL schützt gegen andere lokale Nutzer, nicht gegen diese
  beiden.
- **Datenminimierung.** Standard aus, Aktivierung nur per Managed Policy,
  Batch-Grenzen, kein Incident-Reporter, Kill-Switch stoppt jeden Versand. Lokales
  Auditieren bleibt bei jedem Fehler unberührt.
- **Status.** `GET_SIEM_STATUS` zeigt Zertifikats-Subject/-Ablauf und Endpoint-Host,
  aber keine Pfade, Tokens oder Key-Material. Cert-Subject/Issuer und Endpoint-Host
  können Tenant-Identifikatoren enthalten; sie sind deshalb Teil dieser Bewertung,
  nicht der Event-Payload.
- **Ehrliche Grenzen.** Die Custody „Datei + ACL“ schützt gegen andere lokale Nutzer,
  nicht gegen den aufrufenden Nutzer; HSM/TPM und Spool-Verschlüsselung sind eigene
  Pakete (E1/E6). Retention und Endpoint-Ziel bestimmt der Kunde; DFKI betreibt
  kein Backend und erhält keine SIEM-Daten. Dieses Dokument ist keine
  Zertifizierungsaussage.

## 7. Offene Punkte vor der Freigabe

1. DPO-Review dieses Entwurfs, von `PRIVACY.md` und
   `docs/security/dpo-review-package.md`.
2. Die Verantwortlichenrolle bestätigen, da alle Inhaltsverarbeitung lokal ist und
   DFKI keine Nutzerinhalte erhält.
3. Retention-Konfiguration für Enterprise-Deployments und der daraus folgende DPIA-
   Nachtrag.
4. Die rechtliche Formulierung für „assistiv, nicht compliant“ in allen Kunden-
   materialien bestätigen.
5. DPO-Review der implementierten SIEM-Stufen 2a/2b (metadata-only, opt-in,
   kill-switch-gated, host-seitiges mTLS, ADR 0007/0021) als Teil dieser Freigabe;
   CEF/OCSF und ein Incident-Reporter bleiben unimplementiert und brauchen ihr eigenes
   Review.
6. Engineering-Follow-ups, keine Blocker für dieses Review: Rotation der Signing-Keys
   und Multi-Version-Regel-Rollback.

Seit dem Entwurf bereits implementiert: OS-Keystore-Wrap (#185, ADR 0006) und Idle-
Auto-Lock (#185); Audit-Stufe 1 (#22, ADR 0007); SIEM-Stufe 2a (ADR 0007,
Enterprise, opt-in) und Stufe 2b mTLS (ADR 0021, host-seitig).

## 8. Review-Log

| Datum | Reviewer | Ergebnis |
|---|---|---|
| 2026-11-26 | Engineering | Entwurf erstellt; nicht von DPO oder Rechtsreviewt |
| 2026-11-26 | Engineering | Aktualisiert für implementierten OS-Wrap und Auto-Lock; Review-Paket vorbereitet; DPO-/Rechtsentscheidung ausstehend |
| 2026-12-01 | Engineering | Aktualisiert für implementierte SIEM-Stufe 2a (metadata-only, opt-in, über den NMH); DPO-/Rechtsentscheidung weiterhin ausstehend |
| 2026-12-14 | Engineering | SIEM-Stufe 2b (host-seitiges mTLS, Spool/Custody, Status-Redaktion) ergänzt; DPO-/Rechtsentscheidung weiterhin ausstehend |
