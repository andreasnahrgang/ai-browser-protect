<!-- doc-face: evidence -->
# Signierte Policy-Bundles

Ein signiertes Policy-Bundle erlaubt einem Administrator, Managed Settings auszuliefern, ohne
dem lokalen Storage des Browser-Profils zu vertrauen. Der Native Host verifiziert eine
Ed25519-Signatur über die exakten Bundle-Bytes, prüft Key-ID, Ablauf und
Rollback-Zähler und gibt erst dann die Policy an die Extension zurück.

Das ist A5 (#30). Es ist getrennt vom Signieren von Regel-Bundles (B4) und von den
Out-of-Band-Policy-Signaturhelfern der Admin-CLI.

## Bundle-Format

```json
{
  "schemaVersion": 1,
  "policyVersion": 7,
  "issuedAt": 1795730000000,
  "expiresAt": 1798322000000,
  "rollbackCounter": 12,
  "policy": {
    "enabled": true,
    "failClosed": true,
    "companySecrets": { "enabled": true }
  }
}
```

| Feld | Bedeutung |
|---|---|
| `schemaVersion` | Bundle-Schema, aktuell `1` |
| `policyVersion` | Monotone Policy-Version, mindestens 1 |
| `issuedAt` / `expiresAt` | Epoch-Millisekunden; Ablauf muss nach der Ausstellung liegen |
| `rollbackCounter` | Monotoner Zähler zum Ablehnen älterer Bundles |
| `policy` | Flaches Chrome-Managed-Policy-Objekt, von der Extension validiert |

Die Detached-Signaturdatei ist `<bundle>.sig` im schlüsselbewussten Format:

```
PG-SIG-1 <keyId> <base64 Ed25519 signature>
```

`keyId` sind die ersten 16 Bytes von SHA-256(raw public key), hex-kodiert. Eine bloße
Base64-Signatur wird als Legacy-Format akzeptiert.

## Auslieferung

Der Host liest `policy.json` und `policy.json.sig` aus demselben Installations-
verzeichnis wie die Regeln-Datei:

| Plattform | Standardpfad |
|---|---|
| Windows | `%ProgramData%\PrivacyGuardrail\policy.json` |
| Sonstige | `$ProgramData/PrivacyGuardrail/policy.json` (oder `PG_POLICY_PATH`) |

Die Public Keys werden in den Host kompiliert, nicht aus dem Policy-Verzeichnis gelesen:

```powershell
$env:PG_POLICY_PUBLIC_KEYS = "<old base64>,<new base64>"
./build-intune.ps1 -Version 1.2.0
```

`PG_POLICY_PUBLIC_KEY` bleibt für einen Schlüssel verfügbar. Wenn ein Schlüssel fehlerhaft ist,
schlägt der Host fail-closed. Ein Build ohne Policy-Key ist ein Entwicklungs-Build und
akzeptiert unsignierte Bundles; Produktionspakete müssen mindestens einen Schlüssel einbetten.

## Verifikation

Die `GET_POLICY`-Anfrage des Host führt diese Prüfungen in dieser Reihenfolge aus:

1. Bundle parsen und Schema, Version, Zeitstempel, Zähler und
   Policy-Objektgröße (256 KiB) erzwingen.
2. Die Detached-Signatur gegen den vertrauenswürdigen Policy-Key-Ring verifizieren; eine
   unbekannte Key-ID oder eine manipulierte Datei wird abgelehnt.
3. Ein abgelaufenes Bundle ablehnen.
4. `rollbackCounter` unterhalb des von der
   Extension gesendeten `lastRollbackCounter` ablehnen.

Die Antwort trägt `policy`, `policyVersion`, `policyIssuedAt`,
`policyExpiresAt`, `policyRollbackCounter`, `policyKeyId`,
`policySignatureValid` und `policySignatureRequired`.

Die Extension validiert die zurückgegebene Policy mit demselben
`validateManagedPolicy`-Code wie Chrome Managed Storage, prüft Ablauf und
Zähler erneut und speichert das Bundle erst nach Annahme. Ein abgelehntes Update lässt
das zuletzt verifizierte Bundle bestehen.

## Präzedenz und Anwendung

| Quelle | Präzedenz |
|---|---|
| Chrome Managed Policy (`chrome.storage.managed`) | Höchste |
| Verifiziertes signiertes Policy-Bundle | Mittlere |
| Lokale Einstellungen | Niedrigste |

Ein signiertes Bundle wird angewendet, wenn keine Chrome Managed Policy aktiv ist. Policy-
Felder werden in der UI gesperrt und `saveSettings` verweigert das Überschreiben. Wenn
beide Quellen existieren, gewinnt Chrome Managed Policy; entferne sie, damit das signierte
Bundle greift.

Die Extension synchronisiert das Bundle bei Installation, Browser-Start und alle 60 Minuten.
Ein geändertes Bundle löst denselben Settings-Broadcast aus wie eine Chrome Managed-Policy-
Änderung. Ein abgelaufenes Bundle wird ignoriert und lokale Einstellungen gelten wieder.

## Rollback-Schutz

Die Extension speichert den zuletzt akzeptierten `rollbackCounter` neben dem Bundle in
`chrome.storage.local`. Ein niedrigerer Zähler wird sowohl vom Host als auch von der
Extension abgelehnt.

Das ist Best-Effort: Ein lokaler Nutzer, der Extension-Storage umschreiben kann, kann auch
den Zähler zurücksetzen. Dieselbe Vertrauensgrenze gilt für jeden endpointseitigen Policy-
Cache. Das signierte Bundle verhindert gefälschte Policy-Inhalte; es macht ein
kompromittiertes Profil nicht vertrauenswürdig.

## Ein Bundle erstellen

Nutze die Admin-CLI:

```bash
npm run build:admin

npm run admin -- bundle policy.json \
  --version 7 \
  --expires 2027-01-31T00:00:00Z \
  --counter 12 \
  --out policy.bundle.json

export PG_POLICY_SIGNING_KEY="<base64 seed>"
npm run admin -- sign policy.bundle.json

export PG_POLICY_PUBLIC_KEY="<base64 public key>"
npm run admin -- verify-bundle policy.bundle.json --last-counter 11
```

`verify-bundle` prüft Envelope, Policy-Validierung, Ablauf, Zähler und
Signatur. Es endet mit 1 bei einem abgelaufenen Bundle, einem Rollback, einer ungültigen Policy oder einer
falschen Signatur.

## Grenzen

- **Keine Revocation-Liste.** Schlüssel werden durch Neu-Bauen des Host mit dem neuen Ring rotiert;
  ein altes Bundle bleibt gültig, bis es abläuft oder der Schlüssel entfernt wird.
- **Lokale Uhr.** Der Ablauf nutzt die Endpoint-Uhr. Eine stark abweichende Uhr kann
  ein gültiges Bundle ablehnen oder eines etwas länger akzeptieren.
- **Ein aktives Bundle.** Es gibt keinen gestaffelten Rollout oder Multi-Tenant-Auswahl.
- **Chrome Managed Policy gewinnt.** Signierte Bundles sind kein Ersatz für
  Enrollment-Policy, wenn beide vorhanden sind.
- **Der Host muss installiert sein.** Ein reiner Browser-Build kann ein signiertes
  Bundle nicht holen.
- **Unsignierte Entwicklungs-Builds** akzeptieren Bundles, wenn kein Policy-Key eingebettet ist.
  Produktions-Packaging muss den Schlüssel setzen.

## Tests

- `native-messaging-host/policy/policy_test.go` — Envelope-Validierung, Ablauf,
  Policy-Typ/Größe, Rollback.
- `native-messaging-host/policy_test.go` — `GET_POLICY` Erfolg, Manipulation, Ablauf,
  Rollback, unbekannter Schlüssel, fehlende Datei, unsignierter Entwicklungsmodus.
- `tests/shared/signed-policy.test.ts` — Parse, Ablauf, Rollback, State-
  Auswahl, Chrome-Präzedenz.
- `tests/background/signed-policy-sync.test.ts` — Anwenden, Rollback, Ablauf,
  Signatur-Pflicht, Entfernen, Host nicht verfügbar.
- `tests/shared/storage.test.ts` — Anwendung signierter Policy, Chrome-
  Präzedenz, Ablauf, gesperrte Felder.
- `npm run admin:smoke` — Bundle, Signieren, Verifizieren, Rollback- und Ablauf-Ablehnung.
