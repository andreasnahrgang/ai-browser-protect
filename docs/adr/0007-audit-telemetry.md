<!-- doc-face: evidence -->
# Audit ist standardmäßig lokal und inhaltsfrei; SIEM-Weiterleitung ist opt-in

- **Status:** Angenommen — 2026-11-26
- **Angenommen mit:** Zweistufiger Rollout: zuerst lokales hash-verkettetes Log mit signiertem Export; danach SIEM-Weiterleitung als Opt-in.
- **Datum:** 2026-11-26
- **Feature:** C1, C2, C5, C8, E5
- **Ersetzt:** keines

## Kontext

Enterprise-Käufer verlangen Evidenz: wer welche Kategorie eingefügt hat, wann eine Policy geändert wurde, ob eine Regel
angewendet wurde und ob jemand einen Block umgangen hat. Gleichzeitig ist das Wertversprechen des Produkts,
dass Prompt- und Response-Inhalte nie die Maschine verlassen.

Die Dokumentation verspricht bereits ein hash-verkettetes Audit-Log, einen Incident-Reporter und einen
SIEM-Forwarder, aber keines davon existiert.

## Entscheidung (vorgeschlagen)

- **Default:** ein lokales, append-only, hash-verkettetes Audit-Log im Storage der Extension.
- Events enthalten nur Metadaten: Zeitstempel, Event-Typ, Severity, Tenant-ID, Policy-Version, Regel-
  IDs, Kategorie-Zählungen und HMAC-basierte Actor-/Device-Identifikatoren. Nie Prompt-Text, Response-Text,
  Original-PII-Werte oder Regel-Patterns.
- **Retention** ist konfigurierbar (Tage und maximale Einträge) mit sicherem Löschen.
- **Export** erzeugt signiertes JSONL/CSV, das ein SIEM einlesen kann.
- **SIEM-Weiterleitung ist per Policy opt-in**, nutzt mTLS oder einen authentifizierten Webhook, batcht Events,
  wiederholt mit Backoff und spoolt lokal, wenn der Endpoint nicht verfügbar ist.
- Ein Kill-Switch deaktiviert die Weiterleitung sofort, ohne das lokale Auditing zu stoppen.

## Abgewogene Optionen

**Gar kein Audit.** Abgelehnt: Enterprise-Vertrieb und Incident Response brauchen beide Evidenz.

**Volles Content-Logging.** Abgelehnt: verletzt das Datenschutzversprechen und schafft ein hochwertiges Angriffsziel.

**Nur Cloud-Audit.** Abgelehnt: bricht Offline- und Air-Gap-Deployments und fügt einen Datenverarbeiter hinzu.

**Nur lokal, kein Export.** Abgelehnt: Kunden müssen ihr SIEM speisen und Evidenz nach ihrer eigenen Policy aufbewahren können.

## Konsequenzen

- Privacy Boundary und DPIA müssen jedes Audit-Feld und jedes optionale Netzwerkziel listen.
- HMAC-Keys und Tenant-Salts müssen verwaltet und rotiert werden.
- Tamper-Verifikation muss offline verfügbar sein (`pg-audit verify`).
- Support-Bundles müssen redigiert sein und dürfen nie Vault-Inhalte enthalten.

## Implementierungshinweis (2026-11-26)

Stufe 1 landete in #22: eine lokale, append-only SHA-256-Hash-Kette mit einem
HMAC-SHA-256-Checkpoint, ein einzelner Background-Writer, metadata-only Events,
Retention nach Alter und Eintragszahl, JSON-Export und ein Offline-Verifier
(`scripts/audit-verify.js`). Der Export ist HMAC-signiert, nicht public-key-signiert.
Es gibt keine SIEM-Weiterleitung, keinen Netzwerk-Egress und keinen Incident-Reporter.

Die SIEM-Weiterleitung bleibt Stufe 2. Ihr mTLS-Endpoint, Batching, Retry, Spool und
Kill-Switch sind nicht implementiert und dürfen nicht als verfügbar beschrieben werden. Ein vollständiger
lokaler Rewrite von Log und Checkpoint durch jemanden mit dem HMAC-Key ist ohne externes Anchoring nicht
erkennbar; diese Einschränkung ist in `docs/security/audit-log.md` dokumentiert.

Implementierungshinweis (2026-12-01): Stufe 2a landete mit dem `AUDIT_BATCH`-
Protokoll. Die Extension bleibt frei von Audit-Egress: Sie übergibt die
metadata-only Events seit dem `pg_audit_siem_cursor` (begrenzte Batches) an den
Native Messaging Host, der sie in einer größenbegrenzten JSONL-Datei spoolt und
an einen per Policy konfigurierten Webhook mit Bearer-Auth, Batching, begrenztem
exponentiellem Backoff und Kill-Switch-Gating weiterleitet. Die Weiterleitung ist opt-in und standardmäßig
aus. mTLS-Client-Zertifikate, CEF/OCSF-Formate und der Incident-Reporter
bleiben nicht implementiert und dürfen nicht als verfügbar beschrieben werden.
