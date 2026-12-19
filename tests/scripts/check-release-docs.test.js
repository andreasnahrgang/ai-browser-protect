'use strict';

const { validateReleaseDocs, LIMITED_USE_SENTENCE } = require('../../scripts/check-release-docs.js');

function baseInput(overrides = {}) {
  return {
    manifestVersion: '0.7.0',
    listingText: 'Upload-ready copy for Privacy Guardrail `0.7.0`.',
    privacyText: `Policy body.\n\n${LIMITED_USE_SENTENCE}\n`,
    websiteText: `<p>${LIMITED_USE_SENTENCE}</p>`,
    reviewerGuideExists: true,
    ...overrides,
  };
}

describe('validateReleaseDocs', () => {
  test('accepts consistent release documents', () => {
    expect(validateReleaseDocs(baseInput())).toEqual([]);
  });

  test('rejects a listing that mentions a different version', () => {
    const errors = validateReleaseDocs(baseInput({ listingText: 'WHAT’S NEW IN 0.6.0 and Privacy Guardrail `0.7.0`' }));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('0.6.0');
  });

  test('accepts a listing without any version reference', () => {
    expect(validateReleaseDocs(baseInput({ listingText: 'No version mentioned.' }))).toEqual([]);
  });

  test('rejects a privacy policy without the Limited Use sentence', () => {
    const errors = validateReleaseDocs(baseInput({ privacyText: 'Policy body only.' }));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('PRIVACY.md');
  });

  test('rejects a website without the Limited Use sentence', () => {
    const errors = validateReleaseDocs(baseInput({ websiteText: '<p>Datenschutz</p>' }));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('index.html');
  });

  test('rejects a missing reviewer test guide', () => {
    const errors = validateReleaseDocs(baseInput({ reviewerGuideExists: false }));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('reviewer-test-guide');
  });
});
