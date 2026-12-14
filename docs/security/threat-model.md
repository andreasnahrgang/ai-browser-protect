<!-- doc-face: evidence -->
# Threat Model

Privacy Guardrail ist eine Public-Beta-Chrome-Extension für lokale, assistive PII-Prüfung, bevor Text in unterstützte LLM-Chat-Apps eingefügt wird. Dieses Dokument beschreibt die beabsichtigte Sicherheits- und Datenschutzgrenze für den öffentlichen Quellcode unter `git@github.com:dfki-dsa/pii-guardrail-browser-extension.git`.

## Assets

Die Extension verarbeitet:

- Clipboard-Text, der in unterstützte Chat-Eingaben eingefügt wird.
- Erkannte Entity-Spans und Kategorie-Labels.
- Platzhalter-Maps, die sensiblen Text durch stabile Platzhalter ersetzen.
- Identity-Vault-Datensätze für konsistente lokale Platzhalter-Wiederherstellung.
- Lokale Einstellungen, Allow-/Block-Listen, Local-AI-Zustand und Feedback-/Korrektur-Datensätze, wenn aktiviert.
- Paketiertes WASM, ONNX Runtime Web und lokale Modell-Assets.

Diese Assets sollten im Browser-Profil bleiben, es sei denn der Nutzer exportiert oder teilt bewusst bereinigte Informationen außerhalb der Extension.

## Vertrauensgrenzen

### Extension-Seiten

Popup, Options-Seite, Background-Service-Worker und Offscreen-Dokument laufen als Extension-Seiten. Sie können Extension-Storage und Message Passing nutzen. Extension-Seiten dürfen ohne neues Privacy- und Security-Review keine Telemetrie, Analytics, automatischen Crash-Upload, Remote-Feedback-Upload oder Remote-Modell-Inferenz hinzufügen.

### Content Scripts

Content Scripts laufen auf den unterstützten Beta-Seiten:

- `chatgpt.com`
- `chat.openai.com`
- `claude.ai`
- `gemini.google.com`

Sie sollten die Interaktion auf unterstütztes Chat-UI-Verhalten beschränken, das für Paste-Interception, Review-Anzeige, Platzhalter-Einfügung, Seitenstatus und Wiederherstellung wo unterstützt nötig ist.

### Page-Context-Script

Der Clipboard-Interceptor enthält wo nötig ein Page-World-Script, um Paste-Verhalten zu beobachten. Behandle diese Grenze als dem Seitenverhalten ausgesetzt: nur die minimal nötigen Daten übergeben, Nachrichten validieren und page-gelieferten Zustand nicht für Sicherheitsentscheidungen vertrauen.

### Lokale Modell-Runtime

Transformer-NER läuft lokal mit paketierten Modell- und ONNX-Runtime-Web-Assets. Das Release-Paket sollte reviewte lokale Assets enthalten. Runtime-Code darf kein Remote-Modell holen oder Modell-Eingaben an einen Remote-Dienst senden.

## Bedrohungen im Geltungsbereich

- Versehentlicher Upload eingefügten Texts, von Prompts, Responses, erkannten Entities, Identity Maps, Vault-Daten, Feedback-Logs oder Modell-Eingaben.
- Zu breite Extension-Berechtigungen oder Host-Zugriff.
- Verhalten auf nicht unterstützten Seiten, das mit dem Schutz der unterstützten Beta verwechselt wird.
- Stille Local-AI-Degradation, die Nutzer mit schwächerer Erkennung ohne klaren Zustand zurücklässt.
- Unsichere öffentliche Issue-Reports mit echten personenbezogenen Daten, Secrets, Prompts, Responses oder privaten Dokumenten.
- Supply-Chain- und Lizenzrisiko durch gebündelte Modell-/Runtime-Assets.
- Storage-Exponierung der Extension durch Kompromittierung des Browser-Profils oder der lokalen Maschine.

## Nicht-Ziele

Privacy Guardrail behauptet nicht:

- jede Offenlegung sensibler Daten zu verhindern.
- rechtliche oder regulatorische Compliance zu liefern.
- gegen einen kompromittierten Browser, ein kompromittiertes Betriebssystem, Chrome-Profil oder eine bösartige Extension mit breiteren Berechtigungen zu schützen.
- Inhalte zu schützen, nachdem der Nutzer sie an eine Drittseite gesendet hat.
- generische/Custom-Seiten in der ersten öffentlichen Beta zu unterstützen.
- organisatorische Data-Loss-Prevention-Kontrollen zu ersetzen.

## Kontrollen

- Lokale deterministische Erkennung läuft über die gebündelte Rust/WASM-Engine.
- Lokale Transformer-Erkennung nutzt paketierte Assets, wenn verfügbar.
- Der Support-Umfang der öffentlichen Beta ist auf Chrome Desktop Stable und die oben gelisteten unterstützten Seiten begrenzt.
- Öffentliche Docs und Issue-Templates verlangen synthetische oder bereinigte Beispiele.
- Sensible Security-/Privacy-Reports laufen über `SECURITY.md`.
- Generierte Modell-Assets, lokale Modellquellen, lokale Test-Korpora und private Planungsdokumente sind von Git ausgeschlossen.
- Release-Validierung muss Permission-Review, Source-Boundary-Review, modellfreie Checks, strikte Modell-Asset-Checks, manuelle Site-Smoke-Tests und Package-Review umfassen.

## Verbleibende Beta-Risiken

- Die Erkennung kann sensiblen Inhalt verfehlen oder harmlosen Inhalt flaggen.
- Unterstützte Seiten können ihr DOM oder Paste-Verhalten ohne Ankündigung ändern.
- Local AI kann auf manchen Systemen nicht verfügbar sein oder auf langsamere CPU/WASM-Ausführung zurückfallen.
- Lokaler Storage bleibt im Browser-Profil, bis der Nutzer ihn löscht oder die Extension ihn entfernt.
- Modell-/Runtime-Abhängigkeiten können vor jedem öffentlichen Release ein erneutes Lizenz- und Provenance-Review erfordern.
- Ein manueller Chrome-Web-Store-Upload kann das falsche Artefakt wählen, wenn die Paket-Checksumme nicht gegen das GitHub-Pre-Release geprüft wird.
