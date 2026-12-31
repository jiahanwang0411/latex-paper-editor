const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..');
const HTML = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');

function extractModule(scriptId) {
  const m = HTML.match(new RegExp('<script id="' + scriptId + '">([\\s\\S]*?)</script>'));
  assert.ok(m, 'inline script ' + scriptId + ' present');
  const mod = { exports: {} };
  new Function('module', 'exports', m[1])(mod, mod.exports);
  return mod.exports;
}

const D = extractModule('draft-import-core');
const X = extractModule('tex-package-exporter');
const LC = require(path.join(REPO_ROOT, 'scripts', 'local_compile_server.js'));

function richMarkdown() {
  return [
    '# Interface Passivation for High-Efficiency Perovskite Solar Cells',
    '',
    'Authors: Alice Zhang; Bob Li',
    'Affiliation: Department of Materials, University A',
    '',
    '## Abstract',
    'We report perovskite modules with efficiency of 25.3% and stability in humid air [1].',
    '',
    'Keywords: perovskite; passivation; stability',
    '',
    '## 1. Introduction',
    'Perovskites have improved rapidly [1, 2]. **Surface defects** limit voltage in R&D lines.',
    '',
    '\\begin{table}[htbp]',
    '\\centering',
    '\\begin{tabular}{lc}',
    'Group & PCE (%) \\\\',
    '\\midrule',
    'A & 25.3 \\\\',
    '\\bottomrule',
    '\\end{tabular}',
    '\\end{table}',
    '',
    '- Reduced defect density',
    '- Longer carrier lifetime',
    '',
    '### 1.1 Device Geometry',
    'A planar structure with $E = mc^2$ and [2].',
    '',
    '## 2. Results',
    'Stability exceeded 1000 hours under illumination.',
    '',
    '## References',
    '[1] J. Smith & A. Doe, Perovskite interfaces, Nature 100% open 2024.',
    '[2] M. Lee, S. Kim, Energy Environ. Sci. 2022.'
  ].join('\n');
}

test('Draft import Markdown: parses title/authors/abstract/keywords/sections, protects envs, escapes %/&, maps [1] cites', () => {
  const p = D.parseDraft(richMarkdown(), 'auto');
  assert.equal(p.format, 'markdown');
  assert.equal(p.title, 'Interface Passivation for High-Efficiency Perovskite Solar Cells');
  assert.equal(p.authors.length, 2);
  assert.equal(p.affiliations.length, 1);
  assert.ok(p.abstract.includes('25.3\\%') && !p.abstract.includes('Keywords'));
  assert.deepEqual(p.keywords, ['perovskite', 'passivation', 'stability']);
  assert.equal(p.sections.length, 2, 'two top-level sections (### became subsection inside first)');
  assert.equal(p.referenceCount, 2);

  const s1 = p.sections[0].content;
  assert.ok(s1.includes('R\\&D'), 'unescaped & in prose escaped');
  assert.ok(s1.includes('Surface defects') && s1.includes('\\textbf{Surface defects}'));
  assert.ok(s1.includes('\\cite{draftref1,draftref2}'), 'bracket citations converted');
  assert.ok(s1.includes('\\begin{tabular}{lc}\nGroup & PCE (\\%)'), 'tabular alignment & preserved while literal % in cells escaped');
  assert.ok(s1.includes('\\begin{itemize}\n\\item Reduced defect density\n\\item Longer carrier lifetime\n\\end{itemize}'));
  assert.ok(s1.includes('\\subsection{1.1 Device Geometry}'));
  assert.ok(s1.includes('$E = mc^2$'), 'inline math untouched');

  assert.ok(p.refSection.content.includes('\\begin{thebibliography}{99}') && p.refSection.content.includes('\\bibitem{draftref1}'));
  assert.ok(p.refSection.content.includes('\\&') && p.refSection.content.includes('\\%'));
});

test('Parsed Markdown draft exports & compiles cleanly in real MiKTeX WITHOUT any .bib file', async (t) => {
  const p = D.parseDraft(richMarkdown(), 'markdown');
  const model = {
    title: p.title, authors: p.authors, affiliations: p.affiliations,
    abstract: p.abstract, keywords: p.keywords,
    sections: p.sections.concat([p.refSection]),
    figures: []
  };
  const exp = X.buildPackage(model, { classChoice: 'article', bibMode: 'bib', bibText: '' });
  assert.ok(exp.mainTex.includes('\\begin{thebibliography}{99}'), 'thebibliography kept in main.tex when bib library empty');
  assert.ok(exp.stats.skippedPlainRefs === false, 'plain References section not skipped when bib library empty');
  assert.equal(exp.stats.braceDiff, 0);
  assert.deepEqual(exp.stats.envErrs, []);

  const env = await LC.detectTexEnv(true);
  if (!env.available) { t.skip('MiKTeX not installed'); return; }
  const res = await LC.compileLatex({ files: exp.files.map(f => ({ name: f.name, b64: Buffer.from(f.data).toString('base64') })) });
  assert.equal(res.bibtexRan, false, 'bibtex not needed for thebibliography');
  assert.equal(res.success, true, 'real LaTeX compile of Markdown-imported paper failed: ' + JSON.stringify(res.errors));
  assert.equal(res.errors.length, 0);
});

test('Draft import: partial Markdown preserves meta signals, fenced JSON supported, bad JSON gives clear error', () => {
  const partial = D.parseDraft('## Results\nOnly body section here with 50% yield.', 'markdown');
  assert.equal(partial.title, '', 'missing title stays empty so apply keeps editor title');
  assert.equal(partial.abstract, '', 'missing abstract stays empty so apply keeps editor abstract');
  assert.equal(partial.sections.length, 1);
  assert.ok(partial.sections[0].content.includes('50\\%'));

  const fenced = '```json\n' + JSON.stringify({
    title: 'JSON Paper', abstract: 'Abs', keywords: 'a; b, c',
    sections: [{ id: 'x', title: 'One', content: 'C1' }, { id: 'x', title: 'Two', content: 'C2' }],
    authors: ['Ann', 'Bob']
  }) + '\n```';
  const pj = D.parseDraft(fenced, 'auto');
  assert.equal(pj.format, 'json');
  assert.equal(pj.title, 'JSON Paper');
  assert.deepEqual(pj.keywords, ['a', 'b', 'c']);
  assert.equal(pj.sections.length, 2);
  assert.notEqual(pj.sections[0].id, pj.sections[1].id, 'duplicate JSON section ids deduplicated');

  assert.throws(() => D.parseDraft('{ broken json ', 'json'), /JSON 解析失败/);
});
