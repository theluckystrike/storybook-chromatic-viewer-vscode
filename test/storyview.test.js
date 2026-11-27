'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {
  detectFormat,
  parseStorybookConfig,
  buildAuditMarkdown,
  buildDiffMarkdown,
  buildInventoryCsv,
  buildInventoryMarkdown,
} = require('../src/storyview');
const { StoryViewModel } = require('../src/view');
const { editorHtml, csp } = require('../src/html');

describe('Storybook & UI Config Viewer parser and model', () => {
  const sampleChromatic = fs.readFileSync(path.join(__dirname, '..', 'samples', 'chromatic.config.json'));
  const sampleComponents = fs.readFileSync(path.join(__dirname, '..', 'samples', 'components.json'));
  const sampleMain = fs.readFileSync(path.join(__dirname, '..', 'samples', '.storybook', 'main.ts'));
  const samplePreview = fs.readFileSync(path.join(__dirname, '..', 'samples', '.storybook', 'preview.ts'));

  it('parses chromatic.config.json hardcoded token, autoAcceptChanges and exitZeroOnChanges', () => {
    const parsed = parseStorybookConfig(sampleChromatic, 'chromatic.config.json');
    assert.equal(parsed.meta.format, 'Chromatic Config');
    assert.ok(parsed.findings.some((f) => f.rule === 'chromatic-hardcoded-token'));
    assert.ok(parsed.findings.some((f) => f.rule === 'chromatic-auto-accept'));
    assert.ok(parsed.findings.some((f) => f.rule === 'chromatic-exit-zero'));
    const tok = parsed.rows.find((r) => r.name === 'projectToken');
    assert.equal(tok.value, '(redacted)');
  });

  it('parses components.json aliases, Tailwind settings and missing utils alias', () => {
    const parsed = parseStorybookConfig(sampleComponents, 'components.json');
    assert.equal(parsed.meta.format, 'UI Components Config');
    assert.equal(parsed.meta.style, 'new-york');
    assert.ok(parsed.findings.some((f) => f.rule === 'shadcn-css-variables-disabled'));
    assert.ok(parsed.findings.some((f) => f.rule === 'shadcn-missing-alias' && f.target === 'aliases.utils'));
  });

  it('parses .storybook/main.ts framework, globs, addons and missing a11y addon', () => {
    const parsed = parseStorybookConfig(sampleMain, 'main.ts');
    assert.equal(parsed.meta.format, 'Storybook Main');
    assert.equal(parsed.meta.framework, '@storybook/react-vite');
    assert.ok(parsed.findings.some((f) => f.rule === 'storybook-broad-glob'));
    assert.ok(parsed.findings.some((f) => f.rule === 'storybook-missing-a11y-addon'));
    assert.ok(parsed.findings.some((f) => f.rule === 'storybook-telemetry-enabled'));
  });

  it('parses .storybook/preview.ts parameters and disabled a11y', () => {
    const parsed = parseStorybookConfig(samplePreview, 'preview.ts');
    assert.equal(parsed.meta.format, 'Storybook Preview');
    assert.ok(parsed.findings.some((f) => f.rule === 'storybook-a11y-disabled'));
  });

  it('supports StoryViewModel filtering, pagination and detail', () => {
    const parsed = parseStorybookConfig(sampleChromatic, 'chromatic.config.json');
    const vm = new StoryViewModel(parsed, 'chromatic.config.json', sampleChromatic.length);
    assert.equal(vm.totalCount(), parsed.rows.length);
    const fCount = vm.setFilter({ kind: 'findings', text: '' });
    assert.ok(fCount >= 3);
    const rows = vm.rows(0, 10);
    assert.equal(rows.length, fCount);
    const det = vm.detail(rows[0].index);
    assert.ok(det && det.attrs.length > 0);
  });

  it('builds Markdown audit, diff, CSV and Markdown inventory', () => {
    const p1 = parseStorybookConfig(sampleChromatic, 'chromatic.config.json');
    const p2 = parseStorybookConfig('{"projectId":"Project:123","onlyChanged":true}', 'chromatic.config.json');
    const audit = buildAuditMarkdown([{ fileName: 'chromatic.config.json', parsed: p1 }]);
    assert.match(audit, /Storybook & UI Hygiene Audit/);
    const diff = buildDiffMarkdown('old.json', p1, 'new.json', p2);
    assert.match(diff, /Storybook & UI Config Diff/);
    const csv = buildInventoryCsv(p1);
    assert.match(csv, /^line,kind,name,scope,value,security,risk/m);
    const inv = buildInventoryMarkdown(p1, 'chromatic.config.json');
    assert.match(inv, /Storybook & UI Config Inventory/);
  });

  it('generates strict CSP HTML', () => {
    const html = editorHtml({ cspSource: 'vscode-webview://x', script: 'v.js', styleUri: 'v.css', title: 'chromatic.config.json' });
    assert.match(html, /default-src 'none'/);
    assert.match(csp('vscode-webview://x', 'abc'), /script-src 'nonce-abc'/);
    assert.equal(detectFormat('chromatic.config.json', ''), 'Chromatic Config');
  });
});
