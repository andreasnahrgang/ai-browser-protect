<!-- doc-face: evidence -->
# URL- und Origin-Matching

Die Extension entscheidet an mehreren Stellen, ob eine Seite ein unterstützter Chat ist: Toolbar-Icon, Local-AI-Warmup, Idle-Unload und Policy-Entscheidungen. Diese Entscheidungen dürfen nicht auf `startsWith` über die rohe URL basieren.

## Regel

`isUrlOnCuratedSite(url, curatedUrls)` in `src/shared/url-matching.ts` vergleicht geparste URLs:

1. **Protokoll** muss exakt passen (`https:` ist nicht `http:`).
2. **Hostname** wird case-insensitiv verglichen; ein abschließender Punkt wird ignoriert (`chatgpt.com.` = `chatgpt.com`).
3. **Port** muss passen. Der Default-Port wird von `URL` zu einem leeren String normalisiert; `:8443` matcht also nicht `https://chatgpt.com`.
4. **Userinfo** (`user:pass@`) wird abgelehnt.
5. Ein **kuratierter Pfad** ist ein Präfix mit Grenze: `/app` matcht `/app` und `/app/x`, nicht `/application`. Ein kuratierter Pfad `/` matcht jeden Pfad auf dieser Origin.

## Beispiele

| URL | Ergebnis | Grund |
|---|---|---|
| `https://chatgpt.com/c/abc` | unterstützt | Origin und Pfad passen |
| `https://CHATGPT.COM/` | unterstützt | Hostname ist case-insensitiv |
| `https://chatgpt.com.` | unterstützt | abschließender Punkt wird ignoriert |
| `https://chatgpt.com:443/` | unterstützt | Default-Port |
| `https://chatgpt.com.evil.tld/` | **abgelehnt** | anderer Hostname |
| `https://evil.tld/chatgpt.com` | **abgelehnt** | Hostname ist `evil.tld` |
| `https://chatgpt.com@evil.tld/` | **abgelehnt** | Hostname ist `evil.tld` |
| `https://user:pass@chatgpt.com/` | **abgelehnt** | Userinfo |
| `http://chatgpt.com/` | **abgelehnt** | anderes Protokoll |
| `https://chatgpt.com:8443/` | **abgelehnt** | anderer Port |
| `https://www.chatgpt.com/` | **abgelehnt** | nicht kuratiert |
| `about:blank`, `javascript:` | **abgelehnt** | kein HTTP(S) |

## Warum das nötig ist

`url.startsWith('https://chatgpt.com')` akzeptiert `https://chatgpt.com.evil.tld`. Die Manifest-Matches der Content Scripts verhindern zwar, dass dort ein Content Script injiziert wird, aber Icon, Warmup und Policy-Entscheidungen würden die Seite fälschlich als unterstützt behandeln. Das ist ein Integritäts- und Datenschutzproblem, kein reines UI-Detail.

## Geltungsbereich

- Gilt für alle `curatedUrls`, auch für benutzerdefinierte Einträge.
- Die Manifest-Matches bleiben die erste Verteidigungslinie für Content Scripts. Diese Prüfung ist die zweite für alles, was im Hintergrund über eine Tab-URL entscheidet.
- Eine kuratierte URL mit Pfad (z. B. `https://example.com/app`) unterstützt nur diesen Pfadbereich.
