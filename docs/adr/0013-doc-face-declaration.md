<!-- doc-face: evidence -->
# Doc Faces: jede Dokumentationsdatei deklariert, wie sie extern genutzt werden darf

- **Status:** Angenommen — 2026-12-07
- **Datum:** 2026-12-07
- **Feature:** Repository-Prozess
- **Ersetzt:** keines (erweitert den Claim-Wort-Guard über `docs/release/**` hinaus)

## Kontext

Der Claim-Wort-Guard in `scripts/check-docs.js` war ortsbasiert: Eine Präfix-
liste (`README.md`, öffentliche Root-Dateien, `docs/user/`, `docs/release/`,
`docs/developer/`) wurde auf verbotene Claims gescannt und eine Ausschlussliste
(`docs/status/`, `docs/adr/`, `docs/security/`) übersprungen. Das Verzeichnis
war ein Proxy für „extern zitierbar“, und der Proxy brach:

1. Am 2026-12-07 landeten zwei Planungsdokumente in `docs/plans/`, deren Titel
   Wörter enthalten, die als Claims verboten sind („DLP-Integration“,
   „ISO-Zertifizierung“). CI war grün, weil `docs/plans/` in keiner der beiden
   Listen stand — eine stille Durchreichzone. Die Dateien umzubenennen würde die
   159 Issue-Bodies brechen, die sie per lokalem Pfad zitieren, und das README-Mapping.
2. Übergabe-Checklisten pro Lane („das Wortliste vor dem Commit über deine Dateien laufen lassen“)
   sind Symptombehandlung: Jede Lane muss sie für jede Datei neu erinnern, und der
   Merge `#261` vom 2026-12-07 zeigte, dass Commits einer parallelen Lane auf einem Branch ritten,
   den die reviewende Lane nie gelesen hatte.

Die ausgeschlossenen Verzeichnisse waren unterdessen nie *intern*: Das README verlinkt
das Threat Model, den DPIA-Entwurf, das Lizenz-ADR und die Claim-Matrix
bewusst. Sie sind öffentliche Evidenz, die absichtlich über falsche oder
geplante Claims diskutiert; was sie von Marketingtext trennt, ist, dass sie
keine Claim-Oberfläche sind, nicht dass sie geheim sind.

## Entscheidung

1. **Jede `.md`-Datei unter `docs/` deklariert ihr Face in Zeile 1:**
   `<!-- doc-face: external -->`, `<!-- doc-face: evidence -->` oder
   `<!-- doc-face: internal -->`. Eine Datei ohne Deklaration lässt
   `npm run check:docs` fehlschlagen.
2. **Faces:**
   - *external* — Claim-Oberfläche. Der Verbotene-Claim-Wort-Guard (mit der
     bestehenden Negations-Toleranz) gilt.
   - *evidence* — öffentlich verlinkbares Begleitmaterial (Threat Models,
     ADRs, Security-Analysen, die Claim-Matrix). Vom Wort-Guard ausgenommen,
     weil es absichtlich Claims diskutiert; nie als Marketing zitierbar.
   - *internal* — Arbeitsdokumente (Pläne, Strategie, Management-Notizen).
     Kein Wort-Guard, aber **kein externes oder Evidence-Dokument darf auf
     eines verlinken**: Die Referenz ist das, was einen Claim leakt, also lässt der Link CI fehlschlagen.
3. **Faces per Definition, kein Marker nötig:** `docs/release/**` und die
   öffentlichen Root-Dateien (`README.md`, `CHANGELOG.md`, `PRIVACY.md`,
   `SECURITY.md`, `TERMS.md`, `TEST_REPORT.md`) sind external. Ein expliziter
   Marker auf ihnen gewinnt.
4. **Guard-Umfang ist das Repository** (`git ls-files --cached --others
   --exclude-standard`): getrackte Dateien plus untracked-but-not-ignored.
   Gitignorierte Scratch-Dateien (die Top-Level-`docs/*.md`-Ignore-Regel) sind
   kein Repo-Inhalt. Eine untracked `.md` wird im Working Tree geprüft, also muss ihre
   Lane ein Face deklarieren, bevor ihr Pull Request grün werden kann.
5. **Zonen-Leitlinie für neue Dateien** (der Marker entscheidet weiterhin): `docs/user/`
   und `docs/developer/` werden als external erwartet; `docs/adr/` und
   `docs/security/` als evidence; `docs/plans/`, `docs/strategy/`
   und `docs/management/` als internal; `docs/status/` ist gemischt —
   Status-Aufzeichnungen sind evidence, deutsche Arbeitsdokumente internal — daher
   deklariert jede Datei dort explizit.
6. **Markdown-Dateien außerhalb des Face-Systems** (verschachtelte Tool-READMEs wie
   `native-messaging-host/README.md`) behalten ihre aktuelle Behandlung. Benannte
   Grenze: erneut prüfen, falls eine zu Marketingtext wird.
7. **Untracked-Hygiene:** untracked Dateien sind Arbeit in Arbeit, kein
   Archiv: Am Ende einer Session wird jede mit einem Face abgelegt, in ein
   Issue/ADR umgewandelt oder gelöscht.

## Konsequenzen

- Die Übergabe-Checkliste pro Lane wird obsolet: Deklaration, Wort-
  Guard und Referenzdisziplin sind mechanisch.
- Die `docs/plans/`-Dateien behalten ihre Dateinamen; die 159 Issue-Body-Zitationen
  bleiben stabil. Sie tragen das internal-Face plus einen sichtbaren Satz,
  der feststellt, dass ihr Vokabular Ziele beschreibt, nicht den Produktzustand.
- Ein Face ist ein Claim-Disziplin-Label, keine Zugriffskontrolle: Ein öffentliches
  Repository liefert die Bytes weiterhin aus. Internal heißt „nie extern
  als Claim zitieren“, erzwungen durch die Referenzregel; evidence heißt „öffentlich
  verlinkbar, nie als Marketingtext“, erzwungen durch den Wort-Guard.
- Der Wort-Guard erhält `CHANGELOG.md` als externe Claim-Oberfläche; die früheren
  `docs/status/`, `docs/adr/`, `docs/security/`-Ausschlüsse werden Evidence-
  Faces und bewahren ihre Rolle, während sie deklarativ werden.
- `check:docs` bleibt O(files) ohne neue Abhängigkeiten; ein `git ls-files`-
  Aufruf ersetzt den Dateisystem-Umfang durch den Repository-Umfang.
