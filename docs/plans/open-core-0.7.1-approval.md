<!-- doc-face: internal -->
# Entscheidungsvorlage: 0.7.1 als Apache-2.0-Hotfix oder direkt als Open-Core-Lizenzvariante?

Datum: 2027-01-01
Status: **ENTSCHEIDUNGSVORLAGE / NICHT UMGESETZT**
Bezug: [`open-core-variant-a-approval.md`](open-core-variant-a-approval.md)
CWS-Item: `ebpchenpepepljlgohbjljiiaddmhkbm` (`ai browser protect` 0.7.0, abgelehnt)

## 1. Kurzentscheidung

**Empfehlung des Principal Reviewers: Option A.**

Die technische Ablehnung durch Google (`Blue Argon` / `FZSL`: extern gehosteter Code in
`offscreen/offscreen.js`) wird zuerst mit **0.7.1 als Apache-2.0-Hotfix** behoben. Die
Open-Core-/Metalama-Lizenzvariante wird als **0.8.0** vorbereitet und erst nach der
CWS-Freigabe von 0.7.1 eingereicht.

Eine 0.7.1, die gleichzeitig die neue Lizenzvariante einführt, ist rechtlich und
prozessual möglich, aber **nicht empfohlen**:

- 0.7.1 ist ein Patch auf bestehendem, bereits unter Apache-2.0 veröffentlichtem Code.
  Bestehender Code und die bereits in 0.7.0 enthaltenen Funktionen können nicht
  rückwirkend proprietary werden.
- Die Lizenzänderung löst den CWS-Verstoß nicht; sie erhöht Review-, Claim- und
  Vertragsrisiken und verzögert die Wiederfreigabe.
- Eine neue Lizenz braucht klar abgegrenzten, neu geschaffenen Code (z. B. neue
  `enterprise/`-Module), neue Rechtstexte, Lizenzgate, SBOM-Trennung, Website-/
  Listing-Anpassung und rechtliche Prüfung. Das ist ein Minor-Release (0.8.0), kein
  Hotfix-Patch.

## 2. Was bei 0.7.1 zwingend zu ändern ist (Apache-2.0-Hotfix)

| Nr. | Maßnahme | Betroffene Stellen | Nachweis |
| --- | --- | --- | --- |
| H1 | CDN-Fallback aus `@huggingface/transformers` beim Build entfernen | `node_modules/@huggingface/transformers/dist/transformers.web.js` (und `.js` falls gebündelt); Webpack-Preloader in `webpack.config.js` / `scripts/` | `dist/offscreen/offscreen.js` enthält weder `cdn.jsdelivr.net` noch `onnxruntime-web@` |
| H2 | Lokale Runtime-Pfade fail-closed erzwingen | `src/offscreen/ner/environment.ts`: `wasmPaths` lokal setzen; kein Modell-/Runtime-Load ohne gesetzte lokale Pfade | Unit-/Build-Test: lokale `chrome.runtime.getURL('vendor/onnxruntime-web/...')`-Pfade; `allowRemoteModels=false` |
| H3 | Statischen External-Code-Guard ergänzen | `scripts/extension-packaging.js` (z. B. Erweiterung von `ForbidDynamicCodePlugin`) | Build bricht bei `cdn.jsdelivr.net`, `unpkg.com`, `cdnjs.cloudflare.com`, `esm.sh` in emittierten `.js`/`.mjs`-Assets ab |
| H4 | Regressionstest | `tests/scripts/` / `tests/offscreen/` | Test prüft transformierten Transformers-Block und Scan von `dist` mit 0 Treffern |
| H5 | Version und Artefakt neu bauen | `package.json`, `package-lock.json` (0.7.1), Version-/Store-Doku, `manifest`-Version aus Build | `npm run build:ext:enterprise`; Manifest `ai browser protect`, Version `0.7.1`; keyless |
| H6 | Keyless CWS-ZIP neu erzeugen | `npm run package:cws:enterprise` bzw. `package:release:enterprise` | Neue `release/ai-browser-protect-enterprise-0.7.1-cws.zip`; Manifest ohne `key`; keine CDN-Referenz; Checksumme |
| H7 | Im bestehenden CWS-Item neu einreichen | Dashboard-Item `ebpchenpepepljlgohbjljiiaddmhkbm` | 0.7.0 bleibt als abgelehnte Version stehen; 0.7.1 als neues Paket hochladen, Store-Eintrag/Datenschutz prüfen, erneut einreichen |
| H8 | Keine Lizenzänderung in 0.7.1 | `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES`, README/Website/Listing bleiben Apache-2.0 | Keine widersprüchlichen Open-Source-Claims im CWS-Listing |

### Technischer Kern (H1)

Die Ursache liegt in `@huggingface/transformers@4.2.0`, `transformers.web.js`:
Beim Import setzt ONNX Runtime Web `wasmPaths` auf
`https://cdn.jsdelivr.net/npm/onnxruntime-web@${version}/dist/...`, falls die
Pfade noch nicht gesetzt sind. Der spätere Aufruf
`configureTransformersEnvironment()` in `src/offscreen/ner/environment.ts` setzt
zwar die lokalen `vendor/onnxruntime-web/...`-Pfade, doch die CDN-URL bleibt als
Literal im gebündelten `offscreen/offscreen.js` und löst die MV3-Regel aus.

Der Build muss den CDN-Zweig **entfernen oder durch einen fail-closed Fehler
ersetzen**; edits in `node_modules/` sind nicht reproduzierbar, daher Webpack-
Preloader/Transform + Test + Guard. Kein `eval`, kein `new Function`, kein
Remote-Load.

## 3. Option B: 0.7.1 direkt mit neuer Open-Core-Lizenz

Wenn der Owner 0.7.1 ausdrücklich als Open-Core-Release einreichen will, ist
zusätzlich zu H1–H8 erforderlich:

### Rechtlich / organisatorisch

| Nr. | Aufgabe | Warum / Risiko |
| --- | --- | --- |
| L1 | Bestandsaufnahme der Urheberrechte je Datei/Modul | DFKI-Anteile und Apache-2.0-Code dürfen nicht relicensed werden; nur eigene, neue, trennbare Module können neue Lizenz tragen |
| L2 | Harte Grenze definieren: was bleibt Apache-2.0, was wird neu commercial | 0.7.0-Funktionen (Detection, Overlay, Site-Adapter, Vault, lokales Audit, Managed Policy, Native Host, Company Rules) bleiben Apache-2.0; keine Paywall für Bestandsfunktionen |
| L3 | Neue `enterprise/`-Module tatsächlich neu schreiben | Ohne neuen Code gibt es nichts, worauf die neue Lizenz sinnvoll angewendet werden kann; 0.7.1 wäre dann nur ein irreführender Lizenzwechsel |
| L4 | EULA/Commercial License, NOTICE, THIRD_PARTY_NOTICES, SPDX/Header, CLA/DCO, DPA/SLA/Exportkontrolle | Anwaltliche Prüfung; keine fremde Lizenz kopieren; Apache-2.0-Pflichten und DFKI-Attribution erhalten |
| L5 | Offline-Lizenzgate (Ed25519-Token, kein Telemetrie-Zwang) | Kein Server-/Datenschutzproblem; muss ohne paid feature dennoch Core-Funktion lassen; Missbrauchsschutz dokumentieren |
| L6 | CWS-/Website-/Listing-Claims anpassen | „Open Source“ darf nicht pauschal für kommerzielle Module behauptet werden; EULA-/Preis-/Editions-Transparenz; keine Änderung am alten 0.7.0-Listing mitten im Review |
| L7 | SBOM-/Build-Trennung | Community- und Enterprise-Module getrennt ausweisen; Lizenzmetadaten je Komponente; getrennte Artefakte/Flags |

### Technisch / Release

| Nr. | Aufgabe |
| --- | --- |
| T1 | Edition-Flags und Build-Grenze (Community Core ohne Enterprise-Module baubar) |
| T2 | Lizenzprüfung beim Start und in Enterprise-Modulen (fail-closed, offline) |
| T3 | Tests: Core ohne Lizenz voll funktionsfähig; Enterprise ohne gültige Lizenz deaktiviert; kein Netzwerkzwang |
| T4 | SBOM-Report erweitern (Community Apache vs. Enterprise commercial) |
| T5 | Version **0.8.0** statt 0.7.1 erwägen: Lizenzmodell + neue Module sind Minor-Change; 0.7.1 sollte Patch bleiben |
| T6 | Neue keyless ZIP bauen, im bestehenden CWS-Item einreichen; bei abgelehntem 0.7.0 ist eine neue Version nötig |

### Warum Option B für 0.7.1 nicht empfohlen ist

- **Kein Retro-Recht:** Wer 0.7.0 erhalten hat, behält Apache-2.0-Rechte an 0.7.0;
  eine 0.7.1-Lizenz kann das nicht rückgängig machen.
- **Kein CWS-Fix:** Google hat wegen externem Code abgelehnt, nicht wegen der Lizenz.
  Die Lizenzänderung ist zusätzlicher Scope und kann neue Rückfragen auslösen.
- **Kein neuer proprietärer Inhalt in einem Hotfix:** Ein reiner Bugfix hat keinen
  sauberen neuen `enterprise/`-Modulbestand; ein „Lizenzwechsel“ würde bestehende
  Funktionen betreffen und wäre rechtlich/kommunikativ angreifbar.
- **Review-Dauer:** Jede Änderung an 0.7.1 muss erneut geprüft werden; ein
  0.7.1-Hotfix ist schneller und risikoärmer.

## 4. Vergleich der Optionen

| Kriterium | Option A: 0.7.1 Apache-Hotfix, 0.8.0 Open-Core | Option B: 0.7.1 sofort Open-Core |
| --- | --- | --- |
| CWS-Wiederfreigabe | schnell, nur technischer Fix | langsamer, zusätzlicher Scope/Claim-Risiko |
| Rechtssicherheit | hoch, Apache-2.0 bleibt konsistent | hohes Risiko ohne neue Module/Anwalt |
| Bestehende 0.7.0-Funktionen | bleiben frei/Apache | dürfen nicht paywalled werden; Abgrenzung schwierig |
| Aufwand | Build-Fix + Tests + Zip + Upload | zusätzlich Rechtsprüfung, neue Module, Lizenzgate, EULA, Website/CWS |
| Empfehlung | **Ja** | Nein für 0.7.1; nur als 0.8.0 |

## 5. Abnahme-Gates

| Gate | Entscheidung / Nachweis | Owner |
| --- | --- | --- |
| G0 | Option A oder B freigeben; 0.7.0 bleibt unverändert als abgelehnte Version | Owner |
| G1 | H1–H4 technisch umgesetzt und getestet: kein CDN-String, kein externer Code, lokale WASM-Pfade | Dev |
| G2 | H5–H6: 0.7.1 gebaut, Manifest keyless, Checksumme, Store-Artefakt in `STORE_UPLOAD_ONLY` | Dev/Owner |
| G3 | CWS-Item `ebpchenpepepljlgohbjljiiaddmhkbm`: 0.7.1 hochladen; 0.7.0-Historie erhalten; kein 0.7.0-Reupload | Owner |
| G4 (nur Option B) | L1–L7 + T1–T6 vollständig, Anwalt freigegeben, neue `enterprise/`-Module vorhanden | Owner/Legal |
| G5 | Optionale Appeal-Entscheidung nach Upload; Appeal nur mit korrigiertem Paket, nie mit unverändertem 0.7.0 | Owner |

## 6. Offene Entscheidungen für den Owner

1. **Option A (empfohlen):** 0.7.1 Apache-2.0-Hotfix jetzt; Open-Core erst 0.8.0.
2. **Option B:** 0.7.1 sofort mit neuer Lizenz — dann zuerst klären, welche **neuen**
   `enterprise/`-Module in 0.7.1 enthalten sein sollen und ob Anwalt EULA/Lizenzgrenze
   freigibt. Ohne neue Module ist Option B nicht vertretbar.
3. Falls Option B gewählt wird: soll die Version aus Konsistenzgründen **0.8.0**
   heißen? (Empfehlung: ja.)
4. Wer trägt Lizenz-/Support-/SLA-/Exportkontrolltexte und Preise? (Anwalt/Steuerberater
   einbeziehen; dies ist keine Rechtsberatung.)
5. Soll die Website/Listing sofort auf Open-Core umgestellt werden? (Nur nach
   Rechtsprüfung und nur bei Option B; 0.7.0/0.7.1-Listing bleibt sonst unverändert.)

## 7. Explizite Nicht-Behauptungen

- Keine Rechtsberatung; EULA/Lizenztexte müssen anwaltlich geprüft werden.
- Keine rückwirkende Änderung der Apache-2.0-Rechte an 0.7.0 oder bereits verteiltem Code.
- Keine Kopie fremder Lizenztexte (Metalama/Metabase) ohne Prüfung und Genehmigung.
- Keine Änderung am CWS-Listing oder der eingereichten 0.7.0-Version mitten im Review.
