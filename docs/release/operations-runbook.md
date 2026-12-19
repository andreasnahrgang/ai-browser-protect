<!-- doc-face: internal -->

# Betriebs-Runbook (K8)

Stand: 2026-12-17. Ergänzt die Ring-/Rollback-Runbooks in
`docs/release/rollout-rings-and-rollback-runbooks.md` um den laufenden Betrieb.
Status je Punkt: **automatisiert** (Repo-Kommando), **prozedural** (dokumentiert,
menschliche Ausführung) oder **Eigentümeraufgabe** (Schlüssel, CI, Cluster, Vertrieb).

| Punkt | Heute | Offen |
|---|---|---|
| Schlüsselzeremonie | prozedural | HSM/KMS des Eigentümers |
| Canary/Ringe | prozedural | Ring-Automatisierung, Metriken |
| Rollback-Drills | prozedural | ein echter Drill je Kanal |
| Mehrfachläufe alter Versionen | Artefakte fehlen | Aufbewahrung N/N−1 |
| Signieren V2/V3/V4 | nur V1-ZIP signiert | Release-Identität |
| Upgrade N±1, V3/V4 | V2 N→N automatisiert | zwei Artefakte, CI, Cluster |
| Management-Reporting | Engine umgesetzt und getestet | Telemetrie, Aggregations-Server, Konsole-UI, DPIA/Betriebsvereinbarung |

## 1. Schlüsselzeremonie (produktiv)

Zwei getrennte Vertrauensketten: Release-Schlüssel (signiert Artefakte) und
Kunden-Regel-Schlüssel (Trust Root auf dem Endpoint, `native-messaging-host/trusted-keys`).

Ablauf:
1. Offline-Workstation, HSM/KMS oder Hardware-Token, 2-von-3-Vier-Augen.
2. Schlüsselpaar erzeugen; privater Schlüssel verlässt HSM/Token nie.
3. Öffentlichen Schlüssel als `<fingerprint>.pub` veröffentlichen; Fingerprint =
   SHA-256 der Rohkey-Bytes, 16 Bytes Hex.
4. Regeln/Packs neu signieren, Rotation mit Überlappung fahren (alter + neuer Key
   gleichzeitig vertraut), alten Key erst nach Verteilung entfernen und ggf.
   in `revoked.json` aufnehmen.
5. Protokoll mit Datum, Teilnehmern, Fingerprints und Verteilungsweg ablegen.

Prüfung: `node scripts/check-key-separation.mjs` (Release-Oberflächen dürfen den
Kunden-Trust-Root nicht referenzieren; keine privaten Keys im Repo).

Akzeptanz: neuer Fingerprint dokumentiert, Packs re-signiert, kein Endpoint ohne
gültigen Key, alter Key retired/revoked.

## 2. Canary und Ringe

Ringe: R0 Dev → R1 Intern → R2 Design-Partner → R3 Allgemein (Details im
Rollout-Runbook). Canary ist ein interner Tenant plus ein Design-Partner-Tenant.
Beobachtung mindestens 24 h oder ein definiertes Traffic-Volumen; Austritt nur
mit erfüllten Kriterien.

Abbruch-/Rollback-Trigger: Fehlerrate > 1 % über 15 min, p95 > 250 ms,
Golden-Abweichung, PII in Logs, Audit-Lücke, Signaturfehler, Partnerblocker.

Metriken, die ein Ring betrachten muss: Requests, Fehlerquote, p95, Block-/Failed-
Rate der Guardrail, Audit-Events pro Request, `degraded`-Rate (Gateway 503).

## 3. Rollback-Drills

- Quartalsweise, je Kanal ein Drill in einer Staging-Umgebung.
- Szenarien: V1 Policy-Pin/Extension-Disable, V2 Reinstall des vorherigen Tarballs,
  V3 `code --install-extension <alte vsix> --force`, V4 `helm rollback`,
  Company Secrets Kill-Switch + LKG-Rollback.
- Erfassen: Zeit bis zur Wiederherstellung, Version danach, Detektion danach,
  Audit-Kontinuität, Abweichungen.
- Akzeptanz: Drill-Bericht mit Zeitmessung; Schwellen und Ringkriterien werden
  aus den Messwerten kalibriert, nicht aus Bauchgefühl.

## 4. Mehrfachläufe alter Versionen

- Die letzten N/N−1-Artefakte aufbewahren (Tarball, VSIX, Image-Digest, Chrome-Paket).
- Für jede Kombination aus `docs/status/upgrade-test-matrix.md`: Konformitätslauf,
  NER-Bench und ein Upgrade von N−1 auf N und zurück.
- Solange nur das aktuelle Artefakt existiert, ist der V2-Reinstall (N→N) die
  einzige automatisierte Evidenz.

## 5. Signieren der Partner-Artefakte (V2/V3/V4)

- V2 Tarball: `cosign sign-blob --bundle <artefakt>.sigstore.json <tarball>` plus
  SHA-256-Datei; Verifikation mit der CI-Identität.
- V3 VSIX: Signatur über die VSIX-Datei (Sigstore) bis der Marketplace-Publisher
  existiert; Publisher-Account ist eine Eigentümeraufgabe.
- V4 Image: `cosign sign <registry>/<image>@<digest>` plus SBOM-Attestation;
  Deployment nur per Digest.
- Heute signiert nur der V1-ZIP-Pfad in CI (K6-Invariante prüft die Verdrahtung).
  Die Partnerkanäle V2/V3/V4 sind unsigniert, bis Release-Identität und Keys
  bereitstehen.

## 6. Upgrade-Automatisierung V3/V4 und N±1

- V3: `scripts/vsix-upgrade-e2e.mjs` installiert das VSIX zweimal (`--force`) und
  prüft die gelistete Extension-ID. Echt nur N→N; N±1 braucht zwei VSIX-Versionen.
- V4: `helm upgrade --install` / `helm rollback` sind im Rollout-Runbook
  beschrieben; ein echter Lauf braucht einen Cluster.
- N±1: braucht zwei veröffentlichte Artefakte; dann dieselben Läufe wie oben.

## 7. Betrieb und Support

- SLO: 99,5 % Verfügbarkeit (Gateway), Fehlerbudget 0,5 %/Monat; Alarme bei
  Timeout-Rate > 1 % und Fehlerrate > 0,5 %.
- Gateway meldet `degraded` im Circuit-Breaker-Fall (HTTP 503) und schreibt
  metadata-only Audit-Events.
- Support: Issue-Template soll die Variante und Version abfragen; Flotteninventar
  (`fleet-status`) ist die Quelle für ausgerollte Versionen.
- On-Call/Rufbereitschaft und Statusseite sind organisatorisch zu entscheiden.

## 8. Evidenzgrenzen

Ringe, Schlüsselzeremonie, Rollback-Drills, Signierung und N±1-Läufe sind
Prozeduren, keine Tests. Sie werden erst zu Evidenz, wenn ein durchgeführter Lauf
mit Datum, Version, Kommando und Ergebnis dokumentiert ist. Bis dahin gilt die
Regel: keine Aussage über einen Ring oder eine Version ohne Eintrag in der
Kompatibilitätsmatrix.

## 9. Anonymisiertes Management-Reporting

Stand 17.12.2026: Die Reporting-Engine ist fertig und testbar.

- Engine: `src/shared/reporting/` – `metric-catalog.ts` (10 Metriken über `browser`, `mcp`,
  `vscode`, `gateway`, `ai-blocker`), `privacy.ts` (Laplace, Bucketing, k-Suppression,
  ε-Komposition), `suppression.ts` (komplementäre Suppression, Carry-Forward),
  `secure-aggregation.ts` (additive Secret Shares), `management-report.ts`
  (`buildManagementReport`, `renderManagementReport`); Schema
  `schemas/management-report.schema.json`.
- Betriebsgrenzen: k Default 20, harte Untergrenze 5; ε 0,1 je Metrik, Budget je Metrik
  einmal pro Report; Retention 13 Monate, keine Rohbeiträge.
- Evidenz: 23 Tests in 4 Suiten; Gesamtsuite 2283 Tests grün; `tsc` clean.
- Offen: echte Telemetrie-Erfassung in den Produkten, Aggregations-Server, Verwaltungs-UI
  in der Konsole (bisher Mockup `docs/management/management-reporting-dashboard.html`),
  DPIA/Betriebsvereinbarung.
- Katalog: `docs/management/management-reporting-katalog.md`; Partner-Test:
  `docs/release/management-reporting-partner-test-guide.md`.
