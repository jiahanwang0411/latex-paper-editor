const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEditor } = require('./helpers/loadEditor');

test('Visual lists: itemize/enumerate parse into real lists and serialize back losslessly', async (t) => {
  const w = await loadEditor();
  t.after(() => w.close());

  const ulLatex = '\\begin{itemize}\n\\item High efficiency \\textbf{and stability}\n\\item Bandgap $E_{g} = 1.55\\,\\mathrm{eV}$\n\\end{itemize}';
  const ulHtml = w.window.__wyz.toHtml(ulLatex);
  assert.ok(ulHtml.includes('<ul class="wyz-list">') && ulHtml.includes('<strong>and stability</strong>'), 'bullet list renders ul + li with bold inline');
  assert.ok(ulHtml.includes('lx-math-chip'), 'math inside list item rendered as math chip');
  assert.equal(w.window.__wyz.toLatex(ulHtml), ulLatex, 'bullet list round-trips verbatim');

  const olLatex = '\\begin{enumerate}[label=\\alph*)]\n\\item First step\n\\item Second step\n\\end{enumerate}';
  const olHtml = w.window.__wyz.toHtml(olLatex);
  assert.ok(olHtml.includes('<ol class="wyz-list"'), 'enumerate rendered as ordered list');
  assert.equal(w.window.__wyz.toLatex(olHtml), olLatex, 'ordered list with options round-trips verbatim');

  // Preview renders lists without raw LaTeX leakage, including math and nested lists
  const docTex = 'List demo:\n\n' + ulLatex + '\n\n\\begin{enumerate}\n\\item Step A\n\\item Step B\n\\end{enumerate}';
  w.eval(`data.sections[0].content = ${JSON.stringify(docTex)}; renderPreview();`);
  const bodies = Array.from(w.document.querySelectorAll('#page-wrapper .p-body'));
  const listBlocks = bodies.filter(b => b.querySelector('.p-list'));
  assert.equal(listBlocks.length, 2, 'two list blocks rendered on paper preview');
  assert.ok(listBlocks[0].querySelector('ul.p-list li .katex'), 'math inside preview list rendered by KaTeX');
  const paperText = listBlocks.map(b => b.textContent).join(' ');
  assert.ok(!paperText.includes('\\item') && !paperText.includes('begin{itemize}') && !paperText.includes('begin{enumerate}'), 'no raw itemize/item LaTeX visible on paper preview');

  // Nested list in preview renders nested innermost-first structure cleanly
  const nested = '\\begin{itemize}\n\\item Outer one\n  \\begin{enumerate}\n  \\item Inner A\n  \\item Inner B\n  \\end{enumerate}\n\\item Outer two\n\\end{itemize}';
  w.eval(`data.sections[0].content = ${JSON.stringify(nested)}; renderPreview();`);
  const nestedBox = Array.from(w.document.querySelectorAll('#page-wrapper .p-body')).find(b => b.querySelector('.p-list'));
  assert.ok(nestedBox, 'nested list preview box found');
  assert.ok(nestedBox.querySelector('ul.p-list > li ol.p-list'), 'inner ordered list nested inside outer bullet li in preview');
  assert.ok(!nestedBox.textContent.includes('\\begin') && !nestedBox.textContent.includes('\\item'), 'nested preview has no raw LaTeX');
});
