<!-- doc-face: evidence -->
# Company-Secrets-Baseline: Notiz des Principal Reviewers

Stand: 14. Dezember 2026 · Branch `work/principal-review-hardening` · Autor:
Principal Reviewer

Gegenstand: auswählbare Baseline (`companySecrets.baseline`: `none`,
`core10`, `extended20`, Standard `core10`), inline Konzeptregeln und
Partner-Dokumentation. Die Baseline ist implementiert. Diese Notiz bewertet den
offenen Rest; sie behauptet nicht, dass die folgenden Punkte gelöst sind.

## Offene Punkte

- **O1 Signierter Konzept-Pack (offen).** Die 20 Regeln liegen derzeit als
  Inline-Beispiele für die Managed Policy unter `examples/company-secrets/`.
  Ein signierter Pack braucht den Offline-Signaturschlüssel des Release
  Engineering (`scripts/company-secrets/sign-pack.js`), einen Pack-
  Versionssprung und eine Entscheidung zum CI-Gate. Der vorhandene signierte
  Starter-Pack bleibt unverändert; er enthält weiterhin genau 10
  Identifier-Regeln. Owner: Release Engineering. Nächster Schritt: Signier-
  und Gate-Entscheidung terminieren. Siehe
  [Pack-Lebenszyklus](../developer/company-secrets-packs.md) und
  [Starter-Pack](../../packs/starter/README.md).
- **O2 Copilot-Pilot (offen).** Ein Microsoft-Copilot-Origin, zuerst Chrome,
  nur warnen statt blockieren, ausschließlich lesen und testen. Zu prüfen:
  Paste-Verarbeitung, SPA-Verhalten und Overlay-Mounting. Edge folgt danach als
  Best Effort. Owner: Pilot-Team. Nächster Schritt: Testprotokoll vor dem
  Rollout festlegen.
- **O3 Reale Intune-/Edge-Übertragung (offen).** Zu verifizieren sind die
  OMA-URI-Payload-Größe (community-reported Limit im Bereich von
  Hunderttausenden Zeichen; unsere Payload liegt bei wenigen KB), der
  Edge-Registry-Pfad `SOFTWARE\Policies\Microsoft\Edge\3rdparty\extensions\<id>\policy`
  und Managed-Storage-Eigenheiten. Das Pilotprotokoll muss diese Punkte
  ausdrücklich prüfen. Siehe [Pack-Deployment](company-secrets-deployment.md)
  und [Managed-Policy-Testplan](managed-policy-test-plan.md).
- **O4 Kein Options-UI-Test für die Company-Secrets-Karte (offen).** Die
  Abdeckung erfolgt heute über `npm run check:svelte` und die vollständige
  Jest-Suite. Ein Komponententest folgt, sobald der Options-Test-Harness
  existiert. Owner: Frontend.
- **O5 Sync-Listener ohne eigenen Unit-Test (offen).** Der Listener für
  `companySecretsConfig` in `settings-reaction.ts` hat keinen eigenen
  Unit-Test; die Registrierung ist über den Service-Worker-Wiring-Test
  abgedeckt. Owner: Extension-Team. Nächster Schritt: gezielten Test ergänzen.
- **O6 Purview-Abgleich (offen).** Es gibt keine Integration. Die
  Taxonomie-Zuordnung ist manuelle Workshop-Arbeit. Siehe
  [Partner-Leitfaden](../management/company-secrets-partner-guide.md).
- **O7 Chrome Web Store (offen, zu beobachten).** Keine neuen Berechtigungen;
  der Consumer-Install aktiviert keinen Pack. Das Rating-Risiko kommt aus
  False Positives, nicht aus dem Baseline-Feld.
- **O8 Rechtliche Einordnung (offen).** Assistenz-Tool, keine
  Compliance-Zertifizierung. Das GeschGehG-Argument der „angemessenen
  Maßnahmen“ ist ein Policy-Argument, keine rechtliche Garantie. Siehe
  [Claim-Matrix](../status/claim-matrix.md) und [FAQ](../management/company-secrets-faq.md).
- **O9 Korpus-Grenze (offen).** Das FP-Gate nutzt 20 Leak- und 20 saubere
  Sätze; echter Kundentext ist nicht abgedeckt. Regeln deaktivieren ist
  vorzuziehen, bevor der FP-Schwellwert gesenkt wird. Owner: Regel-Owner.
- **O10 Case-Sensitivity (offen).** Die Muster nutzen explizite
  Erstbuchstaben-Klassen (RE2-sicher); ALL-CAPS-Varianten matchen
  möglicherweise nicht vollständig. Nächster Schritt: Varianten im Korpus
  ergänzen.
- **O11 Vertragsgrenzen (offen, dokumentiert).** 1.000 Regeln pro Pack, 512
  Zeichen pro Muster, 4 MiB pro Pack, Priorität 100–200. Jede Erweiterung
  braucht eine Vertragsentscheidung. Siehe
  [Pack-Lebenszyklus](../developer/company-secrets-packs.md).

## Risiken

- **R1 Fehlalarme auf echten Kundentexten (offen).** Auswirkung:
  Overlay-Müdigkeit und Store-Ratings. Gegenmaßnahme: Pilot, Deaktivieren
  einzelner Regeln, Kontextfenster, Korpus-Erweiterung.
- **R2 Copilot-Paste kann anders funktionieren (offen).** Auswirkung:
  Funktionslücke für Microsoft-Kunden. Gegenmaßnahme: Warn-only-Pilot vor
  jeder Blockierung.
- **R3 Signatur und Key-Custody (offen).** Auswirkung: Ohne gültige Signatur
  werden keine Regeln geladen. Gegenmaßnahme: Tenant-Schlüssel beim Kunden,
  Offline-Signierung, Rollback und Kill Switch. Siehe
  [Kill Switch](../security/kill-switch.md) und
  [Regelverteilung](../security/rule-distribution.md).
- **R4 Managed-Policy-Lock kann Partner-Workshops blockieren (offen).**
  Gegenmaßnahme: Demo-Modus bzw. direkter Importpfad und ein
  Deployment-Bundle für den Managed-Modus.
- **R5 Intune-Payload-Wachstum (offen).** Gegenmaßnahme: signierter
  Tenant-Pack statt riesiger Inline-Policy.

Alle Punkte und Risiken sind offen. Keine Aussage in dieser Notiz ist ein
Nachweis, dass ein Punkt umgesetzt oder abgenommen ist.
