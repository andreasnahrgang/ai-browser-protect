<!-- doc-face: evidence -->
# Distribution: privater Chrome Web Store als Primärkanal, selbst gehostetes CRX für regulierte Flotten

- **Status:** Angenommen — 2026-11-26
- **Angenommen mit:** Zuerst privater Chrome Web Store; selbst gehostetes CRX nur, wenn ein Kunde es verlangt. Der Extension-Key wird vor dem ersten Pilot erzeugt und der Private Key in der macOS Keychain gespeichert, bis er in den Secret Manager der Organisation wandert.
- **Datum:** 2026-11-26
- **Feature:** F3, F4, F5
- **Ersetzt:** keines

## Kontext

Enterprises brauchen einen kontrollierten Update-Kanal, Versions-Pinning und Rollback. Chrome unterstützt:

1. **Chrome Web Store (öffentlich oder privat/unlisted)** — Google hostet und signiert die CRX, übernimmt
   Updates und unterstützt private Distribution an eine Domain oder vertrauenswürdige Tester.
2. **Selbst gehostetes CRX** mit `update_url` im Manifest — Kunde oder Vendor hosten die CRX und
   ein Update-Manifest; erfordert Enterprise-Policy zum Erlauben der Extension und eine stabile Extension-ID.

Das aktuelle Repository hat weder das eine noch das andere: keine `update_url`, keine CRX-Signierung, keinen Release-Workflow.

## Entscheidung (vorgeschlagen)

- **Primärkanal:** privates Chrome-Web-Store-Listing für Chrome und Edge.
- **Sekundärkanal:** selbst gehostetes CRX mit `update_url` für Air-Gap-, regulierte oder
  store-beschränkte Flotten.
- Beide Kanäle liefern denselben Build und denselben Extension-`key`, daher ist die Extension-ID stabil.
- Releases nutzen Ringe: `canary` → `internal` → `pilot` → `ga`, mit der Möglichkeit, einen Ring an eine
  Version zu pinnen und innerhalb einer Stunde zurückzurollen.

## Abgewogene Optionen

**Nur öffentlicher Store.** Abgelehnt: manche Kunden verbieten öffentliche Listings und brauchen Offline-Installationen.

**Nur selbst gehostet.** Abgelehnt: verliert Googles Signing- und Update-Infrastruktur und erhöht
die operative Last für jeden Kunden.

**Unpacked Extension via MDM.** Abgelehnt: keine automatischen Updates, schlechte Integritätsgarantien und
Chrome zeigt eine Developer-Mode-Warnung.

## Konsequenzen

- Das Manifest braucht einen stabilen `key` und, für Self-Hosting, eine `update_url`.
- Eine Release-Pipeline muss signierte CRX3-Dateien, SHA-256-Checksummen und ein Update-Manifest erzeugen.
- Rollback muss getestet werden, inklusive Downgrade-Schutz und Policy-Kompatibilität.
- Store-Listing, Datenschutzangaben und Berechtigungsbegründungen müssen zum Build passen.

## Amendment 2026-11-29: Edge is not served by the Chrome Web Store

Die obige Entscheidung implizierte, dass ein Listing Chrome und Edge bedienen könnte. Das kann es nicht.
Edge installiert eine Chrome-Web-Store-Extension erst nach einem per-user „allow
extensions from other stores“-Opt-in. Dieses Opt-in ist kein Enterprise-
Kanal: Keine Edge-Policy setzt es, es gilt pro Profil, und Microsoft hat es
zunehmend eingeschränkt. Eine verwaltete Flotte kann sich nicht darauf verlassen, also braucht Edge seinen eigenen
Kanal:

| Kanal | Deckt ab | Einschränkung |
|---|---|---|
| Microsoft Edge Add-ons, öffentliche oder **versteckte** Sichtbarkeit | Edge auf Windows, macOS, Linux | Partner-Center-Review; ein verstecktes Listing wird per URL geteilt, nicht auf einen Tenant beschränkt |
| Selbst gehostetes CRX + `ExtensionInstallForcelist` | AD-beigetretenes Windows, MDM-verwaltetes macOS | Nur nicht-domain-beigetretenes Windows force-installiert Edge-Add-ons-Einträge; die Policy-URL deckt nur die Erstinstallation ab, Updates kommen über die Manifest-`update_url` und können durch `ExtensionSettings` überschrieben werden |
| Registry `HKLM\SOFTWARE\Microsoft\Edge\Extensions\<id>` + `update_url` | Windows ohne Domain-Join | `BlockExternalExtensions` kann es vetoieren; der Nutzer kann die Extension weiterhin entfernen |
| Developer Mode „Load unpacked“ | nur Pilot-Smoke | keine Updates, Developer-Mode-Warnung |

Das private Enterprise-Listing im Chrome Web Store bleibt der primäre Chrome-
Kanal. Beide Listings liefern denselben Build und denselben Manifest-`key`.

**Offen vor der ersten Edge-Veröffentlichung:** die von Edge vergebene Extension-ID bestätigen.
Das Native-Messaging-Manifest listet `chrome-extension://<id>/` in
`allowed_origins`, und `install.ps1` schreibt diese Liste, daher muss eine zweite ID an beiden Stellen
ergänzt werden. Nichts sonst hängt von der ID ab.
