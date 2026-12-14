<!-- doc-face: evidence -->
# Site-Coverage und Custom-Domains

Privacy Guardrail liefert Adapter für vier Chat-Hosts über drei Provider
(ChatGPT, Claude, Gemini). Managed Policy kann bis zu 20 Custom-Hosts hinzufügen;
Chrome verlangt, dass der Nutzer jedes Origin einmal gewährt.

## Gebündelte Seiten

| Seite | Hosts | Adapter |
|---|---|---|
| ChatGPT | `chatgpt.com`, `chat.openai.com` | seiten-spezifisch |
| Claude | `claude.ai` | seiten-spezifisch |
| Gemini | `gemini.google.com` | seiten-spezifisch |

Alle vier sind in `host_permissions`, beiden Content-Script-Einträgen und
den Web-Accessible-Resource-Matches deklariert. Exaktes Origin-Matching ist unverändert:
`evil-chatgpt.com` und `sub.chatgpt.com` sind nicht abgedeckt.

## Von der Policy bereitgestellte Custom-Hosts

```json
{
  "customSites": [
    "chat.example.com",
    "ai.example.org"
  ]
}
```

- Keys sind exakte kleingeschriebene Hostnamen, maximal 20, eindeutig.
- `customSites` ist policy-kontrolliert; die Options-Seite kann keine
  Einträge hinzufügen oder entfernen.
- Ein Policy-Host wird an die effektive kuratierte URL-Liste angehängt, sodass Seiten-
  status und Nachrichtenvalidierung ihn wie eine gebündelte Seite behandeln.
- Der Adapter ist der generische Selektor-Adapter. Seitenspezifische DOM-Unterstützung wird
  für Custom-Hosts nicht angenommen.

### Zugriffsgewährung

Chrome erlaubt Managed Policy nicht, Host-Berechtigungen zu gewähren. Die Options-Seite
zeigt jeden Policy-Host mit einem Button **Zugriff gewähren**. Der Button ruft
`chrome.permissions.request()` aus dem Klick auf, dann bittet er den Background, die Content
Scripts für dieses exakte Origin zu registrieren. Die Chat-Seite nach der Gewährung einmal neu laden.

Der Background registriert dieselben zwei Skripte wie bei den statischen Seiten:

- `content/content-script.js` in der isolierten World,
- `content/clipboard-interceptor-page.js` in der Main World.

Die Registrierung wird beim Start, nach Policy-Änderungen und nach
einer Sync-Anfrage der Options-Seite wiederholt. Das Entfernen eines Hosts aus der Policy deregistriert seine
Skripte beim nächsten Sync.

## Manifest-Oberfläche

- `scripting`-Berechtigung für dynamische Registrierung (nur Enterprise-Overlay).
- `optional_host_permissions: ["https://*/*"]`, damit der Nutzer ein Custom-
  Origin gewähren kann (nur Enterprise-Overlay; der öffentliche Store-Build deklariert keines von beiden).
- Statische Host-Berechtigungen und Content-Script-Matches für die vier gebündelten
  Hosts.

Der optionale Wildcard ist keine automatische Gewährung. Chrome fragt weiterhin per Origin,
und die Extension registriert Skripte nur für exakte Hosts, die von der Policy gelistet und
vom Nutzer gewährt wurden.

## Grenzen

- **Die Gewährung ist per Origin und braucht eine Nutzergeste.** Ein vollständig stiller MDM-
  Rollout beliebiger Custom-Domains ist mit Chromes Berechtigungsmodell nicht möglich. Für Zero-Touch eine gebündelte Seite oder ein Custom-Enterprise-Paket nutzen.
- **Nur generischer Adapter.** Ein Custom-Host bekommt die Fallback-Selektoren, keinen
  seitenspezifischen Adapter. Ein Vendor-Redesign kann auf den fail-closed Pfad degradieren.
- **Nur exakter Host.** Keine Wildcards, Subdomains, Pfade oder Ports.
- **Die Policy kontrolliert die Liste.** Ein lokaler Nutzer kann keine Seite hinzufügen.
- **Selektoren sind Best-Effort.** Gebündelte Adapter können verrotten, wenn ein Vendor sein
  DOM ändert; der generische Fallback und der fail-closed Status bleiben.
- **Keine Netzwerk- oder Seiteninhaltsänderungen.** Die Registrierung injiziert nur die lokalen
  Content Scripts.

## Geplant: AI Site Shield (Navigationsebene)

AI Site Shield ist ein geplantes Enterprise-only-Modul dieser Extension; es gibt noch keinen Code (P0-Machbarkeit). Es soll eine signierte, laufend aktualisierte Blockliste von KI-Chat- und KI-Wrapper-Seiten auf Navigationsebene über `declarativeNetRequest` durchsetzen: blockieren oder warnen über ein Interstitial. Das ergänzt die Paste-Prüfung und ist kein DLP.

- **Geplant, nicht verfügbar:** Microsoft 365 Copilot soll standardmäßig erlaubt sein (`m365Copilot: allow`), mit einem Policy-Schalter; der Consumer-Eintrag `copilot.microsoft.com` soll standardmäßig `warn` sein.
- **Geplant, nicht verfügbar:** der Managed-Policy-Namespace `aiSiteShield`.
- Laut P0-Prüfung brauchen Block/Allow keine Host-Permission; der Interstitial-Redirect ist das Permission- und Unsafe-Rule-Risiko (praktisch `<all_urls>` plus `web_accessible_resources`).
- Offen: DNR-Budget-Spike, Entra-only-Intune-Pilot, Chrome-Web-Store-Ausnahmefrage.

Architektur: `../adr/0025-ai-site-shield.md`; Machbarkeit: `../strategy/ai-site-shield-p0-machbarkeit.md`.

## Tests

- `tests/content/chatgpt-adapter.test.ts` — der ChatGPT-Adapter findet seinen
  Composer und Response-Container aus einem Fixture.
- `tests/background/custom-sites.test.ts` — gewährte Hosts registrieren, nicht gewährte
  Hosts nicht, veraltete Registrierungen werden entfernt, eingebaute Hosts werden übersprungen.
- `tests/background/message-validation.test.ts` — gewährte Custom-Hosts werden
  als Content-Sender akzeptiert.
- `tests/shared/managed-policy.test.ts` — Validierung der Custom-Site-Liste.
- `tests/scripts/extension-permissions.test.js` — Manifest-Berechtigungsoberfläche,
  einschließlich `scripting` und des optionalen Host-Wildcards.
