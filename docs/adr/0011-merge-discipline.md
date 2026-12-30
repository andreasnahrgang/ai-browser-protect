<!-- doc-face: evidence -->
# Merge-Disziplin im Free Plan: das Merge-Gate ersetzt Branch Protection

- **Status:** Angenommen — 2026-12-01
- **Angenommen mit:** Kein bezahlter Plan vor dem ersten Umsatz. `scripts/merge-gate.sh`
  ist der verbindliche Merge-Pfad für jeden Pull Request nach `main`.
- **Datum:** 2026-12-01
- **Feature:** Repository-Prozess
- **Ersetzt:** keines

## Kontext

Branch Protection mit erforderlichen Status-Checks ist bei privaten
Repositories paywalled; der Free Plan beantwortet jeden Protection-API-Aufruf mit
„Upgrade to GitHub Pro or make this repository public.“ Öffentlich ist keine
Option für ein Repository, das signierte Tenant-Regel-Packs trägt.

Die Release-Nacht des 2026-12-01 lief die ganze Merge-Kette ohne Protection:
Jeder Merge wartete **prozedural** auf grüne Checks, und zwei Fehlerklassen
wurden gerade deshalb überlebt, weil ungeschützte Merges informierte Reparaturen erlaubten:

1. Ein Actions-Budget-Ausfall (alle Checks sterben als Billing-Cancellations).
2. Eine kaputte Workflow-Datei auf `main` — jeder Fix-PR erbt den kaputten
   Workflow in seinem Merge-Ref, also kann kein PR seine eigenen Checks bestehen.

## Entscheidung

1. **Merges nach `main` laufen über `scripts/merge-gate.sh <PR>`.** Das Gate
   mergt (Squash) nur, wenn der Pull Request OPEN ist, kein Kontext FAILURE meldet
   und jeder erforderliche Kontext COMPLETED/SUCCESS ist. `--check`
   validiert ohne zu mergen.
2. **Erforderliche Kontexte:** die sieben ci.yml-Jobs des PR-Tiers bei Code-Pull-
   Requests; der Documentation Guard bei docs-only Pull Requests.
   Pfadgefilterte Workflows (der NMH-Windows-Build) dürfen nicht fehlschlagen, aber ihr
   Fehlen ist nicht blockierend.
3. **Escape Hatch, eng und protokolliert:** Ein direkter Push auf `main` ist
   nur für die beiden obigen Fehlerklassen erlaubt (ein kaputter Workflow, der
   jeden PR blockiert, oder ein Budget-Ausfall während einer dringenden Reparatur). Jede Nutzung zeichnet
   ihren Grund in der Commit-Nachricht auf: `emergency merge-gate bypass: <reason>`.
4. **Upgrade-Trigger:** GitHub Pro wird gekauft, wenn der erste Umsatz
   kommt oder der erste externe Contributor beitritt. Die Protection-
   Konfiguration unten gilt dann in einem Aufruf und ersetzt das Gate.

## Konsequenzen

- Die Disziplin ist mechanisch durch das Tool, nicht gegen einen
  entschlossenen Bypass erzwungen: Das Tool ist der Vertrag, das Escape Hatch ist ehrlich.
- Erforderliche Reviews bleiben aus: Ein Solo-Maintainer kann seine eigenen
  Pull Requests nicht freigeben, Protection würde dort also nichts bringen.
- Das Nightly-Muster wird der Free-Tier-Ersatz für Auto-Merge:
  Eine Automatisierung ruft das Gate; „abgelehnt, weil Checks ausstehen“ bedeutet
  neu planen; „abgelehnt, weil ein Check FAILED ist“ bedeutet stoppen und melden.
- [ci-minutes-budget.md](../status/ci-minutes-budget.md) nennt das Gate in
  seinen Push-Regeln.

## Anhang: die Protection-Konfiguration für den Upgrade-Tag

```bash
gh api -X PUT repos/andreasnahrgang/ai-browser-protect/branches/main/protection --input - <<'EOF'
{
  "required_status_checks": {
    "strict": false,
    "checks": [
      {"context": "Node, Rust, and build"},
      {"context": "Go native messaging host (ubuntu-latest)"},
      {"context": "Go native messaging host (windows-latest)"},
      {"context": "Dependency and secret scans"},
      {"context": "SAST (Semgrep)"},
      {"context": "DAST smoke (ubuntu-latest / chromium)"},
      {"context": "DAST smoke (windows-latest / chromium)"},
      {"context": "Documentation guard"}
    ]
  },
  "required_pull_request_reviews": null,
  "restrictions": null,
  "enforce_admins": false,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_linear_history": true
}
EOF
```

`enforce_admins` bleibt false: Es ist das dokumentierte Escape Hatch für die beiden
Fehlerklassen oben. Rollback ist
`gh api -X DELETE repos/andreasnahrgang/ai-browser-protect/branches/main/protection`.

## Addendum 2026-12-22 (Eigentümerentscheid)

Lokale Integrations-Merges (Orchestrator) folgen der Squash-Disziplin mit lokaler R6-Evidenz: (1) Squash-Merge, Quell-SHAs in der Commit-Message, (2) lokaler Nachweis `check-capability-claims.js` + `check:docs` beide exit 0, (3) Push nach Origin, (4) nachgelagerte CI-Verifikation via ci.yml-Push-Trigger. Präventive Branch-Protection bleibt an den GitHub-Pro-Upgrade gebunden (ADR-0011-Upgrade-Trigger). Belastende Test-Evidenz = lokale Läufe des Implementers + eine unabhängige Wiederholung (Parent oder CI).

---

> **Naming note (2026-12-30):** Repository renamed to `andreasnahrgang/ai-browser-protect`; product
> formerly Privacy Guardrail Enterprise is now ai browser protect. Historical decision text is kept
> unchanged.
