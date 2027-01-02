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
    () => chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
  ];
  for (const fn of candidates) { try { return await fn(); } catch (_) {} }
  throw new Error('Could not launch browser');
}

async function main() {
  const server = await startServer();
  const baseUrl = `http://127.0.0.1:${server.address().port}/`;
  const browser = await launchBrowser();
  const results = [];
  function ok(msg) { results.push(msg); console.log('  PASS  ' + msg); }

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
    await page.waitForTimeout(400);

    // 1. Logo + favicon + menu presence & a11y
    const brand = await page.evaluate(() => {
      const svg = document.querySelector('.brand-mark > svg');
      const fav = document.querySelector('link[rel="icon"]');
      const img = svg ? svg.querySelector('image') : null;
      return {
        hasSvg: !!svg,
        hasCatImage: !!img && (img.getAttribute('href') || '').startsWith('data:image/png;base64,'),
        ariaHidden: svg ? svg.getAttribute('aria-hidden') === 'true' : false,
        favData: fav ? fav.getAttribute('href').startsWith('data:image/svg+xml,') : false
      };
    });
    assert.ok(brand.hasSvg && brand.hasCatImage && brand.ariaHidden && brand.favData, 'cat logo inline SVG and data-URI favicon present');
    ok('金渐层卡通 Logo（内嵌徽章图像）已内联进顶栏，并配置零网络依赖的内嵌网站图标');

    await page.click('#btn-ui-theme');
    assert.equal(await page.locator('#ui-theme-menu .menu-item').count(), 5);
    const menuText = await page.locator('#ui-theme-menu').textContent();
    assert.ok(!/Claude|Anthropic/i.test(menuText), 'excluded brands are absent from menu');
    const a11y = await page.evaluate(() => ({
      badSvg: document.querySelectorAll('#ui-theme-dropdown svg:not([aria-hidden="true"])').length,
      unlabeled: Array.from(document.querySelectorAll('#ui-theme-dropdown button')).filter(b => !(b.textContent || '').trim()).length
    }));
    assert.equal(a11y.badSvg, 0);
    assert.equal(a11y.unlabeled, 0);
    ok('顶栏主题菜单包含 5 套选定主题（无 Claude / Anthropic），按钮与图标无障碍属性完整');
    await page.keyboard.press('Escape');

    // 2. Five themes switch + manuscript fonts invariant across UI themes
    const themeIds = ['apple', 'deepblue', 'violet', 'rose', 'amber'];
    const fontSignatures = [];
    for (const id of themeIds) {
      await page.click('#btn-ui-theme');
      await page.click(`#ui-theme-menu [data-pick-theme="${id}"]`);
      await page.waitForTimeout(200);
      const info = await page.evaluate(() => {
        const ed = document.getElementById('sec-wyz-editor');
        const pg = document.querySelector('#page-wrapper .page');
        const tb = document.querySelector('#content-toolbar .tb-btn');
        const expBtn = document.getElementById('btn-pdf');
        return {
          attr: document.body.dataset.uiTheme,
          isDark: document.body.classList.contains('dark-shell'),
          edFont: getComputedStyle(ed).fontFamily,
          pgFont: getComputedStyle(pg).fontFamily,
          tbFont: tb ? getComputedStyle(tb).fontFamily : '',
          accentBg: getComputedStyle(expBtn).backgroundColor
        };
      });
      assert.equal(info.attr, id, 'data-ui-theme updated to ' + id);
      assert.equal(info.isDark, id === 'deepblue', 'dark-shell matches preset polarity for ' + id);
      assert.equal(info.edFont, info.pgFont, 'input font equals paper font under ' + id + ': ' + info.edFont + ' vs ' + info.pgFont);
      fontSignatures.push(info);
      await page.screenshot({ path: path.join(RESULTS_DIR, 'main-theme-' + id + '.png') });
    }
    assert.ok(fontSignatures.every(x => x.edFont === fontSignatures[0].edFont), 'manuscript font unchanged across all five UI themes');
    assert.notEqual(fontSignatures[0].tbFont, fontSignatures[0].edFont, 'toolbar keeps UI font rather than manuscript serif');
    ok('五套主题切换正常，深色主题仅深海黑蓝开启 dark-shell，正文输入区与论文预览字体完全一致且不受 UI 主题影响');

    // 3. Persistence across reload
    await page.click('#btn-ui-theme');
    await page.click('#ui-theme-menu [data-pick-theme="violet"]');
    await reloadApp(page, { waitUntil: 'load' });
    await page.waitForSelector('#page-wrapper .page');
    assert.equal(await page.evaluate(() => document.body.dataset.uiTheme), 'violet', 'theme persists after reload');
    assert.equal(await page.evaluate(() => document.body.classList.contains('dark-shell')), false, 'violet stays light after reload');
    ok('主题选择写入本地存储并在刷新后保持');

    // 4. Switching LaTeX journal template updates input AND paper together
    const tplChecks = await page.evaluate(() => {
      const out = [];
      for (const tid of ['elsevier-base', 'wiley-base', 'wiley-angchem', 'acs-base']) {
        applyTemplate(tid);
        const ed = document.getElementById('sec-wyz-editor');
        const pg = document.querySelector('#page-wrapper .page');
        const edFont = getComputedStyle(ed).fontFamily;
        const pgFont = getComputedStyle(pg).fontFamily;
        const secTitleFont = getComputedStyle(document.getElementById('inp-sec-title')).fontFamily;
        const pgSecTitleFont = getComputedStyle(pg.querySelector('.p-sec-title') || pg).fontFamily;
        out.push({ tid, edFont, pgFont, secTitleFont, pgSecTitleFont });
      }
      applyTemplate('elsevier-base');
      window.__uiTheme.set('apple', true);
      return out;
    });
    for (const c of tplChecks) {
      assert.equal(c.edFont, c.pgFont, `template ${c.tid}: input font matches paper font (${c.edFont} vs ${c.pgFont})`);
      assert.equal(c.secTitleFont, c.pgSecTitleFont, `template ${c.tid}: section title input matches paper section heading (${c.secTitleFont} vs ${c.pgSecTitleFont})`);
    }
    assert.ok(tplChecks[1].edFont.includes('STIX Two Text'), 'Wiley uses STIX Two Text');
    assert.ok(tplChecks[2].secTitleFont.includes('Helvetica Neue'), 'Angewandte heading uses sans-serif matching template');
    ok('切换 Elsevier / Wiley / Angewandte / ACS 模板时，正文输入与节标题输入的字体同步切换且与 PDF 预览严格一致');

    // 5. Manual moon/sun rail toggle remains compatible with presets
    await page.click('#btn-ui-theme');
    await page.click('#ui-theme-menu [data-pick-theme="deepblue"]');
    assert.equal(await page.evaluate(() => document.body.classList.contains('dark-shell')), true);
    await page.click('#btn-ui-theme');
    await page.click('#ui-theme-menu [data-pick-theme="rose"]');
    assert.equal(await page.evaluate(() => document.body.classList.contains('dark-shell')), false, 'switching from deepblue to rose exits dark shell');
    await page.evaluate(() => window.__uiTheme.set('apple', false));
    await page.click('#rail-theme-btn');
    assert.equal(await page.evaluate(() => document.body.classList.contains('dark-shell')), true);
    await page.click('#rail-theme-btn');
    assert.equal(await page.evaluate(() => document.body.classList.contains('dark-shell')), false);
    ok('从深色主题切到浅色主题自动还原浅色外壳，原侧栏深浅色开关仍可独立使用');

    // 6. Golden shaded cat companion illustration: modal entry + section & figure empty states
    await page.click('.rail-btn[data-rail="sections"]');
    assert.equal(await page.locator('#sec-empty-state').isVisible(), false, 'companion empty card hidden when sections exist');
    await page.click('#btn-more');
    await page.click('#menu-cat-companion');
    assert.equal(await page.locator('#cat-companion-modal').isVisible(), true, 'companion modal opens from More menu');
    assert.ok(await page.evaluate(() => { const i = document.getElementById('cc-img'); return i.complete && i.naturalWidth > 0; }), 'companion illustration loaded in modal');
    await page.screenshot({ path: path.join(RESULTS_DIR, 'cat-companion-modal.png') });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#cat-companion-modal').isVisible(), false, 'Esc closes companion modal');
    await page.click('#btn-more');
    await page.click('#menu-cat-companion');
    await page.click('#cc-close');
    assert.equal(await page.locator('#cat-companion-modal').isVisible(), false, 'close button closes companion modal');
    ok('更多菜单可打开「金渐层陪伴小卡」弹窗，插画加载正常且支持 Esc / 关闭按钮退出');

    while (await page.locator('#sec-list [data-rm]').count() > 0) {
      await page.locator('#sec-list [data-rm]').first().click();
    }
    assert.equal(await page.locator('#sec-empty-state').isVisible(), true, 'empty section state card visible after removing all sections');
    assert.equal(await page.locator('#sec-editor').isVisible(), false, 'section editor itself is truly hidden behind empty state');
    assert.ok(await page.evaluate(() => { const i = document.querySelector('#sec-empty-state img'); return i && i.complete && i.naturalWidth > 0; }), 'empty section illustration loaded');
    await page.screenshot({ path: path.join(RESULTS_DIR, 'cat-empty-sections.png') });
    await page.click('#btn-empty-add-sec');
    assert.equal(await page.locator('#sec-editor').isVisible(), true, 'CTA creates first section and shows editor again');
    assert.equal(await page.locator('#sec-empty-state').isVisible(), false);
    ok('章节全部删除后显示金渐层空状态卡，一键「新建第一节」恢复编辑');

    await page.click('.rail-btn[data-rail="figures"]');
    const figEmptyOk = await page.evaluate(() => {
      const card = document.querySelector('#fig-list .fig-empty-card');
      const im = card && card.querySelector('img');
      return !!card && !!im && im.complete && im.naturalWidth > 0;
    });
    assert.ok(figEmptyOk, 'sidebar figure library shows companion empty card with loaded image');
    await page.screenshot({ path: path.join(RESULTS_DIR, 'cat-empty-figures.png') });
    ok('侧栏图库为空时展示金渐层插画空状态卡');

    // 7. PDF export celebration cat — only after Export PDF initiated print completes, never inside PDF
    await page.evaluate(() => { if (window.__catCompanion) window.__catCompanion.close(); });
    await page.evaluate(() => {
      window.__origPrintFn = window.print;
      window.print = () => { window.dispatchEvent(new Event('beforeprint')); window.dispatchEvent(new Event('afterprint')); };
    });
    await page.click('#btn-pdf');
    await page.waitForTimeout(350);
    assert.equal(await page.locator('#pdf-celebrate-modal').isVisible(), true, 'celebration modal appears after Export PDF print flow completes');
    assert.ok(await page.evaluate(() => { const i = document.getElementById('pce-img'); return i.complete && i.naturalWidth > 0; }), 'celebration cat illustration loaded');
    await page.screenshot({ path: path.join(RESULTS_DIR, 'pdf-celebrate-modal.png') });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#pdf-celebrate-modal').isVisible(), false, 'Esc closes PDF celebration modal');
    ok('点击 Export PDF 并完成打印流程后弹出金渐层「投稿录用庆祝」卡，支持 Esc 关闭');

    const directPdf = path.join(RESULTS_DIR, 'no-celebrate-in-pdf.pdf');
    await page.pdf({ path: directPdf, format: 'A4', printBackground: true, preferCSSPageSize: true });
    assert.equal(await page.locator('#pdf-celebrate-modal').isVisible(), false, 'direct page.pdf() does not pop celebration modal');
    const pcePdfTxt = execFileSync('python', ['-c', "from pypdf import PdfReader; import sys; print(''.join(p.extract_text() or '' for p in PdfReader(sys.argv[1]).pages))", directPdf], { encoding: 'utf8' });
    assert.ok(!pcePdfTxt.includes('稿件打包完成') && !pcePdfTxt.includes('收下祝福'), 'celebration card text never leaks into PDF');
    await page.evaluate(() => { window.print = window.__origPrintFn; });
    ok('直接导出 PDF 不弹庆祝卡，且 PDF 文本零庆祝界面内容混入');

    // 8. v2.0 visual theme cards, shortcut rhythm, non-hijack of typing digits & toast confirmation
    assert.equal(await page.locator('.brand-ver').textContent(), 'v2.0');
    assert.equal(await page.evaluate(() => window.__APP_VERSION), require('../package.json').version);
    await page.click('#btn-ui-theme');
    assert.equal(await page.locator('#ui-theme-menu .tm-mini').count(), 5);
    assert.equal(await page.locator('#ui-theme-menu .tm-foot').count(), 1);
    await page.keyboard.press('3');
    assert.equal(await page.evaluate(() => document.body.dataset.uiTheme), 'violet');
    assert.equal(await page.locator('#ui-theme-menu').evaluate(e => e.classList.contains('open')), false, 'menu closes after key 1-5 shortcut pick');
    assert.ok(await page.evaluate(() => document.getElementById('ui-toast').classList.contains('show')), 'theme switch shows confirmation toast');
    await page.click('.rail-btn[data-rail="sections"]');
    await page.evaluate(() => { const el = document.getElementById('inp-sec-title'); el.value = ''; el.focus(); });
    await page.keyboard.press('2');
    assert.equal(await page.locator('#inp-sec-title').inputValue(), '2');
    assert.equal(await page.evaluate(() => document.body.dataset.uiTheme), 'violet', 'typing digit while menu closed keeps theme');
    await page.click('#btn-ui-theme');
    await page.keyboard.press('ArrowDown');
    assert.ok(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-pick-theme')), 'ArrowDown focuses a theme card');
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.__uiTheme.set('apple', true));
    ok('v2.0 可视化主题卡与版本标识就位，菜单内 1–5 快切有确认提示、正常打字数字不误触换肤');

    assert.deepEqual(pageErrors, [], 'zero page errors: ' + pageErrors.join('; '));
    ok('全部流程 0 页面脚本错误');
    console.log(`\n主题 / 模板字体 / Logo 浏览器测试通过：${results.length} 项`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
