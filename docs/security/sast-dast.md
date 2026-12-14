<!-- doc-face: evidence -->
# SAST und DAST

## SAST — Semgrep

CI führt Semgrep mit dem Community-Ruleset `p/default` im Job `sast` aus:

```bash
semgrep scan --config p/default --severity ERROR --error --sarif --output semgrep.sarif
```

- **Blockierend:** `ERROR`-Findings. Der Job schlägt fehl, wenn welche übrig bleiben.
- **Berichtend:** Ein zweiter `WARNING`-Scan schreibt `semgrep-warning.sarif` und blockiert nicht. Er
  erweitert die Sichtbarkeit, ohne jeden Path-Join in einem lokalen Skript zum Release-Blocker zu machen.
- **Artefakte:** Beide SARIF-Dateien werden als `semgrep-sarif` hochgeladen.
- **Privates Repository:** GitHub CodeQL/Code Scanning benötigt hier GitHub Advanced Security, daher
  nutzt das Projekt Semgrep OSS. Es gibt keinen Code-Scanning-Upload zu GitHub.

Lokal mit Docker ausführen:

```bash
docker run --rm -v "$PWD:/src" -w /src semgrep/semgrep \
  semgrep scan --config p/default --severity ERROR --error
```

`.semgrepignore` schließt Build-Output, Dependencies, Modell-Assets, vom Lauf selbst erzeugte Test-Reports
und generierte SARIF-Dateien aus.

### Reviewte Suppressions

Jedes Inline-`// nosemgrep` im Runtime-Code hat einen Grund:

| Ort | Regel | Grund |
|---|---|---|
| `src/content/clipboard-interceptor.ts` | postMessage-Origin | Der Handler prüft `event.origin` und `event.source`; postMessage zielt auf das aktuelle Origin. |
| `src/shared/pattern-matcher.ts` | Nicht-Literal-RegExp | Nutzerzeichen werden escaped; `*` wird zu einem festen `\w+`-Fragment. |
| `src/shared/de-anonymizer.ts` | Nicht-Literal-RegExp | Der Needle wird vor der Nutzung mit `escapeRegExp` escaped. |
| `src/shared/placeholder-variants.ts` | Nicht-Literal-RegExp | Token und Typ werden vor der Nutzung escaped. |
| `src/shared/regex-safety.ts` | Nicht-Literal-RegExp | Nur Syntaxcheck; das Matchen läuft in Rust/Go RE2. |

Die lokalen Build-Skripte haben reviewte child_process-Suppressions: Befehle und Argumente sind feste
Literale oder operator-kontrollierte Build-Einstellungen, nie Request-/Nutzer-Eingaben. Das Test-6-Dockerfile läuft
als root, weil das Fixture Port 443 binden und Chromium mit `--no-sandbox` starten muss; es ist kein
Produktions-Image.

Übrig bleibende `WARNING`-Findings sind meist Path-Joins in lokalen Build-/Test-Skripten und Benchmark-
Harnesses. Sie werden berichtet, nicht versteckt. Ein Path-Join in einem lokalen Skript ist nicht dasselbe Risiko wie
einer in der Extension-Runtime; der Warn-Report existiert, damit ein Reviewer sie sieht.

## DAST — Extension-Harness

Eine Browser-Extension hat keinen Web-Server zum Scannen. Das dynamische Äquivalent ist das Laden der gebauten
Extension in ein echtes Chromium und das Ausüben ihrer Extension-Seiten und ihres Storage:

```bash
npm run build:ext
npm run test:e2e:harness
```

Der Job `dast` installiert Playwright-Chromium und führt `e2e/live/extension-harness.spec.ts` plus die
lokalen Harness-Specs aus. Er verifiziert, dass:

- die unpacked Extension in Headless-Chromium lädt,
- die Extension-ID stabil ist,
- der Service Worker Einstellungen lesen und schreiben kann,
- jeder Lauf ein frisches temporäres Profil bekommt,
- die Closed-Shadow-UI-Kontrollen und die Provider-Blocker-Behandlung funktionieren.

Das ist ein Smoke-/Regression-Gate, kein Penetrationstest. Der echte Penetrationstest bleibt #90.

## Was das nicht beweist

- Semgrep-Community-Regeln decken nicht jede Schwachstellenklasse ab.
- Der DAST-Smoke testet die Extension nicht angreiferisch; er beweist, dass sie bootet und ihr UI-Harness funktioniert.
- Weder das eine noch das andere ersetzt das Threat Model, die Claim-Matrix oder ein menschliches Security-Review.
