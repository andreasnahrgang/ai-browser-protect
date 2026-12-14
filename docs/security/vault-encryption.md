<!-- doc-face: evidence -->
# Verschlüsselung des Identity Vault

| Feld | Wert |
|---|---|
| Status | Implementiert (Passphrase + optionaler OS-Keystore) |
| Datum | 2026-11-26 |
| ADR | [0006](../adr/0006-vault-crypto.md) |
| Issue | #23, #185 |
| Geltungsbereich | AES-256-GCM-Envelope, passphrase-gewrappter Datenschlüssel, optionale OS-Keystore-Entsperrung über den NMH |

## Was geschützt ist

Der Identity Vault bildet Platzhalter und synthetische Werte auf die ursprüngliche
PII ab. Er ist der sensibelste Speicher der Extension. In einem Profil mit
aktivierter Verschlüsselung ist der Wert unter `pg_identity_vault` in
`chrome.storage.local` ein AES-256-GCM-Envelope statt eines Klartext-
`IdentityVaultData`-Objekts.

Die Verschlüsselung umfasst:

- `originalText`, `normalizedKey`, Notizen, Zähler und Zeitstempel
- das Platzhalter-zu-Original-Mapping als Ganzes

Die Verschlüsselung umfasst **nicht**:

- die Tatsache, dass ein Vault existiert,
- Datensatzanzahlen oder Nutzungs-Metadaten außerhalb des Envelope (es werden keine
  außerhalb gespeichert), oder
- eine exportierte JSON-Datei. Der Export schreibt konstruktionsbedingt Klartext und ist eine bewusste
  Nutzeraktion.

## Envelope und Algorithmen

```json
{
  "version": 2,
  "format": "aes-256-gcm",
  "keyId": "<first 8 bytes of SHA-256(data key), hex>",
  "kdf": { "name": "PBKDF2", "hash": "SHA-256", "iterations": 600000, "salt": "<base64>" },
  "wrappedKey": { "iv": "<base64>", "ciphertext": "<base64>" },
  "vault": { "iv": "<base64>", "ciphertext": "<base64>" },
  "createdAt": 0,
  "osWrap": {
    "provider": "keychain",
    "keyId": "<random hex>",
    "wrappedKey": "<base64 DPAPI blob, Windows only>"
  }
}
```

- Ein zufälliger 256-Bit-Datenschlüssel (DEK) wird pro Vault erzeugt.
- Der DEK wird mit einem Key-Encryption-Key (KEK) gewrappt, der aus der Nutzer-
  Passphrase mit PBKDF2-SHA-256 und einem zufälligen 16-Byte-Salt abgeleitet wird.
- Der Vault wird mit dem DEK mittels AES-256-GCM und einem frischen 12-Byte-IV verschlüsselt.
- WebCrypto hängt das 16-Byte-GCM-Tag an `ciphertext` an; es gibt kein separates
  Tag-Feld.
- `keyId` erkennt einen veralteten Session-Key nach einer Passphrase-Änderung. Ein nicht passender
  Key wird vor dem Entschlüsseln abgelehnt.
- `osWrap` ist optional. Es identifiziert den OS-Keystore-Pfad: DPAPI speichert einen
  verschlüsselten Blob im Envelope; Keychain und libsecret speichern den rohen Datenschlüssel
  unter der `keyId` und geben nur ein Handle zurück.

Implementierung: `src/shared/crypto/vault-crypto.ts`. Tests:
`tests/shared/vault-crypto.test.ts`.

## Schlüsselverwahrung

| Stufe | Schlüssel | Wo er liegt |
|---|---|---|
| Entsperren | Passphrase | Nie gespeichert; vom Nutzer eingegeben |
| Entsperren | KEK | Im Speicher abgeleitet, nach dem Unwrap verworfen |
| Session | DEK | `chrome.storage.session` unter `pg_vault_dek` (nur Speicher) |
| At rest | Gewrappter DEK | Envelope in `chrome.storage.local` |
| At rest | Vault-Ciphertext | Envelope in `chrome.storage.local` |
| Session-Lebensdauer | DEK | Gelöscht durch manuelles Lock, Idle-Auto-Lock oder Ende der Browser-Session |
| OS-Entsperrung | DEK / Wrap | DPAPI-Blob im Envelope (Windows); Keychain-Eintrag (macOS); libsecret-Eintrag (Linux) |

`chrome.storage.session` wird vom Browser am Ende der Browser-
Session geleert. Es wird nicht auf die Festplatte geschrieben. Content Scripts brauchen den DEK, um den
Vault für einen Paste zu entschlüsseln, daher hebt der Service Worker den Session-Bereich auf
`TRUSTED_AND_UNTRUSTED_CONTEXTS`; das Content Script läuft in einer isolierten World
und Page-Scripts können `chrome.storage` nicht erreichen.

Die Passphrase wird nie persistiert. Es gibt keinen Recovery-Key und keine Backdoor.

## Lock, Unlock und Ändern

Die Options-Seite, Karte Vault, besitzt die Bedienelemente:

- **Vault verschlüsseln** — setzt eine Passphrase und migriert einen Klartext-Vault.
- **Entsperren** — leitet den KEK ab, entpackt den DEK, verifiziert den Vault und speichert
  den DEK im Session-Storage.
- **Jetzt sperren** — löscht den Session-DEK. Der Ciphertext bleibt auf der Festplatte.
- **Idle-Auto-Lock** — löscht den Session-DEK nach `vaultAutoLockMinutes`
  (Standard 15, 0 deaktiviert). Entsperren, eine gespeicherte Ersetzung, ein Export und ein
  explizites Reveal setzen den Timer zurück.
- **Passphrase ändern** — verifiziert die aktuelle Passphrase, wrappt denselben
  DEK unter einem neuen KEK neu und speichert den neuen Envelope.
- **Verschlüsselung entfernen** — verifiziert die Passphrase und schreibt wieder Klartext.
  Die UI warnt vorher.
- **Mit OS-Keystore entsperren** — bittet den NMH, den DEK aus DPAPI,
  Keychain oder libsecret zu entpacken. Auf demselben Nutzer/Profil ist keine Passphrase nötig.
- **OS-Entsperrung aktivieren/deaktivieren** — fügt den `osWrap`-Pfad hinzu oder entfernt ihn. Die
  Passphrase bleibt ein Fallback.
- **Vault zurücksetzen** — löscht den gesperrten Vault und seine Datensätze, einschließlich des OS-
  Eintrags, wenn einer existiert.

Wenn der Vault gesperrt ist:

- ist die Datensatztabelle verborgen,
- sind Bearbeitungen und Importe deaktiviert,
- wirft `saveIdentityVault` einen `VaultLockedError`, statt Ciphertext mit Klartext zu
  überschreiben,
- fällt das Content Script auf die per-Konversation-Map der aktuellen
  Seite zurück und persistiert keine neuen Vault-Datensätze.

## Migration

`setupIdentityVaultEncryption` liest den aktuellen Klartextwert, baut und
verifiziert den Envelope im Speicher, schreibt den Envelope und speichert erst dann den
Session-Key. Wenn ein Schritt fehlschlägt, bleibt der Klartextwert bestehen und es gehen
keine Datensätze verloren. Die „Rollback-Kopie“ ist der Vor-Schreib-Wert, den die
Funktion hält, kein zweites Klartext-Artefakt auf der Festplatte.

Die Migration wird von `tests/shared/vault-encryption.test.ts` abgedeckt.

## Wiederherstellung nach verlorener Passphrase

Es gibt keinen Recovery-Key. Wenn die Passphrase verloren geht:

- **OS-Entsperrung aktiviert und derselbe OS-Nutzer/Profil/Gerät:** **Mit OS-
  Keystore entsperren** kann weiterhin funktionieren.
- **Andere Maschine, anderer OS-Nutzer oder kein OS-Eintrag:** Der DEK kann nicht
  entpackt werden und die Datensätze sind unwiederbringlich.

Der einzige verbleibende Pfad ist **Vault zurücksetzen**, was den Ciphertext und den
OS-Eintrag löscht. Nutzer müssen das erfahren, bevor sie die Verschlüsselung aktivieren. Exportiere vor dem Aktivieren der Verschlüsselung ein
Klartext-JSON-Backup, wenn die Datensätze wichtig sind.

## Retention und sicheres Löschen

- Datensätze bleiben, bis der Nutzer sie löscht oder den Vault zurücksetzt.
- `clearIdentityVault` entfernt `pg_identity_vault`, löscht den Session-DEK und
  löscht den OS-Keystore-Eintrag (DPAPI-Blob durch Verwerfen des Envelope; Keychain
  und libsecret durch Löschen der Key-ID).
- Das Entfernen der Verschlüsselung und das Deaktivieren der OS-Entsperrung löschen ebenfalls den OS-
  Eintrag.
- Chrome Storage garantiert kein physisches Überschreiben. Löschen entfernt die
  Referenz der Extension; Remanenz auf Dateisystemebene liegt außerhalb der
  Kontrolle der Extension. Das steht in der Datenschutzrichtlinie.
- Eine exportierte JSON-Datei liegt außerhalb der Retention-Kontrolle der Extension.

## Grenzen

- Verschlüsselung schützt Daten at rest. Solange entsperrt, liegt der DEK im Session-
  Speicher und jeder Code, der in einem Extension-Kontext läuft, kann ihn nutzen.
- Ein kompromittiertes Browser-Profil, eine bösartige Extension mit Storage-Zugriff oder
  ein kompromittiertes OS können den DEK lesen, solange der Vault entsperrt ist.
- Idle-Auto-Lock ist implementiert: Der Background besitzt einen One-Shot-Alarm und
  löscht den Session-Key, wenn er feuert. Die UI kippt über die
  bestehenden Session-Storage-Listener auf gesperrt, ohne Reload.
- Die OS-Keystore-Entsperrung benötigt den Native-Messaging-Host und eine entsperrte OS-
  Keystore-Session. Auf macOS erhält die `security`-CLI den Schlüssel während des Aufrufs als argv-
  Wert; auf Linux braucht `secret-tool` eine funktionierende D-Bus-Session.
  Wenn der Provider nicht verfügbar ist, fällt der Vault auf die Passphrase zurück.
- Der DPAPI-Blob wird im Vault-Envelope gespeichert, ist aber nur durch
  denselben Windows-Nutzer/Profil entschlüsselbar. Das Kopieren des Envelope auf einen anderen Nutzer schlägt fehl.
- Keychain-/libsecret-Einträge sind an den OS-Nutzer gebunden und nicht portabel.
- Der OS-Pfad schützt den Schlüssel at rest; solange der Vault entsperrt ist, liegt der DEK
  weiterhin im Session-Speicher der Extension.
- Der Export ist Klartext. Behandle exportierte Dateien als sensibel.

## Downgrade auf 0.5.0

Ein Downgrade eines Extension-Profils von einem aktuellen Build auf 0.5.0, nachdem die Verschlüsselung
aktiviert wurde, wird **nicht unterstützt und verliert den Zugriff auf die verschlüsselten Datensätze**.
0.5.0 erwartet ein Klartext-`IdentityVaultData`-Objekt (Schema-Version 1) unter
`pg_identity_vault` und kann den AES-256-GCM-Envelope (Version 2) nicht lesen: Sein
Vault erscheint leer. Der Envelope selbst übersteht einen Read, aber der erste Vault-
Write unter 0.5.0 (Hinzufügen eines Datensatzes, Speichern) überschreibt den gespeicherten Wert mit
Klartext-0.5.0-Daten, und die verschlüsselten Datensätze sind weg.

Das ist eine bewusste Nicht-Garantie, kein stiller Datenverlustpfad: Ein Operator,
der downgraden muss, entfernt zuerst die Verschlüsselung. `removeIdentityVaultEncryption`
schreibt den Vault vor dem Downgrade wieder als Klartext, und ein Klartext-JSON-
Export dient demselben Zweck. Es existiert kein Code, um einen Envelope in 0.5.0 zu entpacken,
und keiner wird zu einem veröffentlichten Tag hinzugefügt.

## Tests

- `tests/shared/vault-crypto.test.ts` — Round-Trip, falsche Passphrase, beschädigter
  Ciphertext, veralteter Key, Envelope-Validierung, große Base64-Payloads.
- `tests/shared/vault-encryption.test.ts` — Migration, Lock/Unlock, Speichern im
  gesperrten Zustand, Passphrase-Änderung, Entfernen der Verschlüsselung, Clear, beschädigter Envelope.
- `tests/migration/v0.5.0-storage.test.ts` — ein vollständiger 0.5.0-Storage-Zustand (23-Feld-
  Einstellungen, Klartext-Vault mit Schema-Version 1, Feedback, Konversations-
  aufzeichnungen) lädt ohne Feldverlust, und der Klartext-Vault migriert in den
  Envelope mit allen Datensätzen, Zählern und Metadaten erhalten.
- `tests/shared/vault-os-wrap.test.ts` — Aktivieren/Deaktivieren der OS-Entsperrung, OS-Entsperrung,
  verlorener OS-Eintrag mit Passphrase-Fallback, Re-Wrap bei Passphrase-Änderung, Löschen
  durch Remove/Clear.
- `tests/shared/os-vault-key.test.ts` — Native-Messaging-Request/Response-
  Behandlung, ungültige Datenschlüssel, nicht verfügbarer Host.
- Go-Tests: `oswrap_test.go` Protokollvalidierung; `oswrap_windows_test.go`
  DPAPI-Round-Trip; `oswrap_darwin_test.go` Keychain-Round-Trip;
  `oswrap_linux_test.go` libsecret, wenn verfügbar.
- Echtes Chrome for Testing auf macOS: OS-Entsperrung mit installiertem NMH aktivieren,
  bestätigen, dass der Keychain-Eintrag einen 32-Byte-Schlüssel hält, sperren und mit dem OS-
  Keystore ohne Passphrase entsperren.
- Echtes-Browser-Prüfung (Chrome for Testing, gebautes `dist/`): von der
  Options-Seite aus verschlüsseln, bestätigen, dass `chrome.storage.local` nur den Envelope und
  `chrome.storage.session` den Datenschlüssel hält, sperren, bestätigen, dass der Session-Key
  weg ist und der Envelope bleibt, mit der richtigen Passphrase entsperren und bestätigen, dass eine
  falsche Passphrase keinen Session-Key erzeugt.
