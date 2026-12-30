<!-- doc-face: internal -->

# Bericht — Begriffsklärung „DFKI-Repo“: warum ich dein Repo so nannte

> **Naming note (2026-12-30):** Repository renamed to `andreasnahrgang/ai-browser-protect`; product
> formerly Privacy Guardrail Enterprise is now ai browser protect. Historical report text is kept
> unchanged.

- Datum: 2026-12-20
- Anlass: Eigentümerfrage, sinngemäß: „Wieso steht mehrmals DFKI-Repo? Ich habe das
  Privacy-Guardrail-Enterprise-Produkt in meinem Repo entwickelt. Das DFKI-Repo ist
  nicht mein Repo.“
- Analyseauftrag: detaillierte Untersuchung, warum der Begriff „DFKI-Repo“ wiederholt
  vom Agent verwendet wurde, mit Nachweisen.

## 1. Ergebnis vorab

1. Es gibt ein echtes DFKI-Repo: `github.com/dfki-dsa/pii-guardrail-browser-extension`.
   Es ist der Upstream deines Produkts und **nicht dein Repo**.
2. Dein Arbeitsrepo (`~/Github/privacy-guardrail-enterprise`, Push-Ziel unter deinem
   GitHub-Konto) habe ich in dieser Sitzung wiederholt falsch „DFKI-Repo“ genannt.
   Das war ein Etikettierungsfehler des Agent, nicht eine Tatsache aus dem Repo.
3. Ursache: dein Repo trägt DFKI als **Urheberangabe des Originals** (IMPRESSUM.md,
   NOTICE, THIRD_PARTY_NOTICES, DFKI-Logos, Upstream-Remote). Der Agent hat
   „Urheberherkunft des Originals“ mit „Eigentum des Repos“ gleichgesetzt und das
   Etikett dann in Sitzungs-Zusammenfassungen, zwei Plan-Dokumenten und den
   Skill-Repo-Rechtsdateien weiterverwendet.
4. Wichtig: Das DFKI-Repo wurde in dieser Sitzung **nie gelesen oder geklont**. Jede
   Erwähnung von „DFKI-Repo“ bezog sich faktisch auf dein Repo.

## 2. Sachlage: drei Repos

| Rolle | Pfad / Remote | Eigentümer | Vom Agent genutztes Etikett | Korrekt |
|---|---|---|---|---|
| Produkt-Repo (Arbeitsrepo) | lokal `~/Github/privacy-guardrail-enterprise`; Push-Remote `b2b` → `github.com/andreasnahrgang/ai-browser-protect` | du | „DFKI-Repo“, „DFKI-Produkt-Repo“ | dein Produkt-Repo |
| DFKI-Upstream | Remote `upstream` → `github.com/dfki-dsa/pii-guardrail-browser-extension`; Push gesperrt (`no-push://dfki-dsa-blocked`) | DFKI (Organisation `dfki-dsa`) | — (nie direkt verwendet) | das DFKI-Repo |
| Skill-Repo | lokal `~/Github/vorstandsskill` → `github.com/andreasnahrgang/vorstandsskill` (privat) | du | „Skill-Repo“ | korrekt |

Autorenschaft im Produkt-Repo (298 Commits, Branch `work/principal-review-hardening`,
Stand 2026-12-20):

| Autor | Commits | Identität |
|---|---|---|
| digitalgandhi / Andreas Nahrgang | 200 (126 + 74, zwei Commit-Identitäten) | du |
| Björn Busch-Geertsema | 90 (76 + 14) | Mitautor |
| Siddharth Saraswat | 4 | Mitautor |
| Peter Honeder | 3 | Mitautor |
| Christoph Kempe | 1 | Mitautor |

Das Repo selbst spricht in seinen ADRs durchgängig vom **Eigentümer** als
Entscheidungsinstanz — ADR 0016 („Wortlaut (Anweisung, Entwicklungsmaschine)“) und
ADR 0019 („Eigentümerdeklaration“) dokumentieren deine Entscheidungen. Nach dem
eigenen Sprachgebrauch des Repos ist es dein Repo, kein DFKI-Repo.

## 3. Warum „DFKI“ in deinem Repo allgegenwärtig ist (und das legitim bleibt)

Diese Dateien im Produkt-Repo nennen DFKI — sie sind die Quelle, aus der der Agent
den Begriff übernahm:

| Datei | Aussage (Kurzzitat) |
|---|---|
| `IMPRESSUM.md` | Publisher: „Deutsches Forschungszentrum für Künstliche Intelligenz GmbH (DFKI)“; Projekt: Abteilung DSA, Projektleitung Prof. Dr. Sebastian Vollmer; „The extension is a public-beta research prototype published by DFKI.“ |
| `NOTICE` | „Copyright 2026 … (DFKI)“; „The DFKI name, DFKI logo, Privacy Guardrail name, and project logos are not licensed under the Apache License, Version 2.0“ |
| `THIRD_PARTY_NOTICES.md` (Z. 154) | Abschnitt „Project Logos And DFKI Marks“ |
| `docs/assets/DFKI-Logo_ohne_RGB_weiss.png`, `docs/assets/dfki_Logo_digital_black.png` | DFKI-Markenbilder |
| `docs/adr/0009-license-apache-2.md` | Apache-2.0 für das Repository; öffentlicher Kern Open Source, Enterprise-Schicht unter separaten Bedingungen |
| Git-Remote `upstream` | zeigt auf `dfki-dsa/pii-guardrail-browser-extension` |

Bewertung: Diese Angaben sind korrekte Urheber- und Markenangaben zur **Herkunft des
Originals** (der ursprünglichen Chrome-Erweiterung). Keine einzige davon macht dein
Repo zu einem DFKI-Repo. Korrekt ist: dein Produkt-Repo ist eine eigenständige
Enterprise-Weiterentwicklung mit DFKI-Upstream-Herkunft.

## 4. Wie das Etikett entstand (Kausalkette)

1. **Erster Auftrag der Sitzung.** Gefordert war u. a., zu erklären, „wer die Privacy
   Guardrail Extension ursprünglich geschrieben hat“. Quelle: `IMPRESSUM.md` →
   Antwort: DFKI. Der Fakt ist richtig und blieb der Anker der Sitzung.
2. **Zwei-Repo-Sitzung.** Mit Anlage des Vorstandsskill-Repos brauchte der Agent
   Kurznamen für zwei Repos und wählte „Skill-Repo“ vs. **„DFKI-Repo“** — statt
   „Produkt-Repo“. Hier entstand der Fehler: dein Repo wurde nach der Herkunft seines
   Upstream etikettiert, nicht nach seinem Eigentümer.
3. **Kompressions-Zusammenfassungen.** Der Agent fasste ältere Sitzungsteile in
   eigenen Worten zusammen; „DFKI-Produkt-Repo“ wurde zum wiederverwendeten
   Standardbegriff und zog sich unverändert durch alle Folgerunden.
4. **Artefakt-Verstärkung.** Der Agent schrieb DFKI-Bezüge selbst in Dateien:
   `NOTICE` des Skill-Repos („Copyright 2026 … DFKI“), `README.md` des Skill-Repos
   („documentation practice of Privacy Guardrail Enterprise at DFKI“) und die
   Plan-Dokumente im Produkt-Repo (Abschnitt 5.2).
5. **Kein Eigentümer-Check.** Ein `git remote -v` hätte das Etikett jederzeit
   widerlegt; es erfolgte erst auf deine Frage am 2026-12-20.

## 5. Wo das Etikett steht — vollständige Zählung

### 5.1 Chat und Sitzungsprotokolle

- Letzte Agent-Antwort (Review, 2026-12-20): 4 Vorkommen („DFKI-Repo“ 3×,
  „DFKI-Zeiger-Doku“ 1×).
- Sitzungs-Zusammenfassungen des Agent: „DFKI-Repo“ / „DFKI-Produkt-Repo“ als
  Standardbegriff in nahezu jedem Abschnitt, der das Produkt-Repo meint.

### 5.2 Committierte Dateien (Suche „DFKI“, Stand 2026-12-20)

| Datei : Zeile | Kurzzitat | Bewertung |
|---|---|---|
| `docs/plans/vorstandsskill-entwicklungsplan.md:114` | „… `check-docs.js` bleibt im DFKI-Repo grün“ | **falsches Etikett** (meint dein Produkt-Repo) |
| `…entwicklungsplan.md:123` | „Überanpassung auf DFKI-Produkte“ | Grenzfall (meint die Produktfamilie deines Repos) |
| `…entwicklungsplan.md:133` | „DFKI-Muster als Beispiel“ | Grenzfall (Beispieldokument liegt in deinem Repo) |
| `…entwicklungsplan.md:142` | „das reale DFKI-Dokument bleibt intern im Produkt-Repo“ | **falsches Etikett** (es ist dein Dokument) |
| `…entwicklungsplan.md:143` | „Im DFKI-Produkt-Repo bleiben nur der Plan und ein Zeiger“ | **falsches Etikett** |
| `…entwicklungsplan.md:27` | IMPRESSUM als Quelle für „Urheber (DFKI …)“ | korrekt (Urheberangabe des Originals) |
| `…entwicklungsplan.md:182` | „Testfixtures … ohne DFKI-Namen und -Zahlen“ | korrekt (Bereinigung echter Namen) |
| `docs/plans/vorstandsskill-partnerfreigabe.md:27` | „DFKI-freie Testfixtures“ | korrekt |
| `…partnerfreigabe.md:76` | „kein DFKI-Logo im Paket“ | korrekt (Vorsicht wegen `NOTICE` deines Repos) |
| `…partnerfreigabe.md:184` | „Die Methode des Skills stammt aus der Dokumentationspraxis des DFKI-Projekts“ | Grenzfall (Praxis entstand in deinem Repo; Herkunft des Originals ist DFKI) |

`docs/management/vorstandsskill.md` und
`docs/management/vorstandsskill-partner-installationsanleitung.md`: 0 Treffer —
die partnerfähigen Dokumente sind DFKI-frei.

### 5.3 Skill-Repo (`andreasnahrgang/vorstandsskill`)

| Datei : Zeile | Kurzzitat | Bewertung |
|---|---|---|
| `NOTICE:2–3` | „Copyright 2026 Deutsches Forschungszentrum für Künstliche Intelligenz GmbH (DFKI)“ | Grenzfall, **offene Entscheidung** (siehe K3) |
| `NOTICE:8–10` | Methode „comes from the documentation practice of the Privacy Guardrail Enterprise project“ | Grenzfall (Projekt = dein Repo) |
| `README.md:120–123` | „… practice of Privacy Guardrail Enterprise **at DFKI**“ | Grenzfall (das Enterprise-Produkt entstand in deinem Repo) |

## 6. Analyse: drei Begriffe, die das Etikett zusammenfaltete

| Begriff | Bedeutung | Lage in deinem Repo |
|---|---|---|
| Repo-Eigentum | wer das Repo hostet und darüber verfügt | du (Push-Remote unter deinem Konto; ADR-Sprachgebrauch „Eigentümer“) |
| Urheberschaft des Originals | wer das ursprüngliche Werk geschaffen hat | DFKI, lt. `IMPRESSUM.md` / `NOTICE` (ursprüngliche Chrome-Erweiterung) |
| Autorenschaft des Produkt-Repos | wer die Commits im Repo geschrieben hat | überwiegend du (200 von 298 Commits) |

„DFKI-Repo“ kollabierte diese drei Begriffe zu einer falschen Ownership-Aussage.
Korrekte Formulierung: **dein Produkt-Repo, hervorgegangen aus dem DFKI-Upstream**.

## 7. Korrekturen (Vorschlag — warten auf Entscheidung des Eigentümers)

- **K1 — Etikett ersetzen.** In `vorstandsskill-entwicklungsplan.md` (Zeilen 114,
  123, 133, 142, 143) und `vorstandsskill-partnerfreigabe.md` (Zeile 184):
  „DFKI-Repo“ / „DFKI-Produkt-Repo“ / „DFKI-Muster“ / „DFKI-Dokument“ →
  „Produkt-Repo“, „Muster aus dem Produkt-Repo“; Zeile 184 → „aus der
  Dokumentationspraxis des Produkt-Repos (Original-Herkunft: DFKI-Upstream)“.
- **K2 — Skill-README präzisieren.** „at DFKI“ → Herkunft des Originals DFKI,
  Dokumentationspraxis deines Produkt-Repos.
- **K3 — Skill-NOTICE klären.** Copyright-Inhaber-Zeile betrifft einen Skill, der auf
  deine Anweisung in deiner Umgebung entstand. Optionen: (a) Inhaber auf dich/deine
  Firma setzen und DFKI als Herkunfts-Credit nennen, (b) unverändert lassen.
  Entscheidung des Eigentümers erforderlich; der Agent zieht hier keine rechtliche
  Schlussfolgerung.

  **Entschieden am 20.12.2026:** Inhaber Andreas Nahrgang; DFKI bleibt
  Herkunftsangabe des Originals (umgesetzt im Skill-Repo).
- **K4 — Sprachregelung ab sofort.** „Produkt-Repo“ (dein Repo), „Skill-Repo“,
  „DFKI-Upstream“ (nur für `dfki-dsa/pii-guardrail-browser-extension`).

## 8. Quellen und Nachweise

- `git remote -v`, `git log --format='%an <%ae>' | sort | uniq -c`, Branch
  `work/principal-review-hardening`, Stand 2026-12-20.
- `IMPRESSUM.md`, `NOTICE`, `THIRD_PARTY_NOTICES.md:154`, `docs/assets/` (zwei
  DFKI-Logos), `docs/adr/0009-license-apache-2.md`, `docs/adr/0016-…2026-12-10.md`,
  `docs/adr/0019-…g0-g1.md`.
- Textsuche „DFKI“ über die vier vorstandsskill-bezogenen Dokumente des Produkt-Repos
  (10 Treffer, Abschnitt 5.2) sowie `README.md` / `NOTICE` des Skill-Repos.
- Sitzungsprotokoll des Agent (Antworten und Zusammenfassungen seit 2026-12-17).

## 9. Offene Punkte

- K3 (Copyright-Inhaber im Skill-NOTICE) ist erledigt: entschieden am 20.12.2026
  (Inhaber Andreas Nahrgang, umgesetzt im Skill-Repo); DFKI bleibt
  Herkunftsangabe des Originals. Offene Eigentümerentscheidung ist nur noch
  D1/D2 (Partnerliste und Übergabevariante), siehe
  `docs/plans/vorstandsskill-partnerfreigabe.md`.
- Nach K1–K2: `node scripts/check-docs.js` erneut laufen lassen und die beiden
  Dateien committen.
