#!/usr/bin/env node
/**
 * Repo entry point for the Claude Code PreToolUse installer (A2.1).
 *
 * The authoritative source is `mcp-server/install-claude-hook.mjs` (packed by
 * `prepack` as `install/install-claude-hook.mjs`). This file only forwards to
 * it, so repo and tarball cannot drift into two path logics. Same CLI:
 *
 *   node scripts/install-claude-hook.mjs          # <cwd>/.claude/settings.json
 *   node scripts/install-claude-hook.mjs --user   # ~/.claude/settings.json
 *
 * Standalone: Node built-ins only.
 */
import '../mcp-server/install-claude-hook.mjs';
