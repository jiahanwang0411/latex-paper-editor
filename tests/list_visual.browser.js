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
    } else { res.writeHead(404); res.end('not found'); }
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
    const context = await browser.newContext({ viewport: { width: 1600, height: 1050 } });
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

    const seed = (latex) => page.evaluate((text) => {
      data.sections[0].content = text;
      renderPreview();
      showSecEditor();
      window.__wyz.setMode('code');
      window.__wyz.setMode('wyz');
    }, latex).then(() => page.waitForTimeout(50));

    const placeCaret = (selector, offsetMode) => page.evaluate(({ sel, mode }) => {
      const host = document.getElementById('sec-wyz-editor');
      host.focus();
      const el = host.querySelector(sel.replace(/^#sec-wyz-editor\s*/, '')) || document.querySelector(sel);
      const toEnd = mode !== 'start';
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
      const texts = [];
      let tNode = walker.nextNode(); while (tNode) { texts.push(tNode); tNode = walker.nextNode(); }
      const r = document.createRange();
      if (texts.length) {
        const tn = toEnd ? texts[texts.length - 1] : texts[0];
        r.setStart(tn, toEnd ? tn.nodeValue.length : 0); r.collapse(true);
      } else { r.selectNodeContents(el); r.collapse(!toEnd); }
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    }, { sel: selector, mode: offsetMode });

    // 1. Existing itemize renders as real editable list (no code), preview renders p-list
    await seed('List intro paragraph.\n\n\\begin{itemize}\n\\item First point\n\\item Second point\n\\end{itemize}\n\nTail paragraph.');
    await page.waitForSelector('#sec-wyz-editor ul.wyz-list');
    assert.equal(await page.locator('#sec-wyz-editor ul.wyz-list li').count(), 2, 'two li in WYZ list');
    const wyzTxt = await page.locator('#sec-wyz-editor').textContent();
    assert.ok(!wyzTxt.includes('itemize') && !wyzTxt.includes('\\item'), 'no raw list LaTeX visible in WYZ');
    assert.equal(await page.locator('#page-wrapper .p-body ul.p-list li').count(), 2, 'paper preview renders ul.p-list items');
    assert.ok(!(await page.locator('#page-wrapper').textContent()).includes('\\begin{itemize}'), 'no itemize env on paper preview');
    ok('正文 itemize 在图文模式显示为可直接编辑的项目符号列表，右侧论文预览同步渲染真实列表');

    // 2. Enter in li creates next bullet item (Word behavior)
    await placeCaret('#sec-wyz-editor ul.wyz-list li:last-child', 'end');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(60);
    await page.keyboard.type('Third bullet typed');
    await page.waitForTimeout(100);
    assert.equal(await page.locator('#sec-wyz-editor ul.wyz-list li').count(), 3, 'Enter added a third li');
    let model = await page.evaluate(() => data.sections[0].content);
    assert.equal((model.match(/\\item\b/g) || []).length, 3, 'model has 3 \\item entries: ' + JSON.stringify(model) + ' DOM=' + (await page.locator('#sec-wyz-editor').innerHTML()));
    assert.ok(model.includes('\\item Third bullet typed'), 'new typed item serialized as \\item: ' + model);
    assert.equal(await page.locator('#page-wrapper .p-body ul.p-list li').count(), 3, 'preview list updated to 3 items');
    ok('列表内按 Enter 直接新增下一项（像 Word 一样），源码与预览实时同步');

    // 3. Shift+Enter inserts line break inside same item (does not create new item)
    await seed('\\begin{itemize}\n\\item Alpha item\n\\item Beta item\n\\end{itemize}');
    await placeCaret('#sec-wyz-editor ul.wyz-list li:last-child', 'end');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('continued line');
    await page.waitForTimeout(80);
    assert.equal(await page.locator('#sec-wyz-editor ul.wyz-list li').count(), 2, 'Shift+Enter did not create extra li');
    model = await page.evaluate(() => data.sections[0].content);
    assert.equal((model.match(/\\item\b/g) || []).length, 2, 'still only 2 \\item in LaTeX model');
    assert.ok(/Beta item\s*\n\s*continued line/.test(model), 'soft line break inside same \\item: ' + JSON.stringify(model));
    ok('Shift+Enter 在条目内换行而不新增条目，LaTeX 仍是同一个 \\item');

    // 4. Enter on empty list item exits list cleanly (Word behavior)
    await seed('\\begin{itemize}\n\\item Keep A\n\\item Keep B\n\\end{itemize}\n\nAfter list.');
    await placeCaret('#sec-wyz-editor ul.wyz-list li:last-child', 'end');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(60);
    await page.keyboard.press('Enter'); // second Enter on now-empty new li exits list
    await page.waitForTimeout(80);
    assert.equal(await page.locator('#sec-wyz-editor ul.wyz-list li').count(), 2, 'empty item exited list leaving 2 items');
    model = await page.evaluate(() => data.sections[0].content);
    assert.equal((model.match(/\\item\b/g) || []).length, 2, 'model cleaned of empty \\item');
    ok('在空白新条目上再按一次 Enter 自动退出列表，不留空 \\item 垃圾');

    // 5. Toolbar buttons: paragraph -> numbered list -> switch to bullet list -> toggle off; multi-paragraph selection
    await seed('Tail paragraph one.\n\nTail paragraph two.\n\nTail paragraph three.');
    await placeCaret('#sec-wyz-editor p:first-child', 'end');
    await page.click('#content-toolbar [data-ins="ol"]');
    assert.equal(await page.locator('#sec-wyz-editor ol.wyz-list').count(), 1, 'toolbar 1. 编号 created ordered list');
    assert.ok(await page.locator('#content-toolbar [data-ins="ol"]').evaluate(el => el.classList.contains('list-on')), 'ol toolbar button highlighted');
    assert.equal(await page.locator('#page-wrapper .p-body ol.p-list').count(), 1, 'paper preview shows ordered list');

    await page.click('#content-toolbar [data-ins="ul"]');
    assert.equal(await page.locator('#sec-wyz-editor ul.wyz-list').count(), 1, 'switched to bullet list');
    assert.equal(await page.locator('#sec-wyz-editor ol.wyz-list').count(), 0, 'old numbered list replaced in place');
    model = await page.evaluate(() => data.sections[0].content);
    assert.ok(!model.includes('\\begin{enumerate}') && model.includes('\\begin{itemize}'), 'model switched env from enumerate to itemize');

    await page.click('#content-toolbar [data-ins="ul"]');
    assert.equal(await page.locator('#sec-wyz-editor .wyz-list').count(), 0, 'clicking same list button unwraps back to paragraph');
    assert.ok((await page.evaluate(() => data.sections[0].content)).includes('Tail paragraph one.') && !(await page.evaluate(() => data.sections[0].content)).includes('\\item'), 'unwrapped text back in normal paragraph without \\item');

    // Multi-paragraph selection batch wrap + dropdown select
    await page.evaluate(() => {
      const host = document.getElementById('sec-wyz-editor');
      const ps = host.querySelectorAll('p');
      const r = document.createRange();
      r.setStart(ps[1], 0);
      r.setEnd(ps[2], ps[2].childNodes.length);
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      host.focus();
    });
    await page.click('#content-toolbar [data-ins="ul"]');
    assert.equal(await page.locator('#sec-wyz-editor ul.wyz-list').count(), 1, 'multi-paragraph selection merged into ONE list');
    assert.equal(await page.locator('#sec-wyz-editor ul.wyz-list li').count(), 2, 'both selected paragraphs became list items');

    // Dropdown option creates numbered list
    await placeCaret('#sec-wyz-editor p', 'end');
    await page.selectOption('#wyz-para-style-sel', 'list-number');
    assert.equal(await page.locator('#sec-wyz-editor ol.wyz-list').count(), 1, 'dropdown list-number option creates ordered list');
    await seed('Plain paragraph for shortcut test.');
    await placeCaret('#sec-wyz-editor p', 'end');
    await page.keyboard.press('Control+Shift+L');
    assert.equal(await page.locator('#sec-wyz-editor ul.wyz-list').count(), 1, 'Ctrl+Shift+L toggles bullet list ON');
    await page.keyboard.press('Control+Shift+L');
    assert.equal(await page.locator('#sec-wyz-editor ul.wyz-list').count(), 0, 'Ctrl+Shift+L toggles bullet list OFF');
    ok('工具栏「• 列表 / 1. 编号」支持普通段落一键转列表、项目符号↔编号互切、再点取消，支持多段批量转换与段落格式下拉切换');

    // 6. Word HTML list paste converts into real LaTeX list + visual list (no duplicate insert)
    await seed('Paste list below:\n\nTarget paragraph.');
    await placeCaret('#sec-wyz-editor p:last-child', 'end');
    await page.evaluate(() => {
      const host = document.getElementById('sec-wyz-editor');
      const dt = new DataTransfer();
      dt.setData('text/html', '<ul><li>Pasted bullet X</li><li>Pasted bullet Y</li></ul>');
      host.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await page.waitForTimeout(100);
    model = await page.evaluate(() => data.sections[0].content);
    assert.ok(model.includes('\\begin{itemize}') && model.includes('\\item Pasted bullet X') && model.includes('\\item Pasted bullet Y'), 'pasted Word list converted to itemize LaTeX: ' + model);
    assert.equal((model.match(/Pasted bullet X/g) || []).length, 1, 'pasted item not duplicated');
    ok('从 Word 粘贴项目符号列表自动转成标准 itemize，不重复、不退化成纯文本圆点');

    // 7. Expanded writer ribbon list button works inside writer page
    await page.click('#btn-expand-sec-writer');
    await page.waitForSelector('#writer-modal.open');
    await page.evaluate(() => {
      const wyzHost = document.getElementById('writer-wyz');
      if (!wyzHost || getComputedStyle(wyzHost).display === 'none') document.getElementById('writer-mode-toggle').click();
    });
    await page.waitForSelector('#writer-wyz');
    await page.evaluate(() => {
      const host = document.getElementById('writer-wyz');
      const p = host.querySelector('p') || host;
      const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      host.focus();
    });
    await page.click('#writer-ribbon [data-wact="ul"]');
    assert.ok(await page.locator('#writer-wyz ul.wyz-list').count() >= 1, 'list created inside expanded writer paper');
    await page.click('#writer-done');
    ok('放大写作稿纸视图中也能通过顶部按钮插入/转换列表');

    // Screenshot showcasing lists in both panes
    await seed('The main contributions of this work are summarized below.\n\n\\begin{itemize}\n\\item Record power conversion efficiency with low-cost passivation\n\\item Enhanced operational stability under continuous illumination\n\\item Scalable fabrication compatible with large-area modules\n\\end{itemize}\n\nExperimental workflow:\n\n\\begin{enumerate}\n\\item Spin-coating and antisolvent treatment\n\\item Thermal annealing and electrode deposition\n\\end{enumerate}\n\nClosing paragraph.');
    await page.screenshot({ path: path.join(RESULTS_DIR, 'list-visual-editor.png') });

    assert.deepEqual(pageErrors, [], 'no uncaught page errors: ' + pageErrors.join(' | '));
    console.log(`\nAll ${results.length} visual list browser checks passed.`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
