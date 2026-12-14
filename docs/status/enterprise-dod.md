<!-- doc-face: evidence -->
# Enterprise Definition of Done

Jedes Enterprise-Feature-Issue muss die untenstehenden globalen Kriterien erfüllen, bevor es geschlossen werden kann.
Phasen-Exit-Kriterien sind zusätzliche Gates; eine Phase ist nicht abgeschlossen, bis alle ihre Issues die
globale DoD erfüllen und das Phasen-Gate belegt ist.

## 1. Globale Definition of Done

| # | Kriterium | Erforderliche Evidenz |
|---|---|---|
| 1 | Der Code implementiert das beschriebene Verhalten | Verlinkter Commit / PR |
| 2 | Unit-Tests decken den Happy Path und den Failure Path ab | Testdatei und CI-Lauf |
| 3 | Integration- oder E2E-Test deckt den nutzersichtbaren Flow ab | Testdatei und CI-Lauf |
| 4 | Keine neue Berechtigung, kein neues Netzwerkziel und kein neues Datenfeld ohne Review | Berechtigungs-Audit + Privacy-Boundary-Diff |
| 5 | Fehlerzustände sind explizit; kein stilles Fail-Open | Test für den Failure Path |
| 6 | Policy-Interaktion ist definiert (managed, locked, default) | Test mit Managed-Policy-Fixture |
| 7 | Rollback oder Kill-Switch existiert für das Verhalten | Dokumentiert und getestet |
| 8 | Logs und Audit-Events enthalten keinen Prompt-/Response-Inhalt und keine Original-PII | Redaction-Test |
| 9 | Dokumentation ist aktualisiert (Admin, User oder Reference) | Doc-Link im PR |
| 10 | Changelog-Eintrag existiert | `CHANGELOG.md`-Diff |
| 11 | Performance-Budget ist eingehalten | Benchmark oder Budget-Check |
| 12 | Barrierefreiheit und i18n sind bei UI-Änderungen berücksichtigt | WCAG-Checkliste / externalisierte Strings |
| 13 | Feature-Flag oder Policy-Gate erlaubt einen gestaffelten Rollout | Flag-Name und Default dokumentiert |
| 14 | Das Issue ist mit den Evidenz-Links aktualisiert | Issue-Kommentar |

## 2. Phasen-Exit-Kriterien

| Phase | Exit-Gate |
|---|---|
| 0 | Sauberer Baseline-Commit, Baseline-Report, Claim-Matrix, Threat Model v2 reviewt, ADRs 0002-0008 aufgezeichnet, diese DoD veröffentlicht |
| 1 | P0-01 bis P0-05 und P0-07/P0-08 erledigt; Managed Policy und Firmenregeln funktionieren Ende-zu-Ende; NMH signiert; CI grün bei jedem PR |
| 2 | Signierte Policy- und Rule-Bundles, Admin-CLI, Kill-Switch, Rollback, Status-UI; kein unsigniertes Bundle akzeptiert |
| 3 | Hash-verkettetes Audit verifiziert, SIEM-Spool übersteht einen Ausfall, Support-Bundle redigiert, Retention erzwungen |
| 4 | Enforcement-Modi funktionieren und sind policy-gelockt; Bypass-Matrix getestet; exaktes Origin-Matching; Browser/OS-Matrix grün |
| 5 | Vault verschlüsselt mit Migration; Retention/DSAR getestet; Privacy Boundary und DPIA aktualisiert |
| 6 | Signierte Installer auf Windows und macOS; MDM-Templates; Ring-Rollout und Rollback unter einer Stunde; Air-Gap-Bundle |
| 7 | Coverage-Gates, Benchmark-Gates, Security-Scans, Fuzzing und Accessibility-Audit sind alle in CI |
| 8 | AI-Act-Klassifizierung, DPIA/TOMs/DPA, NIS2/BSI-Mapping, SBOM, Security-Whitepaper, EULA |
| 9 | Admin-Leitfaden, Policy-/Rule-Referenz, Deployment-Runbooks, Ops-Runbooks, Support-SLA |
| 10 | Pilot-Erfolgskriterien erfüllt, Pen-Test behoben und erneut getestet, GA/LTS-Release veröffentlicht |

## 3. Evidenz-Artefakte

| Artefakt | Ort | Verantwortlich |
|---|---|---|
| Baseline-Report | `docs/status/baseline.md` | Engineering |
| Claim-Matrix | `docs/status/claim-matrix.md` | Produkt + Engineering |
| Threat Model v2 | `docs/security/threat-model-v2.md` | Security |
| Architekturentscheidungen | `docs/adr/` | Architektur |
| Test- und Coverage-Report | CI-Artefakt | Engineering |
| Benchmark-Report | CI-Artefakt | Detection |
| SBOM und Provenance | Release-Artefakt | Release Engineering |
| Pen-Test-Report | Eingeschränkt | Security |
| DPIA und TOMs | Eingeschränkt | Privacy |
| Security-Whitepaper | Kundenorientiert | Security + Sales |

## 4. Ausnahmen

Jede Ausnahme von dieser DoD muss im Issue festgehalten werden mit:

- dem Kriterium, das nicht erfüllt ist,
- dem Grund,
- dem Risiko-Eigentümer,
- dem Ablaufdatum oder Folge-Issue.

Ausnahmen ohne Eigentümer und Ablaufdatum blockieren den Phasen-Exit.
