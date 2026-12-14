<!-- doc-face: evidence -->
# Regelverteilung und Offline-Grace

Firmenregeln können über drei Kanäle ankommen. Alle enden in derselben
Validierung, Signaturprüfung, atomarem Anwenden und Last-Known-Good-Cache. Die
Extension holt Regeln nie selbst; der optionale HTTPS-Download läuft im
Native Host.

## Kanäle

| Kanal | Wie | Signatur |
|---|---|---|
| MDM / Chrome Managed Policy | `companySecrets.rules` inline im Managed Storage | Nicht anwendbar; Chrome Managed Storage ist admin-kontrolliert |
| NMH lokale Datei | `%ProgramData%\PrivacyGuardrail\company-secrets.json` plus `.sig` | Ed25519 in Produktions-Builds erforderlich |
| HTTPS | `companySecrets.rulesUrl` + `rulesSignatureUrl`; der NMH holt beide | Ed25519 erforderlich; unsignierte Remote-Regeln werden abgelehnt |

Präzedenz während eines Syncs:

1. Inline-Regeln aus Managed Policy.
2. HTTPS-Bundle, wenn beide URLs konfiguriert sind und der Host es verifiziert.
3. Lokales NMH-Bundle.
4. Gecachtes Last-Known-Good-Bundle, wenn die Quelle fehlschlägt.

Ein HTTPS-Fehler stoppt den Sync nicht; er fällt auf den lokalen Host und
dann auf den Cache zurück.

### HTTPS-Konfiguration

```json
{
  "companySecrets": {
    "enabled": true,
    "rulesUrl": "https://rules.example.com/company-secrets.json",
    "rulesSignatureUrl": "https://rules.example.com/company-secrets.json.sig"
  }
}
```

Der Host benötigt einen eingebetteten Regel-Signing-Key für Remote-Auslieferung. Ein
Entwicklungs-Host ohne Schlüssel lehnt HTTPS-Regeln ab. Beide URLs müssen absolute
`https://`-URLs ohne User-Information sein; eine ohne die andere ist ein Policy-
Fehler.

Host-seitige Grenzen:

- 10-Sekunden-Request-Timeout,
- 2 MiB Bundle, 4 KiB Signatur,
- höchstens drei Redirects, alle HTTPS,
- Standard-Go-TLS-Zertifikatsvalidierung,
- keine Custom-Header, Cookies oder Client-Zertifikate,
- generische Fehlerantwort; Details bleiben im Host-Log.

Es gibt kein Certificate Pinning. Ein TLS-unterbrechender Enterprise-Proxy muss
ein Zertifikat präsentieren, dem der Host vertraut.

## Offline-Grace und Last Known Good

Nach einem erfolgreichen Apply wird das Bundle mit `lastSuccessfulSync` unter
`companySecretsCache` gecacht. Der Cache bleibt ungefiltert; die
`companySecrets.baseline`-Auswahl wirkt erst beim Anwenden. Wenn die Quelle
fehlschlägt:

- `fallbackToCache: true` wendet das gecachte Bundle erneut an,
- das Sync-Log zeichnet `source: "cache"` auf,
- der Cache wird höchstens `maxCacheAgeHours` genutzt (Standard **168 Stunden = 7
  Tage**, erlaubt 1–8.760).

Nach dem Fenster löscht `applyCachedRules` den Cache und verweigert das erneute Anwenden.
Bestehende Regeln können in einem laufenden Offscreen-Dokument aktiv bleiben, bis es
neu erzeugt wird; eine frische Browser-Session startet ohne sie. Das ist bewusst:
Es gibt keinen stillen Pfad „alte Regeln für immer behalten“.

`fallbackToCache: false` deaktiviert den Cache-Pfad vollständig. Ein leeres
Bundle von einer Quelle ist eine gültige Anweisung, den Matcher zu leeren, kein
Fehler.

## Datenschutz- und Netzwerkgrenze

Die Extension stellt weiterhin keine Netzwerk-Anfragen für Erkennung, Telemetrie oder
Audit. Der einzige optionale regelbezogene Netzwerkverkehr ist der NMH-GET der beiden
vom Administrator konfigurierten HTTPS-URLs. Er sendet keine Prompts, Responses, PII, Regel-
Patterns, Vault-Daten oder Identifikatoren. Die Endpunkte können die anfragende IP
und normale HTTP-Metadaten loggen; wähle einen kundenkontrollierten Endpunkt und eine passende Retention-
Policy.

Der HTTPS-Kanal ist standardmäßig deaktiviert. Managed Policy oder ein signiertes Policy-
Bundle muss ihn explizit aktivieren.

## Fehlerverhalten

| Bedingung | Ergebnis |
|---|---|
| Keine Quelle und kein Cache | Sync gelingt mit null Regeln |
| HTTPS-Fetch schlägt fehl | Lokalen NMH versuchen, dann Cache |
| Remote-Signatur fehlt/ungültig | Remote-Bundle ablehnen; lokal/Cache versuchen |
| Remote-Bundle ungültig | Remote-Bundle ablehnen; lokal/Cache versuchen |
| Lokales Bundle ungültig | Ablehnen; Cache versuchen |
| Cache älter als `maxCacheAgeHours` | Löschen und nicht anwenden |
| Quelle liefert ein leeres Bundle | Matcher leeren und einen leeren Cache speichern |

## Tests

- `native-messaging-host/remote_rules_test.go` — TLS-Fetch, Signatur erforderlich,
  Tamper-Ablehnung, HTTP-Ablehnung, überlange Antwort.
- `native-messaging-host/rules_test.go` — lokale Signatur, Rotation, Tamper.
- `tests/background/company-secrets-sync.test.ts` — HTTPS-Erfolg, HTTPS-
  Fallback, Cache-Fallback, abgelaufener Cache, leeres Bundle, atomare Ablehnung.
- `tests/shared/managed-policy.test.ts` — gepaarte HTTPS-URLs, Schema- und Paar-
  Validierung.
- `docs/security/company-rule-bundles.md` — atomares Anwenden, LKG, Rollback.
