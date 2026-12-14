<!-- doc-face: evidence -->
# Policy-Admin-CLI

`scripts/admin-cli.ts` ist der Operator-Einstiegspunkt für Managed Policy. Es
validiert mit demselben Code, den die Extension nutzt, signiert und verifiziert eine Detached-
Policy-Signatur, erzeugt einen redigierten Diff und simuliert die effektiven
Einstellungen und Firmenregeln gegen einen synthetischen Korpus.

## Befehle

```bash
npm run build:admin
npm run admin -- validate examples/sample-tenant/policy.json
npm run admin -- diff examples/sample-tenant/policy.json examples/sample-tenant/policy-next.json
npm run admin -- simulate examples/sample-tenant/policy.json --corpus examples/sample-tenant/corpus
```

| Befehl | Zweck |
|---|---|
| `validate <policy.json>` | Jeden Managed-Policy-Key mit `validateManagedPolicy` validieren |
| `bundle <policy.json>` | Einen Signed-Policy-Envelope mit Version, Ablauf und Zähler bauen |
| `sign <policy.json\|bundle.json>` | `PG-SIG-1 <keyId> <signature>` in `<file>.sig` schreiben |
| `verify <policy.json\|bundle.json>` | Eine Detached-Signatur gegen einen Public Key verifizieren |
| `verify-bundle <bundle.json>` | Envelope, Policy, Ablauf, Zähler und Signatur verifizieren |
| `diff <old> <new>` | Struktureller Diff, standardmäßig redigiert |
| `simulate <policy.json>` | Effektive Einstellungen plus Company-Rule-Dry-Run |
| `rules <action> <bundle>` | draft/review/approve/publish/retire oder status/verify-ledger |

Gemeinsame Flags: `--json`, `--help`. Befehlsspezifische Flags:

| Flag | Genutzt von | Bedeutung |
|---|---|---|
| `--out <path>` | `sign` | Signaturpfad, Standard `<policy>.sig` |
| `--sig <path>` | `verify` | Eingabepfad der Signatur |
| `--key <base64>` | `sign` | Ed25519-Seed; Standard `PG_POLICY_SIGNING_KEY` |
| `--public-key <base64>` | `verify` | Ed25519-Public-Key; Standard `PG_POLICY_PUBLIC_KEY` |
| `--corpus <path>` | `simulate` | `.txt`-Datei oder Verzeichnis |
| `--show-values` | `diff` | Nicht-sensible skalare Werte einschließen |
| `--version <n>` | `bundle` | Policy-Version |
| `--expires <iso\|epoch-ms>` | `bundle` | Ablauf, erforderlich |
| `--issued <iso\|epoch-ms>` | `bundle` | Ausstellungszeit, Standard jetzt |
| `--counter <n>` | `bundle` | Rollback-Zähler, erforderlich |
| `--last-counter <n>` | `verify-bundle` | Ein Bundle unterhalb dieses Zählers ablehnen |
| `--actor <name>` | `rules`-Übergänge | Actor-Identität (oder `PG_ACTOR`) |
| `--ledger <path>` | `rules` | Lifecycle-Ledger, Standard `<bundle>.lifecycle.json` |

Exit-Codes: `0` bestanden, `1` Validierungs- oder Signaturfehler, `2` Nutzung oder I/O.

## Validierung

Die Validierung ist der Validator der Extension selbst, keine Kopie:

- unbekannte Policy-Keys sind Fehler,
- Typen, Enums, numerische Bereiche und `companySecrets`-Verschachtelung werden geprüft,
- Firmenregeln werden auf ID, RE2-sicheres Pattern, Entity-Typ, Ersetzung,
  Priorität, Quelle, Version und Metadaten geprüft.

Die Ausgabe listet die gesperrten Feldnamen. `--json` ist für CI geeignet.

## Diff und Redaktion

Der Standard-Diff druckt nie Werte. Er meldet hinzugefügte, entfernte und geänderte
Pfade plus die Werttypen. Firmenregeln werden nach Regel-ID und Feld-
namen verglichen; ein geändertes Pattern oder eine geänderte Ersetzung wird als `value redacted` gemeldet, nie
gedruckt. Allow-/Block-/Kuratierte Listen werden als Längenänderung gemeldet, nicht als
Einträge.

`--show-values` schließt Werte nur für nicht-sensible skalare Pfade ein. Listen,
Regel-Patterns, Ersetzungstemplates und URL-Listen bleiben redigiert.

## Simulation

`simulate` merged die Policy über die lokalen Defaults mit derselben
`applyManagedPolicy`-Funktion wie die Extension und zeigt:

- Schutz, `failClosed`, Ersetzungsmodus, NER-Provider,
- Zählungen von Allow-/Block-/Kuratierte Listen,
- aktivierte Detection-Gruppen,
- Firmenregel-Gesamtzahlen und per-Regel-Match-Zählungen auf dem Korpus,
- Validierungsfehler.

Der Company-Rule-Dry-Run nutzt JavaScript `RegExp` **nach** dem RE2-Subset-
Sicherheitscheck. Der Rust-Matcher und der Go-Host bleiben maßgeblich. Für exaktes
RE2-Verhalten:

```bash
npm run rules:validate -- -in native-messaging-host/company-secrets.json -corpus native-messaging-host/testdata/dry-run-corpus
```

## Signieren

Policy-Signaturen nutzen denselben schlüsselbewussten Envelope wie Regel-Signaturen:

```
PG-SIG-1 <keyId> <base64 Ed25519 signature>
```

`keyId` sind die ersten 16 Bytes von SHA-256(raw public key), hex-kodiert. Der
private Seed ist ein 32-Byte-Base64-Wert. Die Signatur deckt die exakten Policy-
Datei-Bytes ab.

Policy-Bundles werden von der Extension erzwungen: Der Native Host verifiziert die
Signatur, Key-ID, Ablauf und den Rollback-Zähler, und die Extension wendet die
Policy nur an, wenn keine Chrome Managed Policy aktiv ist. Siehe
`docs/security/signed-policy.md`.

Die Befehle `sign` und `verify` der CLI bleiben für Out-of-Band-Austausch nützlich;
`verify-bundle` prüft zusätzlich Envelope und Policy.

Der Befehl nutzt einen policy-spezifischen Schlüssel:

```bash
export PG_POLICY_SIGNING_KEY="<base64 seed>"
npm run admin -- sign policy.json

export PG_POLICY_PUBLIC_KEY="<base64 public key>"
npm run admin -- verify policy.json
```

Key-IDs und Seeds werden nicht ins Repository geschrieben. Policy-Keys werden mit
demselben Überlappungsmuster wie Regel-Keys rotiert: alt und neu vertrauen, neu signieren, dann den
alten Schlüssel aus der Verifikationskonfiguration entfernen.

## Regel-Lebenszyklus

Die `rules`-Subbefehle erzwingen `draft → review → approve → publish → retire`
mit einem hash-verketteten Ledger und Vier-Augen-Prinzip. Siehe
`docs/security/rule-lifecycle.md` für die State Machine, Actor-Regeln und
Grenzen.

```bash
npm run admin -- rules draft examples/sample-tenant/rules.json --actor alice
npm run admin -- rules review examples/sample-tenant/rules.json --actor bob
npm run admin -- rules approve examples/sample-tenant/rules.json --actor carol
npm run admin -- rules publish examples/sample-tenant/rules.json --actor dave
npm run admin -- rules verify-ledger examples/sample-tenant/rules.json
```

## Beispiel-Tenant

`examples/sample-tenant/` enthält:

| Datei | Zweck |
|---|---|
| `policy.json` | Baseline mit vier Firmenregeln |
| `policy-next.json` | Fügt eine Regel hinzu, deaktiviert eine, ändert Priorität/Sync/Confidence |
| `policy-kill-switch.json` | Notfall-Policy, die den Schutz deaktiviert |
| `corpus/*.txt` | Synthetische Texte für den Simulator |

`npm run admin:smoke` baut die CLI, validiert die Baseline, diffed beide
Versionen und simuliert gegen den Korpus. CI führt denselben Befehl aus.

## Grenzen

- Das Policy-Format ist das flache Chrome-Managed-Policy-Objekt, kein Envelope.
- Der Simulator führt den WASM-Detektor nicht aus; er zeigt nur Policy-Effekte und
  Firmenregel-Treffer.
- Der JavaScript-Regel-Dry-Run ist eine Annäherung an den Rust-Matcher.
- Der Diff meldet standardmäßig Pfade und Typen, keine Werte. Das ist bewusst:
  Policy-Dateien können interne Hostnamen enthalten.
- Policy-Signaturverifikation ist in der Extension implementiert (A5), siehe `docs/security/signed-policy.md`.

## Tests

- `tests/shared/admin-policy.test.ts` — Validierung, redigierter Diff, Listenlängen-
  Behandlung, Regelfeld-Diff, Simulation, ungültige Regeln.
- `npm run admin:smoke` — kompilierte CLI über den Beispiel-Tenant plus
  Smoke-Tests für Sign/Verify/Tamper und Bundle/Sign/Verify/Rollback/Expiry mit einem
  test-only Schlüssel.
- CI führt den Smoke-Befehl in `validate:ci` aus.
