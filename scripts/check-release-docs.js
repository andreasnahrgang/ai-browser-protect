'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MANIFEST = path.join(ROOT, 'manifest.json');
const LISTING = path.join(ROOT, 'docs/release/chrome-web-store-listing.md');
const PRIVACY = path.join(ROOT, 'PRIVACY.md');
const WEBSITE = path.join(ROOT, 'website/public/index.html');
const REVIEWER_GUIDE = path.join(ROOT, 'docs/release/reviewer-test-guide.md');

const LIMITED_USE_SENTENCE =
  'The use of information received from Google APIs will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements.';

const VERSION_RE = /\b\d+\.\d+\.\d+\b/g;

function validateReleaseDocs({ manifestVersion, listingText, privacyText, websiteText, reviewerGuideExists }) {
  const errors = [];
  for (const version of listingText.match(VERSION_RE) || []) {
    if (version !== manifestVersion) {
      errors.push(`chrome-web-store-listing.md mentions version ${version}, but manifest.json is ${manifestVersion}`);
    }
  }
  if (!privacyText.includes(LIMITED_USE_SENTENCE)) {
    errors.push('PRIVACY.md is missing the Chrome Web Store Limited Use sentence');
  }
  if (!websiteText.includes(LIMITED_USE_SENTENCE)) {
    errors.push('website/public/index.html is missing the Chrome Web Store Limited Use sentence');
  }
  if (!reviewerGuideExists) {
    errors.push('docs/release/reviewer-test-guide.md is missing');
  }
  return errors;
}

function main() {
  const errors = validateReleaseDocs({
    manifestVersion: JSON.parse(fs.readFileSync(MANIFEST, 'utf8')).version,
    listingText: fs.readFileSync(LISTING, 'utf8'),
    privacyText: fs.readFileSync(PRIVACY, 'utf8'),
    websiteText: fs.readFileSync(WEBSITE, 'utf8'),
    reviewerGuideExists: fs.existsSync(REVIEWER_GUIDE),
  });
  if (errors.length > 0) {
    for (const error of errors) console.error(`release docs: ${error}`);
    process.exitCode = 1;
    return;
  }
  console.log('release docs: listing version, Limited Use statement, and reviewer guide are consistent');
}

if (require.main === module) main();

module.exports = { validateReleaseDocs, LIMITED_USE_SENTENCE };
