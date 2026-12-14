<!-- doc-face: evidence -->
# Enforcement ist ein policy-kontrollierter Modus, kein fixes Produktverhalten

- **Status:** Angenommen — 2026-11-26
- **Angenommen mit:** Drei Modi wie vorgeschlagen; öffentlicher Default ist assistiv, Block ist policy-kontrolliert mit auditiertem Override.
- **Datum:** 2026-11-26
- **Feature:** A7, D1, D2, D9, J6
- **Ersetzt:** keines

## Kontext

Die aktuelle Extension ist assistiv: Sie erkennt PII in einem Paste, zeigt ein Review-Overlay und lässt den
Nutzer wählen, was zu tun ist. Die Dokumentation behauptet „non-bypassable human oversight“, was nicht
stimmt — `cancelDetectionBehavior` erlaubt `ask`, `paste-original` und `drop`, und Tippen oder
Drag-and-Drop werden nicht auf jedem Pfad abgefangen.

Enterprise-Käufer fragen üblicherweise nach einem von zwei Dingen:

- **Assistiv:** warnen und helfen, nie blockieren. Geringste Reibung, geringste Haftung.
- **Blockierend:** verhindern, dass Hochrisiko-Kategorien den Browser unverändert verlassen, mit auditiertem
  Override.

Ein einziges fixes Verhalten kann weder einem öffentlichen Datenschutz-Tool noch einem regulierten Enterprise dienen.

## Entscheidung (vorgeschlagen)

Enforcement wird eine explizite Policy-Einstellung mit drei Modi:

| Modus | Verhalten |
|---|---|
| `assistive` | Aktuelles Verhalten. Der Nutzer darf das Original einfügen. |
| `warn` | Original-Paste erfordert eine explizite Bestätigung mit Begründung. |
| `block` | Hochrisiko-Kategorien können nicht unverändert gesendet werden. Override erfordert eine Begründung und wird auditiert; optionale Vier-Augen-Freigabe. |

- Der öffentliche Build ist standardmäßig `assistive`.
- Enterprise-Policy kann den Modus locken; Nutzer können einen gelockten Modus nicht ändern.
- Per-Site-Overrides sind nur erlaubt, wenn die Policy sie erlaubt.
- Overrides werden immer als Audit-Events aufgezeichnet, nie als Inhalt.

## Abgewogene Optionen

**Nur assistiv bleiben.** Für Enterprise abgelehnt: erfüllt keine DLP-artigen Anforderungen und hält
die „non-bypassable“-Aussage falsch.

**Immer blockieren.** Abgelehnt: bricht legitime Workflows, erzeugt Support-Last und erhöht die Haftung
bei False Positives.

**Nur Browser-Enterprise-Policy (kein Produktmodus).** Abgelehnt: Chrome-Policies können
Paste-Inhalte nicht inspizieren, daher muss das Produkt die Entscheidung implementieren.

## Konsequenzen

- Detektionsfehler werden sichtbare Produktergebnisse, keine stillen Lücken. Fail-closed-Verhalten muss
  konfigurierbar und dokumentiert sein.
- Recht muss die Haftungsformulierungen für den `block`-Modus prüfen.
- UX braucht einen Blocked-State, ein Begründungsfeld und einen Override-Flow.
- Tests müssen jeden Modus abdecken, inklusive Bypass-Versuchen (Tippen, Drop, IME, Kontextmenü).
