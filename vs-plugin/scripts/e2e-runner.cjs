/**
 * Principal-reviewer E2E for the VS Code adapter (run inside a real VS Code
 * extension host via `--extensionTestsPath`, see scripts below).
 * Covers the manual PRUEFLISTE.md scenarios programmatically:
 *   VS1 diagnostics (3 findings, metadata-only, warning severity)
 *   VS2 quick fix (WorkspaceEdit replaces EMAIL with [EMAIL_1])
 *   VS3 enforcementMode "block" -> error severity (then reverted)
 *   VS5 scanWorkspace finds PII in a file that was never opened
 *   VS6 clean file -> zero diagnostics
 * Not covered here (by design): VS4 paste (best-effort UI flow, covered by
 * tests/vs-plugin paste suite) and VS7 Copilot MCP (needs pgscan, ADR 0024).
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');

const PII_TEXT = [
  'Kunde: Max Mustermann',
  'E-Mail: max@example.com',
  'IBAN: DE89 3704 0044 0532 0130 00',
  'Telefon: +49 170 1234567',
  'Kundennummer: KU-2026-0042',
  '',
].join('\n');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(label, probe, timeoutMs = 15000, stepMs = 250) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`${label}: Bedingung nach ${timeoutMs} ms nicht erfuellt`);
    await sleep(stepMs);
  }
}

function assertMetadataOnly(serialized, label) {
  for (const secret of ['max@example.com', 'DE89 3704', '1234567', 'Mustermann', 'KU-2026-0042']) {
    assert.ok(!serialized.includes(secret), `${label}: Originalwert "${secret}" darf nicht in Ausgaben stehen`);
  }
}

async function run() {
  const root = vscode.workspace.workspaceFolders[0].uri.fsPath;
  assert.ok(root, 'Kein Workspace-Ordner geoeffnet');

  // VS1: open the PII file, expect 3 metadata-only warning diagnostics.
  const piiUri = vscode.Uri.file(path.join(root, 'testdatei-pii.md'));
  const piiDoc = await vscode.workspace.openTextDocument(piiUri);
  await vscode.window.showTextDocument(piiDoc);
  const diags = await waitFor('VS1', () => {
    const found = vscode.languages.getDiagnostics(piiUri);
    return found.length === 3 ? found : undefined;
  });
  const serialized = JSON.stringify(diags);
  for (const type of ['EMAIL', 'IBAN', 'PHONE']) {
    assert.ok(serialized.includes(type), `VS1: Fundstelle ${type} fehlt`);
  }
  for (const diag of diags) {
    assert.strictEqual(diag.source, 'privacy-guardrail', 'VS1: Diagnostic-Source');
    assert.strictEqual(diag.severity, vscode.DiagnosticSeverity.Warning, 'VS1: assistive Mode = Warning');
    assert.ok(/PII erkannt: (EMAIL|IBAN|PHONE)/.test(diag.message), 'VS1: Message metadata-only');
  }
  assertMetadataOnly(serialized, 'VS1');
  console.log(`VS1 ok: 3 Diagnostics (EMAIL/IBAN/PHONE), Warning, metadata-only`);

  // VS2: quick fix on the EMAIL diagnostic replaces it with [EMAIL_1].
  const emailDiag = diags.find((diag) => diag.message.includes('EMAIL'));
  const actions = await vscode.commands.executeCommand(
    'vscode.executeCodeActionProvider',
    piiUri,
    emailDiag.range
  );
  const fix = actions.find((action) => action.edit);
  assert.ok(fix, 'VS2: kein Quick Fix angeboten');
  assert.ok(fix.title.includes('[EMAIL_1]'), `VS2: unerwarteter Quick-Fix-Titel "${fix.title}"`);
  const edits = fix.edit.get(piiUri);
  assert.strictEqual(edits.length, 1, 'VS2: genau ein Replace-Edit erwartet');
  assert.strictEqual(edits[0].newText, '[EMAIL_1]', 'VS2: Placeholder-Text');
  assert.ok(edits[0].range.isEqual(emailDiag.range), 'VS2: Edit-Range deckt die Fundstelle');
  console.log('VS2 ok: Quick Fix "Ersetze mit [EMAIL_1]" mit korrekter Range');

  // VS3: enforcementMode "block" upgrades the visible editor to errors, then revert.
  await vscode.workspace
    .getConfiguration('privacyGuardrail')
    .update('enforcementMode', 'block', vscode.ConfigurationTarget.Workspace);
  try {
    await waitFor('VS3', () => {
      const found = vscode.languages.getDiagnostics(piiUri);
      return found.length === 3 &&
        found.every((diag) => diag.severity === vscode.DiagnosticSeverity.Error)
        ? found
        : undefined;
    });
    console.log('VS3 ok: enforcementMode "block" -> 3 Errors (nichts wird blockiert, nur Severity)');
  } finally {
    await vscode.workspace
      .getConfiguration('privacyGuardrail')
      .update('enforcementMode', undefined, vscode.ConfigurationTarget.Workspace);
  }

  // VS5: scanWorkspace picks up a never-opened file with the same PII.
  const wsUri = vscode.Uri.file(path.join(root, 'e2e-ws-scan.md'));
  fs.writeFileSync(wsUri.fsPath, PII_TEXT);
  try {
    await vscode.commands.executeCommand('privacyGuardrail.scanWorkspace');
    const wsDiags = await waitFor('VS5', () => {
      const found = vscode.languages.getDiagnostics(wsUri);
      return found.length === 3 ? found : undefined;
    });
    assertMetadataOnly(JSON.stringify(wsDiags), 'VS5');
    console.log('VS5 ok: Workspace-Scan fand 3 Fundstellen in nie geoeffneter Datei, metadata-only');
  } finally {
    try { fs.unlinkSync(wsUri.fsPath); } catch { /* temp file best effort */ }
  }

  // VS6: clean file stays without diagnostics.
  const cleanUri = vscode.Uri.file(path.join(root, 'testdatei-sauber.md'));
  const cleanDoc = await vscode.workspace.openTextDocument(cleanUri);
  await vscode.window.showTextDocument(cleanDoc);
  await sleep(1500); // debounce 300 ms + margin; afterwards zero is a stable negative
  assert.strictEqual(vscode.languages.getDiagnostics(cleanUri).length, 0, 'VS6: saubere Datei darf keine Diagnostics haben');
  console.log('VS6 ok: negative Kontrolle ohne Diagnostics');

  console.log('E2E SUMMARY: VS1,VS2,VS3,VS5,VS6 ok (VS4 paste covered by Jest paste suite, VS7 Copilot-MCP skipped by design)');
}

module.exports = { run };
