const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEditor } = require('./helpers/loadEditor');

function roundTrip(w, s) {
  const html = w.__wyz.toHtml(s);
  return { html, back: w.__wyz.toLatex(html) };
}

test('WYZ round-trip converter: code-free display and lossless LaTeX restoration', async (t) => {
  const ed = await loadEditor();
  t.after(() => ed.close());
  const w = ed.window;

  // 1. \noindent and \indenttwo prefixes never appear as visible code text
  {
    const { html, back } = roundTrip(w, '\\noindent First paragraph has \\textbf{bold} text.\n\n\\indenttwo{Indented paragraph with \\textit{italic}}.');
    assert.ok(!/<p[^>]*>[^<]*\\noindent/.test(html), 'no \\noindent text inside rendered paragraph');
    assert.ok(!html.includes('<p data-ni="1">\\noindent'), 'paragraph prefix is attribute not text');
    assert.ok(html.includes('data-ni="1"') && html.includes('data-ind="1"'));
    assert.ok(html.includes('<strong>bold</strong>') && html.includes('<em>italic</em>'));
    const src = '\\noindent First paragraph has \\textbf{bold} text.\n\n\\indenttwo{Indented paragraph with \\textit{italic}}.';
    assert.equal(w.__wyz.toLatex(w.__wyz.toHtml(back)), back, 'idempotent second round trip');
    const wTxt = (s) => w.eval('textToHtml(' + JSON.stringify(s) + ')');
    assert.equal(wTxt(back), wTxt(src), 'preview HTML identical to original');
  }

  // 2. Currency $20 and $30 stays plain text (not math chips)
  {
    const s = 'Costs are $20 and $30 today.';
    const { html, back } = roundTrip(w, s);
    assert.ok(!html.includes('lx-math-chip'), 'currency $ not turned into math chip');
    assert.equal(back, s);
  }

  // 3. Math, \SI, cite, ref, eqref, label, todo, unknown command chips preserve exact LaTeX
  {
    const s = 'Energy $E = mc^2$ with unit \\SI{25}{nm} and cite \\cite{smith2024,lee2025} plus \\ref{fig:a}, \\eqref{eq:b}, \\label{sec:intro}, \\todo{check values} and \\alpha.';
    const { html, back } = roundTrip(w, s);
    assert.ok(html.includes('lx-math-chip') && html.includes('lx-cite-chip') && html.includes('lx-ref-chip'));
    assert.ok(!html.includes('\\textbf{'), 'no raw inline commands shown');
    assert.equal(back, s);
  }

  // 4. Figure / equation / align environments become cards and restore verbatim
  {
    ed.eval(`
      data.figures = [{ id: 'fig1', name: 'a.png', caption: 'Device caption', base64: 'data:image/png;base64,AAAA', width: 80 }];
      renderPreview();
    `);
    const figTex = '\\begin{figure}[htbp]\n\\centering\n\\includegraphics[width=0.75\\textwidth]{fig1}\n\\caption{Device \\textbf{structure}}\n\\label{fig:dev1}\n\\end{figure}';
    const eqTex = '\\begin{equation}\nE = mc^2\n\\label{eq:emc}\n\\end{equation}';
    const alignTex = '\\begin{align}\na &= b \\\\\n c &= d\n\\end{align}';
    const s = 'Before figure paragraph.\n\n' + figTex + '\n\nMiddle \\textbf{math} $x<5$ text.\n\n' + eqTex + '\n\n' + alignTex + '\n\nFinal paragraph.';
    const { html, back } = roundTrip(w, s);
    assert.ok(html.includes('class="lx-card wyz-fig-card"'), 'figure rendered as visual card');
    assert.ok(html.includes('<img'), 'figure card shows actual image');
    assert.ok(!/<p[^>]*>[^<]*\\begin\{figure/.test(html), 'no figure LaTeX dumped into paragraph');
    assert.equal(back, s, 'complex document round-trip must be character-exact');
    // Idempotence on second pass
    assert.equal(w.__wyz.toLatex(w.__wyz.toHtml(back)), s);
  }

  // 5. \subsection and unknown LaTeX environments are preserved cleanly
  {
    const s = 'Intro text.\n\n\\subsection{Background details}\n\nBody paragraph here.\n\n\\begin{itemize}\n\\item One\n\\item Two\n\\end{itemize}\n\nAfter list.';
    const { html, back } = roundTrip(w, s);
    assert.ok(html.includes('<h3>Background details</h3>'));
    assert.ok(html.includes('<ul class="wyz-list">') && html.includes('<li>One</li>'), 'itemize rendered as editable visual bullet list');
    assert.equal(back, s, 'subsection and itemize round-trip verbatim');

    // Unsupported complex environment (or nested list) still preserved as an atomic verbatim card
    const tikz = 'Before.\n\n\\begin{tikzpicture}\n\\draw (0,0) -- (1,1);\n\\end{tikzpicture}\n\nAfter.';
    assert.ok(w.__wyz.toHtml(tikz).includes('lx-card wyz-code-card'), 'tikzpicture kept as atomic verbatim card');
    assert.equal(w.__wyz.toLatex(w.__wyz.toHtml(tikz)), tikz, 'tikzpicture card round-trips verbatim');
    const nestedList = '\\begin{itemize}\n\\item Outer\n  \\begin{enumerate}\n  \\item Inner\n  \\end{enumerate}\n\\end{itemize}';
    assert.ok(w.__wyz.toHtml(nestedList).includes('lx-card wyz-code-card'), 'nested list kept as atomic card to avoid structural loss');
    assert.equal(w.__wyz.toLatex(w.__wyz.toHtml(nestedList)), nestedList, 'nested list verbatim round-trip');
  }

  // 6. Empty source / nested formatting does not throw and produces valid paragraphs
  {
    assert.equal(w.__wyz.toLatex(w.__wyz.toHtml('')), '');
    const s = '\\textbf{Bold with \\emph{emphasis} inside} and $a_{i} < b_{j}$.';
    const { back } = roundTrip(w, s);
    assert.equal(back, s);
  }
});
