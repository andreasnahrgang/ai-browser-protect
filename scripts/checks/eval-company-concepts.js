#!/usr/bin/env node
'use strict';

/**
 * Company Secrets concept-rule gate.
 *
 * Validates the 20 inline managed-policy example rules (and the 10-rule core
 * subset) structurally, checks that every rule has a matching positive and a
 * non-matching negative example in the corpus, and runs the corpus as a
 * false-positive/false-negative gate.
 *
 * Run: node scripts/checks/eval-company-concepts.js
 *      npm run check:company-concepts
 */

const fs = require('fs');
const path = require('path');
const { validateAgainstSchema } = require('./check-company-packs');

const ROOT = path.resolve(__dirname, '../..');
const CONCEPTS_DIR = path.join(ROOT, 'examples/company-secrets');
const EXTENDED_PATH = path.join(CONCEPTS_DIR, 'concepts-extended20.rules.json');
const CORE_PATH = path.join(CONCEPTS_DIR, 'concepts-core10.rules.json');
const CORPUS_PATH = path.join(CONCEPTS_DIR, 'corpus.json');

// Mirrors src/shared/regex-safety.ts. That module is TypeScript and cannot be
// required from this plain-Node checker, so the same minimal contract is kept
// here; the Rust/Go RE2 engine remains the runtime authority.
const MAX_COMPANY_RULE_PATTERN_LENGTH = 2_048;
// The pack schema caps patterns at 512 characters; concept examples follow it.
const MAX_CONCEPT_PATTERN_LENGTH = 512;
const UNSUPPORTED_SYNTAX = [
  { pattern: /\(\?[=!]/, reason: 'lookahead is not supported by RE2' },
  { pattern: /\(\?<[=!]/, reason: 'lookbehind is not supported by RE2' },
  { pattern: /\\[1-9]/, reason: 'backreferences are not supported by RE2' },
  { pattern: /\\k</, reason: 'named backreferences are not supported by RE2' },
  { pattern: /\(\?>/, reason: 'atomic groups are not supported by RE2' },
  {
    pattern: /(?:[*+?]|\{\d+(?:,\d*)?\})\+/,
    reason: 'possessive quantifiers are not supported by RE2',
  },
];

function checkCompanyRulePattern(pattern) {
  if (pattern.length === 0) return { ok: false, reason: 'pattern is empty' };
  if (pattern.length > MAX_COMPANY_RULE_PATTERN_LENGTH) {
    return {
      ok: false,
      reason: `pattern exceeds ${MAX_COMPANY_RULE_PATTERN_LENGTH} characters`,
    };
  }
  for (const rule of UNSUPPORTED_SYNTAX) {
    if (rule.pattern.test(pattern)) return { ok: false, reason: rule.reason };
  }
  try {
    // Syntax check only; matching runs in the linear-time RE2 engines.
    new RegExp(pattern);
  } catch {
    return { ok: false, reason: 'pattern is not a valid regular expression' };
  }
  return { ok: true };
}

// Inline managed-policy shape from src/shared/company-secrets.ts and
// validateCompanySecretRules in src/shared/managed-policy.ts, plus the nested
// context/allowlist bounds from packs/schema/company-secrets.schema.json.
const INLINE_RULE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'id',
    'pattern',
    'entityType',
    'replacementTemplate',
    'priority',
    'enabled',
    'source',
    'version',
  ],
  properties: {
    id: { type: 'string', minLength: 1 },
    pattern: { type: 'string', minLength: 1, maxLength: MAX_CONCEPT_PATTERN_LENGTH },
    entityType: { enum: ['PROJECT_CODE', 'TICKET_ID', 'INTERNAL_REF', 'CUSTOM_SECRET'] },
    replacementTemplate: { type: 'string', minLength: 1, maxLength: 256 },
    priority: { type: 'integer', minimum: 100, maximum: 200 },
    enabled: { type: 'boolean' },
    source: { const: 'intune' },
    version: { type: 'integer', minimum: 1 },
    description: { type: 'string' },
    tags: { type: 'array', items: { type: 'string' } },
    customEntityType: { type: 'string' },
    displayLabel: { type: 'string', minLength: 1, maxLength: 80 },
    severity: { enum: ['high', 'medium', 'low'] },
    context: {
      type: 'object',
      additionalProperties: false,
      required: ['keywords', 'window'],
      properties: {
        keywords: {
          type: 'array',
          minItems: 1,
          maxItems: 32,
          items: { type: 'string', minLength: 1, maxLength: 64 },
        },
        window: { type: 'integer', minimum: 1, maximum: 2000 },
      },
    },
    allowlist: {
      type: 'array',
      maxItems: 100,
      items: { type: 'string', minLength: 1, maxLength: 256 },
    },
  },
};

function validateRule(rule, index) {
  const at = `rules[${index}]`;
  const errors = validateAgainstSchema(rule, INLINE_RULE_SCHEMA, INLINE_RULE_SCHEMA, at);
  if (typeof rule !== 'object' || rule === null || Array.isArray(rule)) return errors;

  if (typeof rule.pattern === 'string' && rule.pattern.length > 0) {
    if (rule.pattern.length > MAX_CONCEPT_PATTERN_LENGTH) {
      errors.push(`${at}.pattern exceeds ${MAX_CONCEPT_PATTERN_LENGTH} characters`);
    }
    const safety = checkCompanyRulePattern(rule.pattern);
    if (!safety.ok) errors.push(`${at}.pattern is unsafe: ${safety.reason}`);
  }
  if (rule.entityType !== 'CUSTOM_SECRET') {
    errors.push(`${at}.entityType must be CUSTOM_SECRET`);
  }
  if (
    typeof rule.replacementTemplate === 'string'
    && !/^[A-Z][A-Z0-9_]*$/.test(rule.replacementTemplate)
  ) {
    errors.push(`${at}.replacementTemplate must be an uppercase token`);
  }
  if (rule.enabled !== true) {
    errors.push(`${at}.enabled must be true for concept rules`);
  }
  if (rule.severity === undefined) {
    errors.push(`${at}.severity is required for concept rules`);
  }
  if (rule.context === undefined) {
    errors.push(`${at}.context is required for concept rules`);
  } else if (typeof rule.context === 'object' && rule.context !== null) {
    const { window, keywords } = rule.context;
    if (Number.isInteger(window) && (window < 160 || window > 240)) {
      errors.push(`${at}.context.window must be between 160 and 240 for concept rules`);
    }
    if (Array.isArray(keywords)) {
      for (const [position, keyword] of keywords.entries()) {
        if (typeof keyword !== 'string') continue;
        if (keyword !== keyword.toLowerCase()) {
          errors.push(`${at}.context.keywords[${position}] must be lowercase`);
        }
        if (keyword.length === 0 || keyword.length > 64) {
          errors.push(`${at}.context.keywords[${position}] must be 1-64 characters`);
        }
      }
    }
  }
  return errors;
}

function validateRuleSet(rules, label) {
  const errors = [];
  if (!Array.isArray(rules)) return [`${label} must be a JSON array of rules`];
  const seen = new Set();
  rules.forEach((rule, index) => {
    errors.push(...validateRule(rule, index).map((error) => `${label}: ${error}`));
    if (rule && typeof rule.id === 'string') {
      if (seen.has(rule.id)) errors.push(`${label}: rules[${index}].id is duplicated (${rule.id})`);
      seen.add(rule.id);
    }
  });
  return errors;
}

function validateCorpus(corpus) {
  const errors = [];
  if (typeof corpus !== 'object' || corpus === null || Array.isArray(corpus)) {
    return ['corpus must be a JSON object with leaks and clean arrays'];
  }
  if (!Array.isArray(corpus.leaks) || corpus.leaks.length === 0) {
    errors.push('corpus.leaks must be a non-empty array');
  } else {
    corpus.leaks.forEach((entry, index) => {
      if (typeof entry.text !== 'string' || entry.text.length === 0) {
        errors.push(`corpus.leaks[${index}].text must be a non-empty string`);
      }
      if (!Array.isArray(entry.expectedRules) || entry.expectedRules.length === 0
        || entry.expectedRules.some((id) => typeof id !== 'string' || id.length === 0)) {
        errors.push(`corpus.leaks[${index}].expectedRules must be a non-empty array of rule ids`);
      }
    });
  }
  if (!Array.isArray(corpus.clean) || corpus.clean.length === 0) {
    errors.push('corpus.clean must be a non-empty array');
  } else {
    corpus.clean.forEach((entry, index) => {
      if (typeof entry.text !== 'string' || entry.text.length === 0) {
        errors.push(`corpus.clean[${index}].text must be a non-empty string`);
      }
    });
  }
  return errors;
}

/** True when the rule matches `text` under runtime semantics. */
function matchesRule(rule, text, regex) {
  const rx = regex ?? new RegExp(rule.pattern, 'g');
  rx.lastIndex = 0;
  let match;
  while ((match = rx.exec(text)) !== null) {
    const matched = match[0];
    if (matched.length === 0) {
      rx.lastIndex += 1;
      continue;
    }
    if (Array.isArray(rule.allowlist) && rule.allowlist.includes(matched)) continue;
    if (rule.context) {
      const start = Math.max(0, match.index - rule.context.window);
      const end = Math.min(text.length, match.index + matched.length + rule.context.window);
      const around = text.slice(start, end).toLowerCase();
      if (!rule.context.keywords.some((keyword) => around.includes(keyword.toLowerCase()))) {
        continue;
      }
    }
    return true;
  }
  return false;
}

/** Every rule needs one matching positive and one non-matching negative. */
function checkRuleExamples(rules, corpus) {
  const errors = [];
  for (const rule of rules) {
    let regex;
    try {
      regex = new RegExp(rule.pattern, 'g');
    } catch {
      errors.push(`${rule.id}: pattern cannot be compiled`);
      continue;
    }
    const positives = corpus.leaks.filter((entry) => entry.expectedRules.includes(rule.id));
    if (positives.length === 0) {
      errors.push(`${rule.id}: no positive corpus example expects this rule`);
    } else if (!positives.some((entry) => matchesRule(rule, entry.text, regex))) {
      errors.push(`${rule.id}: no positive corpus example matches the rule`);
    }
    const negatives = corpus.clean;
    if (!negatives.some((entry) => !matchesRule(rule, entry.text, regex))) {
      errors.push(`${rule.id}: no negative corpus example avoids the rule`);
    }
  }
  return errors;
}

function scanCorpus(rules, corpus) {
  const stats = new Map();
  const compiled = new Map();
  for (const rule of rules) {
    stats.set(rule.id, { id: rule.id, tp: 0, fp: 0, fn: 0 });
    compiled.set(rule.id, new RegExp(rule.pattern, 'g'));
  }
  const cleanHits = [];
  const missed = [];
  const unexpected = [];

  for (const entry of corpus.clean) {
    for (const rule of rules) {
      if (matchesRule(rule, entry.text, compiled.get(rule.id))) {
        stats.get(rule.id).fp += 1;
        cleanHits.push({ ruleId: rule.id, text: entry.text });
      }
    }
  }

  for (const entry of corpus.leaks) {
    const expected = new Set(entry.expectedRules);
    for (const rule of rules) {
      const hit = matchesRule(rule, entry.text, compiled.get(rule.id));
      if (expected.has(rule.id)) {
        if (hit) {
          stats.get(rule.id).tp += 1;
        } else {
          stats.get(rule.id).fn += 1;
          missed.push({ ruleId: rule.id, text: entry.text });
        }
      } else if (hit) {
        // Cross-matches on a leak sentence are reported, but the gate's FP
        // definition is a clean sentence matching a rule.
        unexpected.push({ ruleId: rule.id, expectedRules: entry.expectedRules, text: entry.text });
      }
    }
  }

  const perRule = Array.from(stats.values());
  const totals = perRule.reduce(
    (sum, rule) => ({
      tp: sum.tp + rule.tp,
      fp: sum.fp + rule.fp,
      fn: sum.fn + rule.fn,
    }),
    { tp: 0, fp: 0, fn: 0 },
  );
  return {
    perRule,
    totals,
    cleanHits,
    missed,
    unexpected,
    ok: totals.fp === 0 && totals.fn === 0,
  };
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function main() {
  const errors = [];
  let extended;
  let core;
  let corpus;
  try {
    extended = readJson(EXTENDED_PATH);
    core = readJson(CORE_PATH);
    corpus = readJson(CORPUS_PATH);
  } catch (error) {
    process.stderr.write(`FAIL cannot load concept-rule inputs: ${error.message}\n`);
    process.exitCode = 1;
    return false;
  }

  errors.push(...validateRuleSet(extended, 'concepts-extended20'));
  errors.push(...validateRuleSet(core, 'concepts-core10'));
  errors.push(...validateCorpus(corpus));

  if (Array.isArray(extended) && Array.isArray(core)) {
    if (core.length !== Math.min(10, extended.length)) {
      errors.push('concepts-core10 must contain the first 10 rules of concepts-extended20');
    } else if (JSON.stringify(core) !== JSON.stringify(extended.slice(0, 10))) {
      errors.push('concepts-core10 must equal the first 10 rules of concepts-extended20');
    }
  }

  if (errors.length > 0) {
    for (const error of errors) process.stderr.write(`FAIL ${error}\n`);
    process.exitCode = 1;
    return false;
  }

  const exampleErrors = [
    ...checkRuleExamples(extended, corpus).map((error) => `concepts-extended20: ${error}`),
    ...checkRuleExamples(core, corpus).map((error) => `concepts-core10: ${error}`),
  ];
  if (exampleErrors.length > 0) {
    for (const error of exampleErrors) process.stderr.write(`FAIL ${error}\n`);
    process.exitCode = 1;
    return false;
  }

  const result = scanCorpus(extended, corpus);
  for (const rule of result.perRule) {
    process.stdout.write(
      `TP=${rule.tp} FP=${rule.fp} FN=${rule.fn} ${rule.id}\n`,
    );
  }
  process.stdout.write(
    `\nCompany concepts gate: ${result.totals.tp} TP, ${result.totals.fp} FP, `
      + `${result.totals.fn} FN across ${corpus.leaks.length} leak and `
      + `${corpus.clean.length} clean sentences.\n`,
  );

  if (!result.ok) {
    for (const hit of result.cleanHits) {
      process.stderr.write(`FAIL clean sentence matched ${hit.ruleId}: ${hit.text}\n`);
    }
    for (const miss of result.missed) {
      process.stderr.write(`FAIL leak sentence missed ${miss.ruleId}: ${miss.text}\n`);
    }
    process.exitCode = 1;
    return false;
  }

  for (const extra of result.unexpected) {
    process.stdout.write(
      `WARN extra match ${extra.ruleId} (expected ${extra.expectedRules.join(', ')}): `
        + `${extra.text}\n`,
    );
  }
  process.stdout.write('PASS company concepts gate.\n');
  return true;
}

if (require.main === module) main();

module.exports = {
  MAX_CONCEPT_PATTERN_LENGTH,
  UNSUPPORTED_SYNTAX,
  INLINE_RULE_SCHEMA,
  checkCompanyRulePattern,
  validateRule,
  validateRuleSet,
  validateCorpus,
  matchesRule,
  checkRuleExamples,
  scanCorpus,
  EXTENDED_PATH,
  CORE_PATH,
  CORPUS_PATH,
  main,
};
