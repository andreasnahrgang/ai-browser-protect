/**
 * End-to-end check of the packed MCP server tarball.
 *
 * Packs mcp-server, installs the tarball into a throwaway project, launches the
 * installed bin over stdio and exercises the MCP handshake, tools/list and one
 * scan_text call. Fails if the response leaks the original value.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const root = path.resolve(import.meta.dirname, '..');
const work = mkdtempSync(path.join(tmpdir(), 'pg-mcp-e2e-'));

try {
  const packed = JSON.parse(
    execFileSync('npm', ['pack', '--json', '--pack-destination', work], {
      cwd: path.join(root, 'mcp-server'),
      encoding: 'utf8',
    })
  );
  const tarball = path.join(work, packed[0].filename);
  execFileSync('npm', ['init', '-y'], { cwd: work, stdio: 'ignore' });
  execFileSync('npm', ['install', '--no-audit', '--no-fund', tarball], {
    cwd: work,
    stdio: 'ignore',
  });

  const exerciseMcp = async (label) => {
    const transport = new StdioClientTransport({
      command: path.join(work, 'node_modules', '.bin', 'privacy-guardrail-mcp'),
      args: [],
      stderr: 'inherit',
    });
    const client = new Client({ name: `mcp-tarball-e2e-${label}`, version: '0.0.0' });
    try {
      await client.connect(transport);

      const { tools } = await client.listTools();
      const names = tools.map((tool) => tool.name).sort();
      const expected = ['policy_check', 'redact', 'scan_files', 'scan_text'];
      if (JSON.stringify(names) !== JSON.stringify(expected)) {
        throw new Error(`unexpected tools: ${names.join(', ')}`);
      }

      const email = 'max@example.com';
      const result = await client.callTool({
        name: 'scan_text',
        arguments: { text: `Kontakt: ${email}` },
      });
      const serialized = JSON.stringify(result);
      if (serialized.includes(email)) throw new Error('response leaked the original value');
      if (!serialized.includes('EMAIL')) throw new Error('response has no EMAIL finding');
    } finally {
      await client.close();
    }
  };

  await exerciseMcp('install');

  // Upgrade path: reinstall the tarball over the existing installation and
  // exercise the same handshake again. A true N→N+1 test needs two published
  // tarballs; this proves the reinstall-over-existing path.
  execFileSync('npm', ['install', '--no-audit', '--no-fund', tarball], {
    cwd: work,
    stdio: 'ignore',
  });
  await exerciseMcp('upgrade');

  // Claude hook + installer, both shipped in the tarball.
  const packageDir = path.join(work, 'node_modules', 'privacy-guardrail-mcp');
  const hookPath = path.join(packageDir, 'src', 'hook', 'pg-hook-claude.mjs');
  const hookEvent = JSON.stringify({
    hook_event_name: 'PreToolUse',
    tool_name: 'Bash',
    tool_input: { command: 'echo DE89 3704 0044 0532 0130 00' },
  });
  const hookOutput = execFileSync(process.execPath, [hookPath], {
    input: hookEvent,
    encoding: 'utf8',
    env: {
      ...process.env,
      // The tarball no longer ships a pgscan bin: the gate is the Rust binary.
      PGSCAN_PATH: process.env.PGSCAN_PATH ?? path.join(root, 'crate', 'target', 'release', 'pgscan'),
      PG_HOOK_LOG: path.join(work, 'audit.jsonl'),
    },
  });
  const decision = JSON.parse(hookOutput);
  if (decision?.hookSpecificOutput?.permissionDecision !== 'deny') {
    throw new Error(`hook did not deny: ${hookOutput}`);
  }
  if (hookOutput.includes('DE89')) throw new Error('hook leaked the original value');

  const projectDir = path.join(work, 'project');
  mkdirSync(projectDir, { recursive: true });
  execFileSync(
    process.execPath,
    [path.join(packageDir, 'install', 'install-claude-hook.mjs')],
    { cwd: projectDir, input: 'y\n', encoding: 'utf8' }
  );
  const settings = readFileSync(path.join(projectDir, '.claude', 'settings.json'), 'utf8');
  if (!settings.includes('pg-hook-claude.mjs')) {
    throw new Error('installer did not write the hook');
  }
  // The installer resolves the hook relative to its own location; in the packed
  // layout (<pkg>/install) that must land on <pkg>/src/hook, not <pkg>/install/mcp-server.
  const command = JSON.parse(settings)?.hooks?.PreToolUse?.[0]?.hooks?.[0]?.command;
  const referenced = String(command ?? '')
    .replaceAll('"', '')
    .split(/\s+/)
    .find((part) => part.endsWith('pg-hook-claude.mjs'));
  if (!referenced || !existsSync(referenced) || realpathSync(referenced) !== realpathSync(hookPath)) {
    throw new Error(`installer wrote a wrong hook path: ${command}`);
  }

  console.log(
    'mcp tarball e2e: ok (handshake, 4 tools, metadata-only scan_text, hook deny, installer)'
  );
} finally {
  rmSync(work, { recursive: true, force: true });
}
