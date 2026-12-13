<!-- doc-face: internal -->
# OS-Coverage-Weiterentwicklung: macOS/Linux-Installer — Entscheidung und Plan

| Feld | Wert |
|---|---|
| Datum | 2026-12-03 |
| Status | **Entscheidung: macOS/Linux-Installer zurückgestellt, später nachziehen** |
| Basis | Privacy Guardrail 0.6.0 (`3c13d32`), Board-Truth-Pass 2026-12-03 |
| Owner | Andreas Nahrgang |

## Ausgangslage und ehrliche Abgrenzung

Das Enterprise-Setup besteht aus zwei Teilen mit unterschiedlicher Plattform-Reichweite:

1. **Extension** — plattformneutral gebaut; läuft auf jedem Chromium-Browser,
   auch macOS und Linux. Der getestete Ablieferungsweg für Managed Policy ist
   heute der Windows/Intune-Pfad. macOS/Linux-Ablieferung (plists bzw.
   policy-JSON) ist MDM-Konfiguration, muss aber pro Plattform einmal getestet
   werden — das ist Teil der Reaktivierung, nicht des laufenden Tracks.
2. **Native Messaging Host (NMH)** — signierte Company-Regel-Packs,
   OS-Keystore-Wrapping, SIEM-Spool. Dafür existiert nur der Windows-Pfad:
   `install.ps1`, `build-intune.ps1` → Intune, Windows-Integrationstest
   (`docs/release/company-secrets-deployment.md`).

Die Go-Basis ist portabel und bleibt es: `native-messaging-host/oswrap_darwin.go`
(Keychain) und `native-messaging-host/oswrap_linux.go` (libsecret) existieren
inklusive Tests. Zurückgestellt wird ausschließlich **Verpackung, MDM-Anbindung
und Install-Tests** für macOS (`.pkg`, Developer-ID-Signierung, Notarisierung,
Jamf/Kandji) und Linux (`.deb`/`.rpm`, Ansible/Puppet/Intune-Linux).

## Entscheidung

macOS- und Linux-Installer werden **zurückgestellt** und später nachgezogen,
sofern sich durch die Verschiebung keine Probleme ergeben. Der
**Windows-Deployment-Track bleibt aktiv** und wird zuerst abgeschlossen
(MSI/MSIX-Anteil von `[F1]`, `[F5]`, `[F6]`, `[F7]` für Windows).

## Gefahren der Verschiebung (offen benannt)

| Gefahr | Beschreibung | Mitigation |
|---|---|---|
| PoC-Ende bei gemischten Flotten | Kunden mit MacBook-Anteil fragen macOS im ersten Termin ab | Pilotkunden bewusst Windows-first selektieren; macOS-Status ehrlich nennen |
| Audit-Lücke | ISO-27001-Controls gelten über den gesamten Asset-Bestand | ISMS-Scope-Statement: Nicht-Windows-Geräte nur mit Extension-Baseline; Lücke dokumentiert |
| Basis verrottet | `oswrap_darwin`/`oswrap_linux` driften unbemerkt | Go-Tests pro Plattform in CI halten; macOS-Runner-Aufwand gegen `docs/status/ci-minutes-budget.md` prüfen |
| Falscher Claim | „Cross-platform enterprise" ohne Installer | Nur behaupten: „Enterprise-Deployment: Windows (Stage 1)"; kein Overclaim im Store-Listing/README |
| Reaktivierung zu spät | Erster Mac-Fleet-Deal blockiert 6+ Wochen | Trigger unten überwachen; Umsetzung bleibt ~2–3 Wochen, weil die Go-Basis portabel ist |

## Reaktivierungs-Trigger

- Pilot- oder Kaufgespräch mit macOS-Fleet über ~20 Geräten.
- ISO-27001-Audit oder Security-Review verlangt Coverage über alle Endgeräte.
- Erster Linux-Desktop-Kunde (Forschung, Trading, Automotive, Behörden).

## Auswirkung auf das Board

| Item | Wirkung |
|---|---|
| `[F1]` Installer | macOS/Linux-Anteile (PKG/DEB/RPM) zurückgestellt; MSI/MSIX-Windows-Anteil aktiv |
| `[F2]` MDM-Templates | Jamf-/Linux-Templates zurückgestellt; Intune-Track aktiv |
| `[Epic 6]` Deployment und Lifecycle | Reihenfolge: Windows zuerst, macOS/Linux als Stufe 2 |

## Disziplin

- `oswrap_darwin*`/`oswrap_linux*` inklusive Tests bleiben verpflichtend grün;
  kein „nur-Windows"-Refactor.
- Keine Architektur-Arbeit (ADR, Packaging-Spikes) für zurückgestellte
  Plattformen vor Reaktivierung — dieselbe Scope-Creep-Regel wie in
  `docs/archive/dateien-weiterentwicklung.md`.
