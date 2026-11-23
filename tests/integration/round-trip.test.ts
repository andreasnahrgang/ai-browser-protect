/**
 * Round-trip integration test: `anonymize()` → model response → restore.
 *
 * Restoration goes through `buildConversationScope` — the deleted
 * `deAnonymize(text, map)` was exactly the "ledger-only, whole map tolerant"
 * scope, which is what this file's map comes from: `anonymize()`'s entity map
 * IS the ledger a conversation emits into a composer.
 */

import { anonymize } from '../../src/shared/detection/placeholder/anonymizer';
import { buildConversationScope } from '../../src/shared/detection/conversation-scope';
import { emptyVaultData } from '../../src/shared/persistence/identity-vault';
import type { PiiSpan } from '../../src/shared/protocol/message-types';

/** A ledger-only scope: every map key resolves at tolerant strength. */
function restoreFromLedger(stored: Record<string, string>, text: string): string {
  return buildConversationScope({
    recordTokens: [],
    recordOriginals: {},
    ledger: stored,
    observed: [],
    vault: emptyVaultData(),
    // Vault explicitly off: `anonymize()`'s map carries its own originals, so
    // this path must not depend on vault contents.
    vaultEnabled: false,
  }).resolve(text).deAnonText;
}

function makeSpan(
  start: number,
  end: number,
  entityType: string,
  text: string,
  source: PiiSpan['source'] = 'regex',
): PiiSpan {
  return {
    start,
    end,
    entity_type: entityType as any,
    score: 0.9,
    text,
    source,
  };
}

describe('round-trip: anonymize → de-anonymize', () => {
  test('restores original text from AI response with placeholders', () => {
    const original = 'Hi, my name is David Smith and my email is david@corp.com. I live in Berlin.';
    const spans = [
      makeSpan(15, 26, 'PERSON', 'David Smith'),
      makeSpan(43, 57, 'EMAIL', 'david@corp.com'),
      makeSpan(69, 75, 'LOCATION', 'Berlin'),
    ];

    const anonymized = anonymize(original, spans);
    expect(anonymized.text).toBe(
      'Hi, my name is [PERSON_1] and my email is [EMAIL_1]. I live in [LOCATION_1].',
    );

    // Simulate AI response that uses the placeholders
    const aiResponse =
      'Hello [PERSON_1], I can help you with your [EMAIL_1] account in [LOCATION_1].';
    const restored = restoreFromLedger(anonymized.entityMap.toStored(), aiResponse);
    expect(restored).toBe(
      'Hello David Smith, I can help you with your david@corp.com account in Berlin.',
    );
  });

  test('a rule-template replacement is final and never restored', () => {
    const original = 'Project PRJ-ABC-1234 is late; ping Ada.';
    const spans = [
      {
        ...makeSpan(8, 20, 'PROJECT_CODE', 'PRJ-ABC-1234'),
        replacement: 'ANON_PROJECT_CODE_ABC_1234',
      },
      makeSpan(35, 38, 'PERSON', 'Ada'),
    ];

    const anonymized = anonymize(original, spans);
    expect(anonymized.text).toBe('Project ANON_PROJECT_CODE_ABC_1234 is late; ping [PERSON_1].');

    // The model echoes the organization label. Only the placeholder resolves;
    // a fixed label deliberately carries no original text.
    const restored = restoreFromLedger(
      anonymized.entityMap.toStored(),
      'Project ANON_PROJECT_CODE_ABC_1234 is late; ping [PERSON_1].',
    );
    expect(restored).toBe('Project ANON_PROJECT_CODE_ABC_1234 is late; ping Ada.');
  });

  test('handles multiple entities of same type', () => {
    const original = 'Alice and Bob went to Paris and London.';
    const spans = [
      makeSpan(0, 5, 'PERSON', 'Alice'),
      makeSpan(10, 13, 'PERSON', 'Bob'),
      makeSpan(22, 27, 'LOCATION', 'Paris'),
      makeSpan(32, 38, 'LOCATION', 'London'),
    ];

    const anonymized = anonymize(original, spans);
    expect(anonymized.text).toBe(
      '[PERSON_1] and [PERSON_2] went to [LOCATION_1] and [LOCATION_2].',
    );

    const aiResponse = '[PERSON_1] should visit [LOCATION_2] with [PERSON_2].';
    const restored = restoreFromLedger(anonymized.entityMap.toStored(), aiResponse);
    expect(restored).toBe('Alice should visit London with Bob.');
  });

  test('serialization roundtrip preserves mapping', () => {
    const original = 'Contact David at david@test.com';
    const spans = [makeSpan(8, 13, 'PERSON', 'David'), makeSpan(17, 31, 'EMAIL', 'david@test.com')];

    const anonymized = anonymize(original, spans);
    const stored = anonymized.entityMap.toStored();

    // Simulate loading in a new context: the stored plain-object map is all
    // the next context would have.
    const aiResponse = 'Dear [PERSON_1], your email [EMAIL_1] is confirmed.';
    const restored = restoreFromLedger(stored, aiResponse);
    expect(restored).toBe('Dear David, your email david@test.com is confirmed.');
  });

  test('new NER entity types anonymize, persist, and de-anonymize', () => {
    const original =
      'Ship to 42 Cedar St. Use https://portal.example/private with alice_admin and password correct-horse. Bank account 1234567890.';
    const spans = [
      makeSpan(8, 19, 'ADDRESS', '42 Cedar St'),
      makeSpan(25, 55, 'URL', 'https://portal.example/private'),
      makeSpan(61, 72, 'USERNAME', 'alice_admin'),
      makeSpan(86, 99, 'PASSWORD', 'correct-horse'),
      makeSpan(114, 124, 'BANK_ACCOUNT', '1234567890'),
    ];

    const anonymized = anonymize(original, spans);
    expect(anonymized.text).toBe(
      'Ship to [ADDRESS_1]. Use [URL_1] with [USERNAME_1] and password [PASSWORD_1]. Bank account [BANK_ACCOUNT_1].',
    );

    const aiResponse =
      'Confirmed: [ADDRESS_1], [URL_1], [USERNAME_1], [PASSWORD_1], [BANK_ACCOUNT_1].';
    const restored = restoreFromLedger(anonymized.entityMap.toStored(), aiResponse);

    expect(restored).toBe(
      'Confirmed: 42 Cedar St, https://portal.example/private, alice_admin, correct-horse, 1234567890.',
    );
  });

  test('fixture NER detections use the existing anonymization and de-anonymization flow', () => {
    const original = 'Ada Lovelace works at Acme Corp in Berlin.';
    const spans = [
      makeSpan(0, 12, 'PERSON', 'Ada Lovelace', 'ner'),
      makeSpan(22, 31, 'ORGANIZATION', 'Acme Corp', 'ner'),
      makeSpan(35, 41, 'LOCATION', 'Berlin', 'ner'),
    ];

    const anonymized = anonymize(original, spans);
    expect(anonymized.text).toBe('[PERSON_1] works at [ORGANIZATION_1] in [LOCATION_1].');

    const restored = restoreFromLedger(
      anonymized.entityMap.toStored(),
      'Draft reply for [PERSON_1] at [ORGANIZATION_1] in [LOCATION_1].',
    );

    expect(restored).toBe('Draft reply for Ada Lovelace at Acme Corp in Berlin.');
  });

  test('no PII text passes through unchanged', () => {
    const text = 'What is the weather today?';
    const anonymized = anonymize(text, []);
    expect(anonymized.text).toBe(text);

    const restored = restoreFromLedger(anonymized.entityMap.toStored(), anonymized.text);
    expect(restored).toBe(text);
  });
});
