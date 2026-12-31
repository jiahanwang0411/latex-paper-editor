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

async function setCaretAtParaEnd(page, paraIndex) {
  await page.evaluate((idx) => {
    const ps = document.querySelectorAll('#sec-wyz-editor p');
    const p = ps[idx] || ps[ps.length - 1];
    const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
    const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
    document.getElementById('sec-wyz-editor').focus();
  }, paraIndex);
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
    await page.evaluate(() => {
      data.sections[0].content = 'First paragraph for inline formulas.\n\nSecond paragraph for dollar trigger.\n\nThird paragraph for escaping.';
      renderPreview();
      showSecEditor();
    });
    await page.waitForSelector('#sec-wyz-editor');

    // 1. Toolbar inline math opens Formula Studio; MathLive loads locally
    await page.click('#content-toolbar [data-ins="math"]');
    await page.waitForSelector('#wyz-edit-pop.open.math-mode');
    assert.ok(await page.locator('#wep-tpl-tabs .wep-tpl-tab').count() === 5, '5 template categories');
    assert.ok(await page.locator('#wep-tpl-grid .wep-tpl-btn .katex').count() >= 15, 'icon templates rendered with KaTeX');
    await page.waitForFunction(() => {
      const w = document.getElementById('wep-mf-wrap');
      return !!document.getElementById('wep-mf') && w && w.style.display !== 'none';
    }, null, { timeout: 15000 });
    const mlBase = await page.evaluate(() => window.__mathLiveBase || '');
    assert.ok(mlBase.includes('/vendor/mathlive/'), 'MathLive loaded from local vendor (not CDN): ' + mlBase);
    ok('公式弹窗升级为双栏同步公式工坊，MathLive 从本地 vendor 加载（断网/单文件另有兜底）');

    // 2. Click fraction template -> fill numerator via MathLive keyboard -> live preview & cleaned LaTeX
    await page.click('#wep-tpl-grid [title^="分式"]');
    await page.waitForTimeout(80);
    let srcVal = await page.inputValue('#wep-input');
    assert.ok(srcVal.includes('\\frac') && !srcVal.includes('\\placeholder'), 'placeholder macro stripped in LaTeX mirror: ' + srcVal);
    await page.keyboard.type('a');
    await page.waitForTimeout(80);
    srcVal = await page.inputValue('#wep-input');
    assert.ok(/\\frac\{a\}/.test(srcVal), 'typed numerator synced to LaTeX source box: ' + srcVal);
    assert.ok(!(await page.locator('#wep-preview').innerHTML()).includes('katex-error'), 'preview renders fraction without error');

    // Bidirectional: editing LaTeX source updates MathLive
    await page.fill('#wep-input', '\\eta = \\frac{P_{max}}{P_{in}}');
    const mfVal = await page.evaluate(() => document.getElementById('wep-mf').value);
    assert.ok(mfVal.includes('\\eta') && mfVal.includes('\\frac'), 'MathLive reflects LaTeX textarea edits: ' + mfVal);

    // 3. Screen virtual keyboard opens & closes cleanly without errors or overlap
    await page.click('#wep-vkbd-btn');
    await page.waitForFunction(() => {
      const vk = window.mathVirtualKeyboard;
      const dlg = document.getElementById('wyz-edit-pop');
      return vk && vk.boundingRect && vk.boundingRect.height > 0 && dlg.classList.contains('vkbd-open');
    }, null, { timeout: 8000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(RESULTS_DIR, 'math-studio-virtual-keyboard.png') });
    await page.click('#wep-vkbd-btn');
    await page.waitForFunction(() => !window.mathVirtualKeyboard || !window.mathVirtualKeyboard.boundingRect || window.mathVirtualKeyboard.boundingRect.height === 0, null, { timeout: 8000 });
    await page.waitForTimeout(450);
    assert.ok(await page.evaluate(() => !document.getElementById('wyz-edit-pop').classList.contains('vkbd-open')), 'modal moves back down after keyboard closes');
    ok('分数模板占位符跳转、MathLive↔LaTeX 双向实时同步与屏幕数学键盘开关正常');

    // 4. \ autocomplete with visual items, Enter accept, Tab between □ slots
    await page.click('#wep-input');
    await page.fill('#wep-input', '');
    await page.locator('#wep-input').pressSequentially('\\fra');
    await page.waitForFunction(() => document.getElementById('wep-ac-menu').style.display === 'block');
    assert.ok((await page.locator('#wep-ac-menu').textContent()).includes('frac'), 'autocomplete lists \\frac');
    await page.keyboard.press('Enter');
    const acState = await page.evaluate(() => {
      const el = document.getElementById('wep-input');
      return { val: el.value, sel: el.value.slice(el.selectionStart, el.selectionEnd) };
    });
    assert.ok(acState.val.includes('\\frac{□}{□}'), 'accepted AC template inserted with □ placeholders: ' + acState.val);
    assert.equal(acState.sel, '□', 'first □ placeholder selected');
    await page.keyboard.type('b');
    await page.keyboard.press('Tab');
    await page.keyboard.type('c');
    assert.equal(await page.inputValue('#wep-input'), '\\frac{b}{c}', 'typing replaces □ and Tab jumps to denominator □');
    await page.screenshot({ path: path.join(RESULTS_DIR, 'math-studio-modal.png') });
    await page.click('#wep-ok');
    await page.waitForFunction(() => !document.getElementById('wyz-edit-pop').classList.contains('open'));
    assert.ok((await page.evaluate(() => data.sections[0].content)).includes('$\\frac{b}{c}$'), 'fraction inserted into LaTeX model');
    ok('\\ 自动补全图形菜单、回车补全模板、Tab 在 □ 占位符间跳转填入完整可用');

    // 5. Alt+= shortcut + chemistry palette (\ce with mhchem) + Alt+Shift+= equation card
    await setCaretAtParaEnd(page, 0);
    await page.keyboard.press('Alt+=');
    await page.waitForSelector('#wyz-edit-pop.open');
    assert.equal(await page.textContent('#wep-title'), '插入行内公式');
    await page.click('#wep-tpl-tabs [data-tpl-cat="chem"]');
    await page.click('#wep-tpl-grid [title*="MAPbI3"]');
    assert.ok((await page.inputValue('#wep-input')).includes('\\ce{MAPbI3}'), 'chemistry template inserted');
    assert.ok(!(await page.locator('#wep-preview').innerHTML()).includes('katex-error'), 'chemistry preview renders via mhchem');
    await page.click('#wep-ok');
    let model = await page.evaluate(() => data.sections[0].content);
    assert.ok(model.includes('$\\ce{MAPbI3}$'), 'chemistry inline math saved to model');
    assert.ok(!(await page.locator('#page-wrapper').innerHTML()).includes('katex-error'), 'paper preview renders \\ce{} cleanly');

    await page.keyboard.press('Alt+Shift+=');
    await page.waitForFunction(() => document.getElementById('wyz-edit-pop').classList.contains('open'));
    assert.equal(await page.textContent('#wep-title'), '插入编号公式');
    // 6. Smart paste unwrap of full equation environment with label
    await page.locator('#wep-input').focus();
    await page.evaluate(() => {
      const el = document.getElementById('wep-input');
      const dt = new DataTransfer();
      dt.setData('text/plain', '\\begin{equation}\nE_{g} = 1.55\\,\\mathrm{eV}\n\\label{eq:bandgap}\n\\end{equation}');
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    const pastedBody = await page.inputValue('#wep-input');
    assert.ok(!pastedBody.includes('begin') && !pastedBody.includes('label') && pastedBody.includes('E_{g}'), 'pasted equation env stripped cleanly: ' + pastedBody);
    await page.click('#wep-ok');
    model = await page.evaluate(() => data.sections[0].content);
    assert.ok(model.includes('\\begin{equation}') && model.includes('\\label{eq:bandgap}') && model.includes('E_{g} = 1.55'), 'equation card saved with extracted label: ' + model.slice(-260));
    assert.ok((await page.locator('#page-wrapper .equation-block').allTextContents()).some(t => t.includes('(1)') || t.includes('1')), 'numbered equation rendered in preview');
    ok('Alt+= 行内公式、Alt+Shift+= 编号公式快捷键，化学式 mhchem 模板与整段公式智能剥壳粘贴（保留 label）全部正常');

    // 7. Typing $ in WYZ opens inline formula popover; Esc restores literal $
    const chipsBefore = await page.locator('#sec-wyz-editor .lx-math-chip').count();
    await setCaretAtParaEnd(page, 1);
    await page.keyboard.type('$');
    await page.waitForFunction(() => document.getElementById('wyz-edit-pop').classList.contains('open'));
    await page.fill('#wep-input', 'V_{oc}');
    await page.click('#wep-ok');
    assert.equal(await page.locator('#sec-wyz-editor .lx-math-chip').count(), chipsBefore + 1, 'typing $ then confirming inserts math chip');
    assert.ok((await page.evaluate(() => data.sections[0].content)).includes('$V_{oc}$'), '$V_{oc}$ written to model');

    await setCaretAtParaEnd(page, 2);
    await page.keyboard.type('$');
    await page.waitForFunction(() => document.getElementById('wyz-edit-pop').classList.contains('open'));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('wyz-edit-pop').classList.contains('open'));
    const para2Text = await page.locator('#sec-wyz-editor p').nth(2).textContent();
    assert.ok(para2Text.includes('$'), 'Esc after $ trigger restores literal $ into paragraph: ' + para2Text);
    ok('正文直接敲 $ 弹出公式框，确认生成公式标签；Esc 取消自动恢复美元符号原文');

    // 8. Offline fallback: block MathLive script on both local & CDN, editor still works via palette + □
    const offPage = await context.newPage();
    const offErrors = [];
    offPage.on('pageerror', (e) => offErrors.push(String(e)));
    offPage.on('dialog', (d) => d.accept());
    await offPage.route('**/mathlive.min.js', (route) => route.abort());
    await gotoApp(offPage, baseUrl, { waitUntil: 'load' });
    await offPage.waitForSelector('#page-wrapper .page');
    await offPage.evaluate(() => { data.sections[0].content = 'Offline test paragraph.'; renderPreview(); showSecEditor(); });
    await offPage.click('#content-toolbar [data-ins="math"]');
    await offPage.waitForFunction(() => (document.getElementById('wep-mf-state').textContent || '').includes('离线'), null, { timeout: 15000 });
    await offPage.click('#wep-tpl-grid [title^="分式"]');
    await offPage.keyboard.type('2');
    await offPage.keyboard.press('Tab');
    await offPage.keyboard.type('3');
    assert.equal(await offPage.inputValue('#wep-input'), '\\frac{2}{3}', 'offline fallback template + Tab placeholder fill works');
    await offPage.click('#wep-ok');
    assert.ok((await offPage.evaluate(() => data.sections[0].content)).includes('$\\frac{2}{3}$'), 'offline fallback formula saves to model');
    assert.deepEqual(offErrors, [], 'no page errors in offline fallback');
    ok('彻底断网（本地与 CDN MathLive 均不可达）时自动降级为图标模板 + □ 占位符编辑，功能完整可用');

    assert.deepEqual(pageErrors, [], 'no uncaught page errors on main page: ' + pageErrors.join(' | '));
    console.log(`\nAll ${results.length} formula studio browser checks passed.`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
