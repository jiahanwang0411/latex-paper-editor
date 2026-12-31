const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEditor } = require('./helpers/loadEditor');

test('Visual table model: colFormats respected by generator, complex table round-trips cleanly', async (t) => {
  const w = await loadEditor();
  t.after(() => w.close());

  // 1. Default generator unchanged; explicit colFormats respected
  const defCode = w.eval(`generateTableLatex({ cols: 3, rows: 2, headerRow: 0, cells: [['A','B','C'],['1','2','3']], caption: '', label: '', note: '', placement: 'htbp' })`);
  assert.ok(defCode.includes('\\begin{tabular}{lcc}'), 'default col format remains lcc');
  const customCode = w.eval(`generateTableLatex({ cols: 3, rows: 2, headerRow: 0, colFormats: ['l','r','c'], cells: [['A','B','C'],['1','2','3']], caption: '', label: '', note: '', placement: 't' })`);
  assert.ok(customCode.includes('\\begin{tabular}{lrc}'), 'explicit colFormats produce {lrc}');
  assert.ok(customCode.includes('\\begin{table}[t]'), 'placement t preserved');

  // 2. Parse complex table with nested braces in caption, math, p{...} col, escaped &, note
  const complex = String.raw`\begin{table}[htbp]
\centering
\caption{Performance of devices with \textbf{passivation} and $J_{sc}$ (mA/cm$^2$)}
\label{tab:perf}
\begin{tabular}{l p{3cm} r c}
\toprule
Device & \textbf{Architecture} & $V_{oc}$ (V) & PCE (\%) \\
\midrule
Control & Planar \textit{n-i-p} & 1.10 & 21.5 \\
\midrule
Target & Dual-side passivation (A \& B) & 1.18 & 24.3 \\
\bottomrule
\end{tabular}
\begin{tablenotes}
\small
\item Measured under 1 sun illumination.
\end{tablenotes}
\end{table}`;

  const m = w.window.__wyz.parseTable(complex);
  assert.equal(m.cols, 4);
  assert.equal(m.rows, 3);
  assert.equal(m.headerRow, 0, 'headerRow before first midrule = 0');
  assert.deepEqual(Array.from(m.colFormats), ['l', 'l', 'r', 'c'], 'p{3cm} maps to l, spec ignores letters inside {3cm}');
  assert.ok(!m.cells.some(r => r.some(c => /toprule|midrule|bottomrule/.test(c))), 'rule commands never leak into cell text');
  assert.equal(m.cells[1][0], 'Control');
  assert.equal(m.cells[2][0], 'Target');
  assert.ok(m.caption.includes('passivation'));
  assert.equal(m.label, 'tab:perf');
  assert.equal(m.placement, 'htbp');
  assert.ok(m.note.includes('1 sun illumination'));

  // 3. Render preview from original, then from parse->generate round-trip: compare .table-block DOM
  w.eval(`data.sections[0].content = ${JSON.stringify(complex)}; renderPreview();`);
  const origHtml = w.document.querySelector('#page-wrapper .table-block')?.outerHTML || '';
  assert.ok(origHtml.includes('Target'), 'original preview contains body cell Target');
  assert.ok(origHtml.includes('Table 1'), 'original preview numbers table');

  const regen = w.eval(`generateTableLatex(${JSON.stringify({
    cols: m.cols, rows: m.rows, colFormats: Array.from(m.colFormats), headerRow: m.headerRow,
    cells: m.cells, caption: m.caption, label: m.label, note: m.note, placement: m.placement
  })})`);
  w.eval(`data.sections[0].content = ${JSON.stringify(regen)}; renderPreview();`);
  const regenHtml = w.document.querySelector('#page-wrapper .table-block')?.outerHTML || '';
  assert.equal(regenHtml, origHtml, 'preview table DOM identical after visual model round-trip');
});

test('Visual table card HTML embeds mini three-line table and edit button without exposing tabular code', async (t) => {
  const w = await loadEditor();
  t.after(() => w.close());

  const code = w.eval(`generateTableLatex({ cols: 3, rows: 2, headerRow: 0, colFormats: ['l','r','c'], cells: [['Sample','Efficiency','$J_{sc}$'],['Perovskite A','$23.4$%','25.1']], caption: 'Summary of results', label: 'tab:summary', note: 'Note text', placement: 'htbp' })`);
  const cardHtml = w.window.__wyz.renderCard(code);
  const holder = w.document.createElement('div');
  holder.innerHTML = cardHtml;
  const card = holder.firstElementChild;
  assert.ok(card && card.classList.contains('lx-card'));
  assert.equal(card.dataset.lxKind, 'table');
  assert.ok(card.querySelector('table.wyz-mini-tbl'), 'card contains real mini table');
  assert.ok(card.querySelector('[data-tbl-edit]'), 'card has edit-table button');
  assert.equal(card.querySelectorAll('table.wyz-mini-tbl thead tr').length, 1);
  assert.equal(card.querySelectorAll('table.wyz-mini-tbl tbody tr').length, 1);
  assert.ok(card.querySelector('.wyz-tbl-note').textContent.includes('Note text'));
  assert.ok(!card.textContent.includes('tabular'), 'no raw tabular LaTeX text visible on card');
});
