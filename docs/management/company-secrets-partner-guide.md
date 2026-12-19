<!-- doc-face: external -->
# Company Secrets für Integrationspartner und Reseller

Dieser Leitfaden beschreibt, wie ein Partner Company Secrets bei einem Kunden
einführt: Discovery, Workshop, Regel-Erstellung, Validierung, Signierung,
Deployment, Rollback und Notfall-Abschaltung. Er richtet sich an
Integrationspartner, Reseller und deren technische Ansprechpartner.

Die Einzelheiten bleiben in den verlinkten Dokumenten. Diese Seite ist der
Ablauf, nicht die Spezifikation.

## Einordnung und Grenzen

Privacy Guardrail prüft eingefügten Text lokal im Browser, bevor er in einen
unterstützten KI-Chat gelangt, zeigt ein Review-Overlay und ersetzt bestätigte
Werte durch typisierte Platzhalter. Company Secrets ergänzt die eingebauten
Detektoren um tenant-spezifische Regeln für eigene Identifier.

Grenzen, die in jedem Angebot, Workshop und Abschlussbericht genannt werden:

- **Assistenz-Tool, kein DLP-Ersatz.** Es gibt keinen Netzwerk-Sensor, keinen
  Proxy und keinen CASB. Das Produkt ersetzt weder Microsoft Purview noch eine
  andere DLP-Suite.
- **Nur Paste.** Geprüft werden Paste-Ereignisse auf unterstützten Seiten.
  Tippen, IME und Drag-and-drop werden nicht abgefangen; eine
  `failClosed`-Policy blockiert nur unverifizierte Paste-Ziele.
- **Keine Compliance-Zertifizierung.** Das Produkt besitzt keine Zertifizierung
  und trifft keine Konformitätsaussage zu ISO 27001, ISO 42001, EU AI Act oder
  anderen Rahmenwerken.
- **Keine Rechtsberatung.** Der Partner bewertet keine Rechtsfragen;
  Datenschutz-, Betriebsrats- und Arbeitsrechtsfragen klärt der Kunde mit
  seinen Beratern.

## Produktfamilie: Company Secrets und KI Blocker

Company Secrets ist eine querschnittliche Enterprise-Funktion der
Privacy-Guardrail-Produktfamilie und wird über die Browser-Erweiterung, den
Native Messaging Host und die Managed Policy ausgerollt. Das neueste Produkt
der Familie ist der **KI Blocker** (intern: AI Site Shield): Er soll
KI-Verzeichnisse und KI-Wrapper blockieren oder warnen. Stand:
**P0/P1-Fundament, noch kein Pilot, kein GA.**

Für Partner wichtig: Der KI Blocker ist heute noch nicht über das
Company-Secrets-Pack ausrollbar. Der Pack-Envelope ist strikt auf
`company-secrets` ausgelegt; ein KI-Shield-Payload braucht ein eigenes Paket
oder eine Erweiterung des Hosts – beides ist noch nicht umgesetzt. Versprechen
Sie Kunden daher keine KI-Blocker-Regeln über bestehende Company-Secrets-Packs.
Die Administration von Company Secrets läuft heute über CLI und
Richtlinien-Dateien; eine grafische Verwaltungskonsole ist als separates Produkt
vorgeschlagen (ADR 0022, Status „Vorgeschlagen"), aber nicht verfügbar.

## Rollen

| Rolle | Wer | Aufgabe |
|---|---|---|
| Sponsor | Kunde, Management | Scope, Budget, Entscheidung |
| Compliance | Kunde, Datenschutz/Recht | Datenklassen, Grenzen, Freigabe |
| IT-Administration | Kunde, IT | Intune, Registry, Native Host, Trust Root |
| Partner-Berater | Partner | Workshop, Regeln, Validierung, Übergabe |
| Regel-Owner | Kunde, Fachbereich | Inhalt, Beispiele, Pflege, Allowlist |

## Ablauf

| Phase | Aktivität | Ergebnis | Referenz |
|---|---|---|---|
| 1 | Discovery | Scope, Datenklassen, Sites, Rollout-Ringe | unten |
| 2 | Workshop | Priorisierte Begriffskandidaten, Baseline-Entscheidung | [Workshop](company-secrets-workshop.md) |
| 3 | Regel-Erstellung | Ausgefülltes Worksheet mit Beispielen und Ownern | [Worksheet](company-secrets-worksheet.md) |
| 4 | Validierung | Schema, RE2-Kompilierung, Dry Run, Konflikte | unten |
| 5 | Signierung | Signiertes Pack und Trust Root | unten |
| 6 | Deployment | Managed Policy und/oder Native Messaging Host | unten |
| 7 | Verifikation | Pack-Karte, Fleet-Status, Signatur gültig | unten |
| 8 | Rollback / Kill Switch | Vorheriges Pack oder Notfall-Abschaltung | unten |

## 1. Discovery

Vor dem Workshop klären:

- Welche KI-Chats und welche Browser werden genutzt (Chrome, Edge, weitere
  Hosts)?
- Welche Datenklassen sollen erkannt werden (Projektcodes, Ticket-IDs, interne
  Referenzen, eigene Geheimnisse)?
- Was existiert bereits (Purview, DLP, Klassifizierung, Richtlinien)?
- Wer entscheidet über Regeln, Allowlists und Rollout-Ringe?
- Gibt es Betriebsrat, Datenschutzbeauftragten oder weitere Freigaben?

Ergebnis: ein einseitiges Scope-Dokument. Keine echten Geheimnisse oder
personenbezogenen Daten in Discovery-Unterlagen kopieren.

## 2. Workshop

Der Workshop priorisiert Begriffe und entscheidet über die Baseline. Ablauf,
Rollen, Moderationshinweise und die Priorisierungsmatrix stehen im
[Workshop-Leitfaden](company-secrets-workshop.md).

## 3. Regel-Erstellung

Jede Regel wird im [Worksheet](company-secrets-worksheet.md) erfasst: Begriff,
Synonyme, Wertmuster, Kontextwörter, Allowlist, Severity, Positiv- und
Negativ-Beispiel, Owner, Aktiv-Status.

Regeln für gute Regeln:

- Ein Konzept pro Regel, ein eindeutiger Owner.
- Spezifischer Präfix und begrenzte Quantoren statt breiter Muster.
- Immer ein Negativ-Beispiel angeben, das nicht matchen darf.
- Kontextwörter nur, wenn sie das Muster wirklich eingrenzen.
- Allowlist-Einträge begründen und regelmäßig prüfen.

## 4. Validierung

Zwei Prüfungen vor der Signierung, eine danach:

```sh
# Struktur, Limits, Signaturen im Repository
npm run check:company-packs

# Schema, RE2 und Dry Run gegen einen synthetischen Korpus
cd native-messaging-host
go run ./cmd/validate-rules -in company-secrets.json -corpus <korpus-verzeichnis>
```

```powershell
# Signatur, Trust Root und Revocation mit dem Host (nach dem Signieren)
.\CompanySecretsHost.exe -verify .\company-secrets.json -keys .\trusted-keys
```

Der Dry Run prüft keine Signatur und ist kein Benchmark. Er zeigt, dass Regeln
kompilieren und ob sie sich überlappen. Details:
[Regelvalidierung](../security/rule-validation.md).

Die generischen Konzeptsätze und ein synthetischer Korpus liegen unter
`examples/company-secrets/` (`concepts-core10.rules.json`,
`concepts-extended20.rules.json`, `corpus.json`). Tenant-spezifische Regeln
gehören in ein Tenant-Pack, nicht in dieses Repository.

## 5. Signierung

Das Tenant-Pack wird mit einem Ed25519-Schlüssel des Tenants signiert:

```sh
node scripts/company-secrets/sign-pack.js \
  tenant-pack/company-secrets.json \
  /secure/path/tenant-signing-key.pem
```

Regeln zur Schlüsselverwaltung:

- Das Schlüsselpaar entsteht in der vertrauenswürdigen Umgebung des Tenants.
- Der **private Schlüssel liegt nie auf einem Endpoint**, nie im Repository und
  nie im Intune-Paket. Auf Endpoints liegt nur der öffentliche Schlüssel im
  Trust Root.
- `keyId` ist der Fingerprint des öffentlichen Schlüssels, kein frei gewählter
  Name. Der Signer schreibt ihn vor dem Signieren in das Pack.
- Die Signatur liegt neben dem Pack als `<pack>.sig` im Format
  `PG-SIG-1 <keyId> <base64>`.
- Nach dem Signieren nichts mehr am Pack ändern, auch keine Zeilenenden. Das
  Pack wird als LF ausgeliefert; `.gitattributes` markiert Packs und
  Signaturen als `-text`.

Details, Rotation und Revocation:
[Pack-Lebenszyklus](../developer/company-secrets-packs.md).

## 6. Baseline

Die Managed Policy kennt `companySecrets.baseline`:

| Wert | Bedeutung |
|---|---|
| `none` | Kein generischer Grundregelsatz |
| `core10` | Zehn generische Konzepte (Standard) |
| `extended20` | Erweiterter Satz mit 20 Konzepten |

Die Regelsätze liegen als `examples/company-secrets/concepts-core10.rules.json`
und `concepts-extended20.rules.json` vor. `core10` ist der Standard und für die
meisten Kunden ausreichend. `extended20` lohnt sich nur, wenn die zusätzlichen
Konzepte nachweislich in der KI-Nutzung des Kunden vorkommen und das Team die
zusätzliche Review-Last tragen will. `none` ist nur sinnvoll, wenn der Kunde
ausschließlich eigene Regeln einsetzt und das ausdrücklich entscheidet.

Tenant-spezifische Regeln werden weiterhin über das signierte Pack oder
`companySecrets.rules` verteilt.

## 7. Deployment

Zwei Wege, oft kombiniert:

**Managed Policy (Intune/Registry).** Chrome Managed Storage über den
Namespace `3rdparty.extensions.gpjhocajjbfabmaamiabdnnmckfapbkl`. Unter Windows:
`HKLM\SOFTWARE\Policies\Google\Chrome\3rdparty\extensions\<id>`. Das ist
**keine ADMX-Policy**; Intune braucht ein Platform Script oder einen Custom-
OMA-URI. Policy-Werte werden gegen `schemas/managed-policy.json` validiert.
Siehe [Managed-Policy-Testplan](../release/managed-policy-test-plan.md).

**Native Messaging Host (NMH).** Der Host liest lokale, signierte Dateien unter
`%ProgramData%\PrivacyGuardrail\`:

```text
%ProgramData%\PrivacyGuardrail\company-secrets.json
%ProgramData%\PrivacyGuardrail\company-secrets.json.sig
%ProgramData%\PrivacyGuardrail\packs\active.json
%ProgramData%\PrivacyGuardrail\trusted-keys\<keyId>.pub
%ProgramData%\PrivacyGuardrail\trusted-keys\revoked.json
```

Die Extension stellt keine Regel-Anfragen an das Netzwerk; der optionale
HTTPS-Download läuft im Host und nur, wenn der Administrator beide URLs
konfiguriert. Siehe [Regelverteilung](../security/rule-distribution.md) und
[Pack-Deployment](../release/company-secrets-deployment.md).

In Intune sind **zwei Einträge** nötig: der Win32-App-Eintrag für den Host und
die Extension-Force-Install-Policy. Ohne den zweiten Eintrag erreicht die
Extension die Geräte nicht.

Rollout in Ringen (Pilot, Ring 1, Ring 2, breit). Ein Ring wird über eine neue
Paketversion und Zuweisung fortgeschrieben, nie durch Bearbeiten eines Packs in
place. Die Check-in-Frequenz des Rings bestimmt das Rollback-Fenster.

## 8. Verifikation

Nach dem Deployment pro Endpoint prüfen:

- Die Options-Seite zeigt Pack-ID, Version, aktive Regelzahl und eine
  verifizierte Signatur.
- Der Host meldet `rulesKeyId` und Signaturstatus.
- `mdm/Get-PrivacyGuardrailStatus.ps1 -FailOnStale` ist grün.
- Ein Test-Paste mit synthetischem Text erzeugt das erwartete Overlay.

Fehlercodes und ihre Bedeutung stehen in der Deployment-Dokumentation
(`PACK_SIGNATURE_MISSING`, `PACK_SIGNATURE_INVALID`, `PACK_KEY_UNKNOWN`,
`PACK_REVOKED`, `PACK_UNSUPPORTED`, `PACK_FEATURE_UNSUPPORTED`,
`PACK_MALFORMED`).

## 9. Rollback

1. **Blutung stoppen:** `killSwitch: true` über die Managed Policy
   veröffentlichen. Die Extension sperrt die Erkennung, leert den Matcher und
   schreibt ein kritisches Audit-Event.
2. **Vorheriges Pack bereithalten:** Die letzte Pack-Datei und ihre Signatur pro
   Tenant aufbewahren; nie neu erstellen.
3. **Zurückrollen:** `install-pack.ps1 -PackPath <vorheriges-pack>` oder die
   vorherige Policy-Version ausrollen.
4. **Verifizieren:** Pack-Karte und Fleet-Status müssen die alte Pack-ID,
   Version und eine gültige Signatur zeigen.

Ein Rollback braucht einen vorhandenen LKG-Cache oder das vorherige Pack. Es
gibt eine LKG-Ebene, keine Mehrversions-Historie. Details:
[Firmenregel-Bundles](../security/company-rule-bundles.md).

## 10. Kill Switch

```json
{
  "enabled": true,
  "killSwitch": true,
  "companySecrets": { "enabled": false }
}
```

`killSwitch` ist nur über Managed Policy oder ein verifiziertes signiertes
Policy-Bundle wirksam, nicht über lokale Einstellungen. Nach dem Incident
entfernen oder auf `false` setzen; die Regeln werden beim nächsten Sync wieder
geladen. Siehe [Kill Switch](../security/kill-switch.md).

## Übergabe-Checkliste

- [ ] Scope, Sites und Rollout-Ringe dokumentiert
- [ ] Begriffe priorisiert, Owner pro Regel benannt
- [ ] Baseline-Entscheidung (`none`, `core10`, `extended20`) begründet
- [ ] Positiv- und Negativ-Beispiele pro Regel vorhanden
- [ ] Allowlist-Einträge begründet
- [ ] Validierung und Dry Run ohne offene Fehler
- [ ] Signaturschlüssel-Custody und Trust-Root-Verantwortung geklärt
- [ ] Deployment-Weg (Policy, NMH oder beides) und Intune-Einträge festgelegt
- [ ] Vorheriges Pack und Rollback-Verantwortlicher benannt
- [ ] Kill-Switch-Drill terminiert
- [ ] Grenzen kommuniziert (Assistenz, kein DLP-Ersatz, keine Zertifizierung,
      nur Paste, keine Rechtsberatung)
- [ ] Nächster Review-Termin
