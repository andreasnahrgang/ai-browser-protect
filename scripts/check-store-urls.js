#!/usr/bin/env node
'use strict';

// Smoke test for the public store listing URLs, run after a website deploy.
// The dashboard stays the upstream truth; this only proves the public URLs
// still resolve. Stores answer bots with 403/429/503, so those count as
// unknown (no alarm) - only 404/410 or unexpected failures are findings.

const fs = require('fs');
const path = require('path');

const UNKNOWN_STATUSES = [403, 429, 503];
const MISSING_STATUSES = [404, 410];

function classifyStoreUrlStatus(status) {
  if (status === 200) {
    return 'ok';
  }
  if (UNKNOWN_STATUSES.includes(status)) {
    return 'unknown';
  }
  if (MISSING_STATUSES.includes(status)) {
    return 'missing';
  }
  return 'error';
}

function listingTargets(snapshot) {
  const channels = (snapshot && snapshot.channels) || {};
  const targets = [];
  for (const [channel, entry] of Object.entries(channels)) {
    if (entry && typeof entry.listing === 'string') {
      targets.push({ channel, url: entry.listing });
    }
  }
  return targets;
}

function exitCodeFor(results) {
  return results.some((result) => result.outcome === 'missing' || result.outcome === 'error') ? 1 : 0;
}

async function checkUrl(target) {
  try {
    const response = await fetch(target.url, { redirect: 'follow' });
    return { channel: target.channel, url: target.url, status: response.status, outcome: classifyStoreUrlStatus(response.status) };
  } catch (error) {
    return { channel: target.channel, url: target.url, status: null, outcome: 'error', error: error.message };
  }
}

async function main() {
  const file = path.join(__dirname, '..', 'docs', 'status', 'store-status.json');
  const snapshot = JSON.parse(fs.readFileSync(file, 'utf8'));
  const targets = listingTargets(snapshot);
  if (targets.length === 0) {
    console.log('store-urls: no listing URLs configured in store-status.json, nothing to check');
    return;
  }
  const results = await Promise.all(targets.map(checkUrl));
  for (const result of results) {
    const status = result.status === null ? result.error : `HTTP ${result.status}`;
    console.log(`store-urls: ${result.channel} ${result.outcome} (${status}) ${result.url}`);
  }
  if (exitCodeFor(results) !== 0) {
    console.error('store-urls: a listing URL is missing or broken');
    process.exit(1);
  }
}

module.exports = { classifyStoreUrlStatus, listingTargets, exitCodeFor };

if (require.main === module) {
  main();
}
