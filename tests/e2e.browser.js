const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright-core');
const { gotoApp, reloadApp, dismissEntryGate } = require('./helpers/entry');

const REPO_ROOT = path.resolve(__dirname, '..');
const KATEX_DIST = path.join(REPO_ROOT, 'node_modules', 'katex', 'dist');
const RESULTS_DIR = path.join(REPO_ROOT, 'test-results');
fs.mkdirSync(RESULTS_DIR, { recursive: true });

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=',
  'base64'
);

function startServer() {
  const html = fs.readFileSync(path.join(REPO_ROOT, 'index.html'));
  const server = http.createServer((req, res) => {
    if (req.url === '/' || req.url.startsWith('/index.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    } else if (req.url.startsWith('/vendor/')) {
      const fp = path.join(REPO_ROOT, req.url.split('?')[0]);
      if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
        const ct = fp.endsWith('.js') ? 'application/javascript' : fp.endsWith('.css') ? 'text/css' : fp.endsWith('.woff2') ? 'font/woff2' : 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': ct }); res.end(fs.readFileSync(fp));
      } else { res.writeHead(404); res.end(); }
    } else {
      res.writeHead(404);
      res.end('not found');
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function launchBrowser() {
  const candidates = [
    () => chromium.launch({ channel: 'msedge', headless: true }),
    () => chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true }),
    () => chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true }),
  ];
  for (const fn of candidates) {
    try { return await fn(); } catch (_) { /* try next */ }
  }
  throw new Error('Could not launch Edge or Chrome via playwright-core');
}

async function main() {
  const server = await startServer();
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/`;
  const browser = await launchBrowser();
  const results = [];

  function ok(name) {
    results.push(name);
    console.log('  PASS  ' + name);
  }

  try {
    const context = await browser.newContext({
      viewport: { width: 1600, height: 1000 },
      permissions: ['clipboard-read', 'clipboard-write'],
    });

    await context.route('**/KaTeX/**', (route) => {
      const u = new URL(route.request().url());
      let filePath;
      const idx = u.pathname.indexOf('/KaTeX/0.16.9/');
      const rel = idx !== -1 ? u.pathname.slice(idx + '/KaTeX/0.16.9/'.length) : '';
      if (rel === 'katex.min.js') filePath = path.join(KATEX_DIST, 'katex.min.js');
      else if (rel === 'katex.min.css') filePath = path.join(KATEX_DIST, 'katex.min.css');
      else filePath = path.join(KATEX_DIST, rel);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ct = filePath.endsWith('.js') ? 'application/javascript' : filePath.endsWith('.css') ? 'text/css' : 'font/woff2';
        route.fulfill({ status: 200, contentType: ct, body: fs.readFileSync(filePath) });
      } else {
        route.fulfill({ status: 404, body: '' });
      }
    });

    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    // 1. Entry gate on open -> click enter -> editor defaults; reload + Enter also enters
    await page.goto(baseUrl, { waitUntil: 'load' });
    await page.waitForSelector('#entry-gate');
    assert.equal(await page.locator('#entry-gate').isVisible(), true, 'entry gate shown on page open');
    assert.ok(await page.locator('#entry-cat-img').evaluate(i => i.complete && i.naturalWidth > 0), 'entry gate cat illustration loaded');
    await page.click('[data-entry-theme="violet"]');
    assert.equal(await page.evaluate(() => document.body.dataset.uiTheme), 'violet');
    assert.equal(await page.locator('#entry-gate').isVisible(), true, 'picking a theme chip on gate does not dismiss gate');
    await page.click('[data-entry-theme="apple"]');
    await page.screenshot({ path: path.join(RESULTS_DIR, 'entry-gate-hero.png') });
    await page.click('#entry-enter-btn');
    await page.locator('#entry-gate').waitFor({ state: 'hidden', timeout: 5000 });
    await page.waitForSelector('#page-wrapper .page');
    assert.equal(await page.locator('#template-landing').count(), 0, 'legacy publisher landing remains absent');
    assert.equal(await page.locator('#sidebar').isVisible(), true, 'editor sidebar visible after entry');
    assert.equal(await page.locator('#tpl-pill-label').textContent(), 'elsarticle [review]');
    assert.equal(await page.evaluate(() => document.body.classList.contains('dark-shell')), false, 'light shell is default');
    assert.equal(await page.locator('#sec-wyz-editor').isVisible(), true, 'code-free WYSIWYG mode is default for non-LaTeX users');
    assert.equal(await page.locator('#inp-sec-content').isVisible(), false, 'raw LaTeX textarea hidden in default WYZ mode');
    await page.reload({ waitUntil: 'load' });
    assert.equal(await page.locator('#entry-gate').isVisible(), true, 'entry gate appears again on fresh page load');
    await page.keyboard.press('Enter');
    await page.locator('#entry-gate').waitFor({ state: 'hidden', timeout: 5000 });
    assert.equal(await page.locator('#sec-wyz-editor').isVisible(), true, 'Enter dismisses gate into WYZ editor');
    await page.click('[data-sec-mode="code"]');
    assert.equal(await page.locator('#inp-sec-content').isVisible(), true, 'code mode shows LaTeX textarea');
    ok('打开网页先见金渐层门厅（可预选主题不进门），点击或按 Enter 干净进入默认图文编辑器');

    // 2. Template modal shows real embedded covers & switches template
    await page.click('#btn-tpl-pill');
    assert.equal(await page.locator('#tpl-modal').isVisible(), true);
    const countCoversLoaded = async (expected) => {
      await page.waitForFunction(
        (n) => Array.from(document.querySelectorAll('#tpl-cards-grid .tpl-cover-frame img')).filter(i => i.complete && i.naturalWidth > 50).length === n,
        expected,
        { timeout: 5000 }
      );
      return page.locator('#tpl-cards-grid .tpl-cover-frame img').evaluateAll(imgs => imgs.filter(i => i.complete && i.naturalWidth > 50).length);
    };
    assert.equal(await page.locator('#tpl-cards-grid .tpl-card-item').count(), 4);
    assert.equal(await countCoversLoaded(4), 4, 'all 4 Elsevier covers load from embedded data URIs');

    await page.click('#pub-seg button[data-pub="wiley"]');
    assert.equal(await countCoversLoaded(4), 4, 'all 4 Wiley covers load');
    await page.click('#pub-seg button[data-pub="acs"]');
    assert.equal(await countCoversLoaded(4), 4, 'all 4 ACS covers load');
    await page.click('#pub-seg button[data-pub="wiley"]');
    await page.click('#tpl-cards-grid .tpl-card-item:has-text("Advanced Materials")');
    assert.equal(await page.locator('#tpl-modal').isVisible(), false);
    assert.equal(await page.locator('#tpl-pill-label').textContent(), 'Adv. Mater.');
    assert.ok((await page.getAttribute('body', 'class')).includes('tpl-wiley'));
    ok('Template modal: 12 real covers embedded & load offline, switching to Advanced Materials works');

    // 3. Rail switching & Highlights preview toggle + focus-safe input
    await page.click('.rail-btn[data-rail="highlights"]');
    assert.equal(await page.locator('#panel-highlights').isVisible(), true);
    assert.equal(await page.locator('#hl-show-in-preview').isChecked(), true, 'Highlights preview on by default');
    assert.equal(await page.locator('#page-wrapper .p-highlights').count(), 1, 'Highlights block visible in preview by default');

    // Type in highlight -> keeps focus
    const hlInput = page.locator('#hl-box input').first();
    await hlInput.click();
    await page.keyboard.type(' X', { delay: 10 });
    assert.equal(await page.evaluate(() => document.activeElement === document.querySelector('#hl-box input')), true);

    // Toggle off -> highlights disappear from preview & print; toggle on -> reappear
    await page.locator('#hl-show-in-preview').uncheck();
    assert.equal(await page.locator('#page-wrapper .p-highlights').count(), 0, 'toggle off removes highlights from preview');
    await page.locator('#hl-show-in-preview').check();
    assert.equal(await page.locator('#page-wrapper .p-highlights').count(), 1, 'toggle on restores highlights');
    ok('Rail navigation + Highlights editor focus retention + preview visibility toggle');

    // 4. Figures panel Insert Code -> paste into Section editor
    await page.click('.rail-btn[data-rail="figures"]');
    await page.setInputFiles('#fig-file-input', { name: 'device.png', mimeType: 'image/png', buffer: TINY_PNG });
    await page.waitForSelector('#fig-list .fig-card');
    await page.fill('#fig-list .fig-cap-inp', 'Device structure of cell A');
    await page.click('#fig-list .fig-insert-btn');
    const figSnippet = await page.evaluate(() => navigator.clipboard.readText());
    assert.ok(figSnippet.includes('\\caption{Device structure of cell A}'));

    await page.click('.rail-btn[data-rail="sections"]');
    await page.click('#sec-list .sec-btn >> nth=0');
    const sectionContent =
      'As illustrated in \\ref{fig:fig1}, the architecture is compact. Thickness is \\SI{25}{nm} with $T < 85$.\n' +
      figSnippet + '\n' +
      'Text immediately after figure on single newline.';
    await page.fill('#inp-sec-content', sectionContent);
    await page.waitForTimeout(400);

    const figCaptionText = (await page.locator('#page-wrapper .fig-caption').first().textContent()).trim();
    assert.equal(figCaptionText, 'Fig. 1. Device structure of cell A');
    assert.equal(await page.locator('#page-wrapper .ref-unresolved').count(), 0);
    assert.equal(await page.locator('#page-wrapper .katex-error').count(), 0);
    const previewText = await page.locator('#page-wrapper').textContent();
    assert.ok(!previewText.includes('\\SI') && !previewText.includes('\\label') && !previewText.includes('%%__'));
    ok('Real UI: upload image -> Insert Code -> paste -> caption, ref, \\SI and $<$ all render cleanly');

    // 5. Toolbar Align button + \eqref/\ref
    await page.click('#content-toolbar [data-ins="align"]');
    assert.ok((await page.inputValue('#inp-sec-content')).includes('\\begin{align}'));
    await page.fill('#inp-sec-content', '\\begin{align}\nE &= mc^2 \\\\\nF &= ma\n\\label{eq:test}\n\\end{align}\n\nFrom \\eqref{eq:test} and \\ref{eq:test}.');
    await page.waitForTimeout(400);
    assert.equal(await page.locator('#page-wrapper .katex-error').count(), 0);
    assert.deepEqual(await page.locator('#page-wrapper .eq-num').allTextContents(), ['(1)']);
    assert.deepEqual(await page.locator('#page-wrapper .eq-ref').allTextContents(), ['(1)', '(1)']);
    ok('Toolbar Align button output + \\eqref/\\ref render without KaTeX errors');

    // 6. Cross-section forward reference
    await page.click('#btn-add-sec');
    await page.fill('#inp-sec-title', '2. Methods');
    await page.fill('#inp-sec-content', '\\begin{figure}[htbp]\n\\includegraphics{fig1}\n\\caption{Second section figure}\n\\label{fig:sec2fig}\n\\end{figure}');
    await page.click('#sec-list .sec-btn >> nth=0');
    await page.fill('#inp-sec-content', 'Looking ahead to \\ref{fig:sec2fig} and \\ref{tab:futuretab} in Section 2.\n\\label{sec:intro}\n\n\\begin{figure}[htbp]\n\\includegraphics{fig1}\n\\caption{First section figure}\n\\label{fig:sec1fig}\n\\end{figure}');
    await page.click('#sec-list .sec-btn >> nth=1');
    await page.fill('#inp-sec-content', (await page.inputValue('#inp-sec-content')).replace(/\n*$/, '') +
      '\n\n\\begin{table}[htbp]\n\\caption{Later table}\n\\label{tab:futuretab}\n\\begin{tabular}{lc}\n\\toprule\nParam & Val \\\\\n\\midrule\nTemp & $T < 50$ \\\\\n\\bottomrule\n\\end{tabular}\n\\end{table}');
    await page.waitForTimeout(400);
    assert.equal(await page.locator('#page-wrapper .ref-unresolved').count(), 0);
    const secBodyText = await page.locator('#page-wrapper .p-body[data-sec-id]').first().textContent();
    assert.ok(secBodyText.includes('Fig. 2') && secBodyText.includes('Table 1'));
    ok('Cross-section forward \\ref resolves exact numbers');

    // 7. Tables UI Insert Code -> paste
    await page.click('.rail-btn[data-rail="tables"]');
    await page.click('#btn-add-table');
    await page.click('#tbl-list .tbl-insert-btn >> nth=0');
    const tblSnippet = await page.evaluate(() => navigator.clipboard.readText());
    await page.click('.rail-btn[data-rail="sections"]');
    await page.fill('#inp-sec-content', (await page.inputValue('#inp-sec-content')) + '\n\n' + tblSnippet);
    await page.waitForTimeout(400);
    assert.ok((await page.locator('#page-wrapper .table-block').count()) >= 2);
    ok('Tables panel Insert Code -> paste renders booktabs table');

    // 8. Dark shell toggle works and back to light
    await page.click('#rail-theme-btn');
    assert.equal(await page.evaluate(() => document.body.classList.contains('dark-shell')), true);
    await page.click('#rail-theme-btn');
    assert.equal(await page.evaluate(() => document.body.classList.contains('dark-shell')), false);
    ok('Dark shell toggle works (and light remains default)');

    // 9. Export PDF while zoomed to 120% — PDF pages must match editor pages and contain NO UI chrome
    await page.click('#btn-zoom-in');
    await page.click('#btn-zoom-in');
    assert.equal(await page.locator('#btn-zoom-val').textContent(), '120%');
    const editorPageCount = Number(await page.locator('#page-count').textContent());
    const pdfPath = path.join(RESULTS_DIR, 'e2e-export.pdf');
    await page.pdf({ path: pdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true });
    assert.ok(fs.statSync(pdfPath).size > 20000);

    const pdfCheckScript = [
      'import json, sys',
      'from pypdf import PdfReader',
      'r = PdfReader(sys.argv[1])',
      'txt = "\\n".join(p.extract_text() or "" for p in r.pages)',
      'print(json.dumps({"pages": len(r.pages), "text": txt}))',
    ].join('; ');
    const pdfJson = JSON.parse(execFileSync('python', ['-c', pdfCheckScript, pdfPath], { encoding: 'utf8' }));
    assert.equal(pdfJson.pages, editorPageCount, `PDF page count (${pdfJson.pages}) must equal editor page count (${editorPageCount}) even at 120% screen zoom`);
    assert.ok(pdfJson.text.includes('First section figure') && pdfJson.text.includes('Later table'));
    assert.ok(!pdfJson.text.includes('\\label') && !pdfJson.text.includes('\\SI'));
    assert.ok(!pdfJson.text.includes('Export PDF') && !pdfJson.text.includes('LaTeX Paper Live Editor'), 'PDF must not contain topbar UI text');
    await page.click('#btn-zoom-val');
    ok(`PDF export WYSIWYG verified (${pdfJson.pages} pages, clean text, zoom/print CSS isolated)`);

    // 10. More dropdown Reset (accept confirm) restores default data & works
    page.once('dialog', d => d.accept());
    await page.click('#btn-more');
    assert.equal(await page.locator('#more-menu').isVisible(), true);
    await page.click('#btn-reset');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#inp-title').inputValue(), 'Your Paper Title Here');
    assert.equal(await page.locator('#more-menu').isVisible(), false);
    ok('Dropdown menu Reset works via original confirm flow');

    // 11. Reload and verify saved state loads cleanly into new UI
    await reloadApp(page, { waitUntil: 'load' });
    await page.waitForSelector('#page-wrapper .page');
    assert.equal(await page.locator('#tpl-pill-label').textContent(), 'Adv. Mater.');
    assert.deepEqual(pageErrors, [], 'no uncaught page errors: ' + pageErrors.map(String).join('; '));
    ok('Reload restores selected template and zero uncaught browser errors');

    console.log(`\nE2E: ${results.length} checks passed. Artifacts in ${RESULTS_DIR}`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error('\nE2E FAILED:', err);
  process.exit(1);
});
