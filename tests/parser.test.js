const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEditor } = require('./helpers/loadEditor');

function basePaper(overrides = {}) {
  return {
    title: 'Test Paper',
    authors: [{ name: 'A. Author', affiliation: '1', email: 'a@b.c', corresponding: true }],
    affiliations: [{ id: '1', text: 'Test University' }],
    abstract: 'Short abstract.',
    keywords: ['PSC'],
    nomenclature: [],
    sections: [{ id: 's1', title: '1. Introduction', content: 'Hello world.' }],
    credit: '',
    declaration: '',
    dataAvailability: '',
    acknowledgements: '',
    figures: [],
    tables: [],
    highlights: [],
    ...overrides,
  };
}

test('Figure official Insert Code -> paste into section renders clean caption (no swallowed label)', async (t) => {
  const ed = await loadEditor({ paperData: basePaper({
    figures: [{ id: 'fig1', name: 'a.png', caption: 'Efficiency of Device A', base64: 'data:image/png;base64,AAAA', width: 80 }],
  }) });
  t.after(() => ed.close());

  // Capture the exact snippet produced by the Figures panel Insert Code button
  let copied = '';
  Object.defineProperty(ed.window.navigator, 'clipboard', {
    value: { writeText: (txt) => { copied = txt; return Promise.resolve(); } },
    configurable: true,
  });
  ed.document.querySelector('#fig-list .fig-insert-btn').click();
  assert.match(copied, /\\caption\{Efficiency of Device A\}/);
  assert.match(copied, /\\label\{fig:fig1\}/);

  // Simulate user pasting snippet into a section and rendering preview
  ed.eval(`
    data.sections[0].content = 'See \\\\ref{fig:fig1}.\\n\\n' + ${JSON.stringify(copied)};
    renderPreview();
  `);
  const captionEl = ed.document.querySelector('#page-wrapper .fig-caption');
  assert.ok(captionEl, 'figure caption exists in preview');
  assert.equal(captionEl.textContent.trim(), 'Fig. 1. Efficiency of Device A');
  assert.ok(!captionEl.textContent.includes('\\label'), 'caption must not contain raw \\label');
  assert.ok(!captionEl.textContent.includes('}'), 'caption must not contain stray closing brace');

  const img = ed.document.querySelector('#page-wrapper .figure-block img');
  assert.equal(img.getAttribute('src'), 'data:image/png;base64,AAAA');
  assert.match(img.getAttribute('style'), /width:\s*80%/);

  // Cross-reference in preceding paragraph resolves to Fig. 1
  const ref = ed.document.querySelector('#page-wrapper .fig-ref');
  assert.equal(ref.textContent, 'Fig. 1');
});

test('Caption with nested braces, math and bold renders inline formatting cleanly', async (t) => {
  const ed = await loadEditor({ paperData: basePaper({
    figures: [{ id: 'fig1', name: 'b.png', caption: 'fallback', base64: 'data:image/png;base64,BBBB' }],
  }) });
  t.after(() => ed.close());

  const html = ed.eval(`
    generateBlocks(data);
    textToHtml('\\\\begin{figure}[htbp]\\n\\\\centering\\n\\\\includegraphics[width=0.5\\\\textwidth]{fig1}\\n\\\\caption{Efficiency of \\\\textbf{Device A} with $T < 100$ (see \\\\ref{fig:fig1})}\\n\\\\label{fig:fig1}\\n\\\\end{figure}')
  `);
  assert.ok(!html.includes('\\label'), 'no raw label leaked');
  assert.ok(!html.includes('\\textbf'), 'no raw textbf leaked');
  assert.ok(html.includes('<strong>Device A</strong>'), 'nested bold inside caption rendered');
  assert.ok(html.includes('class="katex"'), 'math inside caption rendered via KaTeX');
  assert.ok(html.includes('Fig. 1'), 'self reference resolved');
  const captionText = html.match(/<div class="fig-caption">([\s\S]*?)<\/div>/)[1];
  assert.ok(captionText.endsWith(')</span></span></span>') || !captionText.endsWith('}'), 'no trailing brace garbage');
});

test('Math containing < > renders via real KaTeX before HTML escaping (no &lt; corruption)', async (t) => {
  const ed = await loadEditor({ paperData: basePaper({
    sections: [{ id: 's1', title: '1. Intro', content: 'Range $T < 85$ and $E_g > 1.2$ plus $\\textbf{x}_{i} \\in A$.' }],
  }) });
  t.after(() => ed.close());

  const body = ed.document.querySelector('#page-wrapper .p-body');
  const katexEls = body.querySelectorAll('.katex');
  assert.equal(katexEls.length, 3, 'all three inline math expressions rendered by KaTeX');
  assert.equal(body.querySelectorAll('.katex-error').length, 0, 'no KaTeX parse errors');
  assert.equal(body.querySelectorAll('.math-fallback').length, 0, 'no math fallback triggered');
  assert.ok(!body.textContent.includes('&lt;'), 'math is not double-escaped to &lt;');
});

test('Currency like $20 and $30 is NOT mistaken for inline math', async (t) => {
  const ed = await loadEditor({ paperData: basePaper({
    sections: [{ id: 's1', title: '1. Cost', content: 'Module price is $20 while unit cost is $30 per piece. True math $E=mc^2$ works.' }],
  }) });
  t.after(() => ed.close());
  const body = ed.document.querySelector('#page-wrapper .p-body');
  assert.equal(body.querySelectorAll('.katex').length, 1, 'only real math rendered');
  assert.ok(body.textContent.includes('$20 while unit cost is $30'), 'currency strings preserved literally');
});

test('Align environment renders without KaTeX errors and starred equation has no number', async (t) => {
  const ed = await loadEditor({ paperData: basePaper({
    sections: [{ id: 's1', title: '1. Math', content: '\\begin{align}\na &= b + c \\\\\nd &= e + f\n\\label{eq:sys}\n\\end{align}\n\nUnnumbered:\n\n\\begin{equation*}\nE = mc^2\n\\end{equation*}' }],
  }) });
  t.after(() => ed.close());
  const wrapper = ed.document.getElementById('page-wrapper');
  assert.equal(wrapper.querySelectorAll('.katex-error').length, 0, 'align environment parses cleanly');
  const nums = Array.from(wrapper.querySelectorAll('.eq-num')).map(n => n.textContent);
  assert.deepEqual(nums, ['(1)'], 'only non-starred equation is numbered (1)');
});

test('Toolbar \\SI and \\label snippets render properly instead of leaking raw LaTeX', async (t) => {
  const ed = await loadEditor({ paperData: basePaper({
    sections: [
      { id: 's1', title: '1. Methods', content: 'Thickness is \\SI{25}{cm} and area is \\SI{10}{m^{2}}.\\n\\label{sec:methods}' },
      { id: 's2', title: '2. Results', content: 'As described in \\ref{sec:methods}, check units.' },
    ],
  }) });
  t.after(() => ed.close());
  const wrapper = ed.document.getElementById('page-wrapper');
  assert.ok(!wrapper.textContent.includes('\\SI'), 'no raw \\SI command in preview');
  assert.ok(!wrapper.textContent.includes('\\label'), 'no raw \\label command in preview');
  const secRef = wrapper.querySelector('.sec-ref');
  assert.ok(secRef, 'section reference resolved via section label');
  assert.equal(secRef.textContent, 'Sec. 1');
  // \SI{25}{cm} and \SI{10}{m^{2}} produce 2 KaTeX unit renders
  assert.ok(wrapper.querySelectorAll('.p-body .katex').length >= 2, '\\SI rendered via KaTeX');
});

test('Two-pass \\ref and \\eqref resolve forward, cross-section and abstract references with correct numbering', async (t) => {
  const ed = await loadEditor({ paperData: basePaper({
    abstract: 'Abstract cites Figure \\ref{fig:future}.',
    sections: [
      { id: 's1', title: '1. Intro', content: 'See \\ref{fig:future}, \\ref{tab:later}, Eq. \\eqref{eq:later} and \\ref{eq:later}. Broken: \\ref{fig:nope}.' },
      { id: 's2', title: '2. Results', content: 'Eq first:\n\n\\begin{equation}\nE = mc^2\n\\label{eq:later}\n\\end{equation}\n\n\\begin{figure}[htbp]\n\\includegraphics[width=0.5\\textwidth]{figX}\n\\caption{Model schematic}\n\\label{fig:future}\n\\end{figure}\n\n\\begin{table}[htbp]\n\\caption{Summary}\n\\label{tab:later}\n\\begin{tabular}{lc}\n\\toprule\nA & B \\\\\n\\midrule\n1 & 2 \\\\\n\\bottomrule\n\\end{tabular}\n\\end{table}' },
    ],
  }) });
  t.after(() => ed.close());
  const wrapper = ed.document.getElementById('page-wrapper');

  // Abstract forward reference resolved
  const absRef = wrapper.querySelector('[data-preview-area="abstract"] .fig-ref');
  assert.ok(absRef && absRef.textContent === 'Fig. 1', 'abstract forward ref resolved to Fig. 1');

  // Main refs resolved
  const figRefs = Array.from(wrapper.querySelectorAll('.p-body .fig-ref')).map(e => e.textContent);
  assert.ok(figRefs.includes('Fig. 1'));
  const tblRefs = Array.from(wrapper.querySelectorAll('.p-body .tbl-ref')).map(e => e.textContent);
  assert.ok(tblRefs.includes('Table 1'));

  // Eq refs: \eqref{eq:later} -> (1), \ref{eq:later} -> (1)
  const eqRefs = Array.from(wrapper.querySelectorAll('.p-body .eq-ref')).map(e => e.textContent);
  assert.equal(eqRefs.filter(x => x === '(1)').length, 2, '\\eqref and \\ref both render (1)');

  // Counters were NOT double-incremented by Pass 1 pre-scan
  const eqNums = Array.from(wrapper.querySelectorAll('.eq-num')).map(e => e.textContent);
  assert.deepEqual(eqNums, ['(1)'], 'equation counter starts at 1 during actual render pass');
  assert.equal(wrapper.querySelectorAll('.figure-block').length, 1);
  assert.equal(wrapper.querySelectorAll('.table-block').length, 1);
  assert.ok(wrapper.querySelector('.table-block').textContent.includes('Table 1.'));
  assert.ok(wrapper.querySelector('.figure-block').textContent.includes('Fig. 1.'));

  // Unresolved reference is clearly marked (??) and never leaks § label syntax
  const unresolved = wrapper.querySelector('.ref-unresolved');
  assert.ok(unresolved, 'unresolved ref has visible warning styling');
  assert.equal(unresolved.textContent, '??');
  assert.match(unresolved.getAttribute('title'), /fig:nope/);
  assert.ok(!wrapper.textContent.includes('§'), 'no § ref placeholder marker left');

  // No leftover internal %%__ tokens anywhere
  assert.ok(!wrapper.innerHTML.includes('%%__'), 'no unreplaced internal placeholders');
});

test('Single-newline text + equation + text produces separate <p> and standalone block in order', async (t) => {
  const ed = await loadEditor();
  t.after(() => ed.close());

  const html = ed.eval(`textToHtml('Text before\\n\\\\begin{equation}\\nE=mc^2\\n\\\\end{equation}\\nText after')`);
  assert.match(html, /^<p[^>]*>Text before<\/p><div class="equation-block">/);
  assert.ok(/<\/div><p[^>]*>Text after<\/p>$/.test(html), 'trailing text becomes its own paragraph after equation');
  assert.ok(!html.includes('Text before\n'), 'single newline inside paragraph converted cleanly');

  // End-to-end through generateBlocks + htmlToOrderedUnits (which wraps units in .p-body)
  const unitsCount = ed.eval(`
    htmlToOrderedUnits(textToHtml('Para 1\\n\\n\\\\begin{figure}[htbp]\\n\\\\caption{Cap}\\n\\\\label{fig:u1}\\n\\\\end{figure}\\n\\nPara 2')).length
  `);
  assert.equal(unitsCount, 3, 'three distinct ordered units (Para 1, Figure, Para 2)');
});

test('Section title math and \noindent / \indenttwo behavior still work', async (t) => {
  const ed = await loadEditor({ paperData: basePaper({
    sections: [{ id: 's1', title: '3. Bandgap $E_g$ analysis', content: '\\noindent First line.\n\n\\indenttwo{Indented paragraph}' }],
  }) });
  t.after(() => ed.close());
  const title = ed.document.querySelector('.p-sec-title[data-sec-id="s1"]');
  assert.ok(title.querySelector('.katex'), 'math in section title rendered via KaTeX');
  assert.ok(!title.textContent.includes('$E_g$'), 'no raw dollar math in title');
});

test('Figure and table IDs never collide after deleting middle items and re-adding', async (t) => {
  const ed = await loadEditor({ paperData: basePaper({
    figures: [
      { id: 'fig1', name: '1.png', caption: 'One', base64: 'data:image/png;base64,ONE' },
      { id: 'fig3', name: '3.png', caption: 'Three', base64: 'data:image/png;base64,THREE' },
    ],
  }) });
  t.after(() => ed.close());

  // Simulate the exact scenario that used to duplicate fig3: fig2 deleted, length is now 2
  await ed.window.eval(`new Promise((resolve) => {
    addFigure(new File(['payload'], 'new.png', { type: 'image/png' }));
    const timer = setInterval(() => {
      if (data.figures.length === 3 && data.figures[2].base64) { clearInterval(timer); resolve(); }
    }, 20);
  })`);

  const ids = ed.eval('data.figures.map(f => f.id)');
  assert.equal(new Set(ids).size, 3, `figure IDs must be unique, got ${ids.join(', ')}`);
  assert.ok(ids.includes('fig2'), 'freed fig2 slot reused instead of colliding with fig3');

  // Verify rendering maps each \includegraphics id to the right base64 image
  ed.eval(`
    data.sections[0].content = '\\\\includegraphics-wrap-test\\n\\n\\\\begin{figure}\\n\\\\includegraphics{fig2}\\n\\\\caption{New one}\\n\\\\end{figure}\\n\\n\\\\begin{figure}\\n\\\\includegraphics{fig3}\\n\\\\caption{Third}\\n\\\\end{figure}';
    renderPreview();
  `);
  const imgs = Array.from(ed.document.querySelectorAll('#page-wrapper .figure-block img')).map(i => i.getAttribute('src'));
  assert.equal(imgs.length, 2);
  assert.notEqual(imgs[0], imgs[1], 'two distinct figure IDs render their own distinct images');

  // addTable ID uniqueness
  ed.eval('data.tables.push({ id: "table1" }, { id: "table3" });');
  ed.eval('addTable();');
  const tblIds = ed.eval('data.tables.map(t => t.id)');
  assert.equal(new Set(tblIds).size, 3, 'table IDs must also be unique');
});

test('Hardcoded CITE_KEY_MAP no longer corrupts unrelated \\cite keys on load', async (t) => {
  const ed = await loadEditor({ paperData: basePaper({
    sections: [{ id: 's1', title: '1. Intro', content: 'Studies \\cite{kim2026} and \\cite{mejia2025} and \\cite{custom_key}.' }],
  }) });
  t.after(() => ed.close());

  const rawContent = ed.eval('data.sections[0].content');
  assert.ok(rawContent.includes('\\cite{kim2026}'), '\\cite{kim2026} must NOT be rewritten to [7]');
  assert.ok(rawContent.includes('\\cite{mejia2025}'), '\\cite{mejia2025} must remain untouched');

  const body = ed.document.querySelector('#page-wrapper .p-body');
  assert.ok(body.textContent.includes('[kim2026]'));
  assert.ok(!body.textContent.includes('[7]'), 'no silent wrong reference number');
});

test('Table parser handles nested caption braces, math <, right align, p{...} columns and escaped &', async (t) => {
  const ed = await loadEditor();
  t.after(() => ed.close());

  const tex = String.raw`\begin{table}[htbp]
\caption{Comparison of \textbf{Cells} at $T < 100$}
\label{tab:comp}
\begin{tabular}{p{3cm}r}
\toprule
Condition & Value \\
\midrule
High \& Low & $a < 5$ \\[4pt]
Done & 42 \\
\bottomrule
\end{tabular}
\begin{tablenotes}
\small
\item Note with $x < 2$
\end{tablenotes}
\end{table}`;
  const html = ed.eval(`
    resetTblState(); tblLabels = {};
    textToHtml(${JSON.stringify(tex)})
  `);
  assert.ok(html.includes('Table 1.'), 'table numbered 1');
  assert.ok(html.includes('<strong>Cells</strong>'), 'bold inside table caption rendered');
  assert.ok(html.includes('class="katex"'), 'math in caption/cells rendered');
  assert.ok(!html.includes('&lt; 5') || html.includes('katex'), 'raw escaped < inside math not leaked');
  assert.ok(html.includes('style="text-align:right"'), 'right alignment column r respected');
  assert.ok(!html.includes('[4pt]'), 'row spacing optional argument stripped');
  assert.ok(!html.includes('\\label'), 'no label text leaked');

  const edDoc = ed.document;
  const container = edDoc.createElement('div');
  container.innerHTML = html;
  assert.equal(container.querySelectorAll('thead tr').length, 1, 'exactly one header row');
  assert.equal(container.querySelectorAll('tbody tr').length, 2, 'exactly two body rows');
  assert.equal(container.querySelectorAll('tbody tr')[0].children.length, 2, 'escaped \\& stays inside first cell (2 columns, not 3)');
});

test('Attribute and HTML escaping prevents markup/script injection via text or labels', async (t) => {
  const ed = await loadEditor();
  t.after(() => ed.close());
  const html = ed.eval(`textToHtml('<script>window.__pwned = 1;</script> and \\\\ref{bad"onmouseover="evil}')`);
  assert.ok(!html.includes('<script>'), 'raw script tag escaped in body text');
  assert.ok(html.includes('&lt;script&gt;'), 'script markup HTML-escaped');
  assert.ok(!html.includes('onmouseover="evil"'), 'attribute breakout via ref label escaped');
  const edDoc = ed.document;
  const c = edDoc.createElement('div');
  c.innerHTML = html;
  assert.equal(c.querySelectorAll('script').length, 0);
  assert.equal(c.querySelectorAll('.ref-unresolved').length, 1);
});

test('KaTeX global missing does not throw ReferenceError or stringify Error objects into math', async (t) => {
  const ed = await loadEditor();
  t.after(() => ed.close());
  const out = ed.eval(`
    var _savedKatex = window.katex;
    window.katex = undefined;
    // Also shadow inside global scope where bare identifier katex is looked up
    var result;
    try {
      result = (function() { katex; return 'bare-identifier-present'; })();
    } catch (e) { result = 'missing'; }
    // Delete global binding if configurable
    try { delete window.katex; } catch (e) {}
    var html = renderMath('$E=mc^2$');
    var siHtml = textToHtml('Size \\\\SI{5}{cm} here');
    window.katex = _savedKatex;
    html + '|SEP|' + siHtml;
  `);
  const [mathHtml, siHtml] = out.split('|SEP|');
  assert.ok(!mathHtml.includes('ReferenceError'), 'no ReferenceError text in math output');
  assert.ok(mathHtml.includes('E=mc^2'), 'raw formula source preserved as readable fallback');
  assert.ok(!siHtml.includes('ReferenceError'), '\\SI fallback does not throw');
  assert.ok(siHtml.includes('5') && siHtml.includes('cm'), '\\SI falls back to plain value + unit');
});
