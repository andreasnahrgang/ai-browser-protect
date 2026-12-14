<!-- doc-face: evidence -->
# CI-Minuten-Budget

| Feld | Wert |
|---|---|
| Zweck | GitHub-Actions-Nutzung innerhalb der enthaltenen 2.000 Minuten pro Abrechnungszyklus über alle Projekte halten |
| Status | Aktiv seit 2026-12-01 |
| Geltungsbereich | Dieses Repository ist privat; jede Runner-Minute wird abgerechnet, mit Multiplikatoren (Linux 1x, Windows 2x, macOS 10x) |

## Kostenfakten

- Branch-Pushes kosten nichts: `ci.yml` triggert nur bei Pushes auf `main` und
  bei Pull Requests. Ein Push eines Feature-Branch allein startet keinen Lauf.
- Ein Pull Request führt die Pipeline gegen seinen Merge-Ref aus; jeder Force-Push
  auf einen offenen PR lässt sein Tier erneut laufen. Force-Pushes und Mikro-Commit-Pushes sind die
  Hauptverschwendung.
- `concurrency` mit `cancel-in-progress` bricht überholte Läufe pro Ref ab.

## Tiers

| Tier | Wann | Jobs | Schätzung (abgerechnete Minuten) |
|---|---|---|---|
| Docs-only-PR | PR berührt nur `**.md` oder `docs/**` | `docs`-Gate ([docs.yml](../../.github/workflows/docs.yml)) | ~1 |
| PR | jede Code-Änderung | `validate`, `go` (Linux, Windows), `scans`, `sast`, `dast` (Linux, Windows) | ~90-110 |
| main push / dispatch | Merge auf `main`, manueller Lauf | volles Tier plus der signierte `package`-Job | ~120-140 |
| NMH-Workflow | PR oder main push, der `native-messaging-host/**` berührt | Windows-Installer- und Uninstall-Integration ([build-company-secrets.yml](../../.github/workflows/build-company-secrets.yml)) | ~30-40 |

Schätzungen, gemessen gegen die 2.000 enthaltenen Minuten pro Zyklus.

## Entscheidungen

1. Die macOS-Legs werden aus den `go`- und `dast`-Matrizen entfernt. Die Entwickler-
   maschine ist macOS, daher laufen `go test ./...` und der Extension-Harness lokal
   vor jedem Push; ein CI-macOS-Leg mit 10x-Abrechnung würde diese
   Abdeckung duplizieren.
2. Die `dast`-Legs laufen auf jedem Tier auf Linux und Windows. Ein job-weites `if`
   kann den `matrix`-Kontext nicht referenzieren (der abgelehnte Ausdruck im
   ersten #244-Schnitt), und ein Ausdrucks-Workaround ist es nicht wert, ein Leg zu verstecken:
   Das Windows-Leg wird mit 2x abgerechnet und hält DPAPI-Ära-Verhalten früh sichtbar.
3. Windows bleibt bei Pull Requests in der `go`-Matrix, weil der DPAPI-Code
   nur auf Windows kompiliert.
4. Docs-only-Pull-Requests führen das Docs-Gate statt der vollen Matrix aus;
   `check:docs` läuft ohnehin in jedem Fall lokal (`npm run check:docs`).
5. `wasm-bindgen-cli` wird als gepinntes Binary (`taiki-e/install-action`)
   statt per `cargo install` installiert, was mehrere Minuten pro Lauf spart.

## Regeln zum Pushen

- Feature-Branches frei pushen; den Pull Request einmal öffnen, wenn die lokale
  Verifikation grün ist (`npm run validate:ci`).
- Einen offenen PR nicht aus kosmetischen Gründen force-pushen; jeder Force-Push lässt das Tier erneut laufen.
- Merges laufen über `scripts/merge-gate.sh <PR>` — den Free-Plan-Ersatz
  für Branch Protection ([ADR 0011](../adr/0011-merge-discipline.md)).
- Squash-Merge, damit `main` einen Lauf pro Feature bekommt, nicht einen pro Commit.
- Andere private Projekte: dieselben Regeln, plus macOS-Runner streichen und
  Linux-Runner bevorzugen, wo immer die Abdeckung lokal bereits existiert.

## Reproduzieren

Die Schätzungen setzen die Workflow-Dateien `.github/workflows/ci.yml` und
`.github/workflows/build-company-secrets.yml` zum Stand dieses Dokuments voraus. Die
Coverage-Konsequenzen sind in
[browser-os-matrix.md](browser-os-matrix.md) und
[test-strategy.md](test-strategy.md) aufgezeichnet.
