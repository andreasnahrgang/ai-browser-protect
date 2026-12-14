<!-- doc-face: evidence -->
# Firmenregel-Bundles: atomares Anwenden, LKG, Rollback

Firmenregeln können einen Teil des Schutzes eines Tenants deaktivieren, wenn sie
halb angewendet werden. Der Bundle-Vertrag ist daher Alles-oder-nichts.

## Schema v2 und v1-Migration

Das aktuelle Bundle-Schema ist Version 2:

```json
{ "schemaVersion": 2, "rules": [...] }
```

v1 war eine bloße `{ "rules": [...] }`-Datei (oder, in Managed Policy, ein Rules-Array)
ohne Schema-Marker. Beides wird akzeptiert:

- v1 wird im Speicher migriert: fehlendes `schemaVersion` wird 2, `lastSynced`
  ist standardmäßig 0, `source` standardmäßig `intune` und `version` standardmäßig 1.
- v2 ergänzt pro Regel optional `description` (max. 500 Zeichen) und `tags` (max. 20
  Strings à 64 Zeichen). Beides sind nur Metadaten.
- `schemaVersion` 3 oder neuer wird abgelehnt; es gibt kein stilles Downgrade.
- Der Native Host gibt `schemaVersion: 2` zurück und akzeptiert v1-Dateien.
- Der Cache speichert `schemaVersion: 2`.

Die Migration lebt in `src/shared/company-rule-schema.ts`; der Go-Host spiegelt die
Akzeptanzregel in `loadRules`.

## Validierung vor dem Anwenden

`validateCompanyRuleBundle` prüft jede Regel, bevor etwas WASM erreicht:

- Regel-ID vorhanden und eindeutig
- `enabled` ist ein Boolean
- Pattern vorhanden, innerhalb 2.048 Zeichen und RE2-sicher
- Entity-Typ ist einer von `PROJECT_CODE`, `TICKET_ID`, `INTERNAL_REF`, `CUSTOM_SECRET`
- Ersetzungs-Template vorhanden und höchstens 256 Zeichen
- Priorität 100–200
- Quelle `intune`
- Version mindestens 1
- Bundle höchstens 5.000 Regeln

Eine deaktivierte Regel ist gültig und wird als übersprungen gezählt. Jeder Fehler lehnt das **ganze
Bundle** ab: Für die neuen Regeln wird keine `UPDATE_COMPANY_RULES`-Nachricht gesendet und der
Cache wird nicht ersetzt.

## Last Known Good (LKG)

Der lokale Cache unter `companySecretsCache` ist das LKG. Er wird erst
geschrieben, nachdem ein Bundle validiert, vom Offscreen-Dokument akzeptiert und
angewendet wurde. Der Cache hält das ungefilterte Bundle;
`companySecrets.baseline` filtert erst beim Anwenden. Ein Stufenwechsel kann
daher aus dem LKG wirken, ohne ein neues Bundle zu benötigen.

Wenn ein Bundle abgelehnt wird:

1. Die neuen Regeln werden nicht angewendet.
2. Der Cache bleibt unberührt.
3. Wenn `fallbackToCache` aktiviert ist, wird das gecachte LKG erneut angewendet.
4. Das Sync-Log zeichnet `success: false`, `source: 'cache'` und die Anzahl
   abgelehnter Regeln auf.
5. Das Audit-Log erhält ein metadata-only `rule.rejected`-Event mit den Regel-IDs
   und ein `error`-Event.

Wenn es kein nutzbares LKG gibt, bleiben die Firmenregeln, wie sie waren (das Offscreen-
Dokument wurde nie gebeten, sie zu ersetzen), und der Sync meldet einen Fehler.

## Rollback

Der automatische Fallback lässt den Cache nach `maxCacheAgeHours` verfallen. Ein expliziter
Operator-Rollback darf von diesem Fenster nicht blockiert werden, daher
wendet `rollbackCompanyRules()` das gecachte LKG unabhängig vom Alter an. Es
validiert das gecachte Bundle weiterhin; ein beschädigter Cache wird abgelehnt statt angewendet.

Es gibt noch keine Multi-Version-Historie. Der Cache hält ein letztes bekanntes gutes
Bundle; eine künftige Version kann eine begrenzte Historie halten, wenn Operatoren weiter
zurückrollen müssen.

## WASM-Atomarität

Die JavaScript-Schicht validiert zuerst, aber der Rust-Matcher ist die letzte
Instanz. `update_company_rules` kompiliert jede Regel, gibt einen Fehler zurück, wenn eine
Regel nicht unterstützt wird, und ersetzt den prozessglobalen Regel-Vektor erst, wenn alle
Regeln kompiliert sind. Das Offscreen-Dokument macht daraus
`{ success: false, error }`, sodass der Service Worker nie einen teilweisen
Apply annimmt.

## Ersetzung im Paste

`replacementTemplate` ist Teil des Regelvertrags: Die Extension, der Go-
Host und das Pack-Gate lehnen alle eine Regel ohne Template ab, und der Wert reist
mit der Regel in den Rust-Matcher. In diesem Build wählt er jedoch nicht den
Text, der tatsächlich eingefügt wird. Die Ersetzung, die ein Nutzer sieht, kommt aus
derselben Maschinerie wie bei personenbezogenen Daten:

- ohne Identity Vault fügt `anonymize` `[ENTITY_TYPE_n]`-
  Platzhalter ein (zum Beispiel `[PROJECT_CODE_1]`), pro Entity-Typ gezählt;
- mit Vault fügt `anonymizeWithVault` die aktive
  Ersetzung des Datensatzes ein — den typisierten Platzhalter oder einen synthetischen Wert, je nach
  Ersetzungsmodus des Datensatzes.

Das `replacementTemplate` einer Regel ist heute daher Autoring-Absicht, kein
Output-Treiber: Ein Pack oder eine Policy, das auf einen bestimmten Ersetzungsstring setzt,
hat noch keine Wirkung. Der Paste-Platzhalter wird aus dem Entity-Typ gebaut; das
`customEntityType`-Label erscheint in der Rule-Test-Konsole. Ob das
Template die Ersetzung treiben soll oder aus dem Vertrag vereinfacht werden sollte,
ist eine offene Produktentscheidung; bis sie getroffen ist, beschreibt dieser Abschnitt ehrlich,
was ausgeliefert wird.

## Tests

- `tests/shared/company-rule-bundle.test.ts` — gültige/deaktivierte Bundles, eine schlechte
  Regel lehnt alle ab, doppelte IDs, überlimitierte Bundles.
- `tests/background/company-secrets-sync.test.ts` — ungültiges Bundle lässt den
  Cache unberührt, wendet LKG erneut an, kein Cache bedeutet kein Apply, Rollback ignoriert
  das normale Cache-Alter.
- `crate/src/regex_recognizers.rs` — ungültiges WASM-Bundle lässt die vorherigen
  Regeln aktiv.

## Grenzen

- Der LKG-Cache unterliegt für den automatischen Fallback `maxCacheAgeHours`.
- Ein expliziter Rollback braucht einen Cache; ist er abgelaufen und gelöscht, gibt es nichts
  Älteres zum Wiederherstellen.
- Regel-Bundles werden strukturell validiert, nicht semantisch. Eine gültige Regex kann
  trotzdem eine schlechte Erkennungsregel sein; die Arbeit an Preview/Test-Konsole ist separat.
