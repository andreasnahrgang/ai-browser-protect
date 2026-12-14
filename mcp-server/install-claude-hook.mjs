#!/usr/bin/env node
/**
 * Consent installer for the Claude Code PreToolUse gate (A2.1).
 *
 * Source for the packaged copy at `install/install-claude-hook.mjs` (written by
 * `prepack`, see package.json). Two layouts are supported:
 *
 *   <pkg>/install/install-claude-hook.mjs   tarball  → <pkg>/src/hook/…
 *   <repo>/scripts/install-claude-hook.mjs  repo     → <repo>/mcp-server/src/hook/…
 *
 * Writes one `hooks.PreToolUse` entry into a settings.json. Nothing is written
 * without an explicit "y": the installer is the consent boundary, there is no
 * silent-write path.
 *
 *   node …/install-claude-hook.mjs          # <cwd>/.claude/settings.json
 *   node …/install-claude-hook.mjs --user   # ~/.claude/settings.json
 *
 * Existing settings are parsed first; a file that does not parse is never
 * overwritten. A backup is written next to the target before any change.
 * Standalone: Node built-ins only.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const MATCHER = 'Bash|PowerShell|Edit|Write|NotebookEdit|WebFetch|Task|mcp__.*';
const HOOK_MARKER = 'pg-hook-claude.mjs';

const here = dirname(fileURLToPath(import.meta.url));
// Same file, two layouts: packed (<pkg>/install) and repo (<repo>/scripts).
const hookPath = [
  join(here, '..', 'src', 'hook', HOOK_MARKER),
  join(here, '..', 'mcp-server', 'src', 'hook', HOOK_MARKER),
].find(existsSync);
// Repo-only build artifact; a packed install relies on PGSCAN_PATH instead.
const pgscanPath = join(here, '..', 'crate', 'target', 'release', 'pgscan');

function quote(value) {
  return /[\s"]/.test(value) ? `"${value.replaceAll('"', '\\"')}"` : value;
}

function buildCommand() {
  const node = `node ${quote(hookPath)}`;
  // A pgscan on the PATH is fine; a found build artifact is passed explicitly.
  // `env` is POSIX-only — on Windows the variable has to come from the environment.
  if (!existsSync(pgscanPath) || process.platform === 'win32') {
    return { command: node, pgscanEmbedded: false };
  }
  return { command: `env PGSCAN_PATH=${quote(pgscanPath)} ${node}`, pgscanEmbedded: true };
}

function hooksOf(settings) {
  const entries = settings?.hooks?.PreToolUse;
  if (!Array.isArray(entries)) return [];
  const commands = [];
  for (const entry of entries) {
    for (const hook of entry?.hooks ?? []) {
      if (typeof hook?.command === 'string') commands.push(hook.command);
    }
  }
  return commands;
}

async function main() {
  if (!hookPath) {
    console.error(
      `Abbruch: ${HOOK_MARKER} nicht gefunden. Der Installer erwartet das gepackte Layout ` +
        '(<pkg>/install + <pkg>/src/hook) oder das Repo (<repo>/scripts + <repo>/mcp-server/src/hook).',
    );
    process.exitCode = 1;
    return;
  }

  const userScope = process.argv.includes('--user');
  const target = userScope
    ? join(homedir(), '.claude', 'settings.json')
    : join(process.cwd(), '.claude', 'settings.json');
  const { command, pgscanEmbedded } = buildCommand();

  let settings = {};
  if (existsSync(target)) {
    try {
      settings = JSON.parse(readFileSync(target, 'utf8'));
    } catch {
      console.error(`Abbruch: ${target} ist kein gültiges JSON. Die Datei wird nicht verändert.`);
      process.exitCode = 1;
      return;
    }
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
      console.error(`Abbruch: ${target} enthält kein JSON-Objekt. Die Datei wird nicht verändert.`);
      process.exitCode = 1;
      return;
    }
  }

  const existing = hooksOf(settings);
  if (existing.includes(command)) {
    console.log(`Bereits installiert in ${target} — nichts geändert.`);
    printNotes(target, command, pgscanEmbedded);
    return;
  }
  if (existing.some((entry) => entry.includes(HOOK_MARKER))) {
    console.error(
      `Abbruch: ${target} verweist bereits auf ${HOOK_MARKER}, aber mit einem anderen command.\n` +
        'Diesen Eintrag zuerst entfernen (oder das Repo an den alten Pfad zurücklegen).',
    );
    process.exitCode = 1;
    return;
  }

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(
    `Privacy Guardrail: PreToolUse-Gate in ${target} eintragen? [y/N] `,
  );
  rl.close();
  if (!/^y(es)?$/i.test(answer.trim())) {
    console.log('Abgebrochen — keine Änderung.');
    return;
  }

  settings.hooks ??= {};
  settings.hooks.PreToolUse ??= [];
  settings.hooks.PreToolUse.push({
    matcher: MATCHER,
    hooks: [{ type: 'command', command, timeout: 10, onFailure: 'block' }],
  });

  mkdirSync(dirname(target), { recursive: true });
  let backup = null;
  if (existsSync(target)) {
    backup = `${target}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    copyFileSync(target, backup);
  }
  writeFileSync(target, `${JSON.stringify(settings, null, 2)}\n`);

  console.log(`Geschrieben: ${target}`);
  if (backup) console.log(`Backup:     ${backup}`);
  printNotes(target, command, pgscanEmbedded, backup);
}

function printNotes(target, command, pgscanEmbedded, backup) {
  console.log('');
  console.log('Entfernen: den PreToolUse-Eintrag mit diesem command aus der Datei löschen,');
  console.log(`           oder die Datei aus dem Backup wiederherstellen${backup ? ` (${backup})` : ''}.`);
  console.log(`           command: ${command}`);
  if (pgscanEmbedded) {
    console.log('');
    console.log('PGSCAN_PATH ist im command eingetragen. Die Binary wird separat verteilt;');
    console.log('nach einem Repo-/Binary-Umzug den Installer erneut ausführen.');
  } else {
    console.log('');
    console.log('WARNUNG: PGSCAN_PATH steht nicht im command (Binary nicht gefunden oder Windows).');
    console.log('PGSCAN_PATH muss beim Start von Claude Code gesetzt sein (Rust-Binary bauen mit');
    console.log('`cargo build --release --bin pgscan`); ohne sie verweigert der Hook fail-closed');
    console.log('jeden Tool-Aufruf.');
  }
  console.log('');
  console.log(`Aktiv für: ${MATCHER}`);
  console.log('Timeout 10 s, onFailure "block". Ein Neustart von Claude Code ist nötig.');
  console.log(`Ziel-Ebene: ${target}`);
}

main().catch((error) => {
  console.error(`Installer fehlgeschlagen: ${error?.message ?? error}`);
  process.exitCode = 1;
});
