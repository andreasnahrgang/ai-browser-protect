<!-- doc-face: evidence -->
# Notfall-Kill-Switch

Der Kill-Switch ist ein Managed-Policy-Feld, das die Erkennung stoppt und
Firmenregeln leert. Er ist für Incident Response und Notfall-Widerruf gedacht:
`killSwitch: true` veröffentlichen, warten, bis der Policy-Pfad greift, den Flotten-
status prüfen und ihn dann entfernen, wenn der Incident vorbei ist.

## Policy

```json
{
  "enabled": true,
  "killSwitch": true,
  "companySecrets": { "enabled": false }
}
```

`killSwitch: true` überschreibt `enabled`, sodass ein Bundle, das beides enthält, den Schutz trotzdem
stoppt. Das Feld wird nur aus Managed Policy oder einem verifizierten
signierten Policy-Bundle akzeptiert; lokale Einstellungen können ihn nicht abschalten, solange die Policy
aktiv ist.

## Was geschieht

Innerhalb des Policy-Syncs:

1. `applyManagedPolicy` erzwingt das effektive `enabled` auf `false`.
2. Der Master-Schalter ist in der UI gesperrt.
3. Der Background schließt den Offscreen-Detektor und gibt die NER/WASM-Runtime frei.
4. Der Company-Secrets-Alarm wird geleert.
5. Aktive Firmenregeln werden mit einem leeren
   `UPDATE_COMPANY_RULES` aus dem Matcher entfernt.
6. Ein `policy.changed`-Audit-Event wird mit Severity `critical`,
   `reasonCode: "kill-switch"` und den gesperrten Setting-Namen geschrieben. Keine Werte.
7. Offene Tabs erhalten die aktualisierten Einstellungen und stoppen die Review von Pastes.

Content Scripts behalten den Page-World-Observer installiert, aber es läuft keine Erkennung oder
Ersetzung, solange der Schutz deaktiviert ist.

## Latenz

| Policy-Quelle | Latenz |
|---|---|
| Chrome Managed Policy | Beim nächsten `storage.onChanged`-Event, normalerweise sofort |
| Signiertes Policy-Bundle | Beim nächsten Policy-Sync (`policySyncIntervalMinutes`, Standard 60 Minuten) oder beim Browser-Start/-Install |

Für einen Notfall ist Chrome Managed Policy vorzuziehen, wenn die Flotte enrolled ist. Das
signierte Bundle ist der Fallback für Deployments ohne Chrome-Policy. Ein kürzeres
Sync-Intervall verkleinert das Fenster: `policySyncIntervalMinutes` (per
Managed Policy lockbar, 5..1440, Standard 60) steuert es, und ein geänderter Wert greift
beim nächsten Browser-Start.

## Wiederherstellen

`killSwitch` entfernen oder auf `false` setzen, oder ein neues signiertes Bundle mit
dem nächsten Rollback-Zähler veröffentlichen. Der nächste Policy-Apply stellt die Erkennung wieder her, erzeugt
das Offscreen-Dokument bei Bedarf neu und synchronisiert Firmenregeln erneut. Der Kill-Switch
löscht weder den Regel-Cache noch das letzte bekannte gute Bundle; er leert nur
den aktiven Matcher.

## Audit

Das Audit-Event enthält nur Metadaten:

```json
{
  "type": "policy.changed",
  "severity": "critical",
  "source": "background",
  "policyKeys": ["companySecrets", "enabled", "killSwitch"],
  "reasonCode": "kill-switch"
}
```

Das Event enthält keine Policy-Werte, Regel-Patterns, Prompts oder Nutzer-
inhalte. Das lokale Audit-Log bleibt mit seiner bestehenden Hash-
Kette und seinem HMAC-Checkpoint tamper-evident.

## Grenzen

- Ein lokaler Administrator kann die Policy entfernen oder die Extension stoppen. Der Kill-
  Switch ist eine Kontrolle, kein nicht umgehbarer Durchsetzungsmechanismus.
- Der Pfad über das signierte Bundle ist durch das Policy-Sync-Intervall begrenzt (Standard 60 Minuten).
- Der Kill-Switch deinstalliert die Extension nicht, löscht keine lokalen Vault-Daten und
  ändert nicht die Einstellungen des Browsers selbst.
- Ein Profil, das offline ist, behält seine letzte Policy, bis es wieder synchronisieren kann.
- Das Policy-Feld ist neu im Managed-Policy-Schema; ältere Extension-Builds
  lehnen es als unbekannten Key ab, statt es still zu ignorieren.

## Tests

- `tests/shared/managed-policy.test.ts` — `killSwitch` als Boolean akzeptiert,
  Nicht-Boolean abgelehnt.
- `tests/shared/storage.test.ts` — effektives `enabled: false`, Master-Schalter
  gesperrt.
- `tests/background/service-worker-company-secrets.test.ts` — Alarm geleert,
  Regeln geleert, kritisches `policy.changed`-Audit-Event.
- `tests/shared/admin-policy.test.ts` — Simulator meldet Schutz aus.
- `schemas/managed-policy.json` führt das Feld.
