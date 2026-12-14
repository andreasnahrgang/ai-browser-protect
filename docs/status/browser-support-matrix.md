<!-- doc-face: evidence -->

# Browser-Support-Matrix (Chrome und Edge)

Kanonische Antwort auf: „Läuft Privacy Guardrail auf Edge genauso wie auf Chrome?"
Gepflegt pro genutzter Browser-API. `node scripts/check-browser-apis.mjs` prüft
diese Tabelle gegen den Code und die Support-Aussagen in README/SUPPORT/TERMS –
eine neue API ohne Eintrag lässt `npm run check:docs` fehlschlagen.

## Support-Scope

- **Offiziell unterstützt:** Chrome desktop stable (Chromium ≥ 111, das Manifest-Minimum).
- **Edge:** Microsoft Edge nutzt dieselbe Chromium-Extension-Basis und läuft im
  Best-Effort-Modus. Seit dem Edge-Nightly (`.github/workflows/edge-nightly.yml`)
  läuft der Extension-Harness automatisiert gegen Edge auf Windows; PRs bleiben
  bei Chrome/Chromium. WebGPU für Local AI setzt Chromium ≥ 113 voraus.

## Genutzte APIs

| API | Fundstellen in `src/` | Chrome | Edge | Verifikation |
|---|---|---|---|---|
| `chrome.storage` | 114 | ≥ 111 | Chromium-Basis, von Edge übernommen; `managed` auf Edge über Enterprise-Policy | Matrix + Deployment-Guide; Edge nur Nightly |
| `chrome.runtime` | 84 | ≥ 111 | Chromium-Basis, von Edge übernommen (inkl. `sendNativeMessage`) | Matrix; NMH-Registry im MSI für Chrome und Edge |
| `chrome.tabs` | 22 | ≥ 111 | Chromium-Basis, von Edge übernommen | Matrix; Edge nur Nightly |
| `chrome.offscreen` | 9 | ≥ 109 (unter dem Manifest-Minimum 111) | Chromium-Basis, von Edge übernommen; Edge-Mindestversion nicht im Repo verifiziert | Matrix; Edge nur Nightly |
| `chrome.alarms` | 6 | ≥ 111 | Chromium-Basis, von Edge übernommen | Matrix; Edge nur Nightly |
| `chrome.permissions` | 4 | ≥ 111 | Chromium-Basis, von Edge übernommen | Matrix; Edge nur Nightly |
| `chrome.scripting` | 2 | ≥ 111 | Chromium-Basis, von Edge übernommen | Matrix; Edge nur Nightly |
| `chrome.action` | 2 | ≥ 111 | Chromium-Basis, von Edge übernommen | Matrix; Edge nur Nightly |

Nicht `chrome.*`, aber Edge-relevant: **WebGPU** (Chrome 113+, Edge auf Chromium ≥ 113)
für Local AI. Ohne WebGPU läuft die Erkennung über CPU/WASM.

## Edge-Pilot: was automatisiert ist und was nicht

- **Vorhanden:** Der Playwright-Harness kennt `PG_BROWSER=msedge`
  (`e2e/live/playwright.harness.config.ts`), und das MSI registriert den Native
  Messaging Host für Chrome **und** Edge
  (`HKLM\SOFTWARE\Google\Chrome\NativeMessagingHosts\com.privacyguardrail.secrets`
  bzw. `HKLM\SOFTWARE\Microsoft\Edge\NativeMessagingHosts\com.privacyguardrail.secrets`).
- **Hürde:** Gebrandete Browser wie Edge akzeptieren `--load-extension` für
  unpacked Builds nicht mehr. Der Edge-Nightly startet deshalb bewusst als
  ehrliches Signal: ein roter Lauf bedeutet, dass Edge den unpacked Build
  blockt und der Edge-Pfad über Store- oder Enterprise-Policy-Installation
  (CRX) gehen muss; CI für PRs fährt weiterhin Chromium (Chrome for Testing).
- **Status des Edge-Nightly (unbestätigt):** Der Lauf wurde noch nicht
  ausgeführt – Edge fehlt auf der Entwicklungsmaschine und GitHub Actions ist
  dort nicht verfügbar. Ob gebrandetes Edge den unpacked Build lädt oder der
  CRX-Pfad nötig ist, zeigt erst der erste Lauf; bis dahin ist Edge
  Best-Effort ohne bestätigten automatisierten Nachweis.
- **Manueller Pilot (Runbook):** Edge ≥ 111 installieren → Extension über Edge
  Add-ons (versteckt), selbst gehostetes CRX per Policy oder Developer-Mode laden
  → NMH per MSI installieren → Paste auf den vier gebündelten Sites prüfen
  (Erkennung, Review-Overlay, Ersetzen, Wiederherstellen) → Managed-Policy-Test
  mit `companySecrets` → Audit-Export prüfen → WebGPU-Status auf `chrome://gpu`
  (Edge: `edge://gpu`) kontrollieren. Pass-Kriterium: gleiche Ergebnisse wie der
  dokumentierte Chrome-Pilot in [browser-os-matrix.md](browser-os-matrix.md).
