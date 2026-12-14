<!-- doc-face: evidence -->
# Plattform-Geltungsbereich: zuerst Windows und macOS, Linux Best-Effort, zuerst Chrome und Edge

- **Status:** Angenommen — 2026-11-26
- **Angenommen mit:** Chrome und Edge, Windows und macOS sind GA; Linux ist Best-Effort; Firefox folgt später.
- **Datum:** 2026-11-26
- **Feature:** D6, D7, F1, F2
- **Ersetzt:** keines

## Kontext

Der aktuelle Enterprise-Pfad ist Windows-only: PowerShell-Installer, Intune-Win32-App und ein Windows-
Native-Messaging-Host. Die Enterprise-Nachfrage ist breiter, aber jede zusätzliche Plattform vervielfacht
Installer-, Signing-, MDM- und Support-Arbeit.

## Entscheidung (vorgeschlagen)

| Dimension | GA-Umfang | Später / Best-Effort |
|---|---|---|
| Browser | Chrome, Edge (Chromium) | Firefox ESR |
| OS | Windows 10/11, macOS 13+ | Linux (DEB/RPM) |
| Installation | MSI/MSIX, PKG | DEB/RPM, Tarball |
| MDM | Intune, GPO/ADMX, Jamf | Workspace ONE |
| NMH | Windows-Dienst/-Executable, macOS LaunchAgent | Linux systemd-Unit |

- Windows und macOS sind release-blockierend für GA.
- Linux wird Best-Effort unterstützt, bis ein Kunde die Packaging- und Support-Arbeit finanziert.
- Firefox ist ein separater Build und nicht Teil des ersten Enterprise-Release.

## Abgewogene Optionen

**Nur Windows.** Abgelehnt: schließt einen großen Anteil der Enterprise-Flotten aus und blockiert macOS-lastige
Kunden.

**Alle Plattformen auf einmal.** Abgelehnt: zu viel Oberfläche für das erste Enterprise-Release; Signing,
Notarisierung und MDM-Templates brauchen jeweils echte Tests.

**Nur Browser, kein NMH.** Abgelehnt als einziger Pfad: Managed Storage kann keine signierten Regel-
Bundles tragen, und manche Kunden verlangen lokale Dateiauslieferung.

## Konsequenzen

- Code-Signierung und Notarisierung werden auf zwei Plattformen release-blockierend.
- Der Native Messaging Host braucht ein plattformübergreifendes Protokoll und per-OS-Installation.
- Support muss eine Kompatibilitätsmatrix und bekannte Einschränkungen pro Plattform dokumentieren.
- Extension-Manifest und Berechtigungs-Audit müssen über Chrome und Edge hinweg identisch sein.

## Amendment 2026-11-29: Firefox is permanently out of scope

Die Entscheidungstabelle oben listet Firefox ESR unter „Später / Best-Effort“, und die
Zeile „Angenommen mit“ verschiebt es. Beides wird zurückgezogen. Firefox ist dauerhaft außerhalb des
Geltungsbereichs, nicht verschoben:

- Die Upstream-Privacy-Guardrail-Extension liefert keinen Firefox-Build aus.
- Diese Extension stützt sich auf Chrome-MV3-APIs, Native Messaging und das
  Chromium-Extension-Laden, das der Test-Harness nutzt; ein Port braucht seinen eigenen
  Packaging-, Signing- und Test-Track.
- Keine Kunden- oder Marktanforderung finanziert diesen Track.

Firefox nicht in Plänen, Coverage-Matrizen, Issue-Triage oder Extension-
Punkten listen. Browser im Geltungsbereich bleiben Chrome und Edge (Chromium).
