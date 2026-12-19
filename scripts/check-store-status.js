#!/usr/bin/env node
'use strict';

// Validates docs/status/store-status.json: the dated snapshot of the store
// dashboards. The dashboard stays the upstream truth; this file only records
// what was last captured, by whom and when, and an expired capture stops
// counting.

const fs = require('fs');
const path = require('path');

const CHANNELS = ['chrome-web-store', 'edge-add-ons', 'vs-code-marketplace'];
const STATUSES = [
  'submitted',
  'in-review',
  'approved',
  'live',
  'hidden-listing',
  'rejected',
  'unknown',
];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isDate(value) {
  return typeof value === 'string' && DATE_RE.test(value) && !Number.isNaN(Date.parse(value));
}

function validateStoreStatus(data, { now } = {}) {
  const today = now || new Date().toISOString().slice(0, 10);
  const errors = [];

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return ['snapshot must be a JSON object'];
  }
  if (data.version !== 1) {
    errors.push('version must be 1');
  }
  const channels = data.channels;
  if (!channels || typeof channels !== 'object' || Array.isArray(channels)) {
    return [...errors, 'channels must be an object'];
  }

  for (const key of Object.keys(channels)) {
    if (!CHANNELS.includes(key)) {
      errors.push(`unknown channel "${key}"`);
    }
  }

  for (const channel of CHANNELS) {
    const entry = channels[channel];
    if (!entry) {
      errors.push(`missing channel "${channel}"`);
      continue;
    }
    const prefix = `${channel}: `;
    if (!STATUSES.includes(entry.status)) {
      errors.push(`${prefix}invalid status "${entry.status}"`);
    }
    if (typeof entry.dashboard !== 'string' || !entry.dashboard.startsWith('https://')) {
      errors.push(`${prefix}dashboard must be an https URL`);
    }
    if (entry.listing !== undefined && (typeof entry.listing !== 'string' || !entry.listing.startsWith('https://'))) {
      errors.push(`${prefix}listing must be an https URL`);
    }
    if (entry.status === 'unknown') {
      continue;
    }
    if (!isDate(entry.capturedAt)) {
      errors.push(`${prefix}capturedAt is required unless status is unknown`);
    } else if (entry.capturedAt > today) {
      errors.push(`${prefix}capturedAt must not be in the future`);
    }
    if (typeof entry.capturedBy !== 'string' || entry.capturedBy.trim() === '') {
      errors.push(`${prefix}capturedBy is required unless status is unknown`);
    }
    if (!isDate(entry.expiresAt)) {
      errors.push(`${prefix}expiresAt is required unless status is unknown`);
    } else if (entry.expiresAt < today) {
      errors.push(`${prefix}capture expired on ${entry.expiresAt}, re-capture or set status to unknown`);
    }
  }

  return errors;
}

function main() {
  const file = path.join(__dirname, '..', 'docs', 'status', 'store-status.json');
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    console.error(`store-status: cannot read ${file}: ${error.message}`);
    process.exit(1);
  }
  const errors = validateStoreStatus(data);
  if (errors.length > 0) {
    console.error(`store-status: ${file} is invalid:`);
    for (const error of errors) {
      console.error(`  - ${error}`);
    }
    process.exit(1);
  }
  console.log(`store-status: OK (${Object.keys(data.channels).length} channels)`);
}

module.exports = { validateStoreStatus, CHANNELS, STATUSES };

if (require.main === module) {
  main();
}
