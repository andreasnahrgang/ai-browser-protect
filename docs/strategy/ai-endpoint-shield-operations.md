<!-- doc-face: internal -->
# Betriebshandbuch: AI Endpoint Shield

Status: Entwurf · Datum: 15.12.2026 · ergänzt das Konzept `ai-endpoint-shield-concept.md`

## Rollen

| Rolle | Aufgabe | Darf nicht |
|---|---|---|
| Registry Maintainer | Crawl-Ergebnisse triagieren, Kandidaten anlegen, Evidenz pflegen | Manifest signieren |
| Reviewer | Tier 0/1 und Hochstufungen prüfen (Vier-Augen) | eigenes Review signieren |
| Signer | Manifest-Version freigeben und signieren | ohne Review signieren |
| On-call | Sync-Störungen, Rollbacks, Kundenmeldungen | Policy ändern ohne Ticket |

Reviewer und Signer sind immer verschiedene Personen. Tier 2 wird von einem Reviewer freigegeben; Stichproben-Audit 5 % pro Woche.

## Tagesablauf

| Zeit (UTC) | Schritt |
|---|---|
| 02:00 / 14:00 | Crawl der Verzeichnisse, DOM-Proben, Diff gegen letzte Registry |
| 02:30 / 14:30 | Triage durch Maintainer, Tickets für Änderungen |
| bis 04:30 / 16:30 | Review (Vier-Augen bei Tier 0/1), Signierung |
| 06:00 / 18:00 lokal | Client-Sync mit ±90 min Jitter, Canary 1 % → 10 % → 100 % |

## Aufbewahrung

- Manifeste: 180 Tage, jede Version reproduzierbar.
- Evidenz (DOM-Proben, Screenshots, Quellen): 90 Tage.
- Signierte Release-Artefakte: dauerhaft unverändert.
- Löschung nach Frist automatisch; Widerspruchsfälle sind vorher zu archivieren.

## Metriken und Schwellen

| Metrik | Ziel | Rollback-Schwelle |
|---|---|---|
| Sync-Frische (Anteil Installationen mit Manifest < 13 h) | ≥ 99 % | < 95 % |
| Fehlerrate Manifest-Anwendung | < 0,5 % | > 2 % |
| False-Positive-Meldungen pro Woche | < 10 | > 50 |
| Rollbacks pro Monat | ≤ 1 | > 3 |
| Override-Quote (Kunden) | < 5 % | > 20 % |

## Rollback

1. Canary- und Flottenfehler aus Dashboards bestätigen.
2. Manifest-Version `N-1` erneut signiert ausliefern; `validUntil` prüfen.
3. Fehlerhafte Version als `retired` markieren, Ursachen-Ticket anlegen.
4. Nach Fix: neue Version mit Reproduktionstest, erneuter Canary.
Ziel-RTO: < 30 min. Drill einmal pro Quartal.

## Break-Glass und Kunden-Override

- Tier 0 ist nie abschaltbar.
- Tier 1/2: Kunde kann über Managed Policy (`aiSiteShield`) auf warn oder allow setzen; Overrides werden im Manifest-Diff als Evidenz zurückgemeldet.
- Jeder Override braucht ein Ticket und eine Ablaufzeit (Default 30 Tage).

## Widerspruchsweg

Nutzer/Kunde meldet falsch blockierte Domain → Maintainer prüft DOM-Probe → Reviewer entscheidet → SLA 3 Werktage → Ergebnis im Manifest.

## Abnahmekriterien P3

- 14 Tage zweimal täglicher Sync ohne Rollback.
- Metriken sichtbar und alarmiert.
- Rollback-Drill mit RTO < 30 min dokumentiert.
- Admin-Guide für Overrides, Interstitial und Widerspruch veröffentlicht.
