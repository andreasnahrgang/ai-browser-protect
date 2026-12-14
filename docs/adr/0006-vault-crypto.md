<!-- doc-face: evidence -->
# Vault-Verschlüsselung: AES-256-GCM mit OS-gewraptem Datenschlüssel und Passphrase-Fallback

- **Status:** Angenommen — 2026-11-26
- **Angenommen mit:** Zweistufiger Rollout: zuerst AES-256-GCM-Envelope mit Passphrase-Fallback; danach OS-gewrappter Schlüssel über den NMH.
- **Datum:** 2026-11-26
- **Feature:** E1, E2, E3, E4
- **Ersetzt:** keines

## Kontext

`src/shared/identity-vault.ts` speichert das Mapping von Platzhaltern auf Original-PII im Klartext in
`chrome.storage.local` unter `pg_identity_vault`. Die Dokumentation behauptet OS-Level-Verschlüsselung
(DPAPI/Keychain), die die Extension nicht implementiert.

Chrome-Extensions können DPAPI oder Keychain nicht direkt aufrufen. Optionen:

1. **Passphrase-abgeleiteter Schlüssel** (PBKDF2/Argon2), nur im Speicher gehalten.
2. **OS-Keystore über den Native Messaging Host** — der NMH wrappt/unwrappt einen Datenschlüssel.
3. **Hybrid:** ein zufälliger Datenschlüssel, verschlüsselt mit einem OS-gewrappten Schlüssel, plus Passphrase-Fallback.

## Entscheidung (vorgeschlagen)

- Den Vault mit **AES-256-GCM** verschlüsseln.
- Pro Profil einen zufälligen 256-Bit-Datenschlüssel erzeugen.
- Den Datenschlüssel mit einem OS-geschützten Schlüssel über den NMH wrappen (DPAPI auf Windows, Keychain auf macOS,
  libsecret auf Linux).
- Einen **Passphrase-Fallback** für browser-only oder Air-Gap-Installationen ohne NMH anbieten.
- Einen Envelope speichern: `{ version, keyId, iv, ciphertext, tag }`.
- Auto-Lock nach konfigurierbarer Idle-Zeit; explizites Lock/Unlock in der UI.
- Den bestehenden Klartext-Vault beim ersten Unlock migrieren; eine Rollback-Kopie behalten, bis die Migration
  verifiziert ist.

## Abgewogene Optionen

**Nur Passphrase.** Als Default abgelehnt: jeder Nutzer müsste ein Secret erfinden und merken, was Support-Last und Passwort-Wiederverwendung treibt.

**Nur OS-Keystore.** Abgelehnt: bricht browser-only Installationen und fügt eine harte NMH-Abhängigkeit für ein Kern-Datenschutzfeature hinzu.

**Storage dem OS/Browser überlassen.** Abgelehnt: `chrome.storage.local` wird von der
Extension nicht at rest verschlüsselt, und die aktuelle Dokumentationsaussage bliebe falsch.

## Konsequenzen

- Den Schlüssel zu verlieren heißt, den Vault zu verlieren; Recovery muss dokumentiert und getestet werden.
- Key-Rotation braucht einen versionierten Envelope und einen Migrationspfad.
- Die Datenschutzrichtlinie muss beschreiben, was verschlüsselt ist, wo Schlüssel liegen und was nicht geschützt ist.
- Tests müssen Migration, falschen Schlüssel, beschädigten Ciphertext, Lock/Unlock und Rotation abdecken.

## Implementierungshinweis (2026-11-26)

Stufe 1 landete in #23: AES-256-GCM-Envelope, zufälliger Datenschlüssel gewrappt mit einem
PBKDF2-SHA-256-Passphrase-Schlüssel, Session-only-Speicherung des Datenschlüssels, manuelles
Lock/Unlock, Passphrase-Änderung, Entfernen der Verschlüsselung, Migration und die
Privacy-/DPIA-Dokumentation. Idle-Auto-Lock und OS-Keystore-Wrapping landeten in
#185: DPAPI auf Windows, Keychain auf macOS, libsecret auf Linux, mit der
Passphrase als Fallback. „OS-Level-Encryption“ beschreibt nun den optionalen OS-
Unlock-Pfad akkurat; es ist keine Aussage über jedes gespeicherte Feld.
