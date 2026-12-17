<!-- doc-face: external -->
# Vorstandsskill — Installationsanleitung für Partner

Diese Anleitung beschreibt, wie Sie den Vorstandsskill auf Ihrem Rechner einrichten.
Der Skill hilft dabei, Management-Dokumente zu schreiben: Executive Summaries,
Kurzberichte für die Geschäftsführung, Übersichten über Produktvarianten,
Partner-Leitfäden. Er schreibt in einfacher Sprache, hält Produktnamen unverändert
und verlangt für jede Zahl und jede Statusangabe eine Quelle aus dem Repository,
zu dem Sie arbeiten.

## Was Sie bekommen

Ein Verzeichnis `vorstandsskill` mit:

- `SKILL.md` — die Arbeitsanweisung für den Agenten,
- `references/` — Sprachregeln, Belegregeln, Dokumenttypen, Hinweise zur
  Zusammenarbeit mit verschiedenen Agenten,
- `assets/` — ein Beispiel für ein fertiges Dokument,
- `evals/` — Testfälle und Erwartungen für die eigene Qualitätsprüfung.

Dazu kommen die Lizenz (`LICENSE`), der Herkunftsnachweis (`NOTICE`) und die
Prüfsummenliste (`SHA256SUMS`).

## Installation (Variante Paket)

1. Prüfen Sie die Prüfsumme des Pakets:

   ```bash
   shasum -a 256 vorstandsskill-v1.0.0.tar.gz
   ```

   Der Wert muss mit der Angabe in Ihrer Übergabemail übereinstimmen.

2. Entpacken Sie das Paket:

   ```bash
   tar -xzf vorstandsskill-v1.0.0.tar.gz
   ```

3. Legen Sie den Ordner an der Stelle ab, an der Ihr Agent Skills sucht:

   ```bash
   mkdir -p ~/.agents/skills
   cp -R vorstandsskill ~/.agents/skills/
   ```

4. Verlinken Sie den Ordner auf die Agenten, die Sie nutzen:

   ```bash
   ln -s ~/.agents/skills/vorstandsskill ~/.claude/skills/vorstandsskill
   ln -s ~/.agents/skills/vorstandsskill ~/.config/opencode/skills/vorstandsskill
   ```

5. Starten Sie die Sitzung Ihres Agenten neu.

## Installation (Variante Repository)

Wenn Sie Lesezugriff auf das Repository erhalten haben, können Sie statt des Pakets
klonen. Pinne Sie die Version, damit alle Beteiligten dieselbe Grundlage nutzen:

```bash
git clone --branch v1.0.0 https://github.com/andreasnahrgang/vorstandsskill.git ~/src/vorstandsskill
mkdir -p ~/.agents/skills
cp -R ~/src/vorstandsskill/skills/vorstandsskill ~/.agents/skills/
ln -s ~/.agents/skills/vorstandsskill ~/.claude/skills/vorstandsskill
ln -s ~/.agents/skills/vorstandsskill ~/.config/opencode/skills/vorstandsskill
```

## Erster Test

Bitten Sie Ihren Agenten um ein kurzes Dokument, zum Beispiel:

> Schreibe eine halbe Seite für die Vertriebsunterlage: welche unserer Produkte
> was können, welcher Vorteil entsteht, wer nutzt sie. Nutze nur die Fakten aus
> diesem Repository und gib die Quelle zu jeder Angabe an.

Wenn der Agent nach Fakten fragt, geben Sie ihm das Repository oder die Dateien,
aus denen er arbeiten soll. Der Skill arbeitet ausschließlich mit den Fakten, die
Sie ihm geben, und erfindet keine Zahlen.

## Update

Neue Versionen liefern wir als Paket mit neuer Prüfsumme. Gehen Sie wie bei der
Installation vor und ersetzen Sie den Ordner `~/.agents/skills/vorstandsskill`.

## Wichtige Hinweise

- Der Skill arbeitet offline auf Ihrem Rechner und sendet nichts an Dritte. Er
  braucht keine Zugangsdaten und keine Freischaltung im Netz.
- Jede Zahl, jedes Datum und jeder Status muss auf eine Quelle im Repository
  zurückgeführt werden können. Fehlt eine Quelle, wird die Aussage nicht getroffen.
- Der Skill ändert keine Dateien in Ihrem Repository. Das fertige Dokument legen
  Sie selbst ab, zum Beispiel unter `docs/management/`.
- Enthalten sind nur Arbeitsanweisungen und Beispieltexte. Ihre Inhalte, Ihre
  Kunden- und Projektdaten sowie Ihre Zugangsdaten sind nicht Teil des Pakets.

## Fragen

Für Rückfragen zur Installation, zu neuen Versionen oder zur Freigabe weiterer
Personen wenden Sie sich bitte an die Ansprechperson, die Ihnen das Paket
übergeben hat. Für inhaltliche Fragen zum Skill ist die gleiche Ansprechperson
die richtige Adresse.

## Lizenz

Der Skill wird unter der Apache-Lizenz 2.0 weitergegeben. Die Lizenz und der
Herkunftsnachweis (`NOTICE`) liegen dem Paket bei und müssen bei Weitergabe
mitgegeben werden. Änderungen am Skill sind zulässig; benennen Sie Ihre geänderte
Fassung dann als solche.
