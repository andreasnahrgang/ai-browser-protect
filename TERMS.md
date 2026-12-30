# Nutzungsbedingungen Privacy Guardrail (Terms of Use)

## Sprachhinweis / Language Notice

The German version of these Terms of Use is the binding and authoritative version. The English
translation below is provided for convenience only. In the event of any discrepancy, ambiguity,
or conflict between the German version and the [English translation](#english-translation-for-convenience-only),
only the German version shall prevail.

Die deutsche Fassung dieser Nutzungsbedingungen ist die verbindliche und maßgebliche Fassung. Die
englische Übersetzung weiter unten dient ausschließlich der leichteren Verständlichkeit. Bei
Abweichungen, Unklarheiten oder Widersprüchen zwischen der deutschen Fassung und der englischen
Übersetzung ist ausschließlich die deutsche Fassung maßgeblich.

## Deutsche Fassung (verbindlich)

Ergänzende Nutzungsbedingungen von Andreas Nahrgang für die Software „Privacy Guardrail“ und
„Privacy Guardrail Enterprise“ (Browser-Erweiterung). Stand: 30.12.2026. Version der Software:
0.7.

### Präambel

Privacy Guardrail (nachfolgend „Software“) ist eine Browser-Erweiterung zur lokalen Überprüfung
personenbezogener Daten vor dem Einfügen in unterstützte KI-Chat-Anwendungen. Die Software baut
auf dem quelloffenen Projekt Privacy Guardrail der Deutsches Forschungszentrum für Künstliche
Intelligenz GmbH (DFKI) auf und wird unter der Apache License, Version 2.0, bereitgestellt. Sie
ist ein unterstützendes Werkzeug und kein Compliance- oder Data-Loss-Prevention-Produkt (DLP).

Diese Nutzungsbedingungen treten neben die Apache License, Version 2.0 (nachfolgend
„Apache-2.0-Lizenz“). Sie konkretisieren die Bereitstellung durch Andreas Nahrgang (nachfolgend
„Anbieter“) und ergänzen die Apache-2.0-Lizenz im Verhältnis zum Nutzer nach österreichischem
Recht; die lizenzrechtliche Einräumung der Nutzungsrechte richtet sich unverändert nach der
Apache-2.0-Lizenz. DFKI ist Urheber des Upstream-Projekts, nicht Anbieter dieser Enterprise-
Fassung; eine Veröffentlichung, Förderung oder Billigung durch DFKI wird nicht behauptet.

### § 1 Geltungsbereich und Verhältnis zur Apache-2.0-Lizenz

(1) Diese Nutzungsbedingungen gelten für die Bereitstellung der Software durch den Anbieter und
die Anwendung durch den Nutzer. Nutzer ist jede natürliche oder juristische Person, die die
Software herunterlädt, installiert oder verwendet.

(2) Die Software wird unter der Apache-2.0-Lizenz lizenziert. Der vollständige Lizenztext ist
dem Quellcode-Repository beigefügt und unter
https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets abrufbar. Die
Nutzungsrechte an der Software ergeben sich ausschließlich aus der Apache-2.0-Lizenz.

(3) Diese Nutzungsbedingungen lassen die Rechte des Nutzers aus der Apache-2.0-Lizenz unberührt.
Soweit Regelungen dieser Nutzungsbedingungen einer zwingenden Bestimmung der Apache-2.0-Lizenz
widersprechen sollten, geht die Apache-2.0-Lizenz im Umfang des Widerspruchs vor; im Übrigen
bleiben diese Nutzungsbedingungen wirksam.

(4) Abweichende, entgegenstehende oder ergänzende Bedingungen des Nutzers werden nicht
Vertragsbestandteil.

### § 2 Gegenstand und Funktionsumfang der Software

(1) Privacy Guardrail überprüft eingegebenen Text lokal auf personenbezogene Daten (PII), wenn
dieser in eine unterstützte KI-Chat-Anwendung eingefügt wird, und ermöglicht es dem Nutzer,
sensible Textbereiche vor dem Absenden durch stabile Platzhalter zu ersetzen. Die Erkennung
erfolgt ausschließlich lokal auf dem Gerät des Nutzers; eingefügter Text wird von der Erweiterung
nicht an einen Server des Anbieters übertragen.

(2) Der Funktionsumfang umfasst insbesondere das Abfangen von Einfügevorgängen auf unterstützten
Chat-Seiten, lokale musterbasierte und optional lokale KI-gestützte Erkennung, eine
Überprüfungsoberfläche, das Ersetzen ausgewählter Textbereiche durch stabile Platzhalter sowie
die lokale Speicherung der Platzhalterzuordnung zur Wiederherstellung in Modellantworten.

(3) Die Software ist ein unterstützendes Werkzeug. Sie ist kein Compliance-Werkzeug und kein
Data-Loss-Prevention-Produkt und ersetzt keine organisatorischen oder rechtlichen
Schutzmaßnahmen des Nutzers. Die Enterprise-Funktionen (Managed Policy, optionaler Native-
Messaging-Host, lokales Audit-Log, optionale SIEM-Exportfunktion) werden zusätzlich beschrieben
und sind ohne separat installierte Komponenten nicht verfügbar.

### § 3 Unterstützte Anwendungen und Systemvoraussetzungen

(1) Die Software unterstützt die KI-Chat-Anwendungen ChatGPT (`chat.openai.com`, `chatgpt.com`),
Claude (`claude.ai`) und Gemini (`gemini.google.com`). Im Enterprise-Build können
Administratoren bis zu 20 weitere HTTPS-Chat-Hosts in der Managed Policy definieren; jeder
einzelne Origin muss vom Nutzer in den Optionen freigegeben werden. Ein Anspruch auf
Unterstützung bestimmter Anwendungen, deren Fortbestand oder Kompatibilität mit künftigen
Änderungen dieser Dienste besteht nicht.

(2) Offiziell unterstützt wird Google Chrome Desktop in einer aktuellen stabilen Version;
Microsoft Edge ab Version 111 wird auf Best-Effort-Basis geprüft. Mobile Chrome-Versionen werden
in dieser Version nicht unterstützt. Verbindliche Angaben zur Browser- und API-Unterstützung
enthält die [Browser-Support-Matrix](docs/status/browser-support-matrix.md).

(3) Die lokale KI-gestützte Erkennung stellt erhöhte Anforderungen an Arbeitsspeicher und
Grafikhardware. Ohne WebGPU erfolgt die Ausführung über CPU/WASM und ist merklich langsamer. Der
ausschließlich musterbasierte Modus läuft auf jedem unterstützten Chrome-System, unabhängig von
Arbeitsspeicher oder Grafikkarte.

### § 4 Funktionsweise und bekannte Einschränkungen

(1) Die Erkennung personenbezogener Daten ist nicht vollständig und nicht fehlerfrei. Sie kann
sensible Inhalte übersehen (falsch negative Ergebnisse) und unbedenkliche Inhalte kennzeichnen
(falsch positive Ergebnisse). Der Nutzer hat die Vorschläge der Software vor jedem Absenden
eigenverantwortlich zu prüfen.

(2) Kurze Namen, mehrdeutige Begriffe, Codeblöcke, Tabellen und ungewöhnliche Formatierungen
beeinträchtigen die Erkennungsqualität. Die Erkennungsqualität variiert je nach Sprache und
hängt von Browser, Gerätespeicher und WebGPU-Unterstützung ab.

(3) Die Software wird ausschließlich durch Einfügevorgänge ausgelöst und schützt keinen
unmittelbar in das Eingabefeld getippten Text, sofern die optionale, standardmäßig
deaktivierte Enterprise-Einstellung zur Tipp-Überprüfung nicht aktiviert ist.
Datei-/Bild-Drops, Autofill, Diktat und programmatisches Einfügen sind nicht abgedeckt. Die
Wiederherstellung von Platzhaltern in Modellantworten beruht auf lokalen Aufzeichnungen und kann
nicht jeden vom Modell vorgenommenen Umschreibvorgang vollständig abbilden.

(4) Soweit die versehentliche Weitergabe personenbezogener Daten an einen KI-Dienst für den
Nutzer ernsthafte rechtliche, finanzielle oder sicherheitsrelevante Folgen haben kann, darf die
Software nicht als alleinige Schutzmaßnahme eingesetzt werden.

(5) Die Verantwortung für die rechtskonforme Verarbeitung personenbezogener Daten, insbesondere
bei der Nutzung von KI-Diensten Dritter, verbleibt beim Nutzer.

### § 5 Einordnung nach dem AI Act

(1) Die Software ist ein lokales Hilfswerkzeug zur Erkennung personenbezogener Daten und nach
Einschätzung des Anbieters kein Hochrisiko-KI-System im Sinne des Art. 6 in Verbindung mit
Anhang III der Verordnung (EU) 2024/1689 (AI Act). Der Anbieter bringt kein KI-Modell mit
allgemeinem Verwendungszweck (GPAI) im Sinne des AI Act in Verkehr. Diese Einschätzung ist keine
Rechtsberatung und keine Zusicherung der AI-Act-Konformität.

(2) Bindet der Nutzer die Software in eigene Systeme oder Verarbeitungsvorgänge ein, ist er für
die hieraus folgende Einordnung und für die Einhaltung etwaiger Pflichten nach dem AI Act in
eigener Verantwortung zuständig.

### § 6 Gewährleistung und Beschaffenheit

(1) Die Software wird im vorliegenden Zustand („as is“) und ohne Zusicherung einer bestimmten
Beschaffenheit, Eignung für einen bestimmten Zweck, Vollständigkeit, Richtigkeit, Verfügbarkeit,
Fehlerfreiheit oder Schutzrechtsfreiheit bereitgestellt. Dies entspricht der
Gewährleistungsregelung in Abschnitt 7 der Apache-2.0-Lizenz.

(2) Der Anbieter schuldet keine Aktualisierung, Wartung, Pflege, Weiterentwicklung oder
Unterstützung der Software und keine bestimmte Verfügbarkeit. Etwaige bereitgestellte
Aktualisierungen erfolgen freiwillig.

(3) Öffentliche Äußerungen, Projektbeschreibungen oder Dokumentationen stellen keine
Beschaffenheitsvereinbarung dar.

### § 7 Haftungsbeschränkung

(1) Der Anbieter haftet unbeschränkt für Schäden aus der Verletzung des Lebens, des Körpers oder
der Gesundheit sowie für Schäden, die auf Vorsatz oder grober Fahrlässigkeit beruhen. Die
Haftung nach dem Produkthaftungsgesetz bleibt unberührt.

(2) Bei einfacher Fahrlässigkeit haftet der Anbieter nur bei Verletzung einer wesentlichen
Vertragspflicht, deren Erfüllung die ordnungsgemäße Durchführung überhaupt erst ermöglicht und
auf deren Einhaltung der Nutzer regelmäßig vertrauen darf. In diesem Fall ist die Haftung auf
den bei Bereitstellung typischerweise vorhersehbaren Schaden begrenzt.

(3) Im Übrigen ist die Haftung für einfache Fahrlässigkeit ausgeschlossen, insbesondere für
mittelbare Schäden, Folgeschäden, entgangenen Gewinn, Datenverlust, Betriebsunterbrechung sowie
für Schäden infolge nicht oder fehlerhaft erkannter personenbezogener Daten, soweit gesetzlich
zulässig.

(4) Zwingende gesetzliche Haftungsbestimmungen, insbesondere für Verbraucher, bleiben unberührt.

### § 8 Open-Source- und Drittkomponenten

(1) Die Software nutzt das Upstream-Projekt Privacy Guardrail von DFKI unter der Apache-2.0-Lizenz
sowie weitere Open-Source- und Drittkomponenten (insbesondere ONNX Runtime Web und das
eingebundene NER-Modell). Die einschlägigen Lizenz- und Urheberrechtshinweise sind im
Quellcode-Repository, insbesondere in den beigefügten Lizenz-, NOTICE- und
Dritt-Hinweisdateien, aufgeführt und vom Nutzer zu beachten.

(2) Für Drittkomponenten gelten ausschließlich die jeweiligen Lizenzbedingungen der
Rechteinhaber. Eine Gewährleistung oder Haftung des Anbieters für Drittkomponenten ist
ausgeschlossen, soweit gesetzlich zulässig.

(3) Der Nutzer ist für die Einhaltung der Drittlizenzbedingungen bei eigener Nutzung, Bearbeitung
oder Verbreitung selbst verantwortlich.

### § 9 Schutzrechte und vorbestehende Rechte

(1) Vorbestehende Rechte des Upstream-Urhebers DFKI sowie Rechte Dritter an der Software und den
genutzten Komponenten bleiben unberührt. Eine Nutzungsrechtseinräumung an der Software erfolgt
ausschließlich im Umfang der Apache-2.0-Lizenz; eine darüber hinausgehende Übertragung von
Rechten findet nicht statt.

(2) Marken, Logos und Kennzeichen von DFKI werden durch die Apache-2.0-Lizenz nicht lizenziert
(vgl. Abschnitt 6 der Apache-2.0-Lizenz). Der Anbieter verwendet DFKI-/DSA-Marken nicht als
Produkt- oder Herausgeberkennzeichnung der Enterprise-Fassung; die Nennung von DFKI erfolgt
ausschließlich als sachliche Urheber- und Herkunftsangabe. Eine Nutzung von DFKI-Marken durch
den Nutzer bedarf der Zustimmung des jeweiligen Rechteinhabers.

### § 10 Quelloffenheit und Transparenz

(1) Die Software ist quelloffen. Der Nutzer kann den Quellcode einsehen, die Erweiterung selbst
erstellen und die SHA-256-Prüfsumme jedes Releases anhand der dem jeweiligen GitHub-Release
beigefügten ZIP-Datei verifizieren. Beiträge, Fehlermeldungen und Rückmeldungen sind über
https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets willkommen.

(2) Stellt der Nutzer auf Grundlage der Apache-2.0-Lizenz eine eigene, abgewandelte oder
weiterverbreitete Fassung der Software her oder bereit, geschieht dies in seiner eigenen
Verantwortung.

### § 11 Pflichten und Eigenverantwortung des Nutzers

(1) Der Nutzer setzt die Software in eigener Verantwortung und auf eigenes Risiko ein. Er hat
insbesondere die in § 4 genannten Einschränkungen zu beachten und die Erkennungsergebnisse vor
dem Absenden zu prüfen.

(2) Der Nutzer stellt den Anbieter von Ansprüchen Dritter frei, die auf einer ihm zurechenbaren
rechtswidrigen oder bestimmungswidrigen Nutzung der Software oder der Nichteinhaltung von
Drittlizenzbedingungen beruhen, soweit er dies zu vertreten hat.

### § 12 Datenschutz

(1) Die Software verarbeitet eingefügte Inhalte ausschließlich lokal auf dem Gerät des Nutzers.
Kein eingefügter Text wird durch die Erweiterung an einen Server des Anbieters übermittelt. Das
Transformer-Modell und die Platzhalterzuordnung werden ausschließlich im lokalen Browser-Speicher
abgelegt. Es findet keine Telemetrie, keine Datenerfassung, kein Benutzerkonto und kein Tracking
statt. Einzelheiten ergeben sich aus der Datenschutzerklärung:
https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/blob/main/PRIVACY.md.

(2) Setzt der Nutzer die Software im Rahmen eigener Verarbeitungsvorgänge ein, ist er hierfür
datenschutzrechtlich Verantwortlicher im Sinne der DSGVO.

### § 13 Bereitstellung und Beendigung

(1) Der Anbieter kann die Bereitstellung der Software jederzeit einstellen, ändern oder einzelne
Funktionen anpassen. Ein Anspruch auf fortgesetzte Bereitstellung besteht nicht.

(2) Bereits eingeräumte Rechte aus der Apache-2.0-Lizenz an einer bezogenen Version bleiben
hiervon unberührt.

### § 14 Schlussbestimmungen

(1) Es gilt österreichisches Recht unter Ausschluss des UN-Kaufrechts und der Verweisungsnormen
des internationalen Privatrechts. Zwingende verbraucherschützende Bestimmungen des Staates, in
dem ein als Verbraucher handelnder Nutzer seinen gewöhnlichen Aufenthalt hat, bleiben unberührt.

(2) Ist der Nutzer Unternehmer im Sinne des UGB, ist ausschließlicher Gerichtsstand für alle
sich aus dem Vertragsverhältnis ergebenden Streitigkeiten Wien. Für alle anderen Nutzer gilt der
gesetzliche Gerichtsstand.

(3) Sollten einzelne Bestimmungen dieser Nutzungsbedingungen unwirksam oder undurchführbar sein
oder werden, bleibt die Wirksamkeit der übrigen Bestimmungen unberührt. Anstelle der unwirksamen
oder undurchführbaren Bestimmung gilt die gesetzliche Regelung.

(4) Maßgeblich ist die deutsche Fassung dieser Nutzungsbedingungen.

### Anbieter

Andreas Nahrgang
Delugstraße 9/4/4
1190 Wien, Österreich
E-Mail: andreas.nahrgang@gmail.com

Impressum (§ 5 DDG): https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/blob/main/IMPRESSUM.md

Datenschutzerklärung: https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/blob/main/PRIVACY.md

Quellcode & Releases: https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets

## English Translation (For Convenience Only)

Supplementary Terms of Use of Andreas Nahrgang for the software “Privacy Guardrail” and
“Privacy Guardrail Enterprise” (browser extension). Date: 30 December 2026. Software version:
0.7.

### Preamble

Privacy Guardrail (hereinafter “Software”) is a browser extension for local review of personal
data before pasting into supported AI chat applications. The Software builds on the open-source
Privacy Guardrail project of Deutsches Forschungszentrum für Künstliche Intelligenz GmbH (DFKI)
and is provided under the Apache License, Version 2.0. It is an assistive tool and not a
compliance or data loss prevention product (DLP).

These Terms of Use apply in addition to the Apache License, Version 2.0 (hereinafter “Apache 2.0
License”). They specify provision by Andreas Nahrgang (hereinafter “Provider”) and supplement the
Apache 2.0 License in the relationship with the user under Austrian law; the licensing of usage
rights remains governed exclusively by the Apache 2.0 License. DFKI is the author of the upstream
project, not the provider of this Enterprise version; no publication, sponsorship, or endorsement
by DFKI is claimed.

### § 1 Scope and Relationship to the Apache 2.0 License

(1) These Terms of Use apply to the provision of the Software by the Provider and to its use by
the user. A user is any natural or legal person who downloads, installs, or uses the Software.

(2) The Software is licensed under the Apache 2.0 License. The complete license text is included
in the source code repository and is available at
https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets. The usage rights
to the Software arise exclusively from the Apache 2.0 License.

(3) These Terms of Use do not affect the user's rights under the Apache 2.0 License. If any
provisions of these Terms of Use conflict with a mandatory provision of the Apache 2.0 License,
the Apache 2.0 License shall prevail to the extent of the conflict; otherwise, these Terms of
Use remain effective.

(4) Deviating, conflicting, or supplementary terms of the user do not become part of the
contract.

### § 2 Subject Matter and Functional Scope of the Software

(1) Privacy Guardrail locally checks text for personal data (PII) when it is pasted into a
supported AI chat application and enables the user to replace sensitive text sections with stable
placeholders before sending. Detection takes place exclusively locally on the user's device;
pasted text is not transmitted by the extension to a Provider server.

(2) The scope includes intercepting paste operations on supported chat sites, local pattern-based
and optional local AI-supported detection, a review interface, replacing selected text sections
with stable placeholders, and locally storing the placeholder mapping for restoration in model
responses.

(3) The Software is an assistive tool. It is not a compliance tool and not a data loss prevention
product, and it does not replace organizational or legal safeguards of the user. Enterprise
features (managed policy, optional native messaging host, local audit log, optional SIEM export)
are described separately and require separately installed components where applicable.

### § 3 Supported Applications and System Requirements

(1) The Software supports the AI chat applications ChatGPT (`chat.openai.com`, `chatgpt.com`),
Claude (`claude.ai`), and Gemini (`gemini.google.com`). In the Enterprise build, administrators
may define up to 20 additional HTTPS chat hosts in managed policy; each exact origin must be
granted by the user in the options page. There is no entitlement to support for specific
applications, their continued availability, or compatibility with future changes to these
services.

(2) Google Chrome Desktop in a current stable version is officially supported; Microsoft Edge
version 111+ is checked on a best-effort basis. Mobile Chrome versions are not supported in this
version.

(3) Local AI-supported detection has increased memory and graphics requirements. Without WebGPU,
execution falls back to CPU/WASM and is noticeably slower. Pattern-only mode runs on any
supported Chrome system regardless of memory or GPU.

### § 4 Functionality and Known Limitations

(1) Detection of personal data is not complete and not error-free. It may miss sensitive content
(false negatives) and flag harmless content (false positives). The user is responsible for
reviewing the suggestions before every sending operation.

(2) Short names, ambiguous terms, code blocks, tables, and unusual formatting impair detection
quality. Detection quality varies by language and depends on browser, device memory, and WebGPU
support.

(3) The Software is triggered by paste operations and does not protect text typed directly into
the input field unless the optional, default-off Enterprise typing-review setting is enabled.
File/image drops, autofill, dictation, and programmatic inserts are not covered. Placeholder
restoration in model responses relies on local records and cannot fully represent every
rewording performed by the model.

(4) If accidental disclosure of personal data to an AI service may have serious legal, financial,
or safety consequences for the user, the Software must not be used as the sole protective
measure.

(5) Responsibility for lawful processing of personal data, in particular when using third-party
AI services, remains with the user.

### § 5 Classification Under the AI Act

(1) The Software is a local auxiliary tool for detecting personal data and, in the Provider's
assessment, is not a high-risk AI system within the meaning of Article 6 in conjunction with
Annex III of Regulation (EU) 2024/1689 (AI Act). The Provider does not place a general-purpose AI
model (GPAI) within the meaning of the AI Act on the market. This assessment is not legal advice
and not an assurance of AI Act conformity.

(2) If the user integrates the Software into the user's own systems or processing operations, the
user is responsible for the resulting classification and for compliance with any obligations
under the AI Act.

### § 6 Warranty and Quality

(1) The Software is provided in its present condition (“as is”) and without any assurance of a
particular quality, suitability for a particular purpose, completeness, accuracy, availability,
freedom from defects, or non-infringement. This corresponds to the warranty provision in Section
7 of the Apache 2.0 License.

(2) The Provider does not owe any update, maintenance, upkeep, further development, or support
of the Software and does not owe any particular availability. Any updates provided are voluntary.

(3) Public statements, project descriptions, or documentation do not constitute an agreement on
quality.

### § 7 Limitation of Liability

(1) The Provider is liable without limitation for damages arising from injury to life, body, or
health and for damages based on intent or gross negligence. Liability under the Product
Liability Act remains unaffected.

(2) In the event of simple negligence, the Provider is liable only for breach of a material
contractual obligation whose fulfillment is essential for proper performance of the contract and
on whose compliance the user may regularly rely. In this case, liability is limited to the
damage typically foreseeable at the time of provision.

(3) Otherwise, liability for simple negligence is excluded, in particular for indirect damages,
consequential damages, lost profits, data loss, business interruption, and damages resulting
from personal data not being detected or being detected incorrectly, to the extent permitted by
law.

(4) Mandatory statutory liability provisions, in particular for consumers, remain unaffected.

### § 8 Open Source and Third-Party Components

(1) The Software uses the upstream Privacy Guardrail project by DFKI under the Apache 2.0
License as well as other open source and third-party components (in particular ONNX Runtime Web
and the integrated NER model). The applicable license and copyright notices are listed in the
source code repository, in particular in the included license, NOTICE, and third-party notice
files, and must be observed by the user.

(2) Third-party components are governed exclusively by the respective license terms of their
rights holders. Any warranty or liability of the Provider for third-party components is excluded
to the extent permitted by law.

(3) The user is responsible for complying with third-party license terms when using, modifying,
or distributing the Software.

### § 9 Intellectual Property Rights and Pre-Existing Rights

(1) Pre-existing rights of the upstream author DFKI and third-party rights in the Software and
components used remain unaffected. Usage rights in the Software are granted exclusively to the
extent of the Apache 2.0 License; no further transfer of rights takes place.

(2) Trademarks, logos, and identifiers of DFKI are not licensed under the Apache 2.0 License (see
Section 6 of the Apache 2.0 License). The Provider does not use DFKI/DSA marks as product or
publisher branding for the Enterprise version; DFKI is named solely as factual attribution of
origin. Use of DFKI marks by the user requires the consent of the respective rights holder.

### § 10 Open Source Availability and Transparency

(1) The Software is open source. The user can view the source code, build the extension
independently, and verify the SHA-256 checksum of each release using the ZIP file attached to the
respective GitHub Release. Contributions, bug reports, and feedback are welcome via
https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets.

(2) If the user creates or provides a modified or redistributed version of the Software on the
basis of the Apache 2.0 License, this is done on the user's own responsibility.

### § 11 Duties and User Responsibility

(1) The user uses the Software on the user's own responsibility and at the user's own risk. The
user must in particular observe the limitations stated in § 4 and review the detection results
before sending.

(2) The user shall indemnify the Provider against third-party claims based on unlawful use, use
contrary to the intended purpose, or non-compliance with third-party license terms attributable
to the user, to the extent the user is responsible for this.

### § 12 Data Protection

(1) The Software processes pasted content exclusively locally on the user's device. No pasted
text is transmitted by the extension to a Provider server. The transformer model and placeholder
mapping are stored exclusively in local browser storage. There is no telemetry, no data
collection, no user account, and no tracking. Details are set out in the privacy policy:
https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/blob/main/PRIVACY.md.

(2) If the user uses the Software as part of the user's own processing operations, the user is the
controller within the meaning of the GDPR.

### § 13 Provision and Termination

(1) The Provider may discontinue provision of the Software at any time, change it, or adapt
individual functions. There is no entitlement to continued provision.

(2) Rights already granted under the Apache 2.0 License to a version obtained remain unaffected.

### § 14 Final Provisions

(1) Austrian law applies, excluding the UN Convention on Contracts for the International Sale of
Goods and the conflict-of-law rules of private international law. Mandatory consumer-protection
provisions of the country in which a user acting as a consumer has the user's habitual residence
remain unaffected.

(2) If the user is an entrepreneur within the meaning of the Austrian Commercial Code (UGB), the
exclusive place of jurisdiction for all disputes arising from the contractual relationship is
Vienna. For all other users, the statutory place of jurisdiction applies.

(3) Should individual provisions of these Terms of Use be or become invalid or unenforceable, the
validity of the remaining provisions remains unaffected. The statutory provision shall apply in
place of the invalid or unenforceable provision.

(4) The German version of these Terms of Use is authoritative.

### Provider

Andreas Nahrgang
Delugstraße 9/4/4
1190 Wien, Austria
Email: andreas.nahrgang@gmail.com

Impressum / Legal notice (§ 5 DDG): https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/blob/main/IMPRESSUM.md

Privacy policy: https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/blob/main/PRIVACY.md

Source code & releases: https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets
