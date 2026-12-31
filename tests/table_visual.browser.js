const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { gotoApp, reloadApp, dismissEntryGate } = require('./helpers/entry');

const REPO_ROOT = path.resolve(__dirname, '..');
const KATEX_DIST = path.join(REPO_ROOT, 'node_modules', 'katex', 'dist');
const RESULTS_DIR = path.join(REPO_ROOT, 'test-results');
fs.mkdirSync(RESULTS_DIR, { recursive: true });

function startServer() {
  const html = fs.readFileSync(path.join(REPO_ROOT, 'index.html'));
  const server = http.createServer((req, res) => {
    const u = req.url.split('?')[0];
    if (u === '/' || u.startsWith('/index.html')) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); }
    else if (u.startsWith('/vendor/')) {
      const fp = path.join(REPO_ROOT, u);
      if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
        const ct = fp.endsWith('.js') ? 'application/javascript' : fp.endsWith('.css') ? 'text/css' : fp.endsWith('.woff2') ? 'font/woff2' : 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': ct }); res.end(fs.readFileSync(fp));
      } else { res.writeHead(404); res.end(); }
    }
    else { res.writeHead(404); res.end('not found'); }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function launchBrowser() {
  const candidates = [
    () => chromium.launch({ channel: 'msedge', headless: true }),
    () => chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true }),
    () => chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true }),
  ];
  for (const fn of candidates) { try { return await fn(); } catch (_) {} }
  throw new Error('Could not launch browser');
}

async function main() {
  const server = await startServer();
  const baseUrl = `http://127.0.0.1:${server.address().port}/`;
  const browser = await launchBrowser();
  const results = [];
  function ok(name) { results.push(name); console.log('  PASS  ' + name); }

  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
    await context.route('**/KaTeX/**', (route) => {
      const u = new URL(route.request().url());
      const rel = u.pathname.slice(u.pathname.indexOf('/KaTeX/0.16.9/') + '/KaTeX/0.16.9/'.length);
      const fp = path.join(KATEX_DIST, rel);
      if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
        const ct = fp.endsWith('.js') ? 'application/javascript' : fp.endsWith('.css') ? 'text/css' : 'font/woff2';
        route.fulfill({ status: 200, contentType: ct, body: fs.readFileSync(fp) });
      } else route.fulfill({ status: 200, body: '' });
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));
    page.on('dialog', (d) => d.accept());

    await gotoApp(page, baseUrl, { waitUntil: 'load' });
    await page.waitForSelector('#page-wrapper .page');
    await page.evaluate(() => {
      data.sections[0].content = 'Device results are summarized below for comparison.';
      renderPreview();
      showSecEditor();
    });
    await page.waitForSelector('#sec-wyz-editor');

    // 1. Toolbar table button opens visual modal (not raw code)
    await page.click('#content-toolbar [data-ins="table"]');
    await page.waitForFunction(() => document.getElementById('tvm-backdrop').style.display === 'flex');
    assert.equal(await page.locator('#tvm-grid .tvm-cell').count(), 9, 'default 3x3 grid');
    ok('工具栏 Tbl 按钮在默认图文模式下直接弹出可视化表格网格（无 LaTeX 代码）');

    // 2. Edit cell, paste multi-cell Excel TSV (expands to 4 cols x 4 rows), Tab on last cell adds row, delete row
    await page.fill('#tvm-grid .tvm-cell[data-r="0"][data-c="0"]', 'Device');
    await page.locator('#tvm-grid .tvm-cell[data-r="1"][data-c="0"]').focus();
    await page.evaluate(() => {
      const el = document.querySelector('#tvm-grid .tvm-cell[data-r="1"][data-c="0"]');
      const dt = new DataTransfer();
      dt.setData('text/plain', 'PVSK A\t1.15\t22.8\t25.0\nPVSK B\t1.18\t24.3\t26.1\nPVSK C\t1.20\t24.9\t27.2');
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    assert.equal(await page.locator('#tvm-grid .tvm-align-sel').count(), 4, 'TSV paste auto-expanded to 4 columns');
    assert.equal(await page.inputValue('#tvm-grid .tvm-cell[data-r="3"][data-c="3"]'), '27.2', 'pasted TSV value landed at row 3 col 3');

    await page.locator('#tvm-grid .tvm-cell[data-r="3"][data-c="3"]').focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('#tvm-grid .tvm-row-num').count(), 5, 'Tab in last cell auto-added a 5th row');
    assert.ok(await page.evaluate(() => document.activeElement && document.activeElement.dataset.r === '4' && document.activeElement.dataset.c === '0'), 'focus moved to new row first cell');
    await page.click('#tvm-grid [data-del-row="4"]');
    assert.equal(await page.locator('#tvm-grid .tvm-row-num').count(), 4, 'delete row button removed row 5');

    // Column alignment col1 -> r (col0 l, col1 r, col2 c, col3 c -> {lrcc})
    await page.selectOption('#tvm-grid .tvm-align-sel[data-c="1"]', 'r');
    await page.fill('#tvm-cap', 'Device performance summary');
    await page.fill('#tvm-label', 'tab:perf');
    await page.fill('#tvm-note', 'All values under AM1.5G.');
    await page.screenshot({ path: path.join(RESULTS_DIR, 'table-visual-modal.png') });

    await page.click('#tvm-ok');
    await page.waitForFunction(() => document.getElementById('tvm-backdrop').style.display === 'none');
    await page.waitForSelector('#sec-wyz-editor table.wyz-mini-tbl');
    assert.equal(await page.locator('#sec-wyz-editor .wyz-tbl-card').count(), 1, 'one table card in WYZ');
    assert.ok((await page.locator('#sec-wyz-editor table.wyz-mini-tbl').textContent()).includes('PVSK B'), 'card mini table shows pasted data');
    assert.ok(!(await page.locator('#sec-wyz-editor').textContent()).includes('tabular'), 'WYZ text never exposes tabular code');

    const model1 = await page.evaluate(() => data.sections[0].content);
    assert.ok(model1.includes('\\begin{table}[htbp]'), 'model has table environment');
    assert.ok(model1.includes('\\begin{tabular}{lrcc}'), 'model has chosen col formats {lrcc}: ' + model1.match(/\\begin\{tabular\}\{[^}]*\}/)?.[0]);
    assert.ok(model1.includes('\\caption{Device performance summary}'), 'model has caption');
    assert.ok(model1.includes('\\label{tab:perf}'), 'model has label');
    assert.ok(model1.includes('\\item All values under AM1.5G.'), 'model has note');

    assert.equal(await page.locator('#page-wrapper .table-block').count(), 1, 'preview renders one table');
    assert.ok((await page.locator('#page-wrapper .table-block').textContent()).includes('26.1'), 'preview table shows pasted cell data');
    ok('Excel 多格粘贴自动扩行扩列、Tab 末格加行、删行、列对齐、表注/标签/备注全部正确写入 LaTeX 与预览');

    // Card screenshot
    await page.locator('#sec-wyz-editor .wyz-tbl-card').screenshot({ path: path.join(RESULTS_DIR, 'table-card-in-wyz.png') });

    // 3. Re-edit via card button: values prefilled, edit in place without duplicating
    await page.click('#sec-wyz-editor .wyz-tbl-card [data-tbl-edit]');
    await page.waitForFunction(() => document.getElementById('tvm-backdrop').style.display === 'flex');
    assert.equal(await page.inputValue('#tvm-cap'), 'Device performance summary');
    assert.equal(await page.inputValue('#tvm-grid .tvm-cell[data-r="2"][data-c="1"]'), '1.18');
    assert.equal(await page.inputValue('#tvm-grid .tvm-align-sel[data-c="1"]'), 'r', 'alignment prefilled');
    await page.fill('#tvm-grid .tvm-cell[data-r="2"][data-c="1"]', '1.19');
    await page.click('#tvm-add-row');
    await page.click('#tvm-ok');
    await page.waitForFunction(() => document.getElementById('tvm-backdrop').style.display === 'none');
    assert.equal(await page.locator('#sec-wyz-editor .wyz-tbl-card').count(), 1, 'card count stays 1 after edit');
    assert.equal(await page.locator('#page-wrapper .table-block').count(), 1, 'preview table count stays 1 after edit');
    const model2 = await page.evaluate(() => data.sections[0].content);
    assert.ok(model2.includes('PVSK B & 1.19 & 24.3 & 26.1'), 'edited cell value updated in LaTeX model: ' + model2.split('\n').filter(l => l.includes('PVSK B')).join(' | '));
    assert.ok((await page.locator('#page-wrapper .table-block').textContent()).includes('1.19'), 'preview updated after card edit');
    ok('点「编辑表格」原地编辑并回填原值，保存后卡片与预览均不重复、不翻倍');

    // 4. Ref popover shows quick label chips including tab:perf and inserts working cross-ref
    await page.click('#content-toolbar [data-ins="ref"]');
    await page.waitForFunction(() => document.getElementById('wyz-edit-pop').classList.contains('open'));
    await page.waitForSelector('#wep-quick-labels .wep-ql-chip');
    const chipLabels = await page.locator('#wep-quick-labels .wep-ql-chip').allTextContents();
    assert.ok(chipLabels.includes('tab:perf'), 'quick label chips contain tab:perf: ' + chipLabels.join(','));
    await page.click('#wep-quick-labels .wep-ql-chip[data-lbl="tab:perf"]');
    assert.equal(await page.inputValue('#wep-input'), 'tab:perf');
    await page.click('#wep-ok');
    await page.waitForFunction(() => !document.getElementById('wyz-edit-pop').classList.contains('open'));
    assert.ok((await page.evaluate(() => data.sections[0].content)).includes('\\ref{tab:perf}'), 'ref inserted into model');
    assert.ok((await page.locator('#page-wrapper .tbl-ref').allTextContents()).some(t => t.includes('Table 1')), 'preview resolves ref to Table 1');
    assert.equal(await page.locator('#page-wrapper .ref-unresolved').count(), 0, 'no unresolved ?? references in preview');
    ok('交叉引用弹窗提供标签快选（含新表格 tab:perf），插入后预览自动解析为 Table 1');

    // 5. In expanded writer view: table modal opens above writer, Esc closes ONLY table modal, save inserts into writer page
    await page.click('#btn-expand-sec-writer');
    await page.waitForSelector('#writer-modal.open');
    // Ensure writer is in WYZ mode
    await page.evaluate(() => {
      const wyzHost = document.getElementById('writer-wyz');
      if (!wyzHost || getComputedStyle(wyzHost).display === 'none') document.getElementById('writer-mode-toggle').click();
    });
    await page.waitForSelector('#writer-wyz');
    await page.click('#writer-ribbon [data-wact="table"]');
    await page.waitForFunction(() => document.getElementById('tvm-backdrop').style.display === 'flex');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.getElementById('tvm-backdrop').style.display === 'none');
    assert.ok(await page.locator('#writer-modal.open').count() === 1, 'Esc closed table modal without closing expanded writer modal');

    await page.click('#writer-ribbon [data-wact="table"]');
    await page.waitForFunction(() => document.getElementById('tvm-backdrop').style.display === 'flex');
    await page.fill('#tvm-cap', 'Writer modal table');
    await page.fill('#tvm-grid .tvm-cell[data-r="1"][data-c="0"]', 'From writer');
    await page.click('#tvm-ok');
    await page.waitForFunction(() => document.getElementById('tvm-backdrop').style.display === 'none');
    assert.ok(await page.locator('#writer-wyz .wyz-tbl-card').count() >= 1, 'table card inserted inside expanded writer page');
    const model3 = await page.evaluate(() => data.sections[0].content);
    assert.ok(model3.includes('\\caption{Writer modal table}') && model3.includes('From writer'), 'writer table synced to section model');
    ok('放大写作视图中表格弹窗正常置顶，Esc 只关表格弹窗不关写作页，保存后插入到稿纸正文');

    assert.deepEqual(pageErrors, [], 'no uncaught page errors: ' + pageErrors.join(' | '));
    console.log(`\nAll ${results.length} visual table browser checks passed.`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
