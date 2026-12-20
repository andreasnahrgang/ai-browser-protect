<!-- doc-face: internal -->

# Vorstandsskill an ausgewählte Geschäftspartner freigeben — Schritt-für-Schritt-Plan

Stand: 17. Dezember 2026 · Bezug: Skill-Repo `andreasnahrgang/vorstandsskill` (privat),
Commits `9a62ad8` und `d24ecba` sowie `81e18fc` (Grafik-Fähigkeit) und `0193b02` (SVG-Label-Check, sechste Eval), Lizenz Apache-2.0 mit `NOTICE`.

## 0. Kurzfassung

Das Repo ist privat. Ein privates Repo allein gibt Partnern aber keinen Weg daran,
also braucht es eine bewusste Übergabeform. Drei Varianten sind möglich:

| Variante | Partner brauchen | Aufwand je Partner | Widerruf |
|---|---|---|---|
| **C — Paket** (Empfehlung) | nur die Skill-Dateien | ca. 30 min nach dem ersten Mal | organisatorisch (Rücknahme des Pakets) |
| **A — Repo-Zugang** | GitHub-Konto mit Leserecht | ca. 30 min | technisch (Entzug der Rechte) |
| **B — Team in der Org** | GitHub-Konto + Teammitgliedschaft | ca. 15 min (nach einmaligem Aufbau) | technisch (Teammitgliedschaft entfernen) |

Empfehlung: mit **Variante C** starten. Der Skill ist ein Ordner mit Textdateien;
Partner brauchen für den ersten Start kein GitHub-Konto und kein Repo-Zugang. Updates
laufen als neues Paket mit neuer Prüfsumme. Variante A oder B nur für Partner, die
den Skill selbst aktualisieren wollen.

## 1. Ausgangslage (belegt)

- Skill-Repo: privat, Commits `9a62ad8` (Erststand), `d24ecba` (Längen-Regel,
  DFKI-freie Testfixtures), `81e18fc` (Grafik-Fähigkeit) und `0193b02`
  (SVG-Label-Check, sechste Eval). Noch kein Versions-Tag vorhanden.
- Lizenz Apache-2.0, `NOTICE` mit Herkunftsangabe; Name und Logo „Privacy Guardrail"
  sind nicht Teil der Lizenz (siehe `NOTICE`).
- Lokale Installation: `~/.agents/skills/vorstandsskill` plus Symlink nach
  `~/.claude/skills/` und `~/.config/opencode/skills/`.
- Organisation `AI-Protect` existiert und enthält weitere private Repos. Die Rolle
  des Nutzers dort ist `member`; Team- und Rechteverwaltung (Variante B) braucht
  Owner- oder Adminrechte dieser Organisation.

## 2. Entscheidungen vor dem ersten Schritt

| Nr. | Frage | Vorgabe |
|---|---|---|
| D1 | Welche Variante? | C (Paket), A oder B |
| D2 | Welche Partner, welche Personen? | Liste mit Firma, Name, GitHub-Handle (nur für A/B), E-Mail |
| D3 | Welche Version wird freigegeben? | Tag `v1.0.0` auf Commit `c419e36` (2026-12-20) |
| D4 | Wer packt und übergibt? | eine Person, dokumentierte Übergabe |
| D5 | Vertraulichkeit | NDA je Partner, keine Weitergabe an Dritte, keine Nutzung von Produktname oder Logo |

## 3. Variante C — Paketübergabe (empfohlen), neun Schritte

**S1 Partnerliste und NDA.** Je Partner eine Zeile: Firma, Person, Rolle, E-Mail,
Datum des NDA. Ablage: `docs/management/vorstandsskill-partner-freigaben.md` (intern).

**S2 Version festschreiben.** Erledigt am 2026-12-20: Tag `v1.0.0` liegt auf Commit `c419e36` (nach NOTICE-Korrektur und SVG-Fix der Beispiel-Grafik verschoben; kein Partner hatte ein früheres Tag) und ist gepusht. Für künftige Versionen:

```bash
git -C ~/Github/vorstandsskill tag -a <version> <commit> -m "Vorstandsskill <version>"
git -C ~/Github/vorstandsskill push origin main --tags
```

**S3 Paket bauen** (nur die freigegebenen Teile, keine fremden Dateien):

```bash
cd ~/Github/vorstandsskill
rm -rf /tmp/vorstandsskill-paket && mkdir -p /tmp/vorstandsskill-paket/vorstandsskill
cp -R skills/vorstandsskill/. /tmp/vorstandsskill-paket/vorstandsskill/
cp LICENSE NOTICE /tmp/vorstandsskill-paket/
cp docs/management/vorstandsskill-partner-installationsanleitung.md \
   /tmp/vorstandsskill-paket/ANLEITUNG.md   # siehe Schritt S5
cd /tmp/vorstandsskill-paket && shasum -a 256 -c SHA256SUMS 2>/dev/null
find . -type f | sort | xargs shasum -a 256 > SHA256SUMS
tar -czf ~/Downloads/vorstandsskill-v1.0.0-<partner>.tar.gz vorstandsskill LICENSE NOTICE ANLEITUNG.md SHA256SUMS
shasum -a 256 ~/Downloads/vorstandsskill-v1.0.0-<partner>.tar.gz
```

**S4 Paket prüfen.** Vier Kontrollen, alle ohne Sonderwissen:
1. `tar -tzf` zeigt nur `vorstandsskill/`, `LICENSE`, `NOTICE`, `ANLEITUNG.md`, `SHA256SUMS`.
2. Kein Kundenname, keine interne Kennzahl, kein Produktname „Privacy Guardrail",
   kein DFKI-Logo im Paket (Namen in `SKILL.md` und `references/` prüfen).
3. `NOTICE` und `LICENSE` liegen bei; der Skill nennt keine internen Pfade des
   Produkt-Repos.
4. Prüfsumme aus Schritt S3 notiert und mit der des Empfängers verglichen.

**S5 Anleitung beilegen.** `docs/management/vorstandsskill-partner-installationsanleitung.md`
(extern, ohne interne Hinweise) ist der Text, den der Partner bekommt.

**S6 Übergabe.** Über den vereinbarten Kanal, Prüfsumme mitschicken, Empfang mit
Name, Datum und Prüfsumme quittieren lassen. Die Quittung gehört in die Freigabeliste.

**S7 Test beim Partner.** Partner installiert nach Anleitung und stellt eine
Beispielanfrage. Rückmeldung: funktioniert die Installation, sind die Fachbegriffe
in der Anleitung verständlich.

**S8 Update.** Neue Version → neues Paket mit neuer Prüfsumme; alte Pakete in der
Freigabeliste als „ersetzt" markieren. Partner müssen nicht selbst aktualisieren.

**S9 Widerruf.** Rücknahme des Pakets vereinbaren, Prüfsumme dokumentieren. Für
Partner mit Repo-Zugang zusätzlich Schritt A4.

## 4. Variante A — Leserecht auf dem privaten Repo (kein Org-Admin nötig)

**A1 Einladung je Person** (nur Personen mit GitHub-Konto):

```bash
gh api -X PUT repos/andreasnahrgang/vorstandsskill/collaborators/<github-handle> \
  -f permission=read
```

GitHub schickt die Einladung per E-Mail; die Einladung wird erst mit Annahme wirksam.

**A2 Installation beim Partner auf eine Version pinnen** (in der Anleitung):

```bash
git clone --branch v1.0.0 https://github.com/andreasnahrgang/vorstandsskill.git ~/src/vorstandsskill
mkdir -p ~/.agents/skills && cp -R ~/src/vorstandsskill/skills/vorstandsskill ~/.agents/skills/
ln -s ../../.agents/skills/vorstandsskill ~/.claude/skills/vorstandsskill
ln -s ~/.agents/skills/vorstandsskill ~/.config/opencode/skills/vorstandsskill
```

**A3 Zugangsliste prüfen:**

```bash
gh api repos/andreasnahrgang/vorstandsskill/collaborators --jq '.[].login'
```

**A4 Widerruf:** `gh api -X DELETE repos/andreasnahrgang/vorstandsskill/collaborators/<github-handle>`
und persönliche Zugriffstoken des Partners widerrufen lassen.

Hinweis: Im persönlichen Konto gibt es keine Team-Struktur, keine automatische
Ablaufdatum und keinen Org-Audit-Log. Für wenige Partner ist das vertretbar.

## 5. Variante B — Team je Partner in der Organisation AI-Protect

Voraussetzung: Owner oder Admin der Organisation `AI-Protect` (die aktuelle Rolle
`member` reicht für B1–B4 nicht).

```bash
# B1 Repo in die Organisation übernehmen
gh repo transfer andreasnahrgang/vorstandsskill --organization AI-Protect

# B2 Team je Partner anlegen
gh api -X POST orgs/AI-Protect/teams -f name=partner-<kuerzel> -f description="Vorstandsskill" -f privacy=closed

# B3 Personen aufnehmen
gh api -X PUT orgs/AI-Protect/teams/<team-slug>/memberships/<github-handle> -f role=member

# B4 Leserecht auf das Repo
gh api -X PUT repos/AI-Protect/vorstandsskill/teams/<team-slug> -f permission=read

# B5 Widerruf: Mitgliedschaft entfernen
gh api -X DELETE orgs/AI-Protect/teams/<team-slug>/memberships/<github-handle>
```

Für Personen außerhalb der Organisation in den Org-Einstellungen „Allow outside
collaborators" aktivieren, Standardrecht auf „Read" setzen und je Person ein
Ablaufdatum hinterlegen:

```bash
gh api -X PUT orgs/AI-Protect/outside_collaborators/<github-handle> \
  -F expires_at=2026-06-30T23:59:59Z
```

## 6. Prüfliste vor der ersten Übergabe

- [ ] NDA je Partner unterschrieben.
- [ ] `LICENSE` und `NOTICE` liegen dem Paket bei.
- [ ] Kein Produktname, kein Logo, kein Kundenname, keine interne Kennzahl im Paket.
- [ ] Partner erhält die Installationsanleitung, nicht dieses interne Dokument.
- [ ] Freigabeliste mit Version, Prüfsumme, Empfänger, Datum angelegt.
- [ ] Rückgabeweg für das Paket vereinbart.
- [ ] Prüfsumme des Pakets notiert.

## 7. Nachweis und Ablage

`docs/management/vorstandsskill-partner-freigaben.md` (intern, am 20. Dezember
2026 vorab angelegt): Spalten Partner, Person, Variante, Version, Prüfsumme,
Übergabedatum, Quittung, Widerruf.

## 8. Offene Punkte und Risiken

- Variante B braucht Owner-Rechte in `AI-Protect`; ohne diese Rolle bleibt es bei
  A oder C.
- Bei Variante C gibt es kein automatisches Update beim Partner; jede Änderung
  erzeugt ein neues Paket.
- Versions-Tag `v1.0.0` existiert (2026-12-20, Commit `c419e36`).
- Widerruf ist bei Variante C organisatorisch, nicht technisch erzwingbar.
- Die Methode des Skills stammt aus der Dokumentationspraxis des Produkt-Repos
  (Herkunft des Originals: DFKI-Upstream; siehe `NOTICE`); Partner erhalten den
  Methodenhinweis mit, aber keine Produktbegriffe.

## 9. Aufwand

| Variante | einmalig | je Partner |
|---|---|---|
| C | ca. 2 Stunden (Paketbau, Prüfliste, Anleitung) | ca. 30 Minuten |
| A | ca. 30 Minuten | ca. 30 Minuten |
| B | ca. 2–4 Stunden (Transfer, Teams, Org-Rechte) | ca. 15 Minuten |

## 10. Stand der Umsetzung (20. Dezember 2026)

D1 ist entschieden: Variante C (Paketübergabe). D3 ist erledigt: Tag `v1.0.0`
liegt auf Commit `c419e36`. Die Schritte S2 bis S4 sind ausgeführt — das
Partnerpaket `~/Downloads/vorstandsskill-v1.0.0.tar.gz` ist gebaut und geprüft
(Prüfsumme in der Freigabeliste), die Freigabeliste
`docs/management/vorstandsskill-partner-freigaben.md` ist vorab angelegt.

Offen bleibt: S1 (Partnerliste und NDA — Eigentümereingabe) sowie die
Übergabeschritte S6 bis S9 je Partner, sobald die Liste steht.
