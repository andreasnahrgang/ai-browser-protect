<!-- doc-face: internal -->

# ISO 27001 und SOC 2 – Zertifizierungs- und Dokumentationsplan

Stand 2026-12-12. Gilt für die Organisation hinter Privacy Guardrail und die
Entwicklung, Distribution und den Support der Produktfamilie (V1 Browser-
Extension, V2 MCP-Server, V3 VS Code-Extension, V4 AI-Gateway-Plugin). Keine
Rechts- oder Wirtschaftsprüferberatung; Scope und Auditverfahren werden mit
der Zertifizierungsstelle bzw. dem SOC-2-Prüfer verbindlich geklärt.

## 1. Ausgangslage im Repository

Bereits vorhanden und als Evidenz nutzbar:

- `SECURITY.md`, Threat Models (`docs/security/threat-model.md`,
  `threat-model-v2.md`), Bypass-Resistance, Least-Privilege, Regex-Safety,
  SAST/DAST, URL-Matching, Site-Coverage.
- Kryptografie und Schlüssel: `vault-encryption.md`, `rule-signing.md`,
  `signed-policy.md`, `company-rule-bundles.md`, `rule-lifecycle.md`,
  `rule-distribution.md`, `kill-switch.md`, `policy-admin.md`,
  `rule-validation.md`, `rule-diagnostics.md`, `rule-test-console.md`.
- Audit und Betrieb: `audit-log.md`, `operations.md`, `operations.md`,
  `operations.md`, `operations.md`.
- Datenschutz und Arbeitnehmervertretung: `dpia-draft.md`,
  `dpo-review-package.md`, `betriebsrat-briefing.md`.
- Auslieferung: `docs/release/verifying-artifacts.md`, `privacy-boundary.md`,
  `public-source-boundary.md`, `chrome-permissions.md`, `extension-id.md`,
  `github-repo-settings.md`, `company-secrets-deployment.md`,
  `docs/security/enterprise-deployment-and-abuse-prevention.md`.
- Engineering-Evidenz: Claim-Matrix, Evidenz-Ledger, CI-Workflows, SBOM-
  Generator, signierte Releases, Test-Suite, Dokumentations-Checks.

Noch nicht vorhanden (Kernlücken für ISO 27001 / SOC 2):

- ISMS-Rahmen: Informationssicherheitspolitik, ISMS-Handbuch, Rollen,
  Management-Commitment, Schulungsnachweise.
- Risikomanagement: Methodik, Risikoregister, Risikobehandlungsplan,
  Statement of Applicability (SoA), Management-Akzeptanz.
- Betrieb: Vorfallverfahren mit Übungen, Business-Continuity-/Disaster-
  Recovery-Plan mit Testnachweisen, Lieferantenregister, Zugriffsreviews,
  Änderungs- und Release-Freigaben als dokumentierter Prozess, Kennzahlen.
- Prüfung: internes Audit, Management Review, Korrekturmaßnahmen.
- SOC 2: Systembeschreibung, Control-Matrix, Beobachtungszeitraum.
- `dependabot.yml` (o. ä.) für automatisierte Abhängigkeitsaktualisierungen.

## 2. Zielbild und Scope (Woche 1–2)

Entscheidungen des Managements:

1. ISO/IEC 27001:2022 als ISMS-Zertifizierung; SOC 2 Type I, danach Type II.
2. Scope schriftlich: Organisation, Engineering, Release/Distribution,
   Support; kundenbetriebene Deployments (Gateway, Extension-Flotten) sind
   geteiltes Verantwortungsmodell und nur dort im Scope, wo Privacy Guardrail
   Betriebsleistungen erbringt.
3. Trust Services Criteria für SOC 2: Security (Pflicht); Availability,
   Confidentiality, Privacy, Processing Integrity bewusst entscheiden.
4. Rollen: Management-Sponsor (Geschäftsführung), ISMS-Lead, Security
   Officer, DPO, HR, Engineering-Owner je Control.
5. Auditorauswahl: akkreditierte ISO-Zertifizierungsstelle und SOC-2-CPA
   früh kontaktieren (Readiness-Gespräch, kein Auftrag nötig).
6. Budget und Zeitplan freigeben: ISO 27001 typisch 6–12 Monate bis zum
   Zertifikat, SOC 2 Type I 3–6 Monate, Type II zusätzlich ein
   Beobachtungszeitraum von mindestens 3, üblich 6–12 Monaten.

## 3. Gap-Analyse (Woche 2–4)

- ISO 27001:2022 Annex A (93 Controls in Organisational, People, Physical,
  Technological) gegen den Ist-Zustand bewerten, mit ISO 27002:2022 als
  Leitfaden.
- SOC 2 Trust Services Criteria (CC1–CC9, ggf. A1, C1, PI1, P1–P8) mappen.
- Bestehende Repo-Artefakte den Controls zuordnen (siehe Abschnitt 1) und je
  Control festhalten: vorhanden / teilweise / fehlt, Owner, Priorität,
  Nachweisart.
- Ergebnis: Gap-Analyse-Dokument mit Restaufwand und Priorisierung.

## 4. Governance-Dokumente (Woche 3–8)

Mindestens folgende Dokumente, jedes mit Zweck, Scope, Rollen, Fristen,
Aufzeichnungen und Review-Zyklus:

| Dokument | Owner | Kerninhalt |
| --- | --- | --- |
| Informationssicherheitspolitik + ISMS-Handbuch | Management / ISMS-Lead | Commitment, Scope, Aufbau, Rollen, Continual Improvement |
| Risikomanagement-Methodik | ISMS-Lead | Bewertung, Skalen, Akzeptanzkriterien |
| Zugriffskontrolle (inkl. MFA, Least Privilege, Offboarding) | Security | Vergabe, Review, Entzug |
| Asset-Management | Security | Inventar (vgl. `operations.md`), Klassifikation |
| Data Classification & Retention | DPO / Security | Kategorien, Aufbewahrung, Löschung |
| Kryptografie-Policy | Security | Algorithmen, Schlüsselverwaltung, Rotation |
| Secure SDLC & Change Management | Engineering | Review, Tests, CI-Gates, Release-Freigabe |
| Vulnerability Management | Security | Scans, SLA, Patch-Prozess |
| Incident Response | Security | Meldekette, Rollen, Übungen |
| Business Continuity / Disaster Recovery + Backup | Management / IT | RTO/RPO, Wiederanlauf, Tests |
| Lieferanten- und Drittanbieter-Management | Management | Bewertung, Verträge, Reviews |
| Logging & Monitoring | Security | Aufzeichnung, Schutz, Aufbewahrung, SIEM |
| HR-Sicherheit (Onboarding/Offboarding/Awareness) | HR | Checks, Schulung, Nachweise |
| Acceptable Use | HR | Nutzung von Systemen und Daten |
| Datenschutzrichtlinie / GDPR-Mapping | DPO | DPIA, AVV, Betroffenenrechte |
| SOC 2 Systembeschreibung (Section III) | ISMS-Lead | System, Grenzen, Dienste, Personen |
| SOC 2 Control-Narrative und Control-Matrix | ISMS-Lead | Criterion → Control → Owner → Frequenz → Evidenz |

## 5. Risikoanalyse und Statement of Applicability (Woche 4–8)

1. Asset-Inventar und Datenflüsse (Extension, MCP, Gateway, Company Secrets,
   Hosting, Support, externe Dienste).
2. Risikobewertung (Wahrscheinlichkeit × Auswirkung), Risikoregister mit
   Szenarien (z. B. kompromittierter Signaturschlüssel, fehlerhaftes Policy-
   Deployment, Supply-Chain-Angriff, Datenabfluss am Gateway, Verlust von
   Audit-Logs).
3. Risikobehandlung: Maßnahme, Restrisiko, Akzeptanz durch das Management.
4. Statement of Applicability: alle 93 Annex-A-Controls mit
   anwendbar/nicht anwendbar, Begründung, Maßnahme und Nachweis.
5. SOC 2: Control-Matrix mit Mapping auf die TSC und Evidenzquelle.

## 6. Technische Controls nachweisen (Woche 6–16)

Je Control Owner, Frequenz und Evidenz:

- **Zugriff:** MFA, Rollen, Repo-Berechtigungen, Branch Protection,
  quartalsweise Access Reviews mit Export.
- **Änderung und Release:** PR-Review, CI-Gates, signierte Releases, SBOM,
  Versionierung, Changelog, Rollback.
- **Secure Coding:** Abhängigkeitsupdates, `npm audit`, SAST-Triage,
  Pen-Test durch externen Dienstleister.
- **Kryptografie:** Ed25519-Regelsignatur, AES-256-GCM-Vault, HMAC-Audit;
  Schlüsselverwahrung und Rotation (Company Secrets).
- **Monitoring:** Audit-Log mit Hash-Kette, SIEM-Spool, Alarmierung,
  Aufbewahrung, keine PII in Logs (Privacy-Boundary-Check).
- **Backup/DR:** Sicherung, Restore-Test mit Nachweis.
- **Endpoint/Browser:** Force-Install, Allowlist, Developer Mode aus,
  Managed Policy (vgl. Enterprise-Deployment-Doku).
- **Datenschutz:** DPIA, AVV, Datenlandkarte, Löschkonzept.
- **HR:** Schulung, Onboarding/Offboarding-Checkliste, Hintergrundprüfung
  nach Marktanforderung.
- **Physisch:** Büro-/Remote-Regeln, Geräteschutz.

## 7. Evidenz-Management (laufend ab Woche 6)

- Control-Owner-Matrix und Evidenz-Kalender (monatlich, quartalsweise,
  jährlich).
- Zentrale Ablage (z. B. Evidenz-Repository) mit Namensschema
  `Control-ID_Zeitraum_Nachweis`.
- Automatisierung wo möglich: CI-Artefakte, Audit-Logs, Access-Review-
  Exporte, SBOM, Release-Nachweise.
- SOC 2 Type II benötigt gesammelte Evidenz über den gesamten
  Beobachtungszeitraum, nicht nur eine Momentaufnahme.

## 8. Interne Prüfung und Managementbewertung (Woche 16–22)

- Internes Audit nach ISO 27001 Abschnitt 9.2 durch qualifizierte,
  unabhängige Person (intern oder extern), Findings dokumentiert.
- Korrekturmaßnahmen (10.1) mit Verantwortlichen und Fristen.
- Management Review (9.3): Risiken, Kennzahlen, Auditergebnisse,
  Ressourcen, Verbesserungen.
- SOC 2 Readiness-Assessment mit dem CPA.

## 9. Zertifizierungs-Audits (Woche 20–32)

- **ISO 27001:** Stage 1 (Dokumentenprüfung), Stage 2 (Wirksamkeit vor Ort),
  Findings schließen, Zertifikat (3 Jahre), Surveillance-Audits in Jahr 1 und
  2, Rezertifizierung in Jahr 3.
- **SOC 2:** Type I zum Stichtag, danach Type II über den
  Beobachtungszeitraum, Bericht durch den CPA.
- Empfehlung: ISO 27001 zuerst als ISMS-Rahmen; SOC 2 parallel auf Basis
  derselben Controls und Evidenzen.

## 10. Aufrechterhaltung

Jährliche Risikoüberprüfung, mindestens ein internes Audit pro Jahr,
Schulungen, Lieferantenüberprüfung, Incident-Übungen, Kennzahlen, Review der
Controls bei Produktänderungen (z. B. neue Variante), Überwachung der
Zertifikats- und Berichtsfristen.

## 11. Zeitplan (Planungsannahme, keine Zusage)

| Woche | Meilenstein |
| --- | --- |
| 1–2 | Management-Entscheidung, Scope, Rollen, Auditor-Shortlist |
| 2–4 | Gap-Analyse |
| 3–8 | Governance-Dokumente |
| 4–8 | Risikoanalyse, Risk Treatment, SoA |
| 6–16 | Controls implementieren und Evidenz sammeln |
| 16–22 | Internes Audit, Korrekturmaßnahmen, Management Review |
| 20–32 | ISO Stage 1/2 und SOC 2 Type I/II |
| ab 32 | Aufrechterhaltung und Surveillance |

## 12. Nächste fünf Schritte

1. Management-Entscheidung zu Zielen, Scope, Budget und Sponsor.
2. Scope-Workshop und Rollenmatrix.
3. Akkreditierte Zertifizierungsstelle und SOC-2-CPA kontaktieren.
4. Gap-Analyse aus dieser Planung erstellen und Owner zuweisen.
5. Policy-Template, Risikoregister und Evidenz-Repository anlegen.

## 13. Grenzen

- ISO 27001 zertifiziert das Managementsystem der Organisation, nicht das
  Produkt; SOC 2 attestiert Controls für den definierten Scope.
- Kundenbetriebene Installationen liegen im Verantwortungsbereich der Kunden;
  das geteilte Verantwortungsmodell wird im Scope festgehalten.
- Eine erfolgreiche Zertifizierung erlaubt keine Aussagen wie
  „zertifiziert" oder „konform", ohne Zertifikat, Scope und Zeitraum zu
  nennen.
