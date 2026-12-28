/**
 * Privacy Guardrail — VS Code adapter.
 *
 * Thin wiring only: the engine comes from mcp-server/src (same WASM path as
 * the MCP server), all testable logic lives in the pure modules next to this
 * file. Every output here is metadata-only (type, score, offsets, counts) —
 * the matched value never reaches a diagnostic, log line or status item.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import * as vscode from 'vscode';

import { detectPii } from '../../mcp-server/src/engine';
import { McpFinding, byteSpansToUtf16 } from '../../mcp-server/src/findings';
import { logPerf } from '../../mcp-server/src/perf';
import { resolveMode } from '../../mcp-server/src/policy';
import type { DetectionOptions } from '../../src/shared/message-types';
import { copilotHookConfig } from './hook/config';
import { ScanState, scanDocumentState } from './incremental';
import { offsetsToRange } from './offsets';
import { redactedPasteText } from './paste';
import { placeholderAt } from './placeholders';
import {
  EXCLUDED_SEGMENTS,
  MAX_FILE_BYTES,
  MAX_WORKSPACE_FILES,
  WORKSPACE_BUDGET_MS,
  buildSummary,
  looksBinary,
  scanDecision,
  toFindings,
} from './scan';
import { diagnosticLevel, findingMessage } from './severity';

const DIAGNOSTIC_SOURCE = 'privacy-guardrail';
const OPEN_SCAN_DEBOUNCE_MS = 300;
const CONFIG_SECTION = 'privacyGuardrail';
const COPILOT_HOOK_FILE = ['.github', 'hooks', 'privacy-guardrail.json'];
const PRE_COMMIT_SCRIPT = ['.privacy-guardrail', 'pre-commit.mjs'];
const PASTE_EDIT_KIND = vscode.DocumentDropOrPasteEditKind.Text.append('privacyGuardrail');

interface Session {
  diagnostics: vscode.DiagnosticCollection;
  output: vscode.OutputChannel;
  status: vscode.StatusBarItem;
  /** In-process only, never logged or persisted: spans are needed for placeholder naming. */
  cache: Map<string, ScanState>;
  timers: Map<string, ReturnType<typeof setTimeout>>;
}

let session: Session | undefined;

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function workspaceRoot(): vscode.Uri | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri;
}

async function readWorkspaceFile(uri: vscode.Uri): Promise<string | undefined> {
  try {
    return new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
  } catch {
    return undefined;
  }
}

interface PlannedWrite {
  dir: vscode.Uri;
  name: string;
  content: string;
}

async function applyWrites(writes: PlannedWrite[]): Promise<void> {
  for (const write of writes) {
    await vscode.workspace.fs.createDirectory(write.dir);
    await vscode.workspace.fs.writeFile(
      vscode.Uri.joinPath(write.dir, write.name),
      Buffer.from(write.content, 'utf8')
    );
  }
}

/**
 * Consent installer for the Copilot preToolUse hook. Nothing is written on
 * activation; the hook file is only written after the modal confirmation.
 */
async function installCopilotHook(context: vscode.ExtensionContext): Promise<void> {
  const root = workspaceRoot();
  if (!root) {
    void vscode.window.showErrorMessage('Privacy Guardrail: Kein Workspace geöffnet.');
    return;
  }
  const hookPath = path.join(
    context.extensionPath,
    'dist-vs',
    'vs-plugin',
    'src',
    'hook',
    'pg-hook.mjs'
  );
  const target = COPILOT_HOOK_FILE.join('/');
  const body = `${JSON.stringify(copilotHookConfig(process.execPath, hookPath), null, 2)}\n`;
  const choice = await vscode.window.showWarningMessage(
    `Privacy Guardrail schreibt ${target}.\n\n` +
      `Der Hook ruft "${process.execPath}" mit "${hookPath}" auf. ` +
      'PGSCAN_PATH muss auf die pgscan-Binary zeigen (siehe README, "Gates (B2)"). ' +
      'Der Hook läuft erst in einem vertrauenswürdigen Workspace und nur im Copilot-Harness.',
    { modal: true },
    'Installieren'
  );
  if (choice !== 'Installieren') return;

  const [first, second] = COPILOT_HOOK_FILE;
  await applyWrites([
    {
      dir: vscode.Uri.joinPath(root, first!, second!),
      name: COPILOT_HOOK_FILE[2]!,
      content: body,
    },
  ]);
  const open = await vscode.window.showInformationMessage(
    `Privacy Guardrail: ${target} geschrieben.`,
    'Datei öffnen'
  );
  if (open) {
    await vscode.window.showTextDocument(
      vscode.Uri.joinPath(root, first!, second!, COPILOT_HOOK_FILE[2]!)
    );
  }
}

/**
 * Consent installer for lefthook/husky. Writes the gate script plus the
 * manager's config; it never touches .git/hooks (that is the team's manager).
 */
async function installPreCommit(context: vscode.ExtensionContext): Promise<void> {
  const root = workspaceRoot();
  if (!root) {
    void vscode.window.showErrorMessage('Privacy Guardrail: Kein Workspace geöffnet.');
    return;
  }
  const pick = await vscode.window.showQuickPick(
    [
      { label: 'lefthook', description: 'lefthook.yml' },
      { label: 'husky', description: '.husky/pre-commit' },
    ],
    { placeHolder: 'Hook-Manager für den Pre-Commit-Check wählen' }
  );
  if (!pick) return;

  const template = fs.readFileSync(
    path.join(context.extensionPath, 'templates', 'pre-commit.mjs'),
    'utf8'
  );
  const writes: PlannedWrite[] = [
    {
      dir: vscode.Uri.joinPath(root, PRE_COMMIT_SCRIPT[0]!),
      name: PRE_COMMIT_SCRIPT[1]!,
      content: template,
    },
  ];
  let note = '';
  let manual = '';

  if (pick.label === 'husky') {
    const dir = vscode.Uri.joinPath(root, '.husky');
    const existing = await readWorkspaceFile(vscode.Uri.joinPath(dir, 'pre-commit'));
    const line = 'node .privacy-guardrail/pre-commit.mjs';
    if (existing === undefined) {
      writes.push({ dir, name: 'pre-commit', content: `# Privacy Guardrail\n${line}\n` });
    } else if (!existing.includes(line)) {
      writes.push({
        dir,
        name: 'pre-commit',
        content: `${existing}${existing.endsWith('\n') ? '' : '\n'}${line}\n`,
      });
    } else {
      note = '.husky/pre-commit enthält den Aufruf bereits.';
    }
  } else {
    const dir = root;
    const existing = await readWorkspaceFile(vscode.Uri.joinPath(dir, 'lefthook.yml'));
    const block =
      'pre-commit:\n  commands:\n    privacy-guardrail:\n' +
      '      run: node .privacy-guardrail/pre-commit.mjs\n';
    if (existing === undefined) {
      writes.push({ dir, name: 'lefthook.yml', content: block });
    } else if (existing.includes('privacy-guardrail/pre-commit.mjs')) {
      note = 'lefthook.yml enthält den Aufruf bereits.';
    } else if (!/^pre-commit:/m.test(existing)) {
      writes.push({
        dir,
        name: 'lefthook.yml',
        content: `${existing}${existing.endsWith('\n') ? '' : '\n'}\n${block}`,
      });
    } else {
      manual = `lefthook.yml hat bereits einen pre-commit-Block. Bitte diesen Eintrag ergänzen:\n${block}`;
    }
  }

  const list = writes
    .map((write) => vscode.workspace.asRelativePath(vscode.Uri.joinPath(write.dir, write.name)))
    .join('\n');
  const choice = await vscode.window.showWarningMessage(
    `Privacy Guardrail schreibt:\n${list}\n\n` +
      `Die Aktivierung in .git/hooks übernimmt ${pick.label} — die Extension schreibt dort nichts.` +
      (manual ? `\n\n${manual}` : '') +
      (note ? `\n\n${note}` : ''),
    { modal: true },
    'Installieren'
  );
  if (choice !== 'Installieren') return;

  await applyWrites(writes);
  const open = await vscode.window.showInformationMessage(
    'Privacy Guardrail: Pre-Commit-Konfiguration geschrieben. ' +
      'PGSCAN_PATH muss auf die pgscan-Binary zeigen; CI-Templates liegen im Extension-README.',
    'README öffnen'
  );
  if (open) {
    await vscode.window.showTextDocument(vscode.Uri.joinPath(context.extensionUri, 'README.md'));
  }
}

function config(): vscode.WorkspaceConfiguration {
  return vscode.workspace.getConfiguration(CONFIG_SECTION);
}

/** Per-call options: regex stage only, same shape the MCP server uses. */
function detectionOptions(): DetectionOptions {
  const options: DetectionOptions = { ner_provider: 'off', ner_enabled: false };
  const minConfidence = config().get<number>('minConfidence');
  if (typeof minConfidence === 'number') options.min_confidence = minConfidence;
  return options;
}

function currentLevel(): ReturnType<typeof diagnosticLevel> {
  return diagnosticLevel(resolveMode({ enforcementMode: config().get<string>('enforcementMode') }));
}

function toVsRange(range: ReturnType<typeof offsetsToRange>): vscode.Range {
  return new vscode.Range(
    range.start.line,
    range.start.character,
    range.end.line,
    range.end.character
  );
}

function toDiagnostics(text: string, findings: McpFinding[]): vscode.Diagnostic[] {
  const error = currentLevel() === 'error';
  return findings.map((finding) => {
    const diagnostic = new vscode.Diagnostic(
      toVsRange(offsetsToRange(text, finding)),
      findingMessage(finding.type, finding.score),
      error ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning
    );
    diagnostic.source = DIAGNOSTIC_SOURCE;
    return diagnostic;
  });
}

function updateStatus(): void {
  const current = session;
  if (!current) return;
  const editor = vscode.window.activeTextEditor;
  const count = editor ? (current.diagnostics.get(editor.document.uri)?.length ?? 0) : 0;
  current.status.text =
    count === 0 ? '$(shield) Privacy Guardrail' : `$(shield) Privacy Guardrail: ${count}`;
  current.status.tooltip =
    count === 0
      ? 'Keine PII-Fundstellen im aktiven Editor.'
      : `${count} PII-Fundstelle(n) im aktiven Editor (nur Metadaten).`;
  current.status.show();
}

async function scanDocument(document: vscode.TextDocument, kind: 'open' | 'save'): Promise<void> {
  const current = session;
  if (!current) return;
  const key = document.uri.toString();
  const started = Date.now();
  const decision = scanDecision(document);
  if (!decision.scan) {
    current.cache.delete(key);
    current.diagnostics.delete(document.uri);
    updateStatus();
    return;
  }

  const text = document.getText();
  let findings: McpFinding[] = [];
  let ok = true;
  try {
    const outcome = await scanDocumentState(
      current.cache.get(key),
      text,
      detectionOptions(),
      detectPii
    );
    findings = outcome.state.findings;
    current.cache.set(key, outcome.state);
    current.diagnostics.set(document.uri, toDiagnostics(text, findings));
  } catch (error) {
    ok = false;
    current.cache.delete(key);
    current.diagnostics.delete(document.uri);
    current.output.appendLine(`scan failed: ${describeError(error)}`);
  } finally {
    logPerf({
      event: kind === 'save' ? 'vs_save_scan' : 'vs_open_scan',
      ms: Date.now() - started,
      findings: findings.length,
      ok,
    });
  }
  updateStatus();
}

class PlaceholderActions implements vscode.CodeActionProvider {
  provideCodeActions(
    document: vscode.TextDocument,
    _range: vscode.Range,
    context: vscode.CodeActionContext
  ): vscode.CodeAction[] {
    const cached = session?.cache.get(document.uri.toString());
    if (!cached || cached.spans.length === 0) return [];
    const actions: vscode.CodeAction[] = [];
    for (const diagnostic of context.diagnostics) {
      if (diagnostic.source !== DIAGNOSTIC_SOURCE) continue;
      const start = document.offsetAt(diagnostic.range.start);
      const end = document.offsetAt(diagnostic.range.end);
      const index = cached.findings.findIndex((f) => f.start === start && f.end === end);
      if (index < 0) continue;
      const placeholder = placeholderAt(cached.spans, index);
      if (!placeholder) continue;
      const action = new vscode.CodeAction(
        `Privacy Guardrail: Ersetze mit ${placeholder}`,
        vscode.CodeActionKind.QuickFix
      );
      action.diagnostics = [diagnostic];
      action.edit = new vscode.WorkspaceEdit();
      action.edit.replace(document.uri, diagnostic.range, placeholder);
      actions.push(action);
    }
    return actions;
  }
}

class PasteRedactor implements vscode.DocumentPasteEditProvider {
  async provideDocumentPasteEdits(
    _document: vscode.TextDocument,
    _ranges: readonly vscode.Range[],
    dataTransfer: vscode.DataTransfer,
    _context: vscode.DocumentPasteEditContext,
    token: vscode.CancellationToken
  ): Promise<vscode.DocumentPasteEdit[]> {
    if (token.isCancellationRequested) return [];
    const item = dataTransfer.get('text/plain');
    if (!item) return [];
    try {
      const text = await item.asString();
      if (!text || text.length > MAX_FILE_BYTES || looksBinary(text)) return [];
      const spans = await detectPii(text, detectionOptions());
      if (spans.length === 0) return [];
      const redacted = redactedPasteText(text, spans, byteSpansToUtf16(text, spans));
      if (redacted.replaced === 0) return [];
      const edit = new vscode.DocumentPasteEdit(
        redacted.text,
        `Privacy Guardrail: Einfügen mit ${redacted.replaced} Platzhalter(n)`,
        PASTE_EDIT_KIND
      );
      // Rank below the normal paste edit: this is an offered alternative, not
      // an automatic replacement ("blockt Paste" is never a claim).
      edit.yieldTo = [vscode.DocumentDropOrPasteEditKind.Text];
      return [edit];
    } catch (error) {
      session?.output.appendLine(`paste scan failed: ${describeError(error)}`);
      return [];
    }
  }
}

async function scanWorkspace(): Promise<void> {
  const current = session;
  if (!current) return;
  const started = Date.now();
  current.output.show(true);
  try {
    const uris = await vscode.workspace.findFiles(
      '**/*',
      `**/{${EXCLUDED_SEGMENTS.join(',')}}/**`,
      MAX_WORKSPACE_FILES
    );
    const all: McpFinding[] = [];
    let files = 0;
    let skipped = 0;
    let partial = false;
    const decoder = new TextDecoder('utf-8');
    for (const uri of uris) {
      if (Date.now() - started > WORKSPACE_BUDGET_MS) {
        partial = true;
        break;
      }
      const bytes = await vscode.workspace.fs.readFile(uri);
      if (bytes.byteLength > MAX_FILE_BYTES) {
        skipped += 1;
        continue;
      }
      const text = decoder.decode(bytes);
      if (looksBinary(text)) {
        skipped += 1;
        continue;
      }
      const spans = await detectPii(text, detectionOptions());
      const findings = toFindings(spans, byteSpansToUtf16(text, spans));
      current.diagnostics.set(uri, toDiagnostics(text, findings));
      all.push(...findings);
      files += 1;
    }
    const summary = buildSummary(all, { files, skipped, partial });
    current.output.appendLine(
      `scan workspace: ${JSON.stringify(summary)} in ${Date.now() - started} ms`
    );
    logPerf({
      event: 'vs_scan_workspace',
      ms: Date.now() - started,
      findings: summary.findings,
      files: summary.files,
      partial,
    });
    updateStatus();
  } catch (error) {
    current.output.appendLine(`scan workspace failed: ${describeError(error)}`);
  }
}

function registerMcpProvider(
  context: vscode.ExtensionContext,
  wasmDir: string,
  output: vscode.OutputChannel
): void {
  const register = vscode.lm?.registerMcpServerDefinitionProvider;
  if (typeof register !== 'function') return; // forks without the API stay assistive (F9)
  const serverPath = path.join(context.extensionPath, 'mcp-dist', 'mcp-server', 'src', 'server.js');
  try {
    const provider: vscode.McpServerDefinitionProvider = {
      provideMcpServerDefinitions: () => [
        // process.execPath is the editor's own Node (VS Code API docs recommend it
        // for Node-based stdio servers); the server inherits PG_MCP_WASM_DIR here.
        new vscode.McpStdioServerDefinition('Privacy Guardrail', process.execPath, [serverPath], {
          PG_MCP_WASM_DIR: wasmDir,
        }),
      ],
    };
    context.subscriptions.push(register('privacyGuardrailMcp', provider));
  } catch (error) {
    // MCP is additive: the extension keeps scanning without it.
    output.appendLine(`MCP registration failed: ${describeError(error)}`);
  }
}

function scheduleOpenScan(document: vscode.TextDocument): void {
  const current = session;
  if (!current) return;
  const key = document.uri.toString();
  const pending = current.timers.get(key);
  if (pending) clearTimeout(pending);
  current.timers.set(
    key,
    setTimeout(() => {
      current.timers.delete(key);
      void scanDocument(document, 'open');
    }, OPEN_SCAN_DEBOUNCE_MS)
  );
}

export function activate(context: vscode.ExtensionContext): void {
  // engine.ts resolves the bundled glue through this variable (ADR 0015 §3).
  process.env.PG_MCP_WASM_DIR = path.join(context.extensionPath, 'wasm-src');

  const diagnostics = vscode.languages.createDiagnosticCollection('privacyGuardrail');
  const output = vscode.window.createOutputChannel('Privacy Guardrail');
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  session = { diagnostics, output, status, cache: new Map(), timers: new Map() };

  context.subscriptions.push(
    diagnostics,
    output,
    status,
    vscode.commands.registerCommand('privacyGuardrail.scanWorkspace', scanWorkspace),
    vscode.commands.registerCommand('privacyGuardrail.installCopilotHook', () =>
      installCopilotHook(context)
    ),
    vscode.commands.registerCommand('privacyGuardrail.installPreCommit', () =>
      installPreCommit(context)
    ),
    vscode.languages.registerCodeActionsProvider(
      { scheme: 'file' },
      new PlaceholderActions(),
      { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }
    ),
    vscode.languages.registerDocumentPasteEditProvider(
      { scheme: 'file' },
      new PasteRedactor(),
      { providedPasteEditKinds: [PASTE_EDIT_KIND], pasteMimeTypes: ['text/plain'] }
    ),
    vscode.workspace.onWillSaveTextDocument((event) => {
      if (!scanDecision(event.document).scan) return;
      event.waitUntil(scanDocument(event.document, 'save'));
    }),
    vscode.workspace.onDidOpenTextDocument(scheduleOpenScan),
    vscode.workspace.onDidCloseTextDocument((document) => {
      const key = document.uri.toString();
      const pending = session?.timers.get(key);
      if (pending) clearTimeout(pending);
      session?.timers.delete(key);
      session?.cache.delete(key);
      updateStatus();
    }),
    vscode.window.onDidChangeActiveTextEditor(() => updateStatus()),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration(CONFIG_SECTION)) return;
      for (const editor of vscode.window.visibleTextEditors) {
        void scanDocument(editor.document, 'open');
      }
    })
  );

  registerMcpProvider(context, process.env.PG_MCP_WASM_DIR, output);
  for (const document of vscode.workspace.textDocuments) scheduleOpenScan(document);
  updateStatus();
}

export function deactivate(): void {
  for (const timer of session?.timers.values() ?? []) clearTimeout(timer);
  session = undefined;
}
