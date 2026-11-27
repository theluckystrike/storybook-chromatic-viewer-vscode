'use strict';
// Offline static parser & hygiene auditor for .storybook/main.*, .storybook/preview.*,
// chromatic.config.json and components.json. Zero network, zero subprocesses, pure JavaScript.

function detectFormat(fileName, text) {
  const base = String(fileName || '').toLowerCase();
  if (base === 'chromatic.config.json' || (base.endsWith('.json') && /"projectId"|"buildScriptName"|"autoAcceptChanges"/.test(text))) {
    return 'Chromatic Config';
  }
  if (base === 'components.json' || (base.endsWith('.json') && /"aliases"\s*:/.test(text) && /"tailwind"\s*:/.test(text))) {
    return 'UI Components Config';
  }
  if (/^main\.(ts|js|mjs|cjs)$/i.test(base) || /\bstories\s*:\s*\[/.test(text) && /\baddons\s*:\s*\[/.test(text)) {
    return 'Storybook Main';
  }
  if (/^preview\.(ts|tsx|js|jsx|mjs)$/i.test(base) || /\bparameters\s*:\s*\{/.test(text)) {
    return 'Storybook Preview';
  }
  return 'Storybook Config';
}

function lineOfOffset(text, offset) {
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function lineOfKey(text, key) {
  const esc = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`["']?${esc}["']?\\s*:`).exec(text);
  return m ? lineOfOffset(text, m.index) : 1;
}

function extractArrayStrings(text, key) {
  const re = new RegExp(`\\b${key}\\s*:\\s*\\[([\\s\\S]*?)\\]`);
  const m = re.exec(text);
  if (!m) return [];
  const baseOffset = m.index + m[0].indexOf('[') + 1;
  const out = [];
  const strRe = /(['"`])((?:\\.|(?!\1)[^\\])*)\1/g;
  let sm;
  while ((sm = strRe.exec(m[1])) !== null) {
    out.push({ value: sm[2], line: lineOfOffset(text, baseOffset + sm.index) });
  }
  return out;
}

function makeCtx(format, totalLines) {
  return {
    meta: { format, framework: '', style: '' },
    totalLines,
    rows: [],
    addonItems: [],
    aliasItems: [],
    hygieneItems: [],
    findings: [],
  };
}

function addFinding(ctx, f) {
  ctx.findings.push(f);
  ctx.hygieneItems.push({
    line: f.line,
    target: f.target,
    check: f.rule,
    status: f.severity,
    detail: f.message,
  });
}

function addRow(ctx, r) {
  const rowFindings = ctx.findings.filter((f) => f.line === r.line && f.target === r.name);
  const errorCount = rowFindings.filter((f) => f.severity === 'error').length;
  const warningCount = rowFindings.filter((f) => f.severity === 'warning').length;
  const risk = errorCount > 0
    ? `${errorCount} error${errorCount > 1 ? 's' : ''}${warningCount ? `, ${warningCount} warn` : ''}`
    : (warningCount > 0 ? `${warningCount} warning${warningCount > 1 ? 's' : ''}` : 'ok');
  ctx.rows.push({
    index: ctx.rows.length + 1,
    line: r.line,
    name: r.name,
    scope: r.scope || 'config',
    kind: r.kind || 'entry',
    value: r.value || '',
    security: r.security || 'standard',
    badge: r.badge || r.kind || 'entry',
    risk,
    errorCount,
    warningCount,
    raw: r.raw || '',
    attrs: r.attrs || [],
    findings: rowFindings,
  });
}

function parseChromaticConfig(text, ctx) {
  let obj = {};
  try {
    obj = JSON.parse(text);
  } catch (e) {
    addFinding(ctx, {
      severity: 'error',
      category: 'Syntax',
      rule: 'chromatic-invalid-json',
      line: 1,
      target: 'chromatic.config.json',
      message: `Invalid JSON: ${e.message}`,
    });
    return;
  }

  for (const [key, val] of Object.entries(obj)) {
    const line = lineOfKey(text, key);
    let display = Array.isArray(val) ? val.join(', ') : (typeof val === 'object' && val !== null ? JSON.stringify(val) : String(val));
    let security = 'ci-setting';

    if (key === 'projectToken' && typeof val === 'string' && val.trim() && !/^\$|YOUR_|REPLACE/i.test(val.trim())) {
      security = 'secret';
      display = '(redacted)';
      addFinding(ctx, {
        severity: 'error',
        category: 'Secrets',
        rule: 'chromatic-hardcoded-token',
        line,
        target: key,
        message: 'Hardcoded projectToken in chromatic.config.json should be passed via CHROMATIC_PROJECT_TOKEN in CI.',
      });
    } else if (key === 'autoAcceptChanges' && (val === true || val === '*' || val === 'main')) {
      security = 'ci-risk';
      addFinding(ctx, {
        severity: 'warning',
        category: 'Visual Regression',
        rule: 'chromatic-auto-accept',
        line,
        target: key,
        message: `autoAcceptChanges=${JSON.stringify(val)} automatically approves visual changes without review.`,
      });
    } else if (key === 'exitZeroOnChanges' && val === true) {
      security = 'ci-risk';
      addFinding(ctx, {
        severity: 'warning',
        category: 'Visual Regression',
        rule: 'chromatic-exit-zero',
        line,
        target: key,
        message: 'exitZeroOnChanges=true prevents CI from failing when unreviewed UI diffs appear.',
      });
    }

    ctx.addonItems.push({
      line,
      source: 'chromatic',
      relation: key,
      target: display,
      detail: security,
    });
    addRow(ctx, {
      line,
      name: key,
      scope: 'chromatic',
      kind: 'chromatic',
      value: display,
      security,
      badge: 'chromatic',
      raw: security === 'secret' ? `"${key}": "<redacted>"` : `"${key}": ${JSON.stringify(val)}`,
      attrs: [
        { key: 'option', value: key },
        { key: 'value', value: display },
      ],
    });
  }
}

function parseComponentsJson(text, ctx) {
  let obj = {};
  try {
    obj = JSON.parse(text);
  } catch (e) {
    addFinding(ctx, {
      severity: 'error',
      category: 'Syntax',
      rule: 'components-invalid-json',
      line: 1,
      target: 'components.json',
      message: `Invalid JSON: ${e.message}`,
    });
    return;
  }

  ctx.meta.style = obj.style || '';
  for (const key of ['style', 'rsc', 'tsx', 'iconLibrary', '$schema']) {
    if (obj[key] !== undefined) {
      const line = lineOfKey(text, key);
      ctx.aliasItems.push({ line, subject: key, kind: 'design-system', setting: String(obj[key]), detail: 'components.json' });
      addRow(ctx, {
        line,
        name: key,
        scope: 'components.json',
        kind: 'design',
        value: String(obj[key]),
        security: 'design',
        badge: 'ui',
        raw: `"${key}": ${JSON.stringify(obj[key])}`,
        attrs: [{ key, value: String(obj[key]) }],
      });
    }
  }

  const tw = obj.tailwind && typeof obj.tailwind === 'object' ? obj.tailwind : null;
  if (tw) {
    for (const [k, v] of Object.entries(tw)) {
      const line = lineOfKey(text, k);
      let security = 'tailwind';
      if (k === 'cssVariables' && v === false) {
        security = 'theme-warn';
        addFinding(ctx, {
          severity: 'warning',
          category: 'Design System',
          rule: 'shadcn-css-variables-disabled',
          line,
          target: `tailwind.${k}`,
          message: 'tailwind.cssVariables is false; enabling CSS variables simplifies dark mode and design-token theming.',
        });
      }
      ctx.aliasItems.push({ line, subject: `tailwind.${k}`, kind: 'tailwind', setting: String(v), detail: 'Tailwind config' });
      addRow(ctx, {
        line,
        name: `tailwind.${k}`,
        scope: 'tailwind',
        kind: 'tailwind',
        value: String(v),
        security,
        badge: 'tailwind',
        raw: `"${k}": ${JSON.stringify(v)}`,
        attrs: [{ key: `tailwind.${k}`, value: String(v) }],
      });
    }
    if (!tw.css) {
      const line = lineOfKey(text, 'tailwind');
      addFinding(ctx, {
        severity: 'warning',
        category: 'Design System',
        rule: 'shadcn-missing-tailwind-css',
        line,
        target: 'tailwind',
        message: 'tailwind.css path is missing in components.json.',
      });
    }
  }

  const aliases = obj.aliases && typeof obj.aliases === 'object' ? obj.aliases : {};
  for (const reqKey of ['components', 'utils']) {
    if (!aliases[reqKey]) {
      addFinding(ctx, {
        severity: 'warning',
        category: 'Aliases',
        rule: 'shadcn-missing-alias',
        line: lineOfKey(text, 'aliases'),
        target: `aliases.${reqKey}`,
        message: `Required alias aliases.${reqKey} is missing in components.json.`,
      });
    }
  }
  for (const [k, v] of Object.entries(aliases)) {
    const line = lineOfKey(text, k);
    ctx.aliasItems.push({ line, subject: `aliases.${k}`, kind: 'alias', setting: String(v), detail: 'Import path alias' });
    addRow(ctx, {
      line,
      name: `aliases.${k}`,
      scope: 'aliases',
      kind: 'alias',
      value: String(v),
      security: 'alias',
      badge: 'alias',
      raw: `"${k}": ${JSON.stringify(v)}`,
      attrs: [{ key: 'alias', value: k }, { key: 'target', value: String(v) }],
    });
  }
}

function parseStorybookMain(text, ctx) {
  const fwMatch = /\bframework\s*:\s*(?:\{[\s\S]*?name\s*:\s*['"`]([^'"`]+)['"`]|['"`]([^'"`]+)['"`])/.exec(text);
  if (fwMatch) {
    const fw = fwMatch[1] || fwMatch[2];
    const line = lineOfOffset(text, fwMatch.index);
    ctx.meta.framework = fw;
    const isWebpack = /webpack/i.test(fw);
    ctx.addonItems.push({ line, source: 'framework', relation: 'uses', target: fw, detail: isWebpack ? 'webpack builder' : 'modern builder' });
    addRow(ctx, {
      line,
      name: 'framework',
      scope: 'main',
      kind: 'framework',
      value: fw,
      security: isWebpack ? 'webpack' : 'modern',
      badge: 'framework',
      raw: fwMatch[0].slice(0, 240),
      attrs: [{ key: 'framework', value: fw }],
    });
  }

  const stories = extractArrayStrings(text, 'stories');
  for (const s of stories) {
    const isBroad = /^\*\*\/\*\.stories\./.test(s.value) || /^\.\.\/\*\*\/\*\.stories\./.test(s.value);
    if (isBroad) {
      addFinding(ctx, {
        severity: 'warning',
        category: 'Story Globs',
        rule: 'storybook-broad-glob',
        line: s.line,
        target: s.value,
        message: `Story glob "${s.value}" scans the whole tree; scope to ../src/** to avoid scanning node_modules or build artifacts.`,
      });
    }
    ctx.addonItems.push({ line: s.line, source: 'stories', relation: 'glob', target: s.value, detail: isBroad ? 'broad glob' : 'scoped' });
    addRow(ctx, {
      line: s.line,
      name: s.value,
      scope: 'stories',
      kind: 'story',
      value: 'story glob',
      security: isBroad ? 'broad' : 'scoped',
      badge: 'glob',
      raw: s.value,
      attrs: [{ key: 'glob', value: s.value }],
    });
  }

  const addons = extractArrayStrings(text, 'addons');
  const hasA11y = addons.some((a) => /addon-a11y/i.test(a.value));
  for (const a of addons) {
    ctx.addonItems.push({ line: a.line, source: 'addons', relation: 'register', target: a.value, detail: 'Storybook addon' });
    addRow(ctx, {
      line: a.line,
      name: a.value,
      scope: 'addons',
      kind: 'addon',
      value: 'registered addon',
      security: /a11y/i.test(a.value) ? 'a11y' : 'addon',
      badge: 'addon',
      raw: a.value,
      attrs: [{ key: 'addon', value: a.value }],
    });
  }
  if (!hasA11y) {
    const line = lineOfKey(text, 'addons');
    addFinding(ctx, {
      severity: 'warning',
      category: 'Accessibility',
      rule: 'storybook-missing-a11y-addon',
      line,
      target: 'addons',
      message: '@storybook/addon-a11y is not registered in addons; add it to catch WCAG regressions locally.',
    });
  }

  const telMatch = /\bdisableTelemetry\s*:\s*(true|false)/.exec(text);
  if (telMatch) {
    const line = lineOfOffset(text, telMatch.index);
    const disabled = telMatch[1] === 'true';
    if (!disabled) {
      addFinding(ctx, {
        severity: 'warning',
        category: 'Privacy',
        rule: 'storybook-telemetry-enabled',
        line,
        target: 'core.disableTelemetry',
        message: 'core.disableTelemetry is false; set disableTelemetry: true for offline/zero-cloud CI.',
      });
    }
    addRow(ctx, {
      line,
      name: 'core.disableTelemetry',
      scope: 'core',
      kind: 'framework',
      value: telMatch[1],
      security: disabled ? 'offline' : 'telemetry',
      badge: 'core',
      raw: telMatch[0],
      attrs: [{ key: 'disableTelemetry', value: telMatch[1] }],
    });
  }
}

function parseStorybookPreview(text, ctx) {
  const paramKeys = ['controls', 'actions', 'backgrounds', 'viewport', 'a11y', 'layout', 'docs', 'nextjs'];
  for (const key of paramKeys) {
    const re = new RegExp(`\\b${key}\\s*:\\s*([^,\\n}]+|\\{[\\s\\S]{0,240}?\\})`);
    const m = re.exec(text);
    if (!m) continue;
    const line = lineOfOffset(text, m.index);
    const snippet = m[1].replace(/\s+/g, ' ').trim();
    let security = 'parameter';

    if (key === 'a11y' && /(?:test\s*:\s*['"]off['"]|enabled\s*:\s*false|disable\s*:\s*true)/i.test(snippet)) {
      security = 'a11y-disabled';
      addFinding(ctx, {
        severity: 'warning',
        category: 'Accessibility',
        rule: 'storybook-a11y-disabled',
        line,
        target: 'a11y',
        message: 'Accessibility checks are disabled or set to off in .storybook/preview.',
      });
    }

    ctx.aliasItems.push({ line, subject: `parameters.${key}`, kind: 'preview-param', setting: snippet.slice(0, 80), detail: '.storybook/preview' });
    addRow(ctx, {
      line,
      name: key,
      scope: 'parameters',
      kind: 'preview',
      value: snippet.slice(0, 80),
      security,
      badge: 'preview',
      raw: m[0].slice(0, 300),
      attrs: [{ key: 'parameter', value: key }, { key: 'config', value: snippet.slice(0, 160) }],
    });
  }

  const secretRe = /\b(apiKey|token|secret|authorization)\s*:\s*['"`]([^'"`]{10,})['"`]/gi;
  let sm;
  while ((sm = secretRe.exec(text)) !== null) {
    const line = lineOfOffset(text, sm.index);
    addFinding(ctx, {
      severity: 'error',
      category: 'Secrets',
      rule: 'storybook-preview-hardcoded-secret',
      line,
      target: sm[1],
      message: `Hardcoded ${sm[1]} literal found in .storybook/preview.`,
    });
    addRow(ctx, {
      line,
      name: sm[1],
      scope: 'preview',
      kind: 'preview',
      value: '(redacted)',
      security: 'secret',
      badge: 'secret',
      raw: `${sm[1]}: "<redacted>"`,
      attrs: [{ key: 'field', value: sm[1] }, { key: 'value', value: '(redacted)' }],
    });
  }
}

function parseStorybookConfig(input, fileName = 'chromatic.config.json') {
  const text = Buffer.isBuffer(input) ? input.toString('utf8') : String(input || '');
  const totalLines = text ? text.split(/\r?\n/).length : 0;
  const format = detectFormat(fileName, text);
  const ctx = makeCtx(format, totalLines);

  if (format === 'Chromatic Config') parseChromaticConfig(text, ctx);
  else if (format === 'UI Components Config') parseComponentsJson(text, ctx);
  else if (format === 'Storybook Main') parseStorybookMain(text, ctx);
  else if (format === 'Storybook Preview') parseStorybookPreview(text, ctx);
  else parseStorybookMain(text, ctx);

  const findingErrors = ctx.findings.filter((f) => f.severity === 'error').length;
  const findingWarnings = ctx.findings.filter((f) => f.severity === 'warning').length;
  ctx.stats = {
    rowCount: ctx.rows.length,
    addonCount: ctx.addonItems.length,
    aliasCount: ctx.aliasItems.length,
    hygieneCount: ctx.hygieneItems.length,
    findingErrors,
    findingWarnings,
  };
  return ctx;
}

function csvCell(v) {
  const s = String(v == null ? '' : v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildInventoryCsv(parsed) {
  const head = 'line,kind,name,scope,value,security,risk';
  const lines = parsed.rows.map((r) => [
    r.line, r.kind, r.name, r.scope, r.value, r.security, r.risk,
  ].map(csvCell).join(','));
  return [head, ...lines].join('\n') + '\n';
}

function buildInventoryMarkdown(parsed, fileName) {
  const out = [
    `# Storybook & UI Config Inventory: ${fileName}`,
    '',
    `- Format: ${parsed.meta.format}`,
    `- Lines: ${parsed.totalLines}`,
    `- Entries: ${parsed.stats.rowCount}`,
    `- Findings: ${parsed.stats.findingErrors} error(s), ${parsed.stats.findingWarnings} warning(s)`,
    '',
    '| Line | Kind | Name | Scope | Value | Posture | Status |',
    '| ---: | --- | --- | --- | --- | --- | --- |',
  ];
  for (const r of parsed.rows) {
    out.push(`| ${r.line} | ${r.kind} | \`${r.name}\` | ${r.scope} | ${String(r.value).replace(/\|/g, '\\|')} | ${r.security} | ${r.risk} |`);
  }
  return out.join('\n') + '\n';
}

function buildAuditMarkdown(entries) {
  const out = ['# Storybook & UI Hygiene Audit', ''];
  let totalErrors = 0;
  let totalWarnings = 0;
  for (const e of entries) {
    totalErrors += e.parsed.stats.findingErrors;
    totalWarnings += e.parsed.stats.findingWarnings;
  }
  out.push(`- Files audited: ${entries.length}`);
  out.push(`- Errors: ${totalErrors}`);
  out.push(`- Warnings: ${totalWarnings}`);
  out.push('');
  for (const e of entries) {
    out.push(`## ${e.fileName} (${e.parsed.meta.format})`);
    out.push('');
    if (!e.parsed.findings.length) {
      out.push('No static hygiene findings.');
      out.push('');
      continue;
    }
    out.push('| Severity | Rule | Line | Target | Message |');
    out.push('| --- | --- | ---: | --- | --- |');
    for (const f of e.parsed.findings) {
      out.push(`| ${f.severity.toUpperCase()} | \`${f.rule}\` | ${f.line} | \`${f.target}\` | ${f.message.replace(/\|/g, '\\|')} |`);
    }
    out.push('');
  }
  return out.join('\n');
}

function buildDiffMarkdown(leftName, left, rightName, right) {
  const lMap = new Map(left.rows.map((r) => [`${r.kind}:${r.name}`, r]));
  const rMap = new Map(right.rows.map((r) => [`${r.kind}:${r.name}`, r]));
  const added = [];
  const removed = [];
  const changed = [];
  for (const [k, r] of rMap) {
    if (!lMap.has(k)) added.push(r);
    else {
      const l = lMap.get(k);
      if (l.value !== r.value || l.security !== r.security) changed.push({ left: l, right: r });
    }
  }
  for (const [k, l] of lMap) {
    if (!rMap.has(k)) removed.push(l);
  }
  const out = [
    `# Storybook & UI Config Diff: ${leftName} vs ${rightName}`,
    '',
    `- Baseline: ${leftName} (${left.stats.rowCount} entries, ${left.stats.findingErrors} errors, ${left.stats.findingWarnings} warnings)`,
    `- Target: ${rightName} (${right.stats.rowCount} entries, ${right.stats.findingErrors} errors, ${right.stats.findingWarnings} warnings)`,
    `- Added: ${added.length}, Removed: ${removed.length}, Changed: ${changed.length}`,
    '',
    '## Added',
    ...(added.length ? added.map((r) => `- \`${r.name}\` (${r.kind}): ${r.value} [${r.security}]`) : ['- None']),
    '',
    '## Removed',
    ...(removed.length ? removed.map((r) => `- \`${r.name}\` (${r.kind}): ${r.value} [${r.security}]`) : ['- None']),
    '',
    '## Changed',
    ...(changed.length ? changed.map((c) => `- \`${c.right.name}\` (${c.right.kind}): \`${c.left.value}\` -> \`${c.right.value}\` (${c.left.security} -> ${c.right.security})`) : ['- None']),
    '',
  ];
  return out.join('\n');
}

module.exports = {
  detectFormat,
  parseStorybookConfig,
  buildAuditMarkdown,
  buildDiffMarkdown,
  buildInventoryCsv,
  buildInventoryMarkdown,
};
