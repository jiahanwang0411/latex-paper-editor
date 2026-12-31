const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { gotoApp, reloadApp, dismissEntryGate } = require('./helpers/entry');

const REPO_ROOT = path.resolve(__dirname, '..');
const KATEX_DIST = path.join(REPO_ROOT, 'node_modules', 'katex', 'dist');
const RESULTS_DIR = path.join(REPO_ROOT, 'test-results');
const SHOTS_DIR = path.join(RESULTS_DIR, 'wyz-shots');
fs.mkdirSync(SHOTS_DIR, { recursive: true });

// 1x1 valid PNG for figure tests (real browser decodes)
const TINY_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=', 'base64');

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

    // Seed a rich LaTeX document into section 1 and render WYZ (no visible LaTeX code)
    await page.evaluate(() => {
      data.figures = [{ id: 'fig1', name: 'curve.png', caption: 'Default figure caption', base64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=', width: 80 }];
      data.sections[0].content =
        '\\noindent Solar cells convert light into electricity with \\textbf{high efficiency} and $E = mc^2$ math, as shown in \\ref{fig:cell} \\cite{smith2024}.\n\n' +
        'Second paragraph before figure.\n\n' +
        '\\begin{figure}[htbp]\n\\centering\n\\includegraphics[width=0.8\\textwidth]{fig1}\n\\caption{Device structure schematic}\n\\label{fig:cell}\n\\end{figure}\n\n' +
        '\\subsection{Optical properties}\n\n' +
        'After subsection text.\n\n' +
        '\\begin{equation}\nJ = q n v\n\\label{eq:current}\n\\end{equation}';
      renderPreview();
      showSecEditor();
    });
    await page.waitForSelector('#sec-wyz-editor .lx-card');

    const hostText = await page.locator('#sec-wyz-editor').textContent();
    for (const forbidden of ['\\noindent', '\\textbf', '\\begin{figure}', '\\includegraphics', '\\caption', '\\begin{equation}', '\\end{equation}', '\\subsection']) {
      assert.ok(!hostText.includes(forbidden), `WYZ visible text must NOT contain LaTeX code "${forbidden}"`);
    }
    assert.equal(await page.locator('#sec-wyz-editor p[data-ni="1"]').count(), 1, '\\noindent paragraph represented by attribute');
    assert.ok(await page.locator('#sec-wyz-editor .wyz-fig-card img').count() === 1, 'figure card shows real image');
    assert.ok(await page.locator('#sec-wyz-editor h3').textContent() === 'Optical properties', 'subsection shown as clean heading');
    assert.ok(await page.locator('#sec-wyz-editor .lx-math-chip .katex').count() >= 1, 'inline math rendered as math chip');
    assert.ok(await page.locator('#sec-wyz-editor .wyz-eq-card .katex').count() === 1, 'equation shown as rendered math card');
    ok('默认图文模式不显示 \\noindent、\\begin{figure}、\\begin{equation} 等段落代码块，图片/公式/小节可视化呈现');

    // ── 2. Native typing, Enter paragraph, Ctrl+B bold, Ctrl+Z undo ──
    // Put caret at end of first paragraph
    await page.evaluate(() => {
      const p = document.querySelector('#sec-wyz-editor p');
      const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      document.getElementById('sec-wyz-editor').focus();
    });
    await page.keyboard.type(' Extra words.');
    let modelContent = await page.evaluate(() => data.sections[0].content);
    assert.ok(modelContent.includes('Extra words.'), 'typed text synced to LaTeX model');

    // Enter creates clean paragraph block (LaTeX blank line)
    await page.keyboard.press('Enter');
    await page.keyboard.type('Brand new paragraph via Enter.');
    modelContent = await page.evaluate(() => data.sections[0].content);
    assert.ok(/\n\n(\\noindent )?Brand new paragraph via Enter\./.test(modelContent), 'Enter in WYZ creates LaTeX paragraph break: ' + JSON.stringify(modelContent.slice(0, 320)));
    assert.ok((await page.locator('#page-wrapper .p-body[data-sec-id]').allTextContents()).some(t => t.includes('Brand new paragraph via Enter.')), 'new paragraph appears in preview');

    // Select "high" inside <strong>high efficiency</strong>? Select plain word "convert" via JS selection range on text node
    await page.evaluate(() => {
      const strong = document.querySelector('#sec-wyz-editor strong');
      const textNode = strong.firstChild;
      const r = document.createRange(); r.setStart(textNode, 0); r.setEnd(textNode, textNode.length);
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      document.getElementById('sec-wyz-editor').focus();
    });
    await page.keyboard.press('Control+b'); // toggles bold OFF on selected bold text
    modelContent = await page.evaluate(() => data.sections[0].content);
    assert.ok(!modelContent.includes('\\textbf{high efficiency}'), 'Ctrl+B toggles bold off cleanly in model');
    assert.ok(!(await page.locator('#sec-wyz-editor').textContent()).includes('\\textbf'), 'toggling bold never exposes raw \\textbf text');

    // Undo restores bold
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(150);
    modelContent = await page.evaluate(() => data.sections[0].content);
    assert.ok(modelContent.includes('\\textbf{high efficiency}'), 'Ctrl+Z native undo restores bold in WYZ');
    ok('图文模式直接打字、Enter 新建段落、Ctrl+B 加粗切换与 Ctrl+Z 原生撤销（全程不见 LaTeX 代码）');

    // ── 3. Double-click math chip & cite insert/edit via popover ──
    await page.locator('#sec-wyz-editor .lx-math-chip').first().dblclick();
    assert.equal(await page.locator('#wyz-edit-pop').isVisible(), true, 'math edit popover opens');
    await page.fill('#wep-input', 'E = 2 m c^2');
    assert.ok((await page.locator('#wep-preview').innerHTML()).includes('katex'), 'live KaTeX preview updates');
    await page.click('#wep-ok');
    modelContent = await page.evaluate(() => data.sections[0].content);
    assert.ok(modelContent.includes('$E = 2 m c^2$'), 'edited math saved back to model');

    // Toolbar Cite in WYZ mode opens friendly key popover and inserts chip
    await page.evaluate(() => {
      const ps = document.querySelectorAll('#sec-wyz-editor p');
      const p = ps[1]; // paragraph without cite yet
      const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      document.getElementById('sec-wyz-editor').focus();
    });
    await page.click('#content-toolbar [data-ins="cite"]');
    assert.equal(await page.locator('#wyz-edit-pop').isVisible(), true, 'Cite toolbar in WYZ opens key dialog instead of raw snippet');
    await page.fill('#wep-input', 'wang2023');
    await page.click('#wep-ok');
    modelContent = await page.evaluate(() => data.sections[0].content);
    assert.ok(modelContent.includes('\\cite{wang2023}'), 'citation inserted in model');
    assert.ok(await page.locator('#sec-wyz-editor .lx-cite-chip', { hasText: '[wang2023]' }).count() === 1, 'blue citation chip visible in WYZ');

    // Backspace atomically deletes chip object
    await page.evaluate(() => {
      const chips = Array.from(document.querySelectorAll('#sec-wyz-editor .lx-cite-chip'));
      const chip = chips.find(c => c.textContent.includes('wang2023'));
      const host = document.getElementById('sec-wyz-editor');
      const r = document.createRange(); r.setStartAfter(chip); r.collapse(true);
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      host.focus();
    });
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(100);
    modelContent = await page.evaluate(() => data.sections[0].content);
    assert.ok(!modelContent.includes('wang2023'), 'Backspace deletes whole citation chip like a Word object');
    ok('公式标签双击弹窗实时预览编辑、引用插入无需手写 \\cite、Backspace 整体删除标签对象');

    // ── 4. Insert equation card from toolbar (no environment code) ──
    const eqCardsBefore = await page.locator('#sec-wyz-editor .wyz-eq-card').count();
    await page.click('#content-toolbar [data-ins="equation"]');
    assert.equal(await page.locator('#wyz-edit-pop').isVisible(), true, 'Eq button opens formula input dialog');
    await page.fill('#wep-input', 'P = \\eta A G');
    await page.click('#wep-ok');
    assert.equal(await page.locator('#sec-wyz-editor .wyz-eq-card').count(), eqCardsBefore + 1, 'new equation card inserted in WYZ');
    modelContent = await page.evaluate(() => data.sections[0].content);
    assert.ok(modelContent.includes('P = \\eta A G') && modelContent.includes('\\begin{equation}'), 'equation LaTeX generated behind the scenes');
    assert.ok((await page.locator('#page-wrapper .equation-block').count()) >= 2, 'equation appears in paper preview');
    ok('工具栏公式按钮通过实时预览弹窗插入编号公式卡片');

    // ── 5. Figure card from library button -> WYZ card, popover edits sync back to WYZ ──
    await page.click('.rail-btn[data-rail="figures"]');
    await page.setInputFiles('#fig-file-input', { name: 'second.png', mimeType: 'image/png', buffer: TINY_PNG });
    await page.waitForSelector('#fig-list .fig-card >> nth=1');
    const cardsBefore = await page.locator('#sec-wyz-editor .wyz-fig-card').count();
    const modelFigsBefore = await page.locator('#page-wrapper .figure-block').count();
    // Put WYZ caret in first paragraph so insertion lands at remembered WYZ caret
    await page.evaluate(() => {
      const p = document.querySelector('#sec-wyz-editor p');
      const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
      r.dispatchEvent && r;
      const host = document.getElementById('sec-wyz-editor');
      // Trigger selectionchange with range
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      document.dispatchEvent(new Event('selectionchange'));
    });
    await page.click('#fig-list .fig-card >> nth=1 >> .fig-insert-at-cursor-btn');
    await page.waitForTimeout(350);
    assert.equal(await page.locator('#sec-wyz-editor').isVisible(), true, 'stays in WYZ mode after library insert');
    assert.equal(await page.locator('#sec-wyz-editor .wyz-fig-card').count(), cardsBefore + 1, 'figure card added inside WYZ editor');
    assert.equal(await page.locator('#page-wrapper .figure-block').count(), modelFigsBefore + 1, 'figure rendered in preview too');

    // Click WYZ figure card (first one) -> opens preview figure popover -> width & caption update WYZ card
    await page.locator('#sec-wyz-editor .wyz-fig-card').first().locator('img').click();
    assert.equal(await page.locator('#fig-pop-editor').isVisible(), true, 'clicking figure card opens width/caption toolbar');
    await page.click('.fpe-preset[data-w="50"]');
    await page.waitForTimeout(250);
    assert.ok((await page.evaluate(() => data.sections[0].content)).includes('width=0.5\\textwidth'), 'width 50% written to LaTeX model');
    await page.fill('#fpe-cap', 'Updated caption via WYZ popover');
    await page.waitForTimeout(500);
    const capTexts = await page.locator('#sec-wyz-editor .wyz-fig-cap').allTextContents();
    assert.ok(capTexts.some(t => t.includes('Updated caption via WYZ popover')), 'WYZ card caption refreshed after popover edit');
    // Close popover
    await page.click('#fpe-close');
    await page.screenshot({ path: path.join(SHOTS_DIR, 'wyz-sidebar-clean.png') });
    ok('图库一键插入在图文模式生成可视图片卡片，点卡片调宽/改图注自动回写源码与预览');

    // ── 6. Paragraph style dropdown (no \noindent code visible) ──
    await page.evaluate(() => {
      const ps = document.querySelectorAll('#sec-wyz-editor p');
      const target = Array.from(ps).find(p => p.textContent.includes('Brand new paragraph'));
      const r = document.createRange(); r.selectNodeContents(target); r.collapse(true);
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      document.getElementById('sec-wyz-editor').focus();
    });
    await page.selectOption('#wyz-para-style-sel', 'noindent');
    await page.waitForTimeout(150);
    assert.ok(!(await page.locator('#sec-wyz-editor').textContent()).includes('\\noindent'), 'paragraph format change never prints \\noindent in WYZ');
    await page.selectOption('#wyz-para-style-sel', 'indent2');
    await page.waitForTimeout(150);
    assert.ok((await page.evaluate(() => data.sections[0].content)).includes('\\indenttwo{Brand new paragraph'), 'indent2 option applies indent LaTeX in model');
    ok('段落格式下拉切换顶格/首行缩进，排版参数由属性承载而不展示代码');

    // ── 7. Mode switch round-trip and section switching ──
    await page.click('.rail-btn[data-rail="sections"]');
    await page.click('[data-sec-mode="code"]');
    assert.equal(await page.locator('#inp-sec-content').isVisible(), true);
    await page.fill('#inp-sec-content', '\\noindent Edited in code mode with \\textbf{code edit}.\n\nSecond code para.');
    await page.click('[data-sec-mode="wyz"]');
    assert.equal(await page.locator('#sec-wyz-editor').isVisible(), true);
    const wyzTxtAfterSwitch = await page.locator('#sec-wyz-editor').textContent();
    assert.ok(wyzTxtAfterSwitch.includes('Edited in code mode with code edit.') && !wyzTxtAfterSwitch.includes('\\noindent'), 'code edits re-render cleanly in WYZ');

    await page.click('#sec-list .sec-btn >> nth=1');
    assert.ok((await page.locator('#sec-wyz-editor').textContent()).length > 0, 'switching sections loads target section into WYZ');
    await page.click('#sec-list .sec-btn >> nth=0');
    assert.ok((await page.locator('#sec-wyz-editor').textContent()).includes('Edited in code mode'), 'switching back restores section 1 WYZ content');
    ok('图文模式与 LaTeX 源码模式双向切换无丢失，章节大纲切换互不串数据');

    // ── 8. Writer modal in WYZ mode + dock preview + Esc ──
    await page.click('#btn-expand-sec-writer');
    await page.waitForTimeout(120);
    assert.equal(await page.locator('#writer-wyz').isVisible(), true, 'writer modal defaults to WYZ paper body');
    assert.equal(await page.locator('#writer-ta').isVisible(), false, 'raw textarea hidden in writer WYZ mode');
    await page.evaluate(() => {
      const p = document.querySelector('#writer-wyz p');
      const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      document.getElementById('writer-wyz').focus();
    });
    await page.keyboard.type(' Written inside paper sheet.');
    await page.click('#writer-toggle-dock');
    await page.waitForTimeout(300);
    assert.ok((await page.evaluate(() => data.sections[0].content)).includes('Written inside paper sheet.'), 'writer WYZ edits sync to model');
    assert.ok((await page.locator('#page-wrapper').textContent()).includes('Written inside paper sheet.'), 'writer WYZ edits appear in docked preview');
    await page.screenshot({ path: path.join(SHOTS_DIR, 'wyz-writer-paper.png') });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#writer-modal').isVisible(), false, 'Esc closes writer cleanly');
    assert.ok((await page.locator('#sec-wyz-editor').textContent()).includes('Written inside paper sheet.'), 'sidebar WYZ synced after exiting writer');
    ok('放大稿纸视图同样支持无代码图文模式，对照预览实时同步、Esc 退出一致');

    // ── 9. Ctrl+F find & replace works inside WYZ contenteditable ──
    await page.click('#sec-wyz-editor');
    await page.keyboard.press('Control+f');
    assert.equal(await page.locator('#sec-find-bar').isVisible(), true);
    await page.fill('#sec-find-bar .find-q', 'Edited in code mode');
    await page.click('#sec-find-bar .f-toggle-r');
    await page.fill('#sec-find-bar .find-r', 'Found in WYZ');
    await page.click('#sec-find-bar .f-rep-all');
    await page.waitForTimeout(150);
    assert.ok((await page.locator('#sec-wyz-editor').textContent()).includes('Found in WYZ'), 'find/replace updates WYZ DOM');
    assert.ok((await page.evaluate(() => data.sections[0].content)).includes('Found in WYZ'), 'find/replace updates model');
    await page.keyboard.press('Escape');
    ok('图文模式下 Ctrl+F 查找替换直接作用于可视化内容并同步模型');

    assert.deepEqual(pageErrors, [], 'no uncaught browser errors: ' + pageErrors.join('; '));
    ok('零未捕获浏览器异常');

    console.log(`\nWYZ E2E: ${results.length} checks passed.`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => { console.error('\nWYZ E2E FAILED:', err); process.exit(1); });
