const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEditor } = require('./helpers/loadEditor');

test('Formula unwrap strips $ / environment wrappers and extracts labels cleanly', async (t) => {
  const w = await loadEditor();
  t.after(() => w.close());
  const u = (s) => w.window.__wyz.unwrapFormula(s);

  assert.equal(u('$E = mc^2$'), 'E = mc^2');
  assert.equal(u('$$\\frac{a}{b}$$'), '\\frac{a}{b}');
  assert.equal(u('\\( J_{sc} \\)'), 'J_{sc}');
  assert.equal(u('\\[ \\eta = 0.24 \\]'), '\\eta = 0.24');
  assert.equal(u('\\begin{equation}\nE_g = 1.55\n\\end{equation}'), 'E_g = 1.55');
  assert.equal(u('\\begin{equation*}\nP = I V\n\\end{equation*}'), 'P = I V');
  assert.equal(u('$$\\begin{equation} x^2 \\end{equation}$$'), 'x^2', 'nested delimiters + environment unwrapped iteratively');
  assert.equal(u('plain $x$ inside text'), 'plain $x$ inside text', 'mid-string math not mangled');
});

test('MathLive placeholder cleanup leaves valid LaTeX and mhchem renders chemistry formulas', async (t) => {
  const w = await loadEditor();
  t.after(() => w.close());

  const cleaned = w.window.__wyz.cleanMathLiveLatex('\\frac{\\placeholder{}}{\\placeholder{x}}');
  assert.equal(cleaned, '\\frac{}{x}', 'empty and valued placeholders clean up');

  const chemHtml = w.eval(`renderMathTex('\\\\ce{CH3NH3PbI3}', false)`);
  assert.ok(chemHtml.includes('katex'), 'KaTeX output produced');
  assert.ok(!chemHtml.includes('katex-error'), 'mhchem registered with KaTeX (no katex-error)');
  assert.ok(chemHtml.includes('CH'), 'chemical formula atoms rendered');

  // Preview renders \ce inside section text without fallback or error
  w.eval(`data.sections[0].content = 'The perovskite $\\ce{MAPbI3}$ film was characterized.'; renderPreview();`);
  const pageHtml = w.document.getElementById('page-wrapper').innerHTML;
  assert.ok(!pageHtml.includes('katex-error') && !pageHtml.includes('math-fallback'), 'preview renders \\ce{} cleanly');

  // Opening formula popover renders icon palette categories and KaTeX icons
  w.window.__wyz.openFormula({});
  const doc = w.document;
  assert.ok(doc.getElementById('wyz-edit-pop').classList.contains('math-mode'));
  assert.equal(doc.querySelectorAll('#wep-tpl-tabs .wep-tpl-tab').length, 5);
  assert.ok(doc.querySelectorAll('#wep-tpl-grid .wep-tpl-btn .katex').length >= 15, 'template buttons show KaTeX icons');
  // Every category's icons must render cleanly with zero KaTeX errors
  doc.querySelectorAll('#wep-tpl-tabs .wep-tpl-tab').forEach(tab => {
    tab.click();
    const errs = doc.querySelectorAll('#wep-tpl-grid .wep-tpl-btn .katex-error').length;
    assert.equal(errs, 0, 'template icons in category ' + tab.dataset.tplCat + ' render without katex-error');
    assert.ok(doc.querySelectorAll('#wep-tpl-grid .wep-tpl-btn .katex').length > 5, 'icons present in category');
  });
});
