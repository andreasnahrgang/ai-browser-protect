<!-- doc-face: internal -->
# Upstream-Wording-Glossar und Delta-Register

Projekt „Upstream-kanonisch, Enterprise-ergänzend", Phase 0 (Audit der kanonischen Formulierungen).
Stand: 2026-12-19. Internes Arbeitsdokument.

## 1. Zweck und Methode

**Zweck.** Dieses Dokument sammelt die kanonischen Formulierungen des offenen DFKI-Projekts in diesem
Repository und ordnet sie für die Enterprise-Version ein: was wörtlich übernommen werden kann (A), was
nur mit einem dokumentierten Delta (B) und was nicht wiederverwendet werden darf (C). Es ist die
Grundlage für alle späteren Enterprise-Texte (README, Datenschutz, Security, Support, Sales).

**Gelesene Quellen** (alle über das `read`-Tool lesbar, kein Shell-Fallback nötig):

| Datei | Rolle für dieses Glossar |
|---|---|
| `README.md` | Produkt-, Status- und Claim-Aussagen |
| `PRIVACY.md` | Datenschutzerklärung der Chrome-Extension |
| `SECURITY.md` | Sicherheitserwartung und Meldewege |
| `SUPPORT.md` | Support-Umfang und Support-Grenzen |
| `TERMS.md` | Nutzungsbedingungen (deutsche Fassung verbindlich) |
| `IMPRESSUM.md` | Anbieterkennzeichnung |
| `docs/adr/0009-license-apache-2.md` | Lizenz und Build-Grenze zur Enterprise-Schicht |

**Methode.**

- Zitate sind exakt aus dem Dateiinhalt entnommen, einschließlich Markdown-Auszeichnung (`**`, Backticks).
- Zitate über mehrere Zeilen geben die Zeilenumbrüche als Leerzeichen wieder; Auslassungen sind als „…"
  markiert. Es wird nichts paraphrasiert und als Zitat ausgegeben.
- Fundstellen sind `Datei:Zeile` bzw. `Datei:Zeile-Zeile` der gelesenen Fassung.
- Die Einordnung erfolgt nur anhand der genannten Dateien. Andere Dokumente werden nicht als Beleg
  herangezogen, auch wenn sie existieren.

**Klassen.**

- **A** – wörtlich übernehmbar: Die Aussage trifft auf die Enterprise-Version ebenfalls zu.
- **B** – nur mit dokumentiertem Delta: Die Aussage ist im Kern richtig, aber mindestens ein Teil gilt
  für die Enterprise-Version nicht oder braucht einen anderen Kontext (z. B. Namensnennung,
  Verantwortlicher, Scope). Das Delta steht im Delta-Register (§4).
- **C** – nicht wiederverwenden: Die Aussage ist DFKI-spezifisch, für die Enterprise-Version falsch,
  unbelegt oder pauschal.

**Grenzen.** Dieses Dokument ist keine juristische Prüfung und trifft keine Zertifizierungsaussage. DFKI
erscheint ausschließlich als Attribution (Impressum/Urheber), niemals als Herausgeber oder Endorser der
Enterprise-Version. Ob ein Zitat maschinell exakt ist, wurde nicht per Shell gegengeprüft (in dieser
Sitzung nicht verfügbar); die Zitate wurden manuell gegen die `read`-Ausgabe abgeglichen.

## 2. Glossar

| Begriff/Formulierung | Exaktes Zitat | Fundstelle | Klasse | Begründung |
|---|---|---|---|---|
| G01 Produkt-Tagline | „Local PII review for AI chat, with optional enterprise policy and company rules." | README.md:3 | A | Beschreibt auch die Enterprise-Variante; enthält keine DFKI-Bindung. |
| G02 Beta-Status | „**Status: public beta, assistive tool.**" | README.md:5 | B | „assistive tool" ist A; ein Beta-Status der Enterprise-Linie ist in den Quellen nicht belegt. |
| G03 Kein Compliance-Produkt, keine Zertifizierung | „It is **not a compliance product** … and holds **no certification**." | README.md:6-7 | A | Muss in beiden Linien gelten; darf nie in eine Zertifizierungsbehauptung gedreht werden. |
| G04 Kein vollständiges DLP, kein Netzwerksensor | „**No full DLP and no network sensor.** It is not a replacement for a network DLP, CASB, or proxy." | README.md:31 | A | Gilt für die Enterprise-Version ebenso (Extension, kein Sensor). |
| G05 Keine SIEM-Weiterleitung | „**No SIEM forwarding and no incident reporter.** The audit log is local and exported manually." | README.md:35 | C | Kollidiert mit G15 und G28 (Enterprise-SIEM-Export implementiert); nur mit Scope zitierbar. |
| G06 Keine Compliance-Zertifizierung | „**No compliance certification.** Nothing in this repository certifies ISO 27001, ISO 42001, EU AI Act conformity, KRITIS/BSI compliance, or any other framework." | README.md:36-38 | A | Negative Aussage; einzige zulässige Form, in der diese Begriffe erscheinen dürfen. |
| G07 Unterstützt Compliance, zertifiziert nicht | „Privacy Guardrail **supports** compliance work; it does not certify it." | README.md:253 | A | Kernaussage für beide Linien. |
| G08 Alles läuft im Browser | „Detection, replacement, storage, policy handling, and the audit log run in your browser." | README.md:26 | B | Enterprise: NMH, Fleet-Status-Datei und SIEM-Export laufen außerhalb der Browser-Sandbox (PRIVACY.md:110-140). |
| G09 Keine Übermittlung an DFKI | „The extension does not send prompts, responses, detected entities, vault data, or audit events to DFKI." | README.md:27 | B | Inhaltsteil A; DFKI-Nennung in Enterprise-Kanälen anpassen (Attribution, nicht Empfänger-Rolle). |
| G10 Metadata-only Audit-Log | „Keeps a local, **metadata-only audit log** with a hash chain and an HMAC checkpoint." | README.md:24 | A | Gilt auch für Enterprise; Metadatencharakter ist zugleich Basis für Deltas D01/D03. |
| G11 Fail-closed Paste-Gate | „Offers a policy-controlled **fail-closed** paste gate for fields the extension cannot verify." | README.md:23 | A | Policy-kontrolliert ist Enterprise-kompatibel. |
| G12 Public Core / Enterprise-Schicht | „The public core is open source under Apache-2.0. Separately delivered enterprise-only modules and services may be offered under commercial terms behind a clear build boundary." | README.md:307-308 | A | Kanonische Beschreibung der Enterprise-Linie (ADR 0009). |
| G13 Zusätzliche Hosts über Managed Policy | „Managed policy can list up to 20 extra hosts; an administrator grants each origin once in the options page." | README.md:58-59 | A | Enterprise-Feature, wörtlich nutzbar. |
| G14 Anonymisiertes Management-Reporting | „aggregate-only management metrics for the product family: noisy (Laplace), bucketed, k-suppressed, with no content and no device IDs." | README.md:197-198 | B | Eigenschaften A, aber Status („real telemetry capture … still open", README.md:200-201) muss mitgeführt werden; kollidiert mit „keine Datenerfassung" (G39). |
| G15 SIEM-Forwarding umgesetzt | „SIEM forwarding (metadata-only webhook via the NMH)" / „Implemented (opt-in, enterprise build, managed policy)" | README.md:297 | A | Kanonischer Enterprise-Beleg; im Public-Store-Kontext nicht zitierbar. |
| G16 Läuft lokal im Browser | „It runs **locally in your browser**." | PRIVACY.md:9 | B | Gilt für den Browser-Teil; Enterprise-Komponenten (NMH) laufen lokal außerhalb des Browsers. |
| G17 Keine rechtliche Anonymisierung | „The extension does **not** anonymize data in a legal sense. It assists you in identifying and substituting personal data; the result may still allow re-identification." | PRIVACY.md:13-14 | A | Fachlich korrekt für beide Linien. |
| G18 DFKI nicht Verantwortlicher | „Because all processing happens locally on your end device and DFKI does not receive any of the processed content, DFKI does not act as a controller over the substance of the text you process." | PRIVACY.md:62-63 | B | Lokalverarbeitung A; die Verantwortlichen-Rolle ist für die Enterprise-Version nicht belegt und nicht übertragbar (P02). |
| G19 Kein Telemetrie-Rückkanal | „There is no telemetry back-channel." | PRIVACY.md:70 | B | Nur mit Delta: kundengerichteter SIEM-Export und geplantes Management-Reporting; „Telemetrie" muss definiert werden (P03). |
| G20 Keine Inhaltsübermittlung | „the extension does **not** transmit user content, prompts, responses, detection results, placeholder mappings, identity-vault data, local feedback records/logs, or model input to DFKI or to DFKI-operated/project-operated servers." | PRIVACY.md:68-70 | B | Inhaltsteil A; Empfängerbenennung (DFKI) für Enterprise-Kanäle anpassen. |
| G21 Keine Remote-Inferenz | „Pasted text is **not** sent to any remote inference service by the extension." | PRIVACY.md:90-91 | A | Bleibt gültig; die Regelsynchronisation betrifft keine eingefügten Texte. |
| G22 Public Build vs. Enterprise Build | „The public build is a browser-only product. Enterprise builds add local deployment components." | PRIVACY.md:95 | A | Kanonischer Scope-Satz. |
| G23 Policy ist Konfiguration | „Policy contains configuration, not user content." | PRIVACY.md:101 | A | Wichtig für Abgrenzung Inhalt vs. Metadaten/Konfiguration. |
| G24 NMH lädt signierte Regeln per HTTPS | „If the administrator configures an HTTPS rules URL in managed policy, the NMH downloads the signed rule bundle and its detached signature from that customer-controlled endpoint." | PRIVACY.md:112-114 | A | Belegt, dass „keine Netzwerkkommunikation" pauschal falsch wäre (Sperrliste S10). |
| G25 Fleet-Status-Snapshot | „The snapshot contains the extension and host versions, whether managed policy is active, a policy change hash and counts, rule counts, signature state, and sync timestamps. It contains no prompts, responses, detected entities, original or synthetic values, vault data, URLs, rule patterns, or user/device identifiers." | PRIVACY.md:129-132 | A | Beschreibt lokale Metadaten; Grundlage für Delta D03. |
| G26 Audit-Metadaten | „It records event type, counts, setting names, rule identifiers, fixed reason/error codes, timestamps, and HMAC-based pseudonymous actor/device identifiers. It never records prompt text, responses, original PII values, synthetic values, or rule patterns." | PRIVACY.md:121-124 | A | Kern-Grenze; belegt zugleich, dass Metadaten erfasst werden. |
| G27 Kein SIEM im Public Store Build | „**There is no SIEM forwarding and no incident reporter in the public store build.**" | PRIVACY.md:136 | B | Nur mit Scope „public store build"; nie ohne diesen Zusatz zitieren (S05). |
| G28 Enterprise-SIEM-Beschreibung | „The enterprise line adds an opt-in, metadata-only SIEM forwarding: a customer-controlled, bearer-authenticated webhook, enabled by managed policy, default off, sent by the native messaging host on the same device, never to DFKI." | PRIVACY.md:137-139 | A | Kanonische Enterprise-Ergänzung; „never to DFKI" ist Datenflussaussage, kein Endorsement. |
| G29 Kein Datenfluss zu DFKI | „Enterprise policy, the NMH, the audit log, and any future SIEM forwarding do not create a data flow to DFKI." | PRIVACY.md:142-143 | B | „any future SIEM forwarding" ist überholt (G28); Verantwortlichenfrage offen (P02). |
| G30 Clipboard-Permissions | „**No clipboard permissions.** The extension's manifest requests neither the `clipboardRead` nor the `clipboardWrite` browser permission." | PRIVACY.md:152-153 | A | Gilt für den Browser-Teil beider Linien. |
| G31 Clipboard lokal | „In every case, clipboard content is processed **locally in your browser**." | PRIVACY.md:202 | A | Clipboard-Inhalt wird nie exportiert (auch nicht als Metadaten). |
| G32 Künftige Diagnose | „Any future diagnostic feature will be **described and assessed separately before it is introduced**. This policy does not pre-authorize any future diagnostic data flow." | PRIVACY.md:371-372 | A | Governance-Satz, der auch Enterprise-Datenflüsse (Reporting) binden sollte. |
| G33 Assistiv, kein Compliance-Produkt | „Privacy Guardrail is **assistive only**. It does **not guarantee** complete detection, marking, or removal of personal or sensitive data, and it is **not a compliance product**." | PRIVACY.md:390-392 | A | Kernaussage für beide Linien. |
| G34 Sicherheitserwartung | „The project does not include telemetry, analytics, automatic remote feedback collection, or upload of clipboard content, prompts, responses, detected entities, identity maps, vault data, feedback logs, or model input." | SECURITY.md:38 | B | Upload-Inhaltsteil A; „telemetry" pauschal mit Delta (D01, D04). |
| G35 Support-Umfang | „Privacy Guardrail is a public beta. Support is focused on Chrome desktop stable and the supported beta sites listed below." | SUPPORT.md:3 | B | Supportumfang der Enterprise-Linie ist nicht belegt (P07). |
| G36 Synthetische Beispiele | „Use synthetic or sanitized examples only. Do not paste real personal data, secrets, private prompts, private responses, or private documents into public issues." | SUPPORT.md:16 | A | Gilt für alle Support-Kanäle. |
| G37 Support-Grenze | „Privacy Guardrail provides assistive local review. It does not guarantee perfect detection, prevention, or regulatory compliance." | SUPPORT.md:48 | A | Kernaussage für beide Linien. |
| G38 Lokale Verarbeitung eingefügter Inhalte | „Die Software verarbeitet eingefügte Inhalte ausschließlich lokal auf dem Gerät des Nutzers." | TERMS.md:130 | A | Bleibt wahr: Inhalte werden nicht exportiert, nur Metadaten (D01). |
| G39 Keine Telemetrie/Datenerfassung | „Es findet keine Telemetrie, keine Datenerfassung, kein Benutzerkonto und kein Tracking statt." | TERMS.md:130 | C | Pauschal; kollidiert mit Metadata-Export und Reporting (G14, G26, G28, D01, D04). |
| G40 Erkennung lokal, Text verlässt Browser nicht | „Die Erkennung erfolgt ausschließlich lokal auf dem Gerät des Nutzers; kein eingefügter Text verlässt den Browser." | TERMS.md:33 | A | Eingefügter Text bleibt lokal; Metadaten-Export ist davon zu unterscheiden. |
| G41 Kein marktreifes Produkt / Compliance / DLP | „Die Software ist kein marktreifes Produkt, kein Compliance-Werkzeug und kein Data-Loss-Prevention-Produkt und ersetzt keine organisatorischen oder rechtlichen Schutzmaßnahmen des Nutzers." | TERMS.md:44 | B | Compliance-/DLP-Teil A; „kein marktreifes Produkt" und Forschungsstatus gelten für die Enterprise-Linie nicht automatisch (D10). |
| G42 AI-Act-Einschätzung des DFKI | „Sie ist nach Einschätzung des DFKI weder eine verbotene Praktik im Sinne des Art. 5 der Verordnung (EU) 2024/1689 (AI Act) noch ein Hochrisiko-KI-System im Sinne des Art. 6 in Verbindung mit Anhang III des AI Act." | TERMS.md:74 | C | DFKI-spezifische Einschätzung über die Open-Source-Software; keine Übertragung auf Enterprise, eigene Prüfung nötig (P06). |
| G43 Published by DFKI | „The extension is a public-beta research prototype published by DFKI." | IMPRESSUM.md:46 | C | Nur Attribution; nie als Herausgeber-/Publisher-Aussage der Enterprise-Version (S01, S02). |
| G44 Apache-2.0-Lizenz | „Das Repository ist unter der **Apache License, Version 2.0** lizenziert." | docs/adr/0009-license-apache-2.md:22 | A | Lizenzfakt. |
| G45 Kommerzielle Enterprise-Schicht | „Die **kommerzielle Enterprise-Schicht** — kundenspezifische Integrationen, Managed-Service-Wrapper, Support und alle separat gelieferten Enterprise-only-Module — kann unter separaten kommerziellen Bedingungen angeboten werden." | docs/adr/0009-license-apache-2.md:26-28 | A | Kanonische Grundlage der Enterprise-Linie. |
| G46 Build-Grenze | „Sie muss hinter einer klaren Build-Grenze liegen, damit das öffentliche Artefakt Apache-2.0 bleibt." | docs/adr/0009-license-apache-2.md:28-29 | A | Architektur- und Kommunikationsregel. |

**Zählung:** 46 Glossar-Zeilen (29 × A, 13 × B, 4 × C).

## 3. Kernaussagen zur lokalen Verarbeitung

### 3.1 Allgemein genug für beide Linien

Diese Sätze beschreiben Eigenschaften, die für die Enterprise-Version genauso gelten und wörtlich
verwendet werden können:

- „Detects personal data **locally** in pasted text …" (README.md:12-13) und „Pasted text is **not**
  sent to any remote inference service by the extension." (PRIVACY.md:90-91).
- „Die Erkennung erfolgt ausschließlich lokal auf dem Gerät des Nutzers; kein eingefügter Text
  verlässt den Browser." (TERMS.md:33).
- „It never records prompt text, responses, original PII values, synthetic values, or rule patterns."
  (PRIVACY.md:123)
- „It is **not a compliance product** and holds **no certification**." (README.md:6-7) sowie
  „Privacy Guardrail **supports** compliance work; it does not certify it." (README.md:253).
- „**No full DLP and no network sensor.**" (README.md:31).
- „Any future diagnostic feature will be **described and assessed separately before it is
  introduced**." (PRIVACY.md:371-372).
- „**No clipboard permissions.**" (PRIVACY.md:152) und „In every case, clipboard content is processed
  **locally in your browser**." (PRIVACY.md:202).

### 3.2 Nur für die reine Browser-Extension

Diese Sätze sind im Public-Store-Kontext korrekt, beschreiben aber nicht die Enterprise-Version und
dürfen nicht als deren vollständige Beschreibung übernommen werden:

- „It runs **locally in your browser**." (PRIVACY.md:9) – Enterprise ergänzt lokale Komponenten außerhalb
  des Browsers (PRIVACY.md:95).
- „**There is no SIEM forwarding and no incident reporter in the public store build.**"
  (PRIVACY.md:136) – nur mit Scope; Enterprise hat opt-in-SIEM-Forwarding (PRIVACY.md:137-139).
- „**No SIEM forwarding and no incident reporter.** The audit log is local and exported manually."
  (README.md:35) – ohne Scope nicht haltbar (Widerspruch zu README.md:297, P01).
- „There is no telemetry back-channel." (PRIVACY.md:70) – hängt an der Definition von „Telemetrie" und
  am Status des Management-Reportings (P03).
- „Es findet keine Telemetrie, keine Datenerfassung, kein Benutzerkonto und kein Tracking statt."
  (TERMS.md:130) – pauschal nicht übernehmbar (C).
- „Detection, replacement, storage, policy handling, and the audit log run in your browser."
  (README.md:26) – Policy-Handling und Audit-Export laufen in Enterprise auch über den NMH.

## 4. Delta-Register

Jede Abweichung zwischen Upstream-Formulierung und Enterprise-Version mit Grund und Beleg. „Kollision"
nennt die Upstream-Formulierung, die dann nicht unverändert erscheinen darf.

| Nr. | Geplante Abweichung | Belegter Sachverhalt | Beleg | Kollision | Konsequenz |
|---|---|---|---|---|---|
| D01 | SIEM-Weiterleitung | Opt-in, metadata-only SIEM-Forwarding: kundeneigener bearer-authentifizierter Webhook, per Managed Policy, default off, vom NMH auf demselben Gerät gesendet, nie an DFKI; mTLS und CEF/OCSF noch nicht umgesetzt. | PRIVACY.md:137-140; README.md:297 | G05 (README.md:35), G27 (PRIVACY.md:136, nur mit Scope) | „No SIEM forwarding" nur mit Scope „public store build"; Enterprise-Texte nennen D01 und den Inhaltsschutz (G26). |
| D02 | Managed Policy | Administrator liefert Einstellungen (Enabled, Sensitivität, failClosed, Allow/Block, Local AI, Firmenregeln, Kill Switch) über Chrome Managed Storage; UI gesperrt; optional signiertes Policy-Bundle über den NMH. | PRIVACY.md:98-108; README.md:123-141 | G39 („keine Datenerfassung") | Policy ist Konfiguration, kein Nutzerinhalt (G23); Deployment-Daten existieren aber außerhalb der Nutzerkontrolle. |
| D03 | Fleet-Status-Snapshot | Lokale Metadatendatei für MDM (Versionen, Policy-Hash/Zähler, Regelzähler, Signaturstatus, Sync-Zeitstempel; keine Inhalte, URLs, PII, Geräte-IDs). | PRIVACY.md:126-134 | G39 | Datei und MDM-Lesezugriff müssen in Enterprise-Datenschutztexten genannt werden. |
| D04 | Anonymisiertes Management-Reporting | Aggregierte Kennzahlen, verrauscht (Laplace), gebucketet, k-supprimiert, ohne Inhalt und ohne Geräte-IDs; Engine implementiert, echte Telemetrie-Erfassung, Aggregations-Server und Konsole offen. | README.md:196-202 | G19 (PRIVACY.md:70), G39 (TERMS.md:130) | „Keine Telemetrie" nicht unqualifiziert; Opt-in, Aggregation und Empfänger dokumentieren (P03). |
| D05 | Native Messaging Host | Lokaler Helper: signierte/validierte Regel-Bundles, OS-Keystore-Wrapping (DPAPI/Keychain/libsecret), HTTPS-Abruf des signierten Regel-Bundles von kundeneigener URL; nur lokale IPC zum Browser. | PRIVACY.md:110-118 | G16 (PRIVACY.md:9), G08 (README.md:26) | Formulierung „lokal auf dem Gerät" statt pauschal „im Browser". |
| D06 | Verantwortlicher/Herausgeber | Upstream benennt DFKI als Verantwortlichen-Kontext der Extension und DFKI als Anbieter/Publisher im Impressum. | PRIVACY.md:62-63; IMPRESSUM.md:5, 46 | G18, G43 | DFKI nur Attribution; Verantwortlicher/Herausgeber der Enterprise-Version neu bestimmen (P02). |
| D07 | Scope Public Store Build vs. Enterprise | Es existieren Public Build, Enterprise Build und Enterprise-Linie als getrennte Auslieferungen. | PRIVACY.md:95-96, 136; README.md:84-85 | G02, G05, G27, G35 | Jede derartige Aussage trägt ihren Scope explizit. |
| D08 | Audit-Export | Public Build: manueller JSON-Export; Enterprise: automatischer SIEM-Webhook (opt-in). | README.md:35; README.md:297; PRIVACY.md:120-124, 137-139 | G05 | „The audit log is local and exported manually." nicht als Enterprise-Aussage. |
| D09 | Zusätzliche Hosts | Managed Policy kann bis zu 20 weitere Hosts listen; Admin vergibt jede Origin einmal. | README.md:58-59 | Site-Liste README.md:51-56 | Enterprise-Site-Liste ist nicht abschließend. |
| D10 | Kommerzielle Enterprise-Schicht | Enterprise-Module können unter separaten kommerziellen Bedingungen angeboten werden. | docs/adr/0009-license-apache-2.md:26-28; TERMS.md:17, 44 | G41 („kein marktreifes Produkt", unentgeltlich) | „unentgeltlich"/„nicht-kommerziell" nicht auf die Enterprise-Schicht übertragen. |

## 5. Sperrliste

Diese Formulierungen dürfen in Enterprise-Kanälen nicht erscheinen (auch nicht verkürzt oder ohne
Scope). Zulässig sind die in der rechten Spalte genannten belegten Varianten.

| Nr. | Nicht verwenden | Upstream-Fundstelle | Grund | Zulässig ist |
|---|---|---|---|---|
| S01 | „Publisher"/„Herausgeber" mit Bezug auf DFKI für die Enterprise-Version | IMPRESSUM.md:5 | DFKI ist nur Attribution, nie Herausgeber der Enterprise-Version. | Attribution „Upstream-Projekt von DFKI" o. ä.; Anbieter der Enterprise-Version ist selbst zu bestimmen (P02). |
| S02 | „published by DFKI" als Aussage über die Enterprise-Version | IMPRESSUM.md:46 | Endorsement-/Herausgeberwirkung. | G43 nur über das Upstream-Produkt, klar abgegrenzt. |
| S03 | „Es findet keine Telemetrie, keine Datenerfassung, kein Benutzerkonto und kein Tracking statt." unqualifiziert | TERMS.md:130 | Kollidiert mit Metadata-Export und Reporting. | G26/G28/D01/D04 mit Definition und Opt-in. |
| S04 | „There is no telemetry back-channel." unqualifiziert | PRIVACY.md:70 | Definition offen; Reporting geplant. | Delta-Definition (P03). |
| S05 | „No SIEM forwarding" ohne Scope | README.md:35; PRIVACY.md:136 | Enterprise-SIEM existiert. | „… in the public store build" (G27). |
| S06 | „The audit log is local and exported manually." als Enterprise-Aussage | README.md:35 | Enterprise-Export läuft über SIEM. | G26 plus D01/D08. |
| S07 | „It runs locally in your browser." als vollständige Produktbeschreibung | PRIVACY.md:9 | NMH und lokale Metadatendateien fehlen. | G22 plus D05. |
| S08 | AI-Act-Einordnung als Aussage über die Enterprise-Version | TERMS.md:74 | DFKI-Einschätzung gilt für die Open-Source-Software, nicht für Enterprise-Betrieb. | Eigene Prüfung (P06); keine Konformitätsbehauptung. |
| S09 | Zertifizierungs-/Konformitätsbehauptungen jeder Art („certified", „ISO 27001", „ISO 42001", „EU AI Act conformity", „KRITIS/BSI compliance") | Gegenbeleg README.md:36-38, 300 | Keine Zertifizierung vorhanden. | Nur als verneinte Aussage (G06). |
| S10 | „keine Netzwerkkommunikation"/„no network request" ohne Subjekt | PRIVACY.md:115 | Der NMH ruft das signierte Regel-Bundle per HTTPS ab. | „the extension itself makes no network request for rules" (PRIVACY.md:115) plus G24. |
| S11 | „öffentliche Beta" als Enterprise-Status ohne Beleg | README.md:5 | Status der Enterprise-Linie unbelegt. | P07. |
| S12 | „unentgeltlich"/„kostenlos" für die Enterprise-Schicht | TERMS.md:17; vgl. ADR 0009:26-28 | Enterprise-Module können kommerziell angeboten werden. | D10. |
| S13 | Die Verantwortlichen-Aussage aus PRIVACY.md:62-63 als Enterprise-Datenschutzaussage | PRIVACY.md:62-63 | Verantwortlichenrolle der Enterprise-Version unbelegt. | P02; eigene Datenschutzerklärung. |

## 6. Offene Punkte (zu prüfen)

1. **P01 SIEM-Widerspruch – AUFGELÖST 2026-12-19:** README.md:35 („No SIEM forwarding") gilt für den
   Public-Store-Build (kein Native Host im öffentlichen Manifest; scripts/check-extension-permissions.js:73-75
   verbietet nativeMessaging dort ausdrücklich). README.md:297 („Implemented") und PRIVACY.md:136-140 gelten
   für den Enterprise-Build (manifest.enterprise.json:3 ergänzt nativeMessaging). Bei Managed-Policy
   `siem.enabled` (Default aus; es gibt keinen manuellen SIEM-Export) sendet die Extension Audit-Metadaten
   automatisch in Hintergrund-Batches (Company-Secrets-Sync-Alarm, 60 min, max. 500/Batch, Cursor-Update nur
   bei Ack) an den lokalen Native Messaging Host, der sie an das kundeneigene SIEM-Ziel weiterleitet;
   Kill-Switch stoppt den Versand, das lokale Audit bleibt. Kanonische Formulierung: „No automatic
   transmission by default; audit metadata is forwarded to the customer's SIEM only when managed policy
   enables it, via the local host on the same device." Absolute Aussagen („nie/keinerlei") sind gesperrt.
2. **P02 Verantwortlicher/Anbieter/Herausgeber:** Wer ist datenschutzrechtlich Verantwortlicher und
   wer Anbieter der Enterprise-Version? PRIVACY.md:62-63 und IMPRESSUM.md:46 beantworten das nur für
   das Upstream-Produkt.
3. **P03 Telemetrie und Management-Reporting:** Definition von „Telemetrie", ob die Erfassung opt-in
   ist, wer Empfänger der Aggregate ist und wann der Aggregations-Server kommt (README.md:200-201).
4. **P04 SIEM-Formate:** CEF/OCSF sind „not implemented yet"; mTLS ist host-seitig implementiert
   und getestet (ADR 0021; auditiert 2026-12-22) – Status bei Veröffentlichung prüfen.
5. **P05 Personenbezug der Audit-Metadaten:** Die HMAC-basierten pseudonymen Actor/Device-IDs
   (PRIVACY.md:121-123) können personenbezogen sein; rechtliche Einordnung der SIEM-Exporte fehlt.
6. **P06 AI-Act-Einordnung der Enterprise-Version:** Eigene Prüfung nötig; die DFKI-Einschätzung
   (TERMS.md:74) ist nicht übertragbar.
7. **P07 Beta-Status und Supportumfang der Enterprise-Version:** unbelegt (README.md:5, SUPPORT.md:3).
8. **P08 Geltung von TERMS.md:** Die Nutzungsbedingungen sind DFKI-Bedingungen für die Open-Source-
   Software; ob und wie sie für die Enterprise-Schicht gelten, ist offen (vgl. ADR 0009:49-50).
9. **P09 Repository-URLs:** README.md:316 nennt
   `https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues`, TERMS.md:25
   und TERMS.md:158 nennen `https://github.com/dfki-dsa/pii-guardrail-browser-extension`. Welche URL
   ist kanonisch für Attribution und Support?
10. **P10 Eigene Enterprise-Datenschutzerklärung:** PRIVACY.md beschreibt die Chrome-Extension; ob
    eine separate Policy für Enterprise-Deployments nötig ist, ist zu entscheiden (vgl. D06, S13).
11. **P11 Build-Grenze des Management-Reportings:** Die Engine liegt in `src/shared/reporting/`
    (README.md:198-199); ob sie zum öffentlichen Kern oder zur Enterprise-Schicht gehört, ist an der
    Build-Grenze nach ADR 0009:28-29 zu prüfen.
