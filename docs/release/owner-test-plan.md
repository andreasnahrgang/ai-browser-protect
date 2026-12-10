<!-- Intern: Leitfaden für den Eigentümer; nicht Teil der kuratierten öffentlichen Repo-Veröffentlichung. -->
# Owner-Testplan: Selbsttest und Partnertest-Vorbereitung

| Feld | Wert |
|---|---|
| Stand | 10. Dezember 2026 |
| Ziel | Die Beweislücken schließen, die die Automatisierung nicht abdeckt, und das Partnertest-Bündel probebereit machen |
| Basis | Hauptstand nach Verteilungswelle; Windows-Wege CI-bewiesen |
| Zeitaufwand | etwa zwei halbe Tage für Phase A bis E plus ein halber Tag für Phase G; Phase F laufend |
| Regel | Synthetische Daten aus dem Prompts-Pool; niemals echte personenbezogene Daten in Testeingaben |

Warum dieser Plan existiert: Die CI-Kette beweist Unit-, Integrations- und
Installationsverhalten, aber vier Dinge kann sie nicht sehen — markengeführte Browser
(Chrome/Edge statt Chromium), echte KI-Konten, echte Zielmaschinen mit echter
Benutzererfahrung, und das Gefühl für Latenz und Bedienbarkeit. Genau diese vier Lücken
sind offene Beweisposten auf dem Board. Der Plan arbeitet sie in Phasen ab, jede mit
eindeutigem Ergebnis.

## Phase A — Vorbereitung (eine Stunde)

- Bündel erstellen: `npm run build:enterprise`, dann `npm run package:offline-bundle` mit
  dem gebauten Staging und der geprüften Extension-ZIP. Damit entsteht genau das Paket,
  das Partner später erhalten — es jetzt zu bauen ist zugleich der Probelauf.
- Zwei Windows-Testmaschinen oder VMs: eine saubere (für stille MSI-Installation), eine
  mit typischer Firmensoftware.
- Branded Browser: echtes Chrome Stable und Edge (nicht Chromium, nicht nur der
  CI-DAST-Build).
- Einen eigenen Testaccount für einen KI-Chat. Kein persönlicher Account mit echten
  Daten.
- Prompts nur aus `docs/release/synthetic-prompts.md`.

## Phase B — Browser-Realität (ein halber Tag, schließt D6)

Die Per-Site-Matrix aus `docs/release/smoke-test-checklist.md` vollständig durchlaufen —
auf **beiden** markengeführten Browsern (Chrome Stable und Edge) und mit dem
Enterprise-Build. Das ist genau der noch offene Rest von D6: „branded Chrome/Edge need a
manual packaged-install smoke".

Zusätzlich über die Matrix hinaus prüfen:

- Overlay-Reaktionszeit beim Einsetzen langer Texte (500+ Wörter) — subjektiv notieren;
  es gibt noch kein Performance-Budget, diese Notiz wird die Anforderung dafür.
- Verhalten bei sehr langsamer Eingabebestätigung und beim Abbrechen mittendrin.
- Den Restore-Pfad in der Antwort (Banner und Kopieren) einmal pro Site.

Erwartetes Ergebnis: Matrix-Spalte pro Browser grün, Latenznotizen vorhanden. Die
Ergebnisse (mit Versionen und Screenshots) an Issue #60 ([D6] Browser-Coverage) als
Kommentar dokumentieren — damit ist D6 schließbar.

## Phase C — Enterprise-Host auf echten Maschinen (zwei Stunden)

- Stille MSI-Installation auf der sauberen Maschine: `msiexec /i <msi> /qn /norestart`,
  danach `detection.ps1`-Gedanke prüfen (Registry-Werte vorhanden), Pack-Karte in den
  Optionen zeigt Pack-ID und *Verified*. Danach stille Deinstallation — Verzeichnis und
  Registry weg.
- Offline-Bündel auf der zweiten Maschine: der `README-offline-install.md` im Bündel
  folgen, inklusive Checksummen-Prüfung und `-verify`-Aufruf.
- Enterprise-Policy einmal mit echtem Chrome fahren: dem
  `docs/release/managed-policy-test-plan.md` folgen (Registry-Weg reicht; kein Intune
  nötig). Kernpunkte: Policy kommt an, hat Vorrang, Felder sind gesperrt, Kill-Switch
  reagiert.

Erwartetes Ergebnis: alle drei Wege auf echten Maschinen bestanden, je ein Satz Notizen
für die spätere Kundenansprache („so sieht die Installation ohne Intune aus").

## Phase D — Datenpfade und Drills (zwei Stunden)

Reihenfolge aus `docs/release/company-secrets-deployment.md`, Abschnitt Rollout-Checklist:

1. Kill-Switch-Drill: Policy veröffentlichen, UI sperrt, kritisches Prüfprotokoll-Ereignis
   erscheint, zurücknehmen. Einmal pro Tenant vor einem echten Vorfall — der Drill hier
   ist die Übung dafür.
2. Tamper-Drill: ein Byte im ausgerollten Regelwerk ändern, nächsten Abgleich abwarten,
   Status zeigt `PACK_SIGNATURE_INVALID`, dann neu ausrollen.
3. Prüfprotokoll: Export über die Optionsseite, Offline-Prüfung mit
   `npm run audit:verify`, dann eine Zeile im Export editieren und Bestätigen, dass die
   Prüfung anschlägt.
4. Tresor: Passphrase-Verschlüsselung aktivieren, Browser-Neustart, OS-Schlüssbund-Freigabe
   (sofern Host installiert), Idle-Sperre abwarten oder auslösen, Entsperren, Klartext-
   Export-Vorher-Nachher-Verhalten notieren.
5. SIEM-Spur: opt-in mit einem lokalen Webhook-Empfänger (ein kurzes Node- oder
   Python-Skript, das Anforderungen protokolliert), Spool-Verhalten bei gestopptem
   Empfänger beobachten, dann Nachliefern.
6. Fleet-Reader: `mdm/Get-PrivacyGuardrailStatus.ps1 -FailOnStale` gegen den Status der
  Testmaschine.
7. Rollback: Regelwerk-Rotation und Rücknahme nach dem Runbook; Zeit messen.

Erwartetes Ergebnis: alle sieben Drill-Protokolle einmal durchlaufen und kurz
dokumentiert. Diese Aufzeichnungen sind später Teil der Pilot-Evidenz und Antwortmaterial
für Sicherheitsfragebögen.

## Phase E — Echter Account (eine Stunde, schließt den Pilot-Beweisposten)

Mit dem eigenen Testaccount auf `chatgpt.com` und einem zweiten Anbieter (`claude.ai`
oder `gemini.google.com`) den vollen Ablauf mit synthetischen Prompts fahren: einfügen,
Review, Ersetzen senden, Antwort empfangen, Platzhalter-Rückübersetzung nutzen. Das ist
der „Real-account smoke", der in der Claim-Matrix als offen geführt wird.

Erwartetes Ergebnis: Flow auf zwei echten Anbietern bestanden, Screenshots und Notizen
erfasst. Danach die Claim-Matrix-Zeile („Real-account ChatGPT smoke test", derzeit
PARTIAL) auf OK heben — mit Verweis auf diese Aufzeichnungen.

## Phase F — Ergebnisse und Partnertest (laufend)

- Jede Abweichung wird ein Issue mit Label `type:bug` und Schritten zur Reproduktion; die
  Board-Automation hält den Status nach.
- Fehlalarme und Fehlfunde aus Phase B/E sammeln (synthetische Prompts, keine echten
  Daten) — diese Liste priorisiert das Benchmark-Gate (G1) und das Mehrsprachigkeit-Thema.
- Latenznotizen werden die Anforderungsgrundlage für Performance-Budgets (G7).
- Den beiliegenden Partnertest (`docs/release/partner-test-guide.md`) mit EINEM
  befreundeten Unternehmen als Generalprobe fahren: Bündel plus Anleitung übergeben,
  Feedbackbogen zurückbekommen. Diese Rückmeldung entscheidet über die Reihenfolge der
  Welle-5-Arbeitspakete (Reporting, Verwaltungsoberfläche, Mehrsprachigkeit).

## Phase G — Neue Kanäle: MCP-Server und VS-Code-Extension (ein halber Tag, schließt GB1/GB2)

Vorbemerkung: Beide Kanäle sind implementiert und automatisch getestet (MCP-Server
13/13, VS-Code-Extension 39/39); die Feldvalidierung im echten Editor bzw. Agenten läuft
mit Pilotkunden. Diese Phase liefert die noch offene E2E-Evidenz aus eigener Hand.
Referenz: ADR 0016 (Entscheidungen vom 10. Dezember 2026, intern) — Kill-Kalender auf
Kunden-Zusagen gehoben, Pilot-Evidenz vertraulich beim Eigentümer.

**MCP-Server im echten Client (eine Stunde)**
- Server nach der Anleitung aus dem Pilot-Bündel in einem echten MCP-Client registrieren
  (z. B. Claude Code).
- `scan_text` mit synthetischen Daten aus `docs/release/synthetic-prompts.md` ausführen.
- Bestätigen: In keiner Ausgabe erscheint ein Originalwert — nur Arten, Anzahlen,
  Positionen.
- Latenzprotokoll mit dem beiliegenden Skript fahren und die Messwerte notieren
  (≈ 2,8 ms für 5 KB; ~150–170 ms für ~47 KB; das 150-ms-Speicherbudget ist realistisch
  bis ~40 KB bei wenigen Funden — Budgetangabe, keine Garantie).

**VS-Code-Extension im echten Editor (eine Stunde)**
- `.vsix` aus dem Pilot-Bündel installieren (für die Copilot-Anbindung: VS Code ≥ 1.102).
- Synthetische Datei mit E-Mail und IBAN: speichern → Problems-Panel zeigt die Funde,
  ohne die Originalwerte in den Meldungen zu wiederholen; Quick-Fix ersetzt Funde durch
  `[TYP_N]`-Platzhalter.
- Bestätigen: Copilot listet die Werkzeuge scan/redact/policy.

**Gates E2E (GB2-relevant, zwei Stunden)**
- Copilot-Agent in einer vertrauenswürdigen Workspace: synthetischen Fund der Stufe
  „hoch" an ein Werkzeug übergeben → der Hook antwortet deny (Begründung nur Metadaten;
  der Hook antwortet immer, interner 4-Sekunden-Deny vor Timeout).
- Pre-Commit-Check real installieren (lefthook oder husky, Auswahl per Dialog, nichts
  wird ohne Zustimmung installiert): Commit mit Funden der Stufe „hoch" wird verweigert;
  `--no-verify` als bekannten Umgehungspfad dokumentieren (CI bleibt zweite Stufe).
- Paste-Widget-Verhalten prüfen inklusive Ctrl+Shift+V (Angebot, nie Zwang — die
  Editor-API ersetzt Inhalte, hat aber keinen Block-Pfad).
- CI-Vorlage (GitHub Actions oder GitLab) als Required Check in einem Wurf-Repository
  aufsetzen und einen Push mit Funden der Stufe „hoch" durchlaufen lassen.

Erwartetes Ergebnis: die GB1/GB2-Evidenzlücken sind geschlossen — Copilot-Agent-Deny in
echter Workspace, echter lefthook/husky-Lauf, Paste-Widget-Verhalten und CI als
Required Check, jeweils mit Notizen und Screenshots.

## Geplanter Outcome für mich — die Übersicht

| Phase | Ergebnis | Wert darüber hinaus |
|---|---|---|
| B | D6-Beweis (beide Browser), Latenznotizen | Browser-Coverage-Item schließbar; G7-Anforderungen entstehen aus Realität |
| C | Installationswege auf echten Maschinen bestanden | Argumentationsmaterial für Kunden ohne Intune |
| D | Sieben Drill-Protokolle | Vorlage für Pilot-Evidenz und Sicherheitsfragebögen |
| E | Pilot-Beweisposten „Real-account smoke" erledigt | Claim-Matrix-Zeile auf OK |
| F | Fehlerliste, FP/FN-Liste, Partner-Feedback | Priorisierung von G1, G7 und der gesamten Welle 5 aus Evidenz statt Annahme |
| G | GB1/GB2-Evidenzlücken geschlossen (MCP-Ausgaben, Editor-Ablauf, Gates) | Neue Kanäle aus eigener Hand feldbewiesen; Basis, um die zugehörigen Claim-Matrix-Zeilen auf OK zu heben |

Nicht in diesem Plan: Lasttests, Mehrbenutzer-Parallelität und penetrationstesting — das
bleibt dem externen Penetrationstest (H7) und der Pilotphase vorbehalten. Der Partnertest
ersetzt keinen Pilotvertrag; er ist eine kurze, synthetische Erprobung unter Freunden.
