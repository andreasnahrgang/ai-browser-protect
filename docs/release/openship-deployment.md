<!-- doc-face: internal -->
# Website-Deployment mit OpenShip und aktuelle Store-Anforderungen

Stand: 19. Dezember 2026. OpenShip ist eine quelloffene Deployment-Plattform (Apache 2.0) für Apps, Datenbanken und statische Seiten auf eigenen Servern oder in AWS, GCP, Azure, Cloudflare und OpenShip Cloud. Sie deployt aus Git oder als Docker-Image und unterstützt Docker Compose auf einem VPS, ECS/Fargate, Lambda, EC2, S3 + CloudFront, Cloud Run, Azure VMs, Cloudflare Workers/Pages sowie Health-Checks und Release-Rollback.

## Deployment-Vertrag (plattformunabhängig)

Die Website hält sich an diese Regeln, damit jedes OpenShip-Ziel und jeder andere Hoster funktioniert:

- Konfiguration ausschließlich über Umgebungsvariablen (`PORT`), keine Geheimnisse im Repository.
- Ein Health-Endpunkt `GET /healthz` antwortet mit `200 ok`; er ist als Healthcheck in Docker und Compose hinterlegt.
- Sauberes Beenden bei `SIGTERM`/`SIGINT` (Graceful Shutdown).
- Keine plattformspezifischen APIs; statische Dateien unter `public/`, ein kleiner Node-Server als Fallback.
- Zwei Betriebsformen: als Container (`website/Dockerfile`, `website/docker-compose.yml`) oder rein statisch (nur `public/` auf einem Static-Host wie Cloudflare Pages oder S3 + CloudFront, dann entfällt der Node-Server).
- Rollback erfolgt über die Release-Historie von OpenShip bzw. das vorherige Image; kein Zustand im Container.

Dateien: `website/server.mjs`, `website/Dockerfile`, `website/docker-compose.yml`, `website/public/index.html`.

Lokaler Smoke-Test (19.12.2026): `PORT=18080 node website/server.mjs` → `/healthz` = `ok`, `/` = 200, unbekannter Pfad = 404.

## Chrome Web Store (developer.chrome.com, geprüft 19.12.2026)

- **Single Purpose:** eine enge, klar verständliche Funktion (Quality Guidelines). 2026er Policy-Update: Datenerhebung nur, soweit für den offengelegten Zweck zwingend (Enforcement ab 1. August 2026).
- **Limited Use:** Daten nur für den Zweck nutzen oder verbessern; keine Sammlung von Browsing-Aktivität außer für ein prominent beschriebenes Nutzer-Feature; kein Lesen durch Menschen ohne Einwilligung, außer aggregiert/anonymisiert, für Sicherheit oder aus rechtlichen Gründen; keine personalisierte Werbung, kein Datenverkauf, keine Kreditentscheidungen. Die Limited-Use-Erklärung muss auf einer Website der Erweiterung stehen.
- **Disclosure:** vor der Installation prominent offenlegen, welche Daten erhoben werden, und informierte Zustimmung einholen; spätere Änderungen erneut offenlegen.
- **Privacy-Practices-Tab:** Single-Purpose-Beschreibung, Begründung jeder Berechtigung, Erklärung zu Remote Code (in Manifest V3 nicht erlaubt), Datennutzungs-Checkboxen mit Zertifizierungen, Datenschutz-URL.
- **Berechtigungen:** minimal; keine „future-proofing“-Berechtigungen.
- **Listing:** Icon, Screenshots, akkurate Beschreibung; leere oder irreführende Metadaten führen zur Ablehnung.

## Microsoft Edge Add-ons (learn.microsoft.com, Policies 24.07.2026, Publish 12.08.2026)

- **Single Purpose** und akkurate Darstellung von Funktionen und Grenzen; funktionierende Seite und Links; maximal 7 Suchbegriffe; keine Obfuskation.
- **Berechtigungen:** nur die für die Funktion nötigen; `declarativeNetRequest`-Regeln müssen in der Erweiterung deklariert sein und dürfen nicht unnötig remote importiert werden.
- **Datenschutz:** keine sensiblen Daten ohne klare Einwilligung; Nutzerdaten nur über sichere Kanäle (SSL) übertragen; Privacy-Page mit Single Purpose, Berechtigungs-Begründung, Remote-Code-Angabe, Data-usage-Zertifizierung und Privacy-Policy-URL.
- **Testbarkeit:** vollständig testbar, Testkonten oder Begründung in „Notes for certification“, erforderliche Server müssen funktionieren.
- **Listing:** Beschreibung 250–10.000 Zeichen, Logo 300×300 (min. 128×128), bis zu 6 Screenshots (640×480 oder 1280×800).
- **Zertifizierung:** kann bis zu sieben Werktage nach Einreichung dauern.

## VS Code Marketplace (code.visualstudio.com, geprüft 19.12.2026)

Publisher im Marketplace anlegen, `publisher` in `package.json`, Personal Access Token, `vsce login <publisher>` und Veröffentlichung mit `vsce`; README, Lizenz, Icon und CHANGELOG gehören ins Paket.

## Reihenfolge

Die Reihenfolge beschreibt den Zielablauf. Sie sagt nichts über den aktuellen Einreichungsstatus – der steht ausschließlich im Chrome-Web-Store- bzw. Edge-Partner-Center-Dashboard.

1. Fakten-Register und Website-Grundgerüst (dieses Deployment-Skelett).
2. Chrome und Edge parallel einreichen (gleiche Assets, unterschiedliche Dashboards).
3. VS Code Marketplace.
4. Trust Center und Partnerunterlagen.
5. Azure Marketplace erst mit einem tatsächlich angebotenen Gateway-Dienst.
