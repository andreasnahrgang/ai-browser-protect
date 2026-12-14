# console-web — Frontend der Verwaltungskonsole

Minimales Svelte-5-Frontend für `console-api` (ADR 0022, Schritt 3.4a). Eigenes
Produkt, eigener Build: kein Teil der Browser-Extension, keine Host-Permissions,
keine Erweiterung der bestehenden Builds (`webpack.config.js`, `tsconfig*.json`
im Repo-Root bleiben unberührt).

## Was enthalten ist

| Datei | Zweck |
|---|---|
| `src/App.svelte` | Routing zwischen Login und Konsole über den Session-Gate-Zustand |
| `src/components/Login.svelte` | Vollseiten-Redirect auf `/api/auth/login`, feste Fehlertexte |
| `src/components/SessionGate.svelte` | `GET /api/session`, behandelt 401/abgelaufene Sitzung, hält den CSRF-Token im Speicher |
| `src/components/StatusPanel.svelte` | Akteur, Rollen, Nur-Lesen-Hinweis |
| `src/components/LogoutButton.svelte` | `POST /api/auth/logout` mit `x-csrf-token` |
| `src/lib/session-store.js` | Session-Store (in-memory), Validierung der Session-Antwort, TTL |
| `src/lib/api.js` | `GET /api/session`, `POST /api/auth/logout`, Login-URL |
| `src/lib/csrf.js` | CSRF-Header, nur bei wohlgeformtem Token |
| `src/lib/errors.js` | feste Fehlertexte und Fehler-Mapping (kein Echo von Antwortinhalten) |

## Start gegen eine laufende console-api

Voraussetzung: eine erreichbare `console-api` (ADR 0022 §6, hinter dem Reverse
Proxy auf derselben Origin wie der statische Build).

```sh
cd console-web
npm install        # devDependencies (svelte, vite, vite-plugin-svelte), Netz nur beim Installieren
CONSOLE_API_URL=http://127.0.0.1:8787 npm run dev
```

Der Dev-Server proxyt `/api` auf `CONSOLE_API_URL` (Default
`http://127.0.0.1:8787`), damit Login, Cookie und CSRF ohne CORS funktionieren.
`console-api` erwartet zusätzlich `allowedOrigins` mit der Origin des
Dev-Servers (`http://localhost:5173`), sonst wird jeder POST mit
`origin-rejected` abgelehnt. Das Session-Cookie ist `__Host-`-präfixiert und
`Secure`; Chrome/Safari akzeptieren das auf `localhost`, ein Zugriff über eine
andere HTTP-Origin braucht TLS.

## Build

```sh
cd console-web
npm install
npm run build      # statisches dist/ (nur same-origin Module, kein Inline-Script)
```

Auslieferung: `dist/` hinter denselben Reverse Proxy wie `/api` legen.

## Tests

```sh
# aus dem Repo-Root, ohne Installation:
node --test "console-web/test/*.test.mjs"

# aus console-web/:
npm test
```

`node --test console-web/` (Verzeichnis als Argument) funktioniert mit Node
22.22 nicht; die Glob-Form ist die verlässliche Variante.

## Grenzen

- **Daten-Grenze (ADR 0022 §5):** die UI zeigt nur Akteur, Rollen und
  Fehlerzustände. Keine Prompts, keine PII, keine Vault-Inhalte, keine
  Ledger-Rohinhalte, keine Secrets im Code.
- **Keine Token-Persistenz:** der CSRF-Token lebt ausschließlich im Speicher
  (`src/lib/session-store.js`); `localStorage`, `sessionStorage` und IndexedDB
  werden nicht verwendet. Das Session-Cookie ist `HttpOnly` und für JS
  unlesbar. Ein Reload startet wieder bei `GET /api/session`.
- **CSP-freundlich:** kein `eval`, kein Inline-Script, kein `{@html}`,
  `{@html}`-freie Textbindung; Svelte escaped. Seiten-Reload ist der einzige
  Zustandsreset.
- **Fehlertexte sind feste Tokens:** `src/lib/errors.js` bildet Status und
  Reason-Tokens auf eine Tabelle ab; Serverantworten, Header und Eingaben
  werden nie in die Oberfläche gespiegelt.
- **AuthZ liegt nicht hier:** Rollen werden nur angezeigt. Jede Entscheidung
  trifft `console-api`; dieses Frontend ist keine Kontrolle (ADR 0022 §2).
- **Noch nicht enthalten:** Policy-/Ledger-/Fleet-/Audit-Ansichten,
  Schreibaktionen, i18n (offener Punkt O11), Design/visuelle Gestaltung.
