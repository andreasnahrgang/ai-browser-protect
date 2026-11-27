const fs = require('fs');
const MarkdownIt = require('markdown-it');
const path = require('path');
const { renderTermsTemplate } = require('./terms-template');

const DEFAULT_OPTIONS = {
  title: 'Privacy Guardrail Terms of Use',
  logoPath: 'legal/logo-privacy-guardrail-black.png',
};

function slugify(value, usedIds) {
  const base = value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/§/g, 'section')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'section';

  let candidate = base;
  let suffix = 2;
  while (usedIds.has(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  usedIds.add(candidate);
  return candidate;
}

function renderInlineContent(token) {
  if (!token.children) return token.content || '';

  return token.children
    .map((child) => {
      if (child.type === 'softbreak' || child.type === 'hardbreak') return ' ';
      return child.content || '';
    })
    .join('');
}

function createMarkdownRenderer() {
  const markdownIt = new MarkdownIt({
    html: false,
    linkify: true,
    typographer: false,
  });

  const defaultLinkOpen =
    markdownIt.renderer.rules.link_open ||
    ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));

  markdownIt.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const href = tokens[idx].attrGet('href') || '';
    if (/^https?:\/\//i.test(href)) {
      tokens[idx].attrSet('target', '_blank');
      tokens[idx].attrSet('rel', 'noopener noreferrer');
    }
    return defaultLinkOpen(tokens, idx, options, env, self);
  };

  return markdownIt;
}

const markdownRenderer = createMarkdownRenderer();

function markdownToHtml(markdown) {
  const usedIds = new Set();
  const tokens = markdownRenderer.parse(markdown, {});

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.type !== 'heading_open') continue;

    const inlineToken = tokens[i + 1];
    const text = inlineToken && inlineToken.type === 'inline'
      ? renderInlineContent(inlineToken).trim()
      : '';
    const id = slugify(text, usedIds);

    token.attrSet('id', id);
  }

  return { body: markdownRenderer.renderer.render(tokens, markdownRenderer.options, {}) };
}

function renderTermsHtml(markdown, options = {}) {
  const config = { ...DEFAULT_OPTIONS, ...options };
  const { body } = markdownToHtml(markdown);

  return renderTermsTemplate(body, config);
}

function renderTermsFile(inputPath, outputPath, options = {}) {
  const markdown = fs.readFileSync(inputPath, 'utf8');
  const html = renderTermsHtml(markdown, options);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, html);
  return html;
}

module.exports = {
  markdownToHtml,
  renderTermsFile,
  renderTermsHtml,
};
