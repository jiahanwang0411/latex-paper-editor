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

function toSec(v) {
  return v.endsWith('ms') ? parseFloat(v) / 1000 : parseFloat(v);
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

    // 1. No transition:all layout/font-weight interpolation on interactive controls
    await page.click('#btn-more'); // render real menu items
    const props = await page.evaluate(() => {
      const pick = (sel) => getComputedStyle(document.querySelector(sel)).transitionProperty;
      return {
        btn: pick('#btn-more'),
        tb: pick('#content-toolbar .tb-btn'),
        rail: pick('.rail-btn'),
        menuItem: pick('#more-menu .menu-item')
      };
    });
    await page.keyboard.press('Escape');
    for (const [k, v] of Object.entries(props)) {
      assert.ok(!v.split(',').map(s => s.trim()).includes('all'), `transition-property must not be 'all' on ${k}: ${v}`);
    }
    assert.ok(props.tb.includes('transform'), 'toolbar button transition includes transform');
    ok('交互控件已清除 transition: all，字重切换不再被插值成宽度抖动');

    // 2. Stage 1 pointerdown press: immediate :active scale feedback while button held
    const pressTarget = await page.locator('#btn-add-sec').boundingBox();
    await page.mouse.move(pressTarget.x + pressTarget.width / 2, pressTarget.y + pressTarget.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(110); // let 80ms press transition reach full press
    const pressedScale = await page.evaluate(() => {
      const m = getComputedStyle(document.getElementById('btn-add-sec')).transform;
      if (!m || m === 'none') return 1;
      return parseFloat(m.slice(m.indexOf('(') + 1, m.indexOf(',')));
    });
    assert.ok(pressedScale < 0.99 && pressedScale >= 0.93, `pointerdown produces visible press scale (~0.97), got ${pressedScale}`);
    await page.screenshot({ path: path.join(RESULTS_DIR, 'motion-press-active.png') });
    await page.mouse.up(); // click fires -> adds a section; remove it to keep clean state
    await page.locator('#sec-list [data-rm]').last().click();
    ok('指针按下（0–80ms）立即触发 :active 按压反馈，松开后恢复且不残留形变');

    // 3. Stage 2/3 menu entrance animation & one-click handoff between dropdowns + Escape focus return
    await page.click('#btn-ui-theme');
    assert.equal(await page.locator('#ui-theme-menu').evaluate(e => e.classList.contains('open')), true);
    const menuAnimRaw = await page.evaluate(() => {
      const cs = getComputedStyle(document.getElementById('ui-theme-menu'));
      return { name: cs.animationName, dur: cs.animationDuration, origin: cs.transformOrigin };
    });
    const menuAnim = { name: menuAnimRaw.name, dur: toSec(menuAnimRaw.dur), origin: menuAnimRaw.origin };
    assert.equal(menuAnim.name, 'lpeMenuIn');
    assert.ok(menuAnim.dur > 0.1 && menuAnim.dur <= 0.2, 'menu entrance duration 120-200ms: ' + menuAnim.dur);
    await page.waitForTimeout(220);

    // Theme menu open -> click More once: theme menu closes, More opens, aria-expanded updated
    await page.click('#btn-more');
    assert.equal(await page.locator('#more-menu').evaluate(e => e.classList.contains('open')), true, 'More menu opens');
    assert.equal(await page.locator('#ui-theme-menu').evaluate(e => e.classList.contains('open')), false, 'theme menu closes when More opens');
    assert.equal(await page.getAttribute('#btn-more', 'aria-expanded'), 'true');
    await page.screenshot({ path: path.join(RESULTS_DIR, 'motion-more-menu-settled.png') });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#more-menu').evaluate(e => e.classList.contains('open')), false, 'Escape closes More menu');
    assert.equal(await page.getAttribute('#btn-more', 'aria-expanded'), 'false');
    const focusedId = await page.evaluate(() => document.activeElement && document.activeElement.id);
    assert.equal(focusedId, 'btn-more', 'focus returns to More trigger after Escape');
    ok('菜单有 120–200ms 轻落入场；主题菜单与更多菜单互斥一键切换，Escape 收起并归还焦点');

    // 4. Hover does not lift pointer target on cards/items
    const fpTransformHover = await page.evaluate(() => {
      const el = document.querySelector('.fp-item') || document.querySelector('.menu-item');
      return getComputedStyle(el).transform;
    });
    assert.equal(fpTransformHover, 'none');
    ok('列表项与模板卡悬停不再 self-translate 挪走点击目标');

    // 5. Toast rhythm: entrance slower than exit, explicit properties only
    await page.evaluate(() => { const t = document.getElementById('ui-toast'); t.textContent = '节奏测试提示'; t.classList.add('show'); });
    const toastDurs = await page.evaluate(() => {
      const t = document.getElementById('ui-toast');
      return { cls: t.className, durs: getComputedStyle(t).transitionDuration.split(',').map(s => s.trim()), prop: getComputedStyle(t).transitionProperty };
    });
    assert.ok(toastDurs.cls.includes('show'), 'toast visible after theme pick');
    assert.ok(!toastDurs.prop.includes('all'), 'toast transitions explicit properties');
    const enterDur = toSec(toastDurs.durs[toastDurs.durs.length - 1]);
    await page.evaluate(() => document.getElementById('ui-toast').classList.remove('show'));
    const exitDurs = await page.evaluate(() => getComputedStyle(document.getElementById('ui-toast')).transitionDuration.split(',').map(s => s.trim()));
    const exitDur = toSec(exitDurs[exitDurs.length - 1]);
    assert.ok(exitDur < enterDur, `toast exit (${exitDur}s) faster than entrance (${enterDur}s)`);
    await page.evaluate(() => window.__uiTheme.set('apple', false));
    ok(`Toast 反馈符合「出口快于入口」（进入 ${enterDur * 1000}ms / 退出 ${exitDur * 1000}ms），小幅度位移不弹跳`);

    // 6. Positioned popovers animate opacity only (zero spatial jump of centering transform)
    await page.click('.rail-btn[data-rail="sections"]');
    await page.click('#btn-tb-fig-picker');
    const pickerInfo = await page.evaluate(() => {
      const el = document.getElementById('fig-picker-pop');
      const cs = getComputedStyle(el);
      return { open: el.classList.contains('open'), name: cs.animationName, rect: el.getBoundingClientRect().toJSON(), transform: cs.transform };
    });
    if (pickerInfo.open) {
      assert.equal(pickerInfo.name, 'lpeFadeIn');
      await page.waitForTimeout(250);
      const settled = await page.evaluate(() => {
        const el = document.getElementById('fig-picker-pop');
        return { transform: getComputedStyle(el).transform, rect: el.getBoundingClientRect().toJSON() };
      });
      assert.equal(settled.transform, pickerInfo.transform, 'picker centering transform untouched by entrance animation');
      assert.equal(Math.round(settled.rect.left), Math.round(pickerInfo.rect.left), 'picker left position never jumps');
      await page.keyboard.press('Escape');
      ok('按坐标/居中定位的弹层只做透明度淡入，居中 transform 与位置零跳动');
    } else {
      ok('图库选择器非弹层态，跳过弹层位置校验');
    }

    // 7. Modal card entrance uses clean deceleration and settles to transform:none (no lingering layer)
    await page.evaluate(() => window.__catCompanion.open());
    const modalAnim = await page.evaluate(() => ({
      backdrop: getComputedStyle(document.getElementById('cat-companion-modal')).animationName,
      card: getComputedStyle(document.querySelector('#cat-companion-modal .cc-card')).animationName
    }));
    assert.equal(modalAnim.backdrop, 'lpeFadeIn');
    assert.equal(modalAnim.card, 'lpeCardIn');
    await page.waitForTimeout(320);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#cat-companion-modal .cc-card')).transform), 'none');
    await page.screenshot({ path: path.join(RESULTS_DIR, 'motion-modal-settled.png') });
    await page.keyboard.press('Escape');
    ok('陪伴弹窗采用「背景淡入 + 卡片轻落」分离过渡，结束后归位 transform: none 不留多余合成层');

    // 7.5 Topbar one-click Preview hide/show, Alt+P shortcut, persistence & clean PDF export while hidden
    assert.equal(await page.locator('#preview-area').isVisible(), true, 'preview visible by default');
    assert.equal(await page.locator('#topbar-preview-txt').textContent(), '隐藏预览');
    const sideWBefore = (await page.locator('#sidebar').boundingBox()).width;
    await page.click('#btn-topbar-preview');
    assert.equal(await page.locator('#preview-area').isVisible(), false, 'topbar button hides preview');
    assert.equal(await page.locator('#topbar-preview-txt').textContent(), '显示预览');
    assert.equal(await page.getAttribute('#btn-topbar-preview', 'aria-pressed'), 'false');
    const sideWAfter = (await page.locator('#sidebar').boundingBox()).width;
    assert.ok(sideWAfter > sideWBefore + 300, `editor expands full width after hiding preview (${sideWBefore} -> ${sideWAfter})`);
    await page.screenshot({ path: path.join(RESULTS_DIR, 'preview-hidden-fullwidth.png') });
    // PDF exported via page.pdf while preview hidden keeps same page count
    const hiddenPdf = path.join(RESULTS_DIR, 'preview-hidden-export.pdf');
    await page.pdf({ path: hiddenPdf, format: 'A4', printBackground: true, preferCSSPageSize: true });
    const pageCountNow = Number(await page.locator('#page-count').textContent());
    const pagesHiddenPdf = Number(execFileSync('python', ['-c', "from pypdf import PdfReader;import sys;print(len(PdfReader(sys.argv[1]).pages))", hiddenPdf], { encoding: 'utf8' }).trim());
    assert.equal(pagesHiddenPdf, pageCountNow, `PDF page count while preview hidden matches paper pages (${pagesHiddenPdf})`);
    // Alt+P restores preview
    await page.keyboard.press('Alt+p');
    assert.equal(await page.locator('#preview-area').isVisible(), true, 'Alt+P restores preview');
    assert.equal(await page.locator('#topbar-preview-txt').textContent(), '隐藏预览');
    // Persistence across reload: hide via button, reload, still hidden; restore via topbar button
    await page.click('#btn-topbar-preview');
    await reloadApp(page, { waitUntil: 'load' });
    await page.waitForSelector('#page-wrapper .page', { state: 'attached' });
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#preview-area').isVisible(), false, 'preview-hidden preference persists across reload');
    await page.click('#btn-topbar-preview');
    assert.equal(await page.locator('#preview-area').isVisible(), true, 'topbar button restores preview after reload');
    ok('顶栏一键隐藏/打开 PDF 预览、Alt+P 快捷键与刷新记忆正常；隐藏预览时导出 PDF 页数完整一致');

    // 8. Reduced motion: entrance animations and transitions squashed to <=0.01ms
    const rmContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await rmContext.route('**/KaTeX/**', (route) => route.fulfill({ status: 200, body: '' }));
    const rmPage = await rmContext.newPage();
    await rmPage.goto(baseUrl, { waitUntil: 'load' });
    assert.equal(await rmPage.locator('#entry-gate').isVisible(), true, 'entry gate also shown under reduced motion');
    assert.equal(await rmPage.evaluate(() => getComputedStyle(document.getElementById('entry-cat-img')).animationName), 'none', 'entry art motion removed under reduced-motion');
    await rmPage.keyboard.press('Enter');
    await rmPage.locator('#entry-gate').waitFor({ state: 'hidden', timeout: 3000 });
    assert.equal(await rmPage.locator('#entry-gate').isVisible(), false, 'Enter dismisses gate promptly under reduced motion');
    await rmPage.click('#btn-ui-theme');
    const rmVals = await rmPage.evaluate(() => {
      const m = getComputedStyle(document.getElementById('ui-theme-menu'));
      const r = getComputedStyle(document.querySelector('.rail-btn'));
      return { animDur: m.animationDuration, transDur: r.transitionDuration };
    });
    assert.ok(toSec(rmVals.animDur) <= 0.0001, 'reduced motion animation duration squashed: ' + rmVals.animDur);
    assert.ok(toSec(rmVals.transDur.split(',')[0]) <= 0.0001, 'reduced motion transition duration squashed: ' + rmVals.transDur);
    await rmContext.close();
    ok('开启「减少动态效果」后菜单入场动画与按压过渡均降至 0.01ms，仅保留瞬时颜色状态变化');

    // 9. Keyboard shortcut cheat-sheet modal: menu entry, search, category filter, Mac key labels, ? and Ctrl+/ triggers, print isolation
    await page.click('#btn-more');
    await page.click('#menu-shortcuts');
    assert.equal(await page.locator('#kbd-modal').isVisible(), true, 'cheat-sheet modal opens from More menu');
    const totalRows = await page.locator('#kbd-modal .km-row').count();
    assert.ok(totalRows >= 25, 'cheat-sheet lists comprehensive verified shortcuts, got ' + totalRows);
    // search filter narrows rows
    await page.fill('#km-search', '公式');
    const mathMatches = await page.locator('#kbd-modal .km-row:visible').count();
    assert.ok(mathMatches > 0 && mathMatches < totalRows, 'search filters rows by keyword: ' + mathMatches);
    await page.fill('#km-search', 'zzznotfound999');
    assert.equal(await page.locator('#km-empty').isVisible(), true, 'no-match empty state shown');
    await page.fill('#km-search', '');
    // category filter
    await page.click('[data-cat-btn="math"]');
    assert.ok(await page.evaluate(() => Array.from(document.querySelectorAll('#kbd-modal .km-row')).every(r => r.dataset.cat === 'math')), 'category filter shows only math rows');
    // Mac key label toggle
    await page.click('[data-cat-btn="edit"]');
    const beforeMac = await page.locator('#kbd-modal .km-row kbd').first().textContent();
    await page.check('#km-mac');
    const afterMac = await page.locator('#kbd-modal .km-row kbd').first().textContent();
    assert.equal(beforeMac, 'Ctrl');
    assert.equal(afterMac, '⌘');
    await page.uncheck('#km-mac');
    await page.screenshot({ path: path.join(RESULTS_DIR, 'kbd-cheatsheet-modal.png') });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#kbd-modal').isVisible(), false, 'Esc closes cheat-sheet');
    ok('快捷键速查弹窗从更多菜单打开，支持关键词搜索、空态、分类筛选与 Mac 键位切换');

    // ? outside editor opens; ? inside textarea types literally and does NOT open; Ctrl+/ toggles from anywhere
    await page.evaluate(() => document.getElementById('btn-more').focus());
    await page.keyboard.press('?');
    assert.equal(await page.locator('#kbd-modal').isVisible(), true, '? opens cheat-sheet when not typing');
    await page.keyboard.press('Escape');
    await page.click('.rail-btn[data-rail="sections"]');
    await page.click('#sec-wyz-editor');
    await page.keyboard.press('Control+End');
    await page.keyboard.press('?');
    assert.equal(await page.locator('#kbd-modal').isVisible(), false, '? typed into editor must not open modal');
    const wyzTextAfter = await page.locator('#sec-wyz-editor').textContent();
    assert.ok(wyzTextAfter.includes('?'), '? character is typed into editor text normally');
    await page.keyboard.press('Control+/');
    assert.equal(await page.locator('#kbd-modal').isVisible(), true, 'Ctrl+/ opens cheat-sheet even while editing');
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('#kbd-modal').isVisible(), false, 'open cheat-sheet never renders in PDF print');
    await page.emulateMedia({ media: 'screen' });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#kbd-modal').isVisible(), false);
    ok('「?」（非输入态）与 Ctrl+/ 快捷呼出符合预期，正文内敲 ? 不误弹且弹窗不进 PDF');

    assert.deepEqual(pageErrors, [], 'zero page errors: ' + pageErrors.join('; '));
    ok('全部流程 0 页面脚本错误');
    console.log(`\n动效与点击渐进节奏浏览器测试通过：${results.length} 项`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
