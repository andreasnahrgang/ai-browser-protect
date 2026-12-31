<!-- doc-face: evidence -->
# KRITIS-Bereitschaftspaket – ai browser protect

Stand: 2026-12-31
Produktstand: ai browser protect 0.7.0 (Enterprise-Build; öffentlicher Upstream Privacy Guardrail bleibt separat)

Dieses Verzeichnis ist das **evidenzbasierte KRITIS-/NIS2-/CRA-Bereitschaftspaket** für
Kunden-, Procurement-, IT-Sicherheits- und Betriebsrat-Prüfungen. Es ist **keine
Zertifizierung** und keine Rechtsberatung. Die regulatorischen Pflichten nach BSIG 2025
(NIS2-Umsetzung in Deutschland), KRITISDachG und EU CRA treffen in erster Linie den
**Betreiber**; dieses Paket liefert die vom Anbieter beistellbaren Nachweise und trennt
klar zwischen Anbieter-Nachweisen, Betreiberpflichten und offenen Lücken.

## Was liegt in diesem Paket?

| Dokument | Zweck |
| --- | --- |
| [CHECKLIST.md](CHECKLIST.md) | Vollständige Prüfliste mit einem Eintrag pro Anforderung, Status, Nachweis, Lücke und Verantwortlichkeit |
| [PRODUCT-SECURITY-PACK.md](PRODUCT-SECURITY-PACK.md) | Produkt-, Architektur-, Datenfluss-, Kryptographie-, Deployment- und Support-Beschreibung für Sicherheitsprüfungen |
| [EVIDENCE-INDEX.md](EVIDENCE-INDEX.md) | Nachweisindex: welche Aussage durch welche Datei, welchen Test, welchen Workflow oder welches Artefakt belegt ist |
| [CUSTOMER-QUESTIONNAIRE.md](CUSTOMER-QUESTIONNAIRE.md) | Antworten auf typische Einkaufs-, IT-Sicherheits- und Datenschutzfragen |
| [../sbom.md](../sbom.md) | Regelmäßig aktualisierte, Git-versionierte SBOM-Komponentenliste (npm, Cargo, Go, Modell-/Runtime-Provenienz) |
| [../verifying-artifacts.md](../verifying-artifacts.md) | Prüfung von Release-ZIP, SBOM, Cosign/Sigstore, `pgscan` und Schlüsseltrennung |
| [../Microsoft-KRITIS-rollout-findings.md](../Microsoft-KRITIS-rollout-findings.md) | Microsoft-/Authenticode-/Intune-/Edge- und KRITIS-Rollout-Recherche mit Quellen und offenen Entscheidungen |
| [../signing-key-custody.md](../signing-key-custody.md) | Schlüsselverwahrung, Rollen und Trennung von Rule-/Policy-/Release-Schlüsseln |

Weitere technische Nachweise liegen außerhalb dieses Ordners:

- [Architektur](../../ARCHITECTURE.md)
- [Bedrohungsmodell v2](../../security/threat-model-v2.md)
- [Vault-Verschlüsselung](../../security/vault-encryption.md)
- [Audit-Log](../../security/audit-log.md)
- [SAST/DAST und Pentest-Grenze](../../security/sast-dast.md)
- [SIEM-Pilot-Runbook](../../security/siem-pilot.md)
- Enterprise-Deployment und Missbrauchsprävention (`docs/security/enterprise-deployment-and-abuse-prevention.md`)
- [Datenschutz-Risikoanalyse (Entwurf)](../../security/dpia-draft.md)
- [Betriebsrat-Briefing](../../security/betriebsrat-briefing.md)
- [Drittanbieterhinweise (THIRD_PARTY_NOTICES)](../../../THIRD_PARTY_NOTICES.md)

## Statuslegende der Checkliste

| Status | Bedeutung |
| --- | --- |
| `[x]` | Im Repository umgesetzt und durch Datei/Test/Workflow belegbar; keine Aussage über einen konkreten Kundeneinsatz |
| `[~]` | Teilweise umgesetzt oder dokumentiert; Einschränkung/Lücke ist benannt |
| `[ ]` | Offen; muss vor Pilot-/Breiteneinsatz oder durch den Betreiber/Vertrag geklärt werden |
| `Betreiber` | Pflicht oder Entscheidung des regulierten Kundenbetreibers, nicht des Anbieters |

## Wie ein KRITIS-Kunde dieses Paket nutzt

1. **Scope festlegen:** Enterprise-Erweiterung `ai browser protect` 0.7.0 plus optionaler
   Windows-Native-Messaging-Host; andere Kanäle (MCP, VS Code, Gateway, Site Shield) sind
   eigene Reifegrade und nicht Teil der 0.7.0-Store-Freigabe.
2. **Fragenkatalog beantworten lassen:** [CUSTOMER-QUESTIONNAIRE.md](CUSTOMER-QUESTIONNAIRE.md).
3. **Checkliste abarbeiten:** [CHECKLIST.md](CHECKLIST.md) mit Betreiber-Verantwortlichen;
   offene Punkte vor Pilot vertraglich/technisch schließen.
4. **Nachweise prüfen:** [SBOM](../sbom.md), signiertes CI-SBOM, Release-Checksumme,
   Sigstore-Bundle, Tests, Konfigurations- und Policy-Dokumente.
5. **Betreiberpflichten getrennt bewerten:** Registrierung/Proof/Incident-Meldungen nach
   BSIG 2025, DPIA/Works Council, WDAC/AppLocker/Defender-Tests, Netz-/Proxy-Freigaben,
   Vertrags- und CRA-Einordnung durch Rechtsberatung.
6. **Pilot mit Nachweisen:** signierte Windows-Artefakte, sauberer Intune-Test, dokumentierte
   Restrisiken und Abnahmeprotokoll; keine Zusage einer BSI-/ISO-/CRA-Konformität.

## Harte Grenzen (bewusst nicht überclaimt)

- Keine BSI-, NIS2-, ISO/IEC 27001-, SOC-2-, C5-, TISAX-, AI-Act- oder CRA-Zertifizierung.
- Keine vollständige DLP-/CASB-/Netzwerk-Kontrolle; die Erweiterung ist assistiv und prüft
  primär eingefügte Texte, nicht alle Eingabewege und nicht Datei-Uploads.
- Kein 24/7-SOC, keine zugesagte Reaktions-SLA und keine automatische Incident-Meldung an BSI
  durch die Software; der Betreiber bleibt meldepflichtig und muss Prozesse vertraglich regeln.
- Windows-Authenticode-Signierung, Intune-Paketierung und formale Pentests sind offene
  Rollout-Punkte, sofern nicht im konkreten Kundenprojekt separat nachgewiesen.
