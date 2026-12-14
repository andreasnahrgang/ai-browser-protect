<!-- doc-face: evidence -->
# Company-Secrets-Packs: signierte Tenant-Artefakte mit dateibasiertem Trust Root

- **Status:** Angenommen — 2026-11-27 (geändert 2026-12-02: Punkte 11–13)
- **Datum:** 2026-11-27
- **Ersetzt:** keines
- **Verwandt:** [ADR 0002](0002-policy-distribution.md) (Policy-Verteilung)

## Kontext

Company Secrets lässt eine Organisation eigene Regex-Regeln für Identifikatoren definieren,
die vertraulich, aber keine personenbezogenen Daten sind: Projektcodes, Ticket-IDs,
Mitarbeiter- und Kundenreferenzen, Vertragsnummern, Kostenstellen, Asset-Tags
und Lizenzschlüssel. Die Extension führt diese Regeln lokal aus und führt die Findings
mit Personal-Daten-Erkennungen im selben Review-Overlay zusammen.

Heute liest der Native Host eine bloße `{ "rules": [...] }`-Datei aus
`%ProgramData%\PrivacyGuardrail\company-secrets.json` und vertraut ihr wegen
ihres Ortes. Diese Form hat keine Pack-Identität, keine Schema-Version, keinen Publisher,
keine KompatibilitätsSpanne und keine Integritätsprüfung. Der Entwicklungsmodus des
Host akzeptiert standardmäßig unsignierte Regeln, daher ist eine versehentliche Bearbeitung oder eine bewusste lokale
Änderung nicht von der deployten Policy unterscheidbar.

Ein Tenant braucht ein verteilbares Artefakt, das er versionieren, signieren, inspizieren, installieren
und zurückrollen kann, ohne ein Extension-Release. Das Artefakt muss offline funktionieren und
darf keinen Netzwerkpfad hinzufügen: Die dokumentierte Produktgrenze hält Nutzerinhalte
und Installations-Metadaten auf dem Gerät.

## Entscheidung

Ein **Company-Secrets-Pack** ist die Einheit, die ein Administrator autorisiert, signiert,
deployt und zurückzieht. Es ist eine einzelne JSON-Datei plus eine Detached-Signaturdatei.

1. **Schema v2.** Ein Pack deklariert `schemaVersion: 2`, `packId`, `packVersion`,
   `publisher`, optional `tenantId`, `createdAt`, `minExtensionVersion`, `keyId`
   und `rules`. Jede Regel hat `id`, `name`, `pattern`, `entityType`,
   `replacementTemplate`, `priority` und `enabled` und kann
   `description`, `severity` und `examples` ergänzen. `replacementTemplate` ist Pflicht,
   weil die Extension eine Regel ohne es ablehnt, und eine leere Ersetzung
   den Treffer löschen statt ihn zu anonymisieren würde. `displayLabel` wird akzeptiert,
   aber dieser Build rendert es nicht. `context` und `allowlist` sind reserviert: Ein
   Pack, der eines setzt, wird mit `PACK_FEATURE_UNSUPPORTED` abgelehnt statt
   mit ignoriertem Feld angewendet. Das Schema liegt in
   [`packs/schema/company-secrets.schema.json`](../../packs/schema/company-secrets.schema.json).
2. **Der Trust Root ist die Datei unter
   `%ProgramData%\PrivacyGuardrail\trusted-keys\`.** Sie ist der primäre und einzige
   Pfad, über den ein Pack vertrauenswürdig wird. Ein Ed25519-Public-Key pro Datei, PEM
   SubjectPublicKeyInfo, benannt `<keyId>.pub`. RSA- und EC-Keys werden abgelehnt. Ein
   fehlender Trust Root bedeutet, dass kein Pack als signiert akzeptiert werden kann.
3. **Die Key-ID ist der Fingerprint des Public Key.** `keyId` sind die ersten 16
   Bytes von SHA-256 über den rohen 32-Byte-Ed25519-Public-Key, Lowercase-Hex,
   exakt 32 Zeichen (`rules.KeyID` in
   `native-messaging-host/rules/signature.go`). Sie ist selbstauthentifizierend: Der
   Verifier leitet sie aus den Key-Bytes ab, statt einen Freiform-Namen zu akzeptieren,
   den der Pack-Autor wählt.
4. **Die Signatur ist Ed25519 über die exakten Pack-Bytes.** Die Detached-`.sig`-
   Datei ist:

   ```
   PG-SIG-1 <keyId> <base64 signature>
   ```

   Das ist das bestehende Detached-Signaturformat des Host
   (`rules.SignatureHeader`, `rules.ParseSignature`,
   `rules.FormatSignature`). Signieren ist byte-exakt: erneutes Serialisieren, Umformatieren
   oder Normalisieren der Zeilenenden des Packs entwertet die Signatur. Das ist
   beabsichtigt; `.gitattributes` markiert Packs und Signaturen als `-text`, damit ein Windows-
   Checkout sie nicht still umschreibt.
5. **Revocation listet Key-IDs und Pack-IDs.** `revoked.json` liegt neben den
   Public Keys. Eine fehlende Datei bedeutet, nichts ist widerrufen; eine fehlerhafte Datei schlägt
   fail-closed fehl. Das Widerrufen eines Keys stoppt neue Packs von diesem Key; das Widerrufen einer Pack-ID stoppt
   dieses Pack auch bei gültiger Signatur. Die Liste ist administrator-eigen
   und lokal, wie der Trust Root.
6. **Das Pack kann sein eigenes Vertrauen nicht deklarieren.** Das Pack enthält eine `keyId` nur
   als Selektor für einen Key, der bereits im Trust Root existieren muss; es kann weder
   den Key tragen, noch eine URL benennen, noch die Verifikation abschalten. Der Verifier öffnet die
   von `keyId` benannte Key-Datei, prüft, dass der Fingerprint dem Key entspricht, und
   verifiziert die exakten Pack-Bytes.
7. **Fehler sind explizit und fail-closed.**

   | Bedingung | Fehlercode |
   |---|---|
   | v2-Pack hat keine `.sig` | `PACK_SIGNATURE_MISSING` |
   | Schlechter Header/Base64, Key-ID-Mismatch oder Signatur passt nicht zu den Bytes | `PACK_SIGNATURE_INVALID` |
   | `keyId` hat keinen vertrauenswürdigen Key | `PACK_KEY_UNKNOWN` |
   | `keyId` oder `packId` steht in `revoked.json` | `PACK_REVOKED` |
   | `schemaVersion` ist nicht 2, oder die Datei hat die Legacy-v1-Form | `PACK_UNSUPPORTED` |
   | Eine Regel setzt reserviertes `context` oder `allowlist` | `PACK_FEATURE_UNSUPPORTED` |
   | Unlesbares JSON, Schema-Verletzung, Regelanzahl oder Pattern oder Dateigröße über Limit | `PACK_MALFORMED` |

   Der Host meldet den Code und verweigert das Ausliefern des Packs, statt still
   auf eine unsignierte Datei zurückzufallen; ein widerrufenes Pack wird genauso abgelehnt.
   Nichts wird still ignoriert.
8. **Limits sind Teil des Vertrags und werden in CI erzwungen.** Höchstens 1.000
   Regeln, höchstens 512 Zeichen pro Pattern, höchstens 4 MiB pro Pack-Datei. Der
   Checker verifiziert auch das Schema, das Starter-Pack, die Fixture-Buckets und
   dass jede `keyId` dem Fingerprint des Keys entspricht, der sie verifiziert.
9. **Die Legacy-v1-Form wird vom Pack-Vertrag abgelehnt.** Eine Datei mit nur
   `{ "rules": [...] }` hat keine Pack-Metadaten und keine Key-ID, kann also nicht
   verifiziert werden. Sie wird als `PACK_UNSUPPORTED` gemeldet, nicht in-place upgegradet. Der
   separate Legacy-Regel-Pfad des Host bleibt lesbar, bis er in einer eigenen Änderung
   zurückgezogen wird; die beiden Pfade dürfen nicht vermischt werden.
10. **ADR-Nummerierung.** Diese Aufzeichnung ist 0010. ADR-0002 in diesem Repository bedeutet bereits
    „Policy-Verteilung“, daher kann die Company-Pack-Entscheidung diese
    Nummer nicht wiederverwenden, obwohl frühere Entwürfe dieser Arbeit aus einem Repository kamen,
    in dem 0002 eine andere Bedeutung hatte.

11. **Der managed HTTPS-Regelkanal bleibt erhalten, standardmäßig aus.** Die oben
    abgelehnte Option war HTTPS als Verteilungspfad für Packs und
    Keys. Der ausgelieferte Code behält einen schmaleren Kanal:
    `CompanySecretsConfig.rulesUrl` + `rulesSignatureUrl`, nur über
    Managed Policy gesetzt und vom Native Host geholt (`FETCH_RULES`), der
    die Detached-Signatur auf dem Gerät verifiziert, bevor die Extension eine
    Regel sieht. Er ist deaktiviert, außer ein Tenant setzt beide URLs, daher bleibt das Default-
    Deployment file-only. Ein Tenant, der ihn aktiviert, akzeptiert, dass sein
    Rules-Endpoint Fetch-Timing von enrollten Endpoints erfährt. Keys und Packs
    reisen nie über diesen Kanal, und der Trust Root bleibt lokal.

12. **Context und Allowlist werden seit Extension 0.6.0 durchgesetzt; die
    Reservierung ist aufgehoben.** Eine Regel darf `context` (1..32 Keywords von
    1..64 Zeichen, `window` 1..2000 Zeichen, Keyword-Match
    case-insensitive) oder `allowlist` (bis zu 100 Einträge von 1..256 Zeichen,
    exakter Match) setzen. Der Matcher grenzt entsprechend ein und unterdrückt. Das Pack-
    Gate verlangt von einem Pack, das eines der Felder nutzt, `minExtensionVersion`
    0.6.0 oder neuer zu deklarieren, damit eine ältere Extension das
    Pack über das Versions-Gate ablehnt, statt es ohne Eingrenzung anzuwenden.
    `PACK_FEATURE_UNSUPPORTED` ist aus dem Live-Pfad zurückgezogen; Hosts älter
    als diese Änderung können ihn noch melden, und die Extension zeigt solche
    Codes generisch an.

13. **Severity treibt die Review-Durchsetzung; displayLabel wird gerendert.** Ein
    Company-Rule-Span trägt die `severity` und `displayLabel` seiner Regel
    ins Review-Overlay. Seit 0.6.0 sind High-Severity-Treffer vorausgewählt
    und können dort nicht abgewählt, umgetypt oder verworfen werden; Managed Policy
    (`companySecrets.enforceSeverity`, Standard `high`) kann die
    Sperre auf medium ausweiten. Das Matching ist unverändert — Severity wählt weiterhin nie Regeln aus oder
    rankt sie — und „Original einfügen“ bleibt der explizite Ausweg.
    `displayLabel` ist nur Anzeige; die eingefügte Ersetzung bleibt label-basiert.

## Abgewogene Optionen

**Das Schema des Referenz-Branch behalten: bloße Base64-Signatur und ein Freiform-Key-
Name im Pack.** Abgelehnt: Der Host dieses Repositorys parst bereits
`PG-SIG-1 <keyId> <base64>` und leitet Key-IDs aus Public Keys ab. Ein Freiform-
Name ist nicht selbstauthentifizierend, kann in einem Pack umbenannt werden und würde einen
zweiten Verifier-Pfad erfordern. Das Artefakt muss zum ausgelieferten Verifier passen.

**Die vertrauenswürdigen Keys in das Host-Binary einbetten.** Abgelehnt: Der aktuelle Build
tut das über Linker-Flags, daher erfordert jede Key-Rotation einen Rebuild und
Redeploy des Host. Ein dateibasierter Trust Root lässt einen Administrator einen Key lokal hinzufügen oder
zurückziehen, was das erklärte Ownership-Modell ist.

**Packs oder Keys von einem HTTPS-Endpoint holen.** Abgelehnt: Es meldet Existenz und Timing der Installation an einen
Server, widerspricht der Privacy Boundary und kauft Update-Geschwindigkeit, die der lokale Deployment-Pfad über Intune
bereits liefert.

**Eine signierte Datei pro Regel.** Abgelehnt: Es multipliziert die Zahl der Signaturen,
Teilinstallations-Zustände und Fehlermodi ohne Nutzen. Ein Pack ist die Einheit, die ein
Administrator versioniert und zurückrollt.

**Checksumme statt Signatur.** Abgelehnt: Eine Checksumme erkennt versehentliche
Korruption, nicht eine bewusste lokale Bearbeitung, und kann nicht beantworten „ist das das Pack, das ich
deployt habe?“.

## Konsequenzen

- Ein Tenant-Pack wird reproduzierbar: autorisieren, validieren, signieren, installieren, inspizieren
  und zurückrollen ohne ein Extension-Release.
- Signing-Keys bleiben von Endpoints fern. Die private Hälfte des Starter-Keys ist nicht im
  Repository, und Fixture-Keys sind test-only und werden nach dem Signieren verworfen.
- Rotation und Revocation sind lokale Dateioperationen in Verantwortung des Administrators;
  es gibt keinen Remote-Revocation-Kanal, daher ist eine veraltete `revoked.json` ein
  Deployment-Risiko, das der Operator managen muss.
- Pack-Inhalte sind nicht geheim vor lokalen Nutzern, die das ProgramData-
  Verzeichnis lesen können, aber ACLs beschränken Schreiben auf Administratoren. Pack-Patterns selbst
  können vertraulich sein, daher trägt das Status-Reporting Identitäten und Zählungen statt
  Pattern-Text.
- CI schlägt jetzt bei einem unsignierten Starter-Pack, einem falschen Fingerprint, einem manipulierten
  Fixture oder einer Limit-Verletzung fehl, was den Vertrag zwischen Releases ehrlich hält.
- Die `.sig`-Namenskonvention muss mit dem `<rulesPath>.sig`-Lookup des Host zur Installationszeit
  abgeglichen werden; das ist im Deployment-Doc als offene Verdrahtung aufgezeichnet statt versteckt.
