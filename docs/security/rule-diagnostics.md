<!-- doc-face: evidence -->
# Regelstatus und Trefferzähler

Die Options-Seite zeigt eine lokale Diagnosekarte für Firmenregeln: Regelanzahl,
aktivierte/deaktivierte Zählungen, Ergebnis und Quelle des letzten Syncs, Fehleranzahl und
per-Regel-Trefferzähler. Die Daten sind konstruktionsbedingt datenschutzsicher.

## Was gezeigt wird

| Feld | Quelle |
|---|---|
| Regeln gesamt / aktiviert / übersprungen | Gecachtes Bundle plus letztes Sync-Log |
| Letzte Sync-Zeit, Erfolg, Quelle | `companySecretsSyncLog` |
| Letzter erfolgreicher Sync | `companySecretsCache.lastSuccessfulSync` |
| Fehleranzahl | Anzahl der Fehler im letzten Sync-Log-Eintrag, nie die Meldungen |
| Treffer gesamt und per-Regel-Treffer | `pg_rule_hits`, nach Regel-ID geschlüsselt |

Die Karte listet höchstens 100 Regeln und zeigt nie Patterns, Ersetzungs-
templates, gematchten Text, Prompts, Responses, Vault-Daten oder Nutzer-Identifikatoren.

## Trefferzähler

Der Rust-Matcher versieht jeden Firmenregel-Span mit seiner Regel-ID. Das Offscreen-
Dokument zählt diese IDs nach einer Erkennung und persistiert die Zähler unter
`pg_rule_hits`:

```json
{
  "counts": {
    "550e8400-e29b-41d4-a716-446655440000": 12
  },
  "updatedAt": 1795730000000
}
```

- Es werden nur Regel-IDs und Ganzzahlen gespeichert.
- IDs müssen einem eingeschränkten Identifikator-Pattern entsprechen; unbekannte oder fehlerhafte IDs werden
  verworfen.
- Zählungen sind auf 1.000.000.000 pro Regel begrenzt.
- Zähler überdauern einen Offscreen-Neustart, weil sie aus
  `chrome.storage.local` zurückgelesen werden.
- Sie gelten per Browser-Profil, nicht per Nutzerkonto oder Geräteflotte. Der MDM-
  Flottenstatus trägt weiterhin aggregierte Zählungen, keine per-Regel-Treffer.
- **Zähler zurücksetzen** entfernt `pg_rule_hits`; Cache und Sync-Log bleiben.

Trefferzählungen sind Diagnose, keine Sicherheitskontrolle. Ein lokaler Nutzer, der
Extension-Storage bearbeiten kann, kann sie aufblähen oder zurücksetzen. Sie beweisen nicht, dass eine Regel
in einer bestimmten Nachricht ausgelöst hat; das Audit-Log bleibt die Event-Aufzeichnung.

## Operative Lesart

- **Treffer = 0 bei einer aktiven Regel** ist normal, wenn das Pattern der Regel nie
  vorkommt. Es ist auch das erste, was nach einem Regel-Rollout zu prüfen ist.
- **Hohe übersprungene Anzahl** bedeutet, dass Regeln deaktiviert oder abgelehnt wurden; die Karte zeigt
  die Anzahl, während der Validator/das Sync-Log die Details hat.
- **lastSyncSuccess false** mit einem aktuellen `lastSuccessfulSync` bedeutet, dass
  das letzte bekannte gute Bundle aktiv ist.
- **Quelle `cache`** bedeutet, dass der letzte Sync auf den LKG-Cache zurückgefallen ist; siehe
  `docs/security/rule-distribution.md`.
- **Fehleranzahl > 0** deutet auf einen fehlgeschlagenen oder teilweise abgelehnten Sync hin. Die Karte
  druckt absichtlich keine Fehlertexte, weil sie Pfade enthalten können.

## Datenschutz

Die Diagnose-Seite ist lokal. Sie stellt keine Netzwerk-Anfrage, keine Telemetrie
und keinen Upload. Die Zähler enthalten keinen Inhalt und keinen Identifikator jenseits der
Regel-ID, die der Administrator ohnehin deployt.

## Tests

- `tests/shared/rule-diagnostics.test.ts` — Zähler-Bereinigung, Treffer-Gesamtzahlen,
  Metadata des letzten Syncs/Fehlers, keine Patterns oder Templates im Snapshot.
- `tests/offscreen/rule-hit-recorder.test.ts` — Inkremente, Neustart-Wiederherstellung,
  Ignorieren von Spans ohne Regel-ID, Toleranz bei Storage-Fehler.
- `crate/src/regex_recognizers.rs` — Firmen-Spans tragen die Regel-ID.
- `tests/background/company-secrets-sync.test.ts` — Regel-Bundles enthalten IDs.
