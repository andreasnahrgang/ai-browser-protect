<!-- doc-face: evidence -->
# Signieren von Firmenregeln und Schlüsselrotation

Firmenregeln entscheiden, was ein Tenant als sensibel behandelt. Ein lokaler Angreifer, der die
Regeln-Datei ersetzen kann, könnte Erkennungen stummschalten oder False Positives erzeugen. Der
Native Host verifiziert daher eine Detached-Ed25519-Signatur über die exakten Datei-
Bytes, bevor er eine Regel zurückgibt.

Diese Seite behandelt das Signaturformat, den vertrauenswürdigen Key-Ring und das Rotations-
Runbook.

## Vertrauensmodell

- Die Public Keys werden in das Host-Binary kompiliert. Sie werden nicht aus
  dem Regeln-Verzeichnis, der Registry oder der Extension gelesen.
- Der private Seed verlässt nie die Signing-Umgebung. Er wird über
  `PG_RULES_SIGNING_KEY` oder `-key` bereitgestellt.
- Ein Build ohne Public Key ist ein Entwicklungs-Build. Er akzeptiert unsignierte
  Regeln und meldet `signatureRequired: false`. Produktionspakete müssen
  mindestens einen Schlüssel einbetten.
- Eine fehlende, fehlerhafte, unbekannte oder ungültige Signatur lehnt die ganze
  Datei ab. Der Host gibt einen Fehler zurück; die Extension fällt auf das letzte bekannte
  gute Bundle zurück, wie in `docs/security/company-rule-bundles.md` beschrieben.
- Die Signatur deckt die Datei-Bytes ab, daher gibt es keinen Kanonisierungs-Schritt,
  der zwischen Signer und Verifier abweichen könnte.

## Signaturformate

Das aktuelle Format ist schlüsselbewusst:

```
PG-SIG-1 <keyId> <base64 Ed25519 signature>
```

`keyId` sind die ersten 16 Bytes von SHA-256(public key), hex-kodiert (32
Zeichen). Es ist ein Fingerprint, kein Geheimnis. Der Host wählt genau diesen
vertrauenswürdigen Schlüssel und lehnt die Datei ab, wenn die ID unbekannt ist. Das macht Rotation
deterministisch: Eine Signatur benennt den Schlüssel, der sie verifizieren muss.

Das Legacy-Format ist eine bloße Base64-Signatur. Sie trägt keine Key-ID, daher
verifiziert der Host sie gegen jeden vertrauenswürdigen Schlüssel in stabiler Reihenfolge. Sie bleibt während
der Migration akzeptiert, aber neue Signaturen sollten `PG-SIG-1` nutzen.

Hosts, die vor dem schlüsselbewussten Format gebaut wurden, akzeptieren nur die Legacy-Bytes. Deploye
zuerst den schlüsselbewussten Host und stelle dann den Signer um; `-legacy` behält die alte Ausgabe,
solange eine Flotte aktualisiert wird.

Die Antwort enthält `rulesKeyId` neben `signatureValid` und
`signatureRequired`, sodass ein Administrator auditieren kann, welcher Schlüssel die aktiven
Regeln signiert hat.

## Vertrauenswürdiger Key-Ring

Der Host unterstützt einen oder mehrere Public Keys:

| Build-Input | Bedeutung |
|---|---|
| `rulesPublicKeyBase64` | Legacy-Einzelschlüssel (`PG_RULES_PUBLIC_KEY`) |
| `rulesPublicKeysBase64` | Kommagetrennter Key-Ring (`PG_RULES_PUBLIC_KEYS`) |

Beides kann kombiniert werden; doppelte Schlüssel fallen zu einem Eintrag zusammen. Wenn ein übergebener Schlüssel
fehlerhaft ist, schlägt der Host fail-closed, statt ihn zu ignorieren.

Build-Beispiele:

```powershell
# ein Schlüssel
$env:PG_RULES_PUBLIC_KEY = "<base64 public key>"
./build-intune.ps1 -Version 1.2.0

# Rotations-Überlappung
$env:PG_RULES_PUBLIC_KEYS = "<old base64>,<new base64>"
./build-intune.ps1 -Version 1.2.0
```

```bash
go build -ldflags "-X main.rulesPublicKeysBase64=<old>,<new>" .
```

## Rotations-Runbook

Erzeuge das neue Schlüsselpaar offline und halte den alten Private Key bis
zum letzten Schritt verfügbar. Die Reihenfolge ist wichtig: Die Flotte muss dem neuen Schlüssel vertrauen, bevor eine
Regel damit signiert wird, und der alte Schlüssel muss vertrauenswürdig bleiben, bis jede Regeln-Datei
neu signiert ist.

1. **Vorbereiten.** Erzeuge das neue Ed25519-Schlüsselpaar. Notiere die neue Key-ID:
   `go run ./cmd/sign-rules -key <seed> -print-key-id`.
2. **Vertrauen erweitern.** Baue und deploye einen Host mit beiden Schlüsseln:
   `PG_RULES_PUBLIC_KEYS=<old>,<new>`. Mit dem alten Schlüssel signierte bestehende Regeln
   funktionieren weiter. Prüfe `rulesKeyId` in `GET_RULES` an einem Beispiel-Endpoint.
3. **Regeln neu signieren.** Signiere das Bundle mit dem neuen Schlüssel:
   `go run ./cmd/sign-rules -in company-secrets.json`. Die Standardausgabe ist
   `PG-SIG-1 <newKeyId> <signature>`. Deploye Regeln und Signatur zusammen.
   Prüfe, dass `rulesKeyId` jetzt die neue Key-ID meldet.
4. **Vertrauen verengen.** Sobald alle Deployments die neue Signatur nutzen, baue und
   deploye den Host nur mit `<new>`. Alte Signaturen werden nun mit
   `unknown key id` abgelehnt.
5. **Zurückziehen.** Vernichte den alten privaten Seed gemäß der Key-Management-
   Policy. Behalte den alten Public-Key-Fingerprint im Change-Record.

Wenn ein Schritt fehlschlägt, entferne den alten Schlüssel nicht. Ein Host, der beiden Schlüsseln vertraut, ist
sicher; ein Host, der nur einem Schlüssel vertraut, der die aktiven Regeln nicht signiert hat, ist es nicht.

## Signing-Befehle

```powershell
# Public Key und Fingerprint drucken
go run ./cmd/sign-rules -key $env:PG_RULES_SIGNING_KEY -print-public-key
go run ./cmd/sign-rules -key $env:PG_RULES_SIGNING_KEY -print-key-id

# mit dem aktuellen schlüsselbewussten Format signieren (Standard)
go run ./cmd/sign-rules -in company-secrets.json

# das Legacy-Bare-Base64-Format während der Migration signieren
go run ./cmd/sign-rules -in company-secrets.json -legacy
```

`-out` überschreibt den Signaturpfad; Standard ist `<in>.sig`.

## Fehlerverhalten

| Bedingung | Ergebnis |
|---|---|
| Kein Public Key im Build | Unsignierte Regeln akzeptiert; `signatureRequired: false` |
| Schlüssel konfiguriert, Signaturdatei fehlt | Fehler: `signature required but missing` |
| Fehlerhafter Header oder Base64 | Fehler; ganze Datei abgelehnt |
| Unbekannte `keyId` | Fehler: `unknown key id`; kein Fallback auf einen anderen Schlüssel |
| Signatur verifiziert nicht | Fehler: `signature is invalid` |
| Gültige Signatur | `signatureValid: true`, `rulesKeyId: <id>` |

## Grenzen

- **Keine Online-Revocation-Prüfung.** Die lokale Revocation-Liste
  (`trusted-keys/revoked.json`) wird beim Laden geprüft; es gibt kein OCSP oder CRL.
  Rotation ist eine Build-and-Deploy-Operation.
- **Eine Signatur pro Datei.** Während der Überlappung darf jeder vertrauenswürdige Schlüssel signieren. Es
  gibt keine Schwellen- oder Multi-Signatur-Anforderung.
- **Ein kompromittierter Signing-Key ist ein Incident.** Sofort mit dem
  Runbook rotieren; ACL und Bundle-Validierung kompensieren keine gültige
  Signatur eines Angreifers.
- **Der Signing-Key bleibt außerhalb des Repositorys.** CI-Release-Builds beziehen ihn
  aus einem Secret; lokale Builds ohne ihn erzeugen Entwicklungs-Hosts.
- **Die Extension vertraut dem Host-Ergebnis.** Die Signaturverifikation geschieht im
  Native Host, nicht im Browser. Ein kompromittiertes Host-Binary liegt außerhalb dieser
  Kontrolle; der Host selbst ist durch Release-Signierung und die ProgramData-ACL abgedeckt
  (`docs/security/least-privilege.md`).
- **Signierter Konzept-Pack (offen).** Die 20 Basisregeln liegen derzeit nur als
  Inline-Beispiele unter `examples/company-secrets/`; ein signierter Pack ist
  geplant und braucht den Offline-Signaturschlüssel des Release Engineering.

## Tests

- `native-messaging-host/rules/signature_test.go` — Stabilität und Länge der Key-ID,
  schlüsselbewusstes und Legacy-Parsing, fehlerhafte Header, kurze Signaturen.
- `native-messaging-host/rules_test.go` — gültige schlüsselbewusste Signatur, Rotations-
  Überlappung, Ablehnung des zurückgezogenen Schlüssels, unbekannte Key-ID, Legacy-Signatur gegen einen
  Key-Ring, manipulierte Datei, fehlerhafter Key-Ring, `rulesKeyId` in `GET_RULES`.
- `native-messaging-host/cmd/sign-rules/main_test.go` — schlüsselbewusste und Legacy-
  Ausgabe, Drucken der Key-ID, fehlender Schlüssel.
