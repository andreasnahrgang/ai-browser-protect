#!/usr/bin/env node
/**
 * Launcher for the packaged MCP server. The WASM engine artifacts are bundled
 * in ../engine by the prepack step, so the server also works outside the
 * source tree.
 */
const path = require('node:path');

process.env.PG_MCP_WASM_DIR ??= path.join(__dirname, '..', 'engine');
const { startServer } = require(path.join(__dirname, '..', 'dist-mcp', 'mcp-server', 'src', 'server.js'));
startServer();
