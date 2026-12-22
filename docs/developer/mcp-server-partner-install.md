<!-- doc-face: external -->

# MCP server – partner installation

The Privacy Guardrail MCP server is a local stdio server that exposes Privacy
Guardrail detection to MCP-capable assistants. It is **assistive, not a gate**:
it gives the model tools to scan and redact text, but it cannot force a model or
a client to call them.

## What it does

- Runs locally over stdio. There is no network egress.
- Returns metadata-only findings: type, byte offsets, score and source. Matched
  values never leave the process.
- Provides four tools: `scan_text`, `scan_files` (at most 50 paths), `redact`
  and `policy_check`.
- Uses the packaged WASM engine with regex recognizers, company rules and the
  policy file. **NER is off by default**; it can be enabled with local model
  assets (`PG_MCP_NER=transformers` plus `PG_MCP_ASSET_ROOT`). Without it,
  person or organization names are not detected unless a company rule matches
  them.

## Product family

Privacy Guardrail is a product family with one shared detection core. This page
covers only the MCP server. The newest product is the **KI Blocker** (internal
name: AI Site Shield): it blocks or warns AI directories and wrappers from a
signed registry. Status: P0/P1 foundation, pilot, no GA. It is not part of this
package and cannot be tested here yet.

## Requirements

- Node.js 20 or newer.
- An MCP client that can launch stdio servers (for example Claude Desktop or
  Claude Code).
- A Privacy Guardrail release tarball, `privacy-guardrail-mcp-<version>.tgz`.

## Distribution and install

The MCP server is distributed **as a tarball through partners only**. There is
no npm registry publication, so no registry account is needed. Updates are
manual: partners receive a new tarball and reinstall it.

```bash
npm install -g ./privacy-guardrail-mcp-0.1.0.tgz
```

Without a global install, install it into a project and reference
`node_modules/.bin/privacy-guardrail-mcp` in the client configuration.

## Configure the MCP client

Add a server entry to the client configuration:

```json
{
  "mcpServers": {
    "privacy-guardrail": {
      "command": "privacy-guardrail-mcp",
      "env": {
        "PG_MCP_POLICY": "{\"enforcementMode\":\"assistive\",\"minConfidence\":0.65,\"companyRules\":[]}"
      }
    }
  }
}
```

`PG_MCP_POLICY` takes the policy as a single-line inline JSON string — not a
file path. A malformed value makes the server refuse to start (fail closed).

Restart the client and confirm that the four tools appear.

## Environment variables

| Variable | Purpose | Default |
| --- | --- | --- |
| `PG_MCP_WASM_DIR` | Engine directory. The launcher sets it to the bundled `engine/`; override only for custom builds. | bundled `engine/` |
| `PG_MCP_POLICY` | Policy as a single-line inline JSON string (`enforcementMode`, `minConfidence`, `companyRules`); not a file path. | none |
| `PG_MCP_MAX_FILE_BYTES` | Maximum bytes read per file by `scan_files`. | 1 MiB |
| `PG_MCP_SCAN_BUDGET_MS` | Time budget for one scan. | 5000 ms |
| `PG_MCP_NER` | NER provider: `fixture` or `transformers`. Off when unset. | off |
| `PG_MCP_ASSET_ROOT` | Root containing `models/` and `vendor/onnxruntime-web/` for NER. | current directory |
| `PG_MCP_LOG_FILE` | Optional file for metadata-only performance lines. | stderr |

The policy file supports `enforcementMode`, `minConfidence` and `companyRules`.
Tool parameters and response fields are documented in the packaged
`README.md`.

## Optional Claude Code hook

The tarball ships the `PreToolUse` hook (`src/hook/pg-hook-claude.mjs`) and
the consent-based installer (`install/install-claude-hook.mjs`). The hook is a
deterministic gate for tool calls; the stdio server stays assistive. The hook
calls the `pgscan` CLI, which is not part of the tarball; it is delivered
separately. Without `PGSCAN_PATH` the hook denies every matched tool call
(fail-closed).

```bash
node node_modules/privacy-guardrail-mcp/install/install-claude-hook.mjs
```

The installer asks once for consent and writes `.claude/settings.json` in the
current project (or `~/.claude/settings.json` with `--user`). It backs up the
file first and never overwrites unparseable JSON. Point `PGSCAN_PATH` at the
separately delivered `pgscan` binary before installing the hook; until that
binary has been handed over, leave the hook uninstalled.

## Security and limits

- Metadata-only output: no original values, no text logging.
- File reads are bounded by `PG_MCP_MAX_FILE_BYTES` and a scan budget.
- The server is assistive. A model can ignore or bypass the tools, and the
  server does not intercept the model's own output.
- Regex detection has false positives and false negatives; NER is off.
- Distribution is tarball-only through partners: no npm registry publication,
  so updates are manual.

## Verify and uninstall

Run a `scan_text` call with a test address such as `max@example.com` and expect
an `EMAIL` finding with byte offsets and no matched value in the response.

```bash
npm uninstall -g privacy-guardrail-mcp
```

## Troubleshooting

- **Engine not found:** reinstall the package; the `engine/` directory must be
  next to `bin/`.
- **Policy errors:** validate that `PG_MCP_POLICY` holds a single-line, valid
  JSON object (inline JSON, not a path).
- **Empty `scan_files` results:** check the file size limit and the scan
  budget.
