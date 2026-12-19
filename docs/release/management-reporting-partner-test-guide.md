<!-- doc-face: internal -->

# Management-Reporting – Testanleitung für Geschäftspartner

Stand: 17. Dezember 2026 · Privacy Guardrail Enterprise Produktfamilie

Diese Anleitung zeigt Geschäftspartnern, wie sie das anonymisierte Management-Reporting
der Privacy Guardrail Enterprise Produktfamilie prüfen können – ausschließlich mit
synthetischen Fixtures, ohne echte Kunden- oder Personendaten. Die verbindlichen
Metrik-Definitionen stehen im
[Management-Reporting-Katalog](../management/management-reporting-katalog.md); der aktuelle
Umsetzungsstand der Engine in dessen Abschnitt 8. Die Anzeige-Regeln zeigt das
[Dashboard-Mockup](../management/management-reporting-dashboard.html).

## 1. Voraussetzungen

- Repository-Checkout von `privacy-guardrail-enterprise`.
- Node.js ≥ 20 und npm.
- Installierte Abhängigkeiten: im Repo-Root einmalig `npm install`.
- Ein Terminal im Repo-Root.
- Ein Browser für das statische Oberflächen-Mockup.
- **Keine Produktivdaten und keine echten personenbezogenen Daten** – nur Fixtures
  (siehe Abschnitt 7).

Die geprüften Module liegen unter `src/shared/reporting/`:

| Datei | Inhalt |
|---|---|
| `metric-catalog.ts` | Katalog der 10 Metriken und der Produktvarianten |
| `privacy.ts` | Laplace-Rauschen, Bucketing, k-Suppression, ε-Komposition |
| `management-report.ts` | `buildManagementReport` und `renderManagementReport` |

Die Produktvarianten sind `browser`, `mcp`, `vscode`, `gateway` und `ai-blocker`.

## 2. Schnelltest

Aus dem Repo-Root:

```bash
npx jest --config jest.config.js tests/shared/reporting
```

Erwartet: **4 Suiten, 23 Tests, alle grün** (aktueller Stand; die Zahl kann steigen,
wenn weitere Tests hinzukommen). Die Suiten sind:

- `tests/shared/reporting/privacy.test.ts` – 6 Tests zu den Privacy-Primitiven.
- `tests/shared/reporting/management-report.test.ts` – 8 Tests zum Report-Aufbau,
  zur Suppression und zum Rendering.
- `tests/shared/reporting/suppression.test.ts` – 4 Tests zur konsistenten Suppression.
- `tests/shared/reporting/secure-aggregation.test.ts` – 5 Tests zur Secure Aggregation.

Typprüfung:

```bash
npx tsc --noEmit -p tsconfig.json
```

Erwartet: keine Ausgabe, Exit-Code 0.

## 3. Was die Tests prüfen

### 3.1 Privacy-Primitive (`privacy.test.ts`)

| Primitiv | Testfall | Erwartetes Verhalten |
|---|---|---|
| `clampUnit` | Werte außerhalb von (0, 1) und `NaN` | Ergebnis liegt strikt zwischen 0 und 1; `NaN` wird zu 0.5 |
| `laplaceSample` | Skala 0 bzw. neutraler Sample 0.5 | Rauschen ist 0 |
| `laplaceSample` | fester Sample 0.75 bzw. 0.25 bei Skala 1 | deterministisch `+ln(2)` bzw. `-ln(2)` |
| `roundToBucket` | 13 und 12 bei Bucket 5; 0.42 bei Bucket 0.05; Bucket 0 | 15, 10, ≈0.4; Bucket 0 wirft „bucketSize must be positive." |
| `suppressBelowThreshold` | 19 bzw. 20 bei k = 20 | `null` bzw. 20 |
| `composeEpsilon` | `[0.1, 0.2, 0.3]` und leere Liste | ≈0.6 bzw. 0 |

### 3.2 Metriken und Report (`management-report.test.ts`)

| Metrik / Bereich | Testfall | Erwartetes Verhalten |
|---|---|---|
| `installations_active` | kleine Zelle (10) neben großer Zelle (100), k = 20 | 10 wird unterdrückt (`null`), 100 wird gemeldet; `suppressedCells` = 1 |
| k-Untergrenze | `minCellSize: 1` | Report-k wird auf die harte Untergrenze 5 angehoben |
| `protected_values` | Wert 1234, Bucket 10 | Wert ≠ 1234, durch 10 teilbar, `noisy: true` |
| unbekannte Metrik | `metricId: 'nope'` | Fehler „Unknown management metric: nope" |
| `ai_blocker_effect` | Variante `browser` (nicht abgedeckt) | Fehler „does not cover variant browser" |
| `installations_active` | Wert −1 | Fehler wegen nicht-negativem endlichem Wert |
| `activation_rate` | 4 von 10 bzw. 40 von 100 | unterdrückt bzw. ≈0.4 – der Nenner entscheidet |
| `installations_active` ×2 + `protected_values` | ε-Abrechnung | ε = 0.2, also 0.1 je Metrik, nicht je Zelle |
| `installations_active` | `renderManagementReport` | HTML enthält `<k`-Marker, „ε 0.10", „k = 20" und „Aktive Installationen" |

### 3.3 Privacy-Parameter

- **k-Suppression:** harte Untergrenze **5**, Default **20**. Alle aktuellen Metriken
  deklarieren selbst eine Mindestzellgröße von 20, daher gilt zellbezogen derzeit 20.
- **ε:** jedes Metrik-ε ist **0.1**. Das Budget wird **pro Metrik einmal pro Report**
  berechnet – mehrere Zellen derselben Metrik kosten zusammen 0.1.
- **Rauschen und Bucketing:** die Laplace-Skala ist `bucketSize / ε`; danach wird auf
  das Metrik-Bucket gerundet und auf 0 begrenzt.
- **Unterdrückung:** entscheidet der Basiswert vor dem Rauschen – bei Ratios der
  Nenner, sonst der Wert selbst.

## 4. Mockup im Browser ansehen

Die Datei [management-reporting-dashboard.html](../management/management-reporting-dashboard.html)
ist ein statisches Mockup mit Beispieldaten – kein Server, keine Netzwerkverbindung.

1. Datei im Browser öffnen (Doppelklick, `open` auf macOS oder `start` unter Windows).
2. Sichtbar sind Karten zu den 10 Metriken, zwei unterdrückte Karten (`<k`) sowie
   Kopfzeilen-Badges zu Privacy-Budget, k = 20, Variantenfilter und Retention.
3. Das Mockup ist eine Anzeige-Skizze: keine echten Daten. Es setzt die
   Katalog-Regeln um: feste Karten, Filter nur oberhalb k, „<k“-Anzeige, kein
   Drill-down unter k, kein Export kleiner Zellen, sichtbares ε-Budget und
   Stand-Datum.

## 5. Einen Beispielfall selbst prüfen

| Fall | Eingabe | Erwartetes Ergebnis |
|---|---|---|
| Kleine Zelle | `installations_active`, `browser`, Wert 10 | `value: null`, Anzeige `<k` |
| Große Zelle | `protected_values`, `browser`, Wert 1234 | Wert ≠ 1234, ein Vielfaches des Buckets 10, `noisy: true` |
| Unbekannte Metrik | `metricId: 'nope'` | Fehler „Unknown management metric: nope" |

Optional als temporärer Test unter `tests/shared/reporting/partner-check.test.ts`
(gekürzt aus den vorhandenen Tests; danach wieder löschen):

```ts
import { buildManagementReport, renderManagementReport } from '../../../src/shared/reporting/management-report';

const fixed = (value: number) => () => value;

test('Partner-Selbstprüfung', () => {
  // kleine Zelle: unter der k-Schwelle
  const small = buildManagementReport(
    [{ metricId: 'installations_active', variant: 'browser', value: 10 }],
    { random: fixed(0.5) },
  );
  expect(small.cells[0]?.value).toBeNull();
  expect(renderManagementReport(small)).toContain('&lt;k');

  // große Zelle: gebucketet und verrauscht
  const large = buildManagementReport(
    [{ metricId: 'protected_values', variant: 'browser', value: 1234 }],
    { random: fixed(0.75) },
  );
  expect(large.cells[0]?.value).not.toBe(1234);
  expect((large.cells[0]?.value ?? 0) % 10).toBe(0);

  // unbekannte Metrik: wirft
  expect(() =>
    buildManagementReport([{ metricId: 'nope', variant: 'browser', value: 1 }]),
  ).toThrow('Unknown management metric: nope');
});
```

Danach erneut `npx jest --config jest.config.js tests/shared/reporting` ausführen.
Mit fester Zufallsquelle sind die Ergebnisse reproduzierbar; ohne sie schwanken die
verrauschten Werte innerhalb der Buckets.

## 6. Fehlerbehebung

| Symptom | Ursache und Lösung |
|---|---|
| `jest: not found` oder `Cannot find module 'jest'` | Abhängigkeiten fehlen – im Repo-Root `npm install` ausführen |
| `tsc: not found` | ebenfalls `npm install`; danach erneut `npx tsc --noEmit -p tsconfig.json` |
| tsconfig-Fehler wie „File not found" | Prüfen, ob das Kommando im Repo-Root läuft und `-p tsconfig.json` auf die vorhandene Datei zeigt |
| Native Read/Grep/Glob-Aufrufe werden als „Gortex BLOCKED" abgewiesen | Gortex blockiert native Zugriffe auf indizierte Quelldateien. Shell nutzen, z. B. `sed -n '1,120p' src/shared/reporting/privacy.ts` oder `cat`, oder die Gortex-Tools verwenden |
| Test rot mit „Unknown management metric" | Tritt nur innerhalb von `expect(...).toThrow` auf – ist der Test rot, wurde eine unerwartete Metrik-ID außerhalb der Erwartung verwendet |
| Mockup bleibt leer | Die Datei ist statisch; prüfen, ob sie vollständig kopiert wurde, und einen aktuellen Browser verwenden |

## 7. Datenschutzregeln für Tester

- Nur synthetische Fixtures verwenden – **nie** echte personenbezogene Daten oder
  Kundendaten, auch nicht „nur kurz" zum Ausprobieren.
- Keine Produktiv-Exporte, keine echten Namen, E-Mail-Adressen, Adressen, Secrets oder
  Kennungen als Testdaten.
- Reports enthalten ausschließlich Aggregat-Zähler. Unterdrückte Zellen (`<k`) dürfen
  nicht durch Kombination anderer Zellen oder Zeiträume rekonstruiert werden.
- Screenshots und Rückmeldungen nur mit Mockup- oder Fixture-Daten teilen.
- Auffälligkeiten ohne Rohdaten beschreiben: Metrik-ID, Variante, Eingabe-Klasse und
  erwartetes vs. beobachtetes Verhalten genügen.

## 8. Abnahmekriterien

- [ ] `npx jest --config jest.config.js tests/shared/reporting` ist grün: 4 Suiten,
      23 Tests (aktueller Stand, kann steigen).
- [ ] `npx tsc --noEmit -p tsconfig.json` läuft ohne Fehler.
- [ ] Das Mockup unter `docs/management/management-reporting-dashboard.html` wurde im
      Browser gesichtet und als Beispiel-Darstellung eingeordnet.
- [ ] Selbstprüfung: kleine Zelle → `<k`, große Zelle → gebucketet/verrauscht,
      unbekannte Metrik → Fehler.
- [ ] k lag nie unter 5; der Default 20 war erkennbar.
- [ ] ε war je Metrik 0.1 und wurde pro Metrik einmal pro Report berechnet.
- [ ] Es wurden keine echten personenbezogenen Daten oder Kundendaten verwendet.
- [ ] Offene Fragen und Grenzen wurden gegen den
      [Management-Reporting-Katalog](../management/management-reporting-katalog.md)
      notiert.
