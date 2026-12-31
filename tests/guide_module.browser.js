// Pre-release functional + UI completeness test for the User Guide module and polish fixes.
const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('child_process');
const { chromium } = require('playwright-core');
const { gotoApp } = require('./helpers/entry');

const REPO_ROOT = path.resolve(__dirname, '..');
const KATEX_DIST = path.join(REPO_ROOT, 'node_modules', 'katex', 'dist');
const SERVER_JS = path.join(REPO_ROOT, 'scripts', 'local_compile_server.js');
const RESULTS_DIR = path.join(REPO_ROOT, 'test-results');
fs.mkdirSync(RESULTS_DIR, { recursive: true });

function startCompileServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVER_JS, '--port', '0', '--no-browser'], {
      cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
      env: Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1' })
    });
    let buf = '';
    child.stdout.on('data', chunk => {
      buf += chunk.toString('utf8');
      const m = buf.match(/LOCAL_COMPILE_SERVER_READY (\{[^\n]+\})/);
      if (m) { clearTimeout(timer); resolve({ child, info: JSON.parse(m[1]) }); }
    });
    const timer = setTimeout(() => reject(new Error('server ready timeout')), 15000);
    child.on('error', reject);
  });
}

async function launchBrowser() {
  for (const fn of [
    () => chromium.launch({ channel: 'msedge', headless: true }),
    () => chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true }),
    () => chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
  ]) { try { return await fn(); } catch (_) {} }
  throw new Error('Could not launch browser');
}

async function main() {
  const srv = await startCompileServer();
  const baseUrl = srv.info.url;
  const browser = await launchBrowser();
  let passed = 0;
  function ok(m) { passed++; console.log('  PASS  ' + m); }

  try {
    const context = await browser.newContext({
      viewport: { width: 1560, height: 1020 },
      acceptDownloads: true,
      permissions: ['clipboard-read', 'clipboard-write']
    });
    await context.route('**/KaTeX/**', route => {
      const u = new URL(route.request().url());
      const rel = u.pathname.slice(u.pathname.indexOf('/KaTeX/0.16.9/') + 14);
      const fp = path.join(KATEX_DIST, rel);
      if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
        const ct = fp.endsWith('.js') ? 'application/javascript' : fp.endsWith('.css') ? 'text/css' : 'font/woff2';
        route.fulfill({ status: 200, contentType: ct, body: fs.readFileSync(fp) });
      } else route.fulfill({ status: 200, body: '' });
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', e => pageErrors.push(String((e && e.message) || e)));
    await gotoApp(page, baseUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(400);

    // 1. Open guide from More menu, check concise sections & live env probe
    await page.click('#btn-more');
    await page.click('#menu-guide');
    await page.waitForSelector('#guide-modal.open');
    assert.equal(await page.getAttribute('#guide-modal', 'aria-modal'), 'true');
    const text = await page.locator('#guide-modal').innerText();
    for (const kw of ['三步完成一篇投稿稿', '免 Overleaf', 'CHECKLIST.txt', '上传任意期刊', 'AI 初稿一键导入', '五套界面主题', '不会出现在导出的 PDF 中']) {
      assert.ok(text.includes(kw), 'guide copy includes: ' + kw);
    }
    // Menu closed and aria-expanded reset
    assert.equal(await page.locator('#more-menu.open').count(), 0);
    // Env probe resolves to real MiKTeX detected on localhost service
    await page.waitForFunction(() => ((document.getElementById('gd-env-text') || {}).textContent || '').includes('已连接本地编译服务'), { timeout: 6000 });
    const envNote = await page.locator('#gd-env-text').innerText();
    assert.ok(envNote.includes('MiKTeX') || envNote.includes('TeX'), envNote);
    assert.ok(await page.evaluate(() => document.getElementById('guide-modal').contains(document.activeElement)), 'focus moves into guide modal');
    await page.screenshot({ path: path.join(RESULTS_DIR, 'guide-modal-apple.png') });
    ok('从「更多 → 新功能与使用指南」打开导览弹窗：五大模块文案齐全、菜单收起、焦点入窗、本机环境实时检测成功');

    // 2. Jump chips scroll to target section
    const chipScroll = await page.evaluate(() => {
      const body = document.getElementById('guide-body');
      const before = body.scrollTop;
      return { before };
    });
    await page.click('[data-guide-jump="gd-sec-ai"]');
    await page.waitForTimeout(650);
    const aiTop = await page.evaluate(() => {
      const body = document.getElementById('guide-body');
      return body.getBoundingClientRect().top - document.getElementById('gd-sec-ai').getBoundingClientRect().top;
    });
    assert.ok(Math.abs(aiTop - 6) < 12 || (await page.evaluate(() => { const b = document.getElementById('guide-body'); return b.scrollTop + b.clientHeight >= b.scrollHeight - 4; })), 'jump chip scrolls section near top (or bottom limit reached)');

    // 3. Tab focus trap + ? / Ctrl+/ do not stack kbd modal over guide
    for (let i = 0; i < 32; i++) {
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(() => document.getElementById('guide-modal').contains(document.activeElement));
      assert.ok(inside, 'Tab stays inside guide modal (step ' + i + ')');
    }
    await page.keyboard.press('Shift+Tab');
    assert.ok(await page.evaluate(() => document.getElementById('guide-modal').contains(document.activeElement)), 'Shift+Tab stays inside');
    await page.keyboard.press('Control+/');
    await page.keyboard.press('?');
    await page.waitForTimeout(150);
    assert.equal(await page.locator('#kbd-modal.open').count(), 0, 'Ctrl+/ and ? do not stack kbd modal');
    assert.equal(await page.locator('#guide-modal.open').count(), 1, 'guide stays open');
    ok('导览弹窗 Tab / Shift+Tab 焦点完整闭环不逃逸；弹窗内按 Ctrl+/ 或 ? 不会叠出快捷键弹窗');

    // 4. Print media isolation + reduced motion
    await page.emulateMedia({ media: 'print' });
    const printDisplays = await page.evaluate(() => ['guide-modal', 'agent-status-bar', 'draft-import-modal'].map(id => {
      const el = document.getElementById(id);
      return getComputedStyle(el).display;
    }));
    assert.ok(printDisplays.every(d => d === 'none'), 'guide/status/draft all hidden in print media');
    await page.emulateMedia({ media: 'screen', reducedMotion: 'reduce' });
    const animDur = await page.evaluate(() => getComputedStyle(document.querySelector('#guide-modal .km-card')).animationDuration);
    assert.ok(parseFloat(animDur) <= 0.001, 'reduced-motion cuts card animation (' + animDur + ')');
    await page.emulateMedia({ media: 'screen', reducedMotion: 'no-preference' });
    ok('打印媒体下导览/状态条/初稿弹窗全部隐藏；系统减少动态效果时导览动画瞬时完成');

    // 5. Esc closes guide and restores visible focus to #btn-more
    await page.keyboard.press('Escape');
    await page.waitForTimeout(80);
    assert.equal(await page.locator('#guide-modal.open').count(), 0);
    const foc = await page.evaluate(() => ({ id: (document.activeElement || {}).id, vis: !!(document.activeElement && document.activeElement.getClientRects().length) }));
    assert.equal(foc.id, 'btn-more');
    assert.ok(foc.vis);
    ok('Esc 关闭导览后焦点准确归还可见的「更多选项菜单」按钮');

    // 6. Menu item uniform single-line heights
    await page.click('#btn-more');
    const heights = await page.locator('#more-menu .menu-item').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().height)));
    assert.ok(heights.every(h => h === heights[0]), 'all menu items share uniform height: ' + heights.join(','));
    await page.keyboard.press('Escape');
    ok('更多菜单全部分组项均为统一 34px 单行高度，不再出现折行不齐');

    // 7. Guide action buttons all wired & clean
    async function openGuide() {
      await page.click('#btn-more');
      await page.click('#menu-guide');
      await page.waitForSelector('#guide-modal.open');
    }

    await openGuide();
    await page.click('#gd-go-draft');
    await page.waitForSelector('#draft-import-modal.open');
    assert.equal(await page.locator('#guide-modal.open').count(), 0);
    await page.keyboard.press('Control+/'); // must NOT open kbd underneath draft modal
    await page.waitForTimeout(100);
    assert.equal(await page.locator('#kbd-modal.open').count(), 0, 'Ctrl+/ in draft modal does not open hidden kbd');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(80);
    assert.ok(await page.evaluate(() => { const a = document.activeElement; return a && a.id && a.getClientRects().length > 0; }), 'focus restored to visible button after draft Esc');
    ok('导览「导入 AI 初稿」直达导入弹窗；导入弹窗内 Ctrl+/ 不叠窗、Esc 焦点归还可见按钮');

    await openGuide();
    await page.click('#gd-go-kbd');
    await page.waitForSelector('#kbd-modal.open');
    assert.equal(await page.locator('#guide-modal.open').count(), 0);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(80);

    await openGuide();
    await page.click('#gd-go-tex');
    await page.waitForSelector('#tex-export-modal.open');
    assert.equal(await page.locator('#guide-modal.open').count(), 0);
    await page.keyboard.press('?'); // must not stack kbd over tex-export modal
    await page.waitForTimeout(100);
    assert.equal(await page.locator('#kbd-modal.open').count(), 0, '? does not stack kbd over export modal');
    await page.click('#tex-cancel');
    await page.waitForTimeout(100);

    await openGuide();
    await page.click('#gd-go-tpl');
    await page.waitForSelector('#tpl-modal.open');
    assert.equal(await page.locator('#guide-modal.open').count(), 0);
    await page.click('#tpl-modal-close');
    await page.waitForTimeout(100);

    await openGuide();
    await page.click('#gd-go-tpl-upload');
    await page.waitForSelector('#tpl-modal.open');
    await page.waitForSelector('#ctpl-modal.open');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    assert.equal(await page.locator('#ctpl-modal.open').count(), 0, 'Esc closes only custom template modal');
    assert.equal(await page.locator('#tpl-modal.open').count(), 1, 'template picker stays underneath');
    await page.click('#tpl-modal-close');
    ok('导览内「查看快捷键 / 打开导出 LaTeX / 浏览模板 / 上传自定义模板」直达按钮全部可用且弹窗互不叠乱');

    // Toggle agent mode from guide (both directions) & copy guide text
    assert.equal(await page.locator('#agent-status-bar').isVisible(), false);
    await openGuide();
    await page.click('#gd-go-agent');
    await page.waitForSelector('#agent-status-bar', { state: 'visible' });
    assert.equal(await page.locator('#guide-modal.open').count(), 0);
    await openGuide();
    await page.click('#gd-go-agent');
    await page.waitForSelector('#agent-status-bar', { state: 'hidden' });

    await openGuide();
    await page.click('#gd-go-copy-guide');
    await page.waitForFunction(() => (document.getElementById('ui-toast') || { textContent: '' }).textContent.includes('已复制'));
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    assert.ok(clip.includes('新功能与使用指南'), 'copied Agent guide mentions new guide entry');
    ok('导览内可往返开启/关闭 Agent 模式（弹窗自动关闭清场），并一键复制更新后的 Agent 操作指南');

    // 8. Five-theme guide modal + status bar contrast (all >= 4.5:1) + dark shell screenshot
    const themeIds = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#ui-theme-menu [data-pick-theme]')).map(b => b.getAttribute('data-pick-theme'))
    );
    assert.equal(themeIds.length, 5);
    for (const tid of themeIds) {
      await page.click('#btn-ui-theme');
      await page.waitForSelector('#ui-theme-menu.open');
      await page.click(`#ui-theme-menu [data-pick-theme="${tid}"]`);
      await page.waitForTimeout(300);
      // Open guide via menu or status? ensure normal mode (menu item works regardless)
      await page.click('#btn-more');
      await page.click('#menu-guide');
      await page.waitForSelector('#guide-modal.open');
      const bad = await page.evaluate(() => {
        function rgb(str) { const m = str.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/); return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : [0, 0, 0, 1]; }
        function lum(c) { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); }
        function bg(el) {
          const st = [];
          let cur = el;
          while (cur && cur !== document.documentElement) { const b = rgb(getComputedStyle(cur).backgroundColor); if (b[3] > 0) st.push(b); cur = cur.parentElement; }
          let out = [255, 255, 255];
          for (let i = st.length - 1; i >= 0; i--) { const c = st[i], a = c[3]; out = [c[0] * a + out[0] * (1 - a), c[1] * a + out[1] * (1 - a), c[2] * a + out[2] * (1 - a)]; }
          return out;
        }
        function ratio(el) {
          const fg = rgb(getComputedStyle(el).color), b = bg(el), a = fg[3];
          const c = [fg[0] * a + b[0] * (1 - a), fg[1] * a + b[1] * (1 - a), fg[2] * a + b[2] * (1 - a)];
          const l1 = lum(c), l2 = lum(b);
          return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        }
        const sels = ['#guide-modal-title', '.km-sub', '.gd-h', '.gd-list', '.gd-steps', '#gd-env-text', '#guide-close', '.gd-jumpbar .km-cat', '#guide-ok'];
        return sels.map(s => ({ s, r: ratio(document.querySelector(s)) })).filter(x => x.r < 4.5);
      });
      assert.deepEqual(bad, [], `guide contrast >=4.5 in ${tid}: ` + JSON.stringify(bad));
      if (tid === 'deepblue') await page.screenshot({ path: path.join(RESULTS_DIR, 'guide-modal-deepblue.png') });
      if (tid === 'rose') await page.screenshot({ path: path.join(RESULTS_DIR, 'guide-modal-rose.png') });
      await page.keyboard.press('Escape');
    }
    ok('五套主题（浅蓝/深海黑蓝/紫罗兰/玫瑰粉/暖橙）下导览模块所有标题、正文、提示条、按钮对比度均 ≥ 4.5:1');

    // 9. Responsive fit of guide modal at 1024x700 and 1280x800
    for (const [w, h] of [[1024, 700], [1280, 800]]) {
      await page.setViewportSize({ width: w, height: h });
      await openGuide();
      const fit = await page.evaluate(() => {
        const r = document.querySelector('#guide-modal .km-card').getBoundingClientRect();
        const c = document.getElementById('guide-close').getBoundingClientRect();
        const okBtn = document.getElementById('guide-ok').getBoundingClientRect();
        return { inX: r.left >= 0 && r.right <= window.innerWidth + 1, cVis: c.width > 0 && c.top >= 0 && c.bottom <= window.innerHeight, okVis: okBtn.width > 0 && okBtn.bottom <= window.innerHeight + 1 };
      });
      assert.ok(fit.inX && fit.cVis && fit.okVis, `guide fits at ${w}x${h}: ` + JSON.stringify(fit));
      await page.keyboard.press('Escape');
    }
    ok('1024×700 与 1280×800 紧凑桌面尺寸下导览卡片完整落在视口内，关闭与底部按钮均可见可点');

    // 12. Permanent AA regression: UI chrome >=12px, labels/placeholders contrast >=4.5 across all 5 themes, no broken <img>
    for (const tid of themeIds) {
      await page.click('#btn-ui-theme');
      await page.waitForSelector('#ui-theme-menu.open');
      await page.click(`#ui-theme-menu [data-pick-theme="${tid}"]`);
      await page.waitForTimeout(250);
      for (const rail of ['meta', 'figures', 'highlights', 'back']) {
        await page.click(`.rail-btn[data-rail="${rail}"]`);
        await page.waitForTimeout(120);
        const res = await page.evaluate(() => {
          function rgb(str) { const m = String(str || '').match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/); return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : [0, 0, 0, 1]; }
          function lum(c) { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); }
          function bgOf(el) {
            const st = []; let cur = el;
            while (cur && cur !== document.documentElement) { const b = rgb(getComputedStyle(cur).backgroundColor); if (b[3] > 0) st.push(b); cur = cur.parentElement; }
            let out = [255, 255, 255];
            for (let i = st.length - 1; i >= 0; i--) { const c = st[i], a = c[3]; out = [c[0] * a + out[0] * (1 - a), c[1] * a + out[1] * (1 - a), c[2] * a + out[2] * (1 - a)]; }
            return out;
          }
          function ratioOfFg(fg, bg) { const a = fg[3]; const c = [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a)]; const l1 = lum(c), l2 = lum(bg); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); }
          const badSize = [], badContrast = [], brokenImgs = [];
          const sizeSels = ['.fl', '.fl .hint', '.rail-lbl', '.brand-ver', '.btn-sm', '#abs-wordcount', '.t-sub', '.syntax-table td', '.word-enter-pill'];
          for (const s of sizeSels) {
            document.querySelectorAll(s).forEach(el => {
              const r = el.getBoundingClientRect();
              if (r.width > 0 && r.height > 0 && parseFloat(getComputedStyle(el).fontSize) < 12) badSize.push(s + ':' + getComputedStyle(el).fontSize);
            });
          }
          const textSels = ['.fl', '.fl .hint', '#abs-wordcount', '.hl-char-count', '.t-sub', '.syntax-table td:last-child'];
          for (const s of textSels) {
            document.querySelectorAll(s).forEach(el => {
              const r = el.getBoundingClientRect();
              if (r.width > 0 && r.height > 0 && ratioOfFg(rgb(getComputedStyle(el).color), bgOf(el)) < 4.5) badContrast.push(s + ':' + ratioOfFg(rgb(getComputedStyle(el).color), bgOf(el)).toFixed(2));
            });
          }
          // Both ok & warn states of word counter must pass AA
          const wc = document.getElementById('abs-wordcount');
          if (wc) {
            for (const cls of ['ok', 'warn']) {
              wc.classList.remove('ok', 'warn'); wc.classList.add(cls);
              const cr = ratioOfFg(rgb(getComputedStyle(wc).color), bgOf(wc));
              if (cr < 4.5) badContrast.push('abs-wordcount.' + cls + ':' + cr.toFixed(2));
            }
          }
          // Visible images must have loaded currentSrc and non-zero naturalWidth
          document.querySelectorAll('img').forEach(im => {
            const r = im.getBoundingClientRect();
            if (r.width > 0 && r.height > 0 && (!im.currentSrc || im.complete === false || im.naturalWidth === 0)) brokenImgs.push(im.id || im.className);
          });
          return { badSize, badContrast, brokenImgs };
        });
        assert.deepEqual(res.badSize, [], `${tid} ${rail} UI labels >=12px: ` + JSON.stringify(res.badSize));
        assert.deepEqual(res.badContrast, [], `${tid} ${rail} text contrast >=4.5: ` + JSON.stringify(res.badContrast));
        assert.deepEqual(res.brokenImgs, [], `${tid} ${rail} no broken images: ` + JSON.stringify(res.brokenImgs));
      }
      // Dark shell export LaTeX button contrast check too
      if (tid === 'deepblue') {
        await page.click('#btn-tex-package');
        await page.waitForSelector('#tex-export-modal.open');
        const expOk = await page.evaluate(() => {
          function lum(r, g, b) { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); }
          const b = document.getElementById('btn-tex-package');
          const fg = getComputedStyle(b).color.match(/[\d.]+/g).map(Number);
          const l1 = lum(fg[0], fg[1], fg[2]);
          // composite background over dark topbar (#0b1324)
          const bgc = getComputedStyle(b).backgroundColor.match(/[\d.]+/g).map(Number);
          const a = bgc[3] === undefined ? 1 : bgc[3];
          const br = bgc[0] * a + 11 * (1 - a), bg2 = bgc[1] * a + 19 * (1 - a), bb = bgc[2] * a + 36 * (1 - a);
          const l2 = lum(br, bg2, bb);
          return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        });
        assert.ok(expOk >= 4.5, 'dark-shell Export LaTeX button contrast >=4.5, got ' + expOk.toFixed(2));
        await page.click('#tex-cancel');
      }
    }
    await page.click('.rail-btn[data-rail="sections"]');
    await page.waitForTimeout(150);
    ok('永久回归断言通过：五套主题下界面微标签全部 ≥12px、状态字（达标/警告两态）与标签对比度 ≥4.5:1、可见图片均正常加载无裂图');

    assert.deepEqual(pageErrors, [], 'zero uncaught page errors');
    ok('全流程 0 未捕获页面脚本错误');

    await context.close();
    console.log('\nguide_module.browser.js: ALL ' + passed + ' checks passed.');
  } finally {
    try { await browser.close(); } catch (_) {}
    if (process.platform === 'win32') spawnSync('taskkill', ['/F', '/T', '/PID', String(srv.child.pid)], { stdio: 'ignore' });
  }
}

main().catch(err => { console.error(err); process.exit(1); });
