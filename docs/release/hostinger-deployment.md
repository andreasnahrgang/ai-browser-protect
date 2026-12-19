<!-- doc-face: internal -->
# Hostinger-Deployment der Referenz-Website

Stand: 19. Dezember 2026. Diese Notiz ersetzt die Hosting-Annahme aus dem OpenShip-Entwurf; der Deployment-Vertrag der Anwendung bleibt gleich.

## Was Hostinger anbietet (geprüft auf hostinger.com/deploy)

- **Web Apps Hosting:** Deploy aus GitHub/GitLab, ZIP oder über CLI/MCP; erkennt Node.js-Frameworks (Express, Next.js, Vite, Astro, Nuxt, NestJS, reines Node.js), inklusive SSL, CDN, DDoS-Schutz, täglichen Backups und flacher Preisstruktur.
- **Datenbanken:** Managed MySQL, SQLite über PocketBase, PostgreSQL angekündigt. Für diese Website wird keine Datenbank gebraucht.
- **VPS:** voller Root-Zugang, Docker möglich, SSH/FTP/Dateimanager, wöchentliche Backups.
- **Portabilität:** laut Hostinger keine proprietäre Bindung – Standardtechnik, jederzeit exportierbar.

## Vertrag der Website

`website/server.mjs` ist ein abhängigkeitsfreier Node-Server: liest `PORT`, beantwortet `GET /healthz` mit `ok`, liefert `website/public/` aus, fährt bei SIGTERM sauber herunter. `website/package.json` setzt `npm start` und Node >= 22.

## Empfohlenes Vorgehen

1. **Web Apps Hosting** aus dem GitHub-Branch deployen (kein Build-Schritt nötig), Startkommando `npm start`, Health-Check `/healthz`, Domain und SSL über Hostinger.
2. Staging-URL verifizieren: `/`, `/healthz`, Datenschutz-, Support-, Berechtigungs- und Claims-Seite (die vier Store-URLs).
3. Erst danach Chrome-Web-Store- und Edge-Add-ons-Einreichung mit diesen stabilen URLs.
4. **Fallback für maximale Kontrolle:** Hostinger VPS mit `website/docker-compose.yml` (`PORT` default 8080, Healthcheck im Container) – derselbe Code, derselbe Vertrag.

## Herausforderungen und Risiken

- **Node-Version der Plattform:** Hostinger Web Apps muss Node >= 22 anbieten; sonst VPS-Route wählen. Vor dem Deploy prüfen.
- **Health-Check-Konfiguration:** `/healthz` muss im Hostinger-Panel eingetragen sein, sonst startet der Dienst ohne Verifikation.
- **Kein Tracking:** Keine Analyse- oder Cookie-Skripte einbauen – die Website muss zustimmungsfrei bleiben und den Store-Anforderungen an Datenschutz-URLs entsprechen.
- **Konsistenz:** Jede Aussage der Website kommt aus dem Fakten-Register; Store-Listing, Website und Produktverhalten dürfen nicht auseinanderlaufen.
- **Lock-in vermeiden:** Domain, TLS und statische Inhalte bleiben portabel; die Anwendung hat keine Hostinger-spezifische API.
