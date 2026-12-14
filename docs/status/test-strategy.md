<!-- doc-face: evidence -->
# Teststrategie und Coverage-Gates

## Ebenen

Aktuelle gemessene Baseline: **1.648 Jest-Tests in 179 Suites**, **93 Rust-Tests**, **170 Go-Tests** und **18 Playwright-Harness-Tests**. `TEST_REPORT.md` ist die erzeugte Aufzeichnung.

CI läuft in Kostentiers, damit das private Repository innerhalb seiner enthaltenen
Actions-Minuten bleibt; die Tiers, Schätzungen und Push-Regeln stehen in
[ci-minutes-budget.md](ci-minutes-budget.md).

| Ebene | Was sie abdeckt | Befehl | CI-Job | Blockierend |
|---|---|---|---|---|
| Statisch | TypeScript, Svelte, Docs/Claims, Berechtigungen, Privacy Boundary, Extension-ID | `tsc`, `check:svelte`, `check:docs`, `check:permissions`, `check:privacy-boundary`, `check:extension-id` | validate | ja |
| SAST | JavaScript/TypeScript, Go, YAML, Dockerfile-Sicherheitsregeln | `semgrep scan --config p/default --severity ERROR` | sast | ja (ERROR) |
| Unit/Komponente | Geteilte Logik, Content Scripts, Background, Offscreen, UI-Helfer | `npm test` | validate | ja |
| Native Unit | Rust-Crate und Go-Native-Host | `npm run test:rust`, `go test ./...` | validate, go, Windows verify | ja |
| Integration | Managed-Policy-Präzedenz, Vault/OS-Wrap, Audit-Kette, Nachrichtenvalidierung, Round-Trip | Jest-Integration-Suites | validate | ja |
| Dynamischer Smoke | Gebaute Extension lädt, Service Worker funktioniert, Closed-Shadow-UI, temporäres Profil | `npm run test:e2e:harness` | dast | ja |
| Policy-Fixture | Managed Policy übersteht einen rohen lokalen Write auf dem exakten Origin | `npm run test:test6` | manuell / Pilot | Pilot-Gate |
| Live-Provider | Echtes ChatGPT/Claude/Gemini-DOM und -Konten | `docs/release/smoke-test-checklist.md` | manuell | Pilot-Gate |
| Penetrationstest | Adversariales Review der Extension und des Native Host | extern | #90 | vor GA |

## Coverage-Gates

Jest misst `src/**/*.ts` (Tests selbst ausgenommen), wann immer es mit `--coverage` läuft.
`npm run test:coverage` ist der lokale Einstiegspunkt; `validate:ci` führt ihn in CI aus.

### Global

| Metrik | Gate | Aktuell (2026-11-26) |
|---|---:|---:|
| Statements | 80 % | 82,24 % |
| Branches | 65 % | 68,28 % |
| Functions | 80 % | 82,96 % |
| Lines | 82 % | 85,25 % |

### Kritische Module

| Modul | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| `shared/managed-policy.ts` | 80 | 35 | 65 | 80 |
| `background/message-validation.ts` | 85 | 35 | 80 | 85 |
| `background/vault-autolock.ts` | 95 | 95 | 95 | 95 |
| `shared/identity-vault.ts` | 85 | 35 | 95 | 85 |
| `shared/crypto/vault-crypto.ts` | 90 | 30 | 95 | 90 |
| `shared/crypto/os-vault-key.ts` | 90 | 10 | 95 | 90 |
| `shared/page-protection-status.ts` | 95 | 80 | 95 | 95 |
| `shared/regex-safety.ts` | 95 | 95 | 95 | 95 |
| `shared/url-matching.ts` | 85 | 45 | 95 | 90 |
| `shared/audit/audit-log.ts` | 80 | 20 | 95 | 80 |
| `shared/adapter-health.ts` | 90 | 18 | 100 | 90 |
| `background/custom-sites.ts` | 95 | 70 | 100 | 95 |
| `shared/rule-test-console.ts` | 95 | 40 | 100 | 95 |
| `shared/enforcement.ts` | 95 | 20 | 100 | 95 |
| `shared/rule-diagnostics.ts` | 95 | 14 | 100 | 95 |
| `offscreen/rule-hit-recorder.ts` | 95 | 90 | 100 | 95 |
| `shared/rule-lifecycle.ts` | 85 | 25 | 95 | 85 |
| `shared/signed-policy.ts` | 90 | 35 | 85 | 90 |
| `background/signed-policy-sync.ts` | 90 | 30 | 95 | 90 |
| `shared/admin-policy.ts` | 85 | 25 | 95 | 85 |
| `shared/company-rule-bundle.ts` | 70 | 20 | 95 | 70 |
| `shared/company-rule-schema.ts` | 80 | 20 | 95 | 80 |
| `background/company-secrets-sync.ts` | 85 | 35 | 95 | 85 |

Die per-Datei-Branch-Gates liegen bewusst nahe an den heutigen Zahlen. Sie stoppen Regressionen, ohne
vorzugeben, dass Fehlerpfade und Branches für beschädigten Storage vollständig abgedeckt sind. Anheben ist
willkommen; Absenken erfordert einen Grund im PR und einen Hinweis hier.

## Regeln für Änderungen

1. Neues kritisches Security- oder Datenpfad-Modul: einen per-Datei-Schwellenwert in `jest.config.js` ergänzen.
2. Neuer Nachrichtentyp, neues Policy-Feld oder neuer Vault-Pfad: im selben PR einen Unit-Test ergänzen.
3. Neuer Workflow oder neues CI-Gate: einen Guard-Test ergänzen, der den Workflow/die Config liest, sodass das Entfernen des Gates einen Test fehlschlagen lässt.
4. Ein flakiger Test wird behoben oder mit einem Issue quarantänisiert; er wird nicht gelöscht, um das Gate grün zu machen.
5. Coverage ist eine Untergrenze, kein Ziel. Eine Datei mit 100 % kann trotzdem falsche Assertions haben.

## Lücken, die diese Strategie nicht abdeckt

- Echte DOM-Änderungen der Provider; die Live-Smoke-Checkliste und die Fixtures der Adapter decken die bekannten
  Verträge ab, nicht die von morgen.
- Modellqualität und False-Positive-/False-Negative-Raten; Benchmarks sind separat (`benchmark:*`).
- Jede Windows-/macOS-/Linux-Version und jedes MDM-Produkt; der Pilot durchläuft die Plattformmatrix.
- OS-Keystore-Verhalten bei gesperrten/roaming Profilen; die Go-Provider-Tests decken den Happy Path ab und
  der Passphrase-Fallback deckt den Fehlerfall.
- Penetrationstest und Social Engineering; #90 bleibt der echte Pen-Test.
- Barrierefreiheit über `check:svelte` hinaus; WCAG-Arbeit ist #103.

## Artefakte

CI lädt `coverage/` (lcov + JSON + Textzusammenfassung), `TEST_REPORT.md`, die Semgrep-SARIF-Reports,
den signierten Build und die SBOM hoch. `TEST_REPORT.md` wird von `npm run test:report` erzeugt; es zeichnet
die gemessenen Jest-, Rust-, Go- und TypeScript-Ergebnisse auf.
