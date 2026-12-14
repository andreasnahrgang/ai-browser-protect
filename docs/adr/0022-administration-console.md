<!-- doc-face: internal -->

# ADR 0022 — Verwaltungskonsole: separates Produkt mit OIDC-RBAC, Vier-Augen und harter Daten-Grenze

- **Status:** Vorgeschlagen (Architektur-Gate) — 2026-12-14
- **Datum:** 2026-12-14
- **Kontext:** S4 Schritt 3.0 (Masterplan §7) — Architektur-Gate vor Code
- **Bezug:** [ADR 0003](0003-enforcement-mode.md) · [ADR 0010](0010-company-secret-packs.md) · [ADR 0012](0012-structured-paste-detection.md) · [ADR 0013](0013-doc-face-declaration.md) · [ADR 0017](0017-produktfamilie-gateway-variante.md) · [ADR 0021](0021-siem-mtls.md) · [Masterplan §7](../management/master-weiterentwicklungsplan.md) (Zeile 104-106) · [CTO-Vorlage ADR-Nummern](../plans/cto-decision-file-ownership-and-adr-numbers.md) (Zeile 58) · [Company Secrets](../security/company-secrets.md) · [Rule Signing](../security/rule-signing.md) · [Rule Lifecycle](../security/rule-lifecycle.md)
- **Ersetzt:** keines.

## Kontext

Heute gibt es keine grafische Verwaltungskonsole; sie ist eine bewusste Grenze der Leitvariante ([master-weiterentwicklungsplan.md:25](../management/master-weiterentwicklungsplan.md)). Regeln werden über die Admin-CLI und den `draft → review → approve → publish → retire`-Lebenszyklus verwaltet ([rule-lifecycle.md:5-6](../security/rule-lifecycle.md)). Der Masterplan führt S4 als **separates Produkt** mit 10–16 PW, empfiehlt eine kundengehostete Svelte-Konsole mit OIDC-RBAC und nennt als Pilotvariante eine lokale Single-Admin-Konsole mit 5–7 PW ([master-weiterentwicklungsplan.md:104-106](../management/master-weiterentwicklungsplan.md)).

Der Lebenszyklus hat heute eine Vier-Augen-Regel, aber keine authentifizierte Identität: Akteursnamen sind explizite CLI-Werte oder `PG_ACTOR` ([rule-lifecycle.md:28-30](../security/rule-lifecycle.md)) und selbst angegeben; die CLI ist kein Identity Provider ([rule-lifecycle.md:111-112](../security/rule-lifecycle.md)). Ein Quorum oder Multisig existiert nicht; es sind drei Akteur-Strings, keine zwei unabhängigen Approver ([company-secrets.md:130](../security/company-secrets.md), [:153-154](../security/company-secrets.md)). Eine Web-Konsole mit OIDC kann diese Lücke schließen, erzeugt aber eine neue Angriffsfläche und die Gefahr, ein zweiter Inhalts-Pfad zu werden. Deshalb legt dieses ADR zuerst Grenzen fest, bevor Code entsteht.

Die Signatur-Custody ist heute organisatorisch: Der private Seed verlässt nie die Signing-Umgebung ([rule-signing.md:16-17](../security/rule-signing.md)), es gibt genau eine Signatur pro Datei und keine Schwellen- oder Multi-Signatur ([rule-signing.md:137-138](../security/rule-signing.md)); KMS/HSM-Verwahrung und Vier-Augen-Durchsetzung sind nicht automatisch geprüft ([company-secrets.md:192-195](../security/company-secrets.md)). Die Konsole darf kein zweiter, schwächerer Signing-Pfad werden.

Die Nummer 0022 ist für dieses Thema reserviert ([cto-decision-file-ownership-and-adr-numbers.md:58](../plans/cto-decision-file-ownership-and-adr-numbers.md)).

## Entscheidung

### 1. Scope: eigenes Produkt, kein Teil der Extension

- Die Konsole ist ein **separates Produkt** mit eigenem Build, eigenem Deployment und eigener Freigabe; sie ist nicht Teil der Browser-Extension und erweitert keine Host-Permissions.
- Sie verarbeitet ausschließlich Policy, Regelwerke, Lifecycle-Ledger, Fleet-Status-Exporte und Audit-Metadaten ([master-weiterentwicklungsplan.md:106](../management/master-weiterentwicklungsplan.md)). Sie erkennt nichts, erzwingt nichts am Endpoint und ersetzt weder Extension noch Native Messaging Host.
- Schritt 3.1 extrahiert den gemeinsamen Kern aus `admin-cli.ts` und `rule-lifecycle.ts` ([master-weiterentwicklungsplan.md:106](../management/master-weiterentwicklungsplan.md)); CLI und Konsole nutzen dieselbe Bibliothek. Die Konsole ist ein neuer Client, keine zweite Implementierung der Zustandsmaschine.
- Nicht in Scope: Policy-Verteilung, Endpoint-Fernsteuerung, SIEM-Weiterleitung, Vault, Prompt- oder PII-Verarbeitung.

### 2. Rollen und AuthZ-Modell

Rollen und Mindest-Rechte (serverseitig durchgesetzt, nicht in der UI):

| Rolle | Darf | Darf nicht |
|---|---|---|
| viewer | Policies, Ledger, Fleet- und Audit-Ansicht lesen | ändern |
| author | Drafts anlegen und bearbeiten | reviewen, approven, publizieren |
| reviewer | Draft reviewen | eigenes Draft reviewen, approven |
| approver | Reviewte Drafts freigeben | eigenes oder selbst reviewtes Draft approven |
| publisher | Freigegebene Bundles signieren lassen und publizieren/zurückziehen | ohne Freigabe publizieren |
| admin | Benutzer, Rollen, OIDC-Mapping und Einstellungen verwalten | allein publizieren oder die Vier-Augen-Kette umgehen |

- **AuthN:** OIDC Authorization Code + PKCE gegen den Kunden-IdP. `iss` und `aud` werden exakt validiert; Rollen kommen aus verifizierten Gruppen-Claims, nicht aus dem Request-Body. Lokale Passwörter gibt es nur als dokumentierten Break-Glass-Account, nie als Primärpfad.
- **AuthZ:** Jede Entscheidung fällt in `console-api` anhand von Subjekt, Rolle und Ressource; die UI blendet höchstens aus. Default ist deny. Rollenänderungen sind selbst sicherheitskritisch: Sie brauchen einen zweiten Admin und werden metadata-only auditiert.
- **Session:** HttpOnly-, Secure-, SameSite-Cookie, kurze Lebensdauer, Rotation beim Login, Revocation beim Logout; keine Tokens im `localStorage`.

### 3. Vier-Augen-Prinzip, API-enforced

- Die Kette wird gegen die authentifizierte OIDC-Subjekt-ID erzwungen, nicht gegen Anzeigenamen: author ≠ reviewer ≠ approver; zusätzlich darf der publisher nicht der author desselben Bundles sein. Wer mehrere Rollen hält, darf für dasselbe Bundle trotzdem nicht zwei Schritte wahrnehmen.
- Approve ist ein eigener Schritt mit eigener Identität; ein einzelnes Approve ist keine Vier-Augen-Freigabe. Die API lehnt jede Selbstfreigabe ab, auch für Admins.
- Jede Transition wird vor dem Append gegen das Ledger geprüft (Hash-Kette, Bundle-Hash, vorheriger Zustand) und mit Subjekt, Rolle, Zeitstempel und Bundle-Hash aufgezeichnet. Änderungen am Bundle entwerten frühere Freigaben ([rule-lifecycle.md:58-60](../security/rule-lifecycle.md)).
- Ein Break-Glass-Publish ist nur mit zwei Admin-Identitäten, Begründung und nachgelagerter Review möglich; er wird als solcher im Ledger und Audit markiert.
- Die Durchsetzung liegt in der Domänenschicht von `console-api` und wird pro Übergang und Rolle getestet; die UI ist keine Kontrolle.

### 4. Signatur und Custody

- Der Signaturschlüssel lebt in einem getrennten Prozess `console-signer` mit eigener OS-Identität, im HSM oder OS-Keystore ([master-weiterentwicklungsplan.md:106](../management/master-weiterentwicklungsplan.md)). Er ist nie in `console-web`, `console-api`, der Datenbank oder einer Umgebungsvariable der Web-Prozesse.
- `console-api` sendet nur den Hash der exakten Bundle-Bytes, die Key-ID und die Ledger-Freigabe. Der Signer prüft den veröffentlichten Zustand und die erlaubte Key-ID und gibt ausschließlich die Signatur zurück.
- Für den Pilot ist Datei + ACL als Custody zulässig (analog ADR 0021 Custody A, [0021-siem-mtls.md:97-102](0021-siem-mtls.md)); HSM/TPM ist die Enterprise-Variante. Eine Key-Datei in einem Backup oder Container-Image ist ein Release-Blocker.
- Es bleibt bei einer Signatur pro Datei; die Vier-Augen-Kontrolle liegt im Lebenszyklus, nicht in der Kryptografie ([rule-signing.md:137-138](../security/rule-signing.md)). Eine Schwellen-/Multi-Signatur wäre eine eigene ADR.
- Die Audit-Ansicht zeigt Verify-Zustände explizit (`verified`, `failed`, `anchor-missing`, `unverifiable`) und nie „verifiziert“ ohne durchgeführte Prüfung; das ist dieselbe Regel wie das Partial-Scan-Flag in ADR 0012 ([0012-structured-paste-detection.md:83-93](0012-structured-paste-detection.md)).

### 5. Daten-Grenze: was die Konsole nie sieht

| Datenklasse | Erlaubt | Begründung |
|---|---|---|
| Policy, Regel-Pattern, IDs, Schweregrade | ja | Policy-Editor und Simulator |
| Lifecycle-Ledger (Bundle-Hash, Regel-IDs, Akteur, Zeit) | ja | Vier-Augen-Nachweis |
| Fleet-`status.json` | ja, als **selbstberichtet** | Import, nie „verifiziert“ |
| Audit-Metadaten und Verify-Zustand | ja | Audit-Ansicht |
| Prompt-, Paste- oder Chat-Inhalte | **nein** | nie Teil der Konsole |
| PII, Originalwerte, Trefferinhalte | **nein** | keine Detektionsdaten |
| Vault-Inhalte oder -Schlüssel | **nein** | eigener Trust-Bereich |
| Audit-HMAC-Key, Signing-Private-Key | **nein** | nie in der Konsole |
| Browser-Historie, Seiteninhalte, Nutzerprofile | **nein** | nicht erforderlich |

- Importe sind strukturierte, schema-validierte Formate mit Feld-Whitelist; unbekannte Felder werden abgelehnt (dieselbe Strenge wie das Wire-Schema in ADR 0021, [0021-siem-mtls.md:37](0021-siem-mtls.md)), mit Größen-Caps und ohne generischen Blob-Upload.
- Der Fleet-Status ist eine Selbstauskunft des Endpoints. Die Konsole kennzeichnet ihn als `selbstberichtet` und nie als verifiziert, solange keine signierte Attestierung existiert (offener Punkt O7).
- Die Audit-Ansicht zeigt nur Metadaten und Verify-Zustände, keine Rohinhalte.
- Retention ist minimal und konfigurierbar; die Konsole kopiert keinen Endpoint-Speicher. Enthalten Fleet- oder Audit-Metadaten Tenant-Identifikatoren, werden sie in Privacy Boundary und DPIA aufgenommen (analog [0021-siem-mtls.md:108](0021-siem-mtls.md)).

### 6. Deployment-Modell

- **Kundengehostet, ein Mandant pro Deployment** als Standard ([master-weiterentwicklungsplan.md:143](../management/master-weiterentwicklungsplan.md)). Kein zentraler SaaS-Betrieb ohne eigenen Beschluss.
- **Drei Prozesse:** `console-web` (statischer Svelte-Build hinter Reverse Proxy), `console-api` (AuthN/AuthZ, Lifecycle, Import) und `console-signer` (Custody, Signatur). Der Signer ist nur über lokalen Socket oder mTLS von der API erreichbar.
- **Datenbank:** Single-Tenant-Pilot mit eingebetteter DB (SQLite); PostgreSQL erst ab Mandantenfähigkeit. Ledger und Audit-Metadaten werden append-only geführt.
- **Netz:** Management-Netz; keine eingehenden Verbindungen von Endpoints. Fleet-Import erfolgt als Datei durch einen Administrator, nicht als Endpoint-Callback.
- **Transport:** TLS am Reverse Proxy, HSTS; `console-signer` nie öffentlich.
- **Betrieb:** Backups enthalten Metadaten und Ledger, nie Signaturschlüssel; Updates sind signiert und versioniert.

### 7. Mandanten-Regel (konditional)

- Erste Version ist strikt single-tenant: kein `tenant_id` im Datenmodell, eine OIDC-Konfiguration, ein Signing-Key.
- Mandantenfähigkeit ist konditional und erst nach dem ersten Partnervertrag zulässig (Masterplan §7 Schritt 3.9, [master-weiterentwicklungsplan.md:106](../management/master-weiterentwicklungsplan.md); §5 [master-weiterentwicklungsplan.md:38](../management/master-weiterentwicklungsplan.md)). Sie braucht eine eigene Datenmodell-Review.
- Wenn sie kommt: PostgreSQL, `tenant_id NOT NULL` auf jeder Zeile, Row-Level Security, Tenant-Isolation in jeder Query, eigene OIDC- und Signing-Konfiguration pro Tenant sowie getrennte Audit-Anchors. Ein Cross-Tenant-Leak ist ein Release-Blocker.

### 8. Sicherheitsanforderungen

| Risiko | Anforderung |
|---|---|
| XSS | Svelte-Auto-Escaping; kein `{@html}` mit Nutzerdaten; strikte CSP; Regel- und Ledger-Inhalte werden als Text gerendert |
| CSRF | `SameSite`-Cookie plus per-Session-CSRF-Token für jede zustandsändernde Anfrage; keine Mutation über GET; Origin-Prüfung |
| Confused Deputy | OIDC-`aud`/`iss` exakt prüfen; das Nutzer-Token wird nie an den Signer weitergereicht; der Signer akzeptiert nur die API-Identität und eine feste Operations-Allowlist |
| Session-Diebstahl | Kurze TTL, Rotation, Revocation, kein Token im `localStorage` |
| SSRF / Pfad-Traversal | Nur Dateiimport, kein URL-Abruf; Dateinamen und Pfade werden validiert |
| Injection | Parametrisierte Queries; keine Shell-Aufrufe aus Nutzereingaben |
| Secret-Leak | Keine Keys in Web-/API-Prozess, Logs oder Fehlermeldungen; Redaktion |
| DoS / Brute Force | Rate-Limits, Lockout, Größen-Caps |
| Supply Chain | Gepinnte Abhängigkeiten, Lockfile, SBOM, signierte Releases |
| Fehlkonfiguration | Fail closed: schlägt AuthZ-, Ledger- oder Signaturprüfung fehl, wird abgelehnt |

Test-Gates: Rollen-/Aktions-Matrix, Vier-Augen-Negativtests (Selbstfreigabe, Rollenwechsel, Break-Glass), CSRF-, XSS- und Session-Tests, Import-Fuzzing, Signer-Isolationstest. Vor Rollout: Pen-Test ([master-weiterentwicklungsplan.md:106](../management/master-weiterentwicklungsplan.md)).

## Alternativen

**Lokale Single-Admin-Konsole (Pilotvariante, 5–7 PW).** Schnell lieferbar und ohne OIDC-Abhängigkeit; sie kann aber kein Vier-Augen-Prinzip und keine Rollentrennung behaupten und bleibt eine Einzelpersonen-Konsole. Zulässig nur als ausdrücklich deklarierter Pilot ohne Enterprise-Claim; nicht die Architektur-Basis ([master-weiterentwicklungsplan.md:106](../management/master-weiterentwicklungsplan.md)).

**Nur CLI (Status quo).** Keine neue Angriffsfläche, aber kein nutzbarer Review-Workflow, keine Fleet- oder Audit-Ansicht und keine authentifizierte Identität ([rule-lifecycle.md:111-112](../security/rule-lifecycle.md)). Wird als Break-Glass beibehalten, nicht als Produkt.

**SaaS/Multi-Tenant sofort.** Abgelehnt bis zum ersten Partnervertrag: Daten-Grenze, Tenant-Isolation und Custody sind nicht belegt ([master-weiterentwicklungsplan.md:38](../management/master-weiterentwicklungsplan.md), [:143](../management/master-weiterentwicklungsplan.md)).

**Konsole in die Extension-Optionsseite einbetten.** Abgelehnt: separates Produkt mit anderem Trust-Bereich; die Extension soll keine Verwaltungsoberfläche mit Signing-Nähe tragen.

## Konsequenzen

- **Code:** Neues Produkt-Repo; zuerst Core-Extraktion aus `admin-cli.ts`/`rule-lifecycle.ts`, dann `console-api`, `console-web`, `console-signer`. Kein Code in der Extension.
- **Sicherheit:** Neue Angriffsfläche und neue Trust-Boundary; Threat Model, DPIA und Pen-Test sind Pflicht. Signaturschlüssel bleiben außerhalb von Web und Datenbank.
- **Prozess:** Der Kunde braucht einen OIDC-IdP und ein Rollen-Mapping; Custody, Rotation und Incident-Plan sind Betriebsaufgaben ([rule-signing.md:80-103](../security/rule-signing.md), [company-secrets.md:192-195](../security/company-secrets.md)).
- **Claims:** „Vier-Augen“ ist erst claimbar, wenn die API sie mit authentifizierten Identitäten erzwingt; „verifizierte Fleet“ und „mandantenfähig“ sind es nicht, bis O7 bzw. §7 erfüllt sind.
- **Aufwand:** 10–16 PW für die Enterprise-Variante; 5–7 PW für die Pilotvariante ([master-weiterentwicklungsplan.md:104-106](../management/master-weiterentwicklungsplan.md)).
- **Dokumentation:** Masterplan, Claim-Matrix, Privacy Boundary und Deployment-Doku werden nachgezogen; diese ADR ändert nur die Architekturentscheidung.

## Offene Punkte

| ID | Frage | Empfehlung | Blockiert |
|---|---|---|---|
| O1 | Welche OIDC-Provider und Claim-Mappings? | Authorization Code + PKCE, Gruppen-Claims; Matrix in 3.2 | AuthN |
| O2 | Wie werden Rollen vergeben und entzogen? | Zweiter Admin bestätigt; Audit | RBAC |
| O3 | Break-Glass-Verfahren? | Zwei Admins, Begründung, Post-Review; lokal, offline | Betrieb |
| O4 | Eingebettete DB oder PostgreSQL im Single-Tenant-Pilot? | SQLite für Metadaten, PostgreSQL ab Multi-Tenant | Deployment |
| O5 | Custody pro Deployment: Datei+ACL, OS-Keystore oder HSM? | Datei+ACL im Pilot, HSM/TPM für Enterprise (ADR 0021 A/C) | Signer |
| O6 | Läuft `console-signer` auf demselben Host? | Getrennte OS-Identität, idealerweise getrennter Host | Deployment |
| O7 | Wird der Fleet-Status je attestiert? | Signierte Attestierung als eigenes Paket; bis dahin „selbstberichtet“ | Fleet-Claim |
| O8 | Wie tief verifiziert die Audit-Ansicht? | Hash-Kette plus externer Anchor; Zustände explizit | Audit-Claim |
| O9 | Retention für Ledger, Fleet- und Audit-Metadaten? | Minimal, konfigurierbar, dokumentiert | Betrieb |
| O10 | Mandanten-Datenmodell? | Eigene Review nach erstem Partnervertrag | Multi-Tenant |
| O11 | Sprache der Oberfläche? | Deutsch und Englisch; UI-Strings zentral | Rollout |
| O12 | Packaging und Lizenzmodell? | Eigene Entscheidung, nicht Teil dieser ADR | Deployment |

## Was diese ADR nicht entscheidet

- Das konkrete UI-Design, Komponenten oder Routing der Konsole.
- Das Mandanten-Datenmodell und die konkrete PostgreSQL-Isolation (O10).
- Schwellen-/Multi-Signatur oder HSM-Hardwarematrix (eigene ADR).
- Eine signierte Fleet-Attestierung (O7).
- Lizenz- und Preismodell der Konsole (O12).
