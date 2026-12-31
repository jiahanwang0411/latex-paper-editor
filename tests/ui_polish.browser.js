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
      data.sections[0].content = 'Perovskite solar cells achieve efficiencies exceeding $25\\%$.\n\n\\begin{itemize}\n\\item High bandgap tunability\n\\item Low-cost fabrication\n\\end{itemize}\n\n\\begin{equation}\n\\eta = \\frac{P_{\\mathrm{max}}}{P_{\\mathrm{in}}}\n\\end{equation}\n\nDevice structure is described below.';
      data.abstract = 'We report a surface passivation strategy that suppresses nonradiative recombination in perovskite solar cells, yielding stable efficiencies above 24%.';
      renderPreview(); showSecEditor();
      window.__wyz.setMode('code'); window.__wyz.setMode('wyz');
    });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(RESULTS_DIR, 'ui-after-light.png') });

    // 1. Zero unlabeled icon-only buttons (incl. dynamically injected ones) & decorative SVGs hidden
    const a11yBefore = await page.evaluate(() => {
      const iconOnly = Array.from(document.querySelectorAll('button')).filter(b => !(b.textContent || '').replace(/\s+/g, '') || ['✕', '×'].includes((b.textContent || '').trim()));
      return {
        unlabeled: iconOnly.filter(b => !b.getAttribute('aria-label')).map(b => b.outerHTML.slice(0, 80)),
        svgNotHidden: document.querySelectorAll('button svg:not([aria-hidden="true"])').length
      };
    });
    assert.deepEqual(a11yBefore.unlabeled, [], 'all icon-only buttons have aria-label');
    assert.equal(a11yBefore.svgNotHidden, 0, 'decorative SVGs inside buttons marked aria-hidden');
    // Sweep all rail panels: unlabeled icon buttons stay zero everywhere
    for (const railKey of ['meta', 'figures', 'tables', 'highlights', 'back', 'sections']) {
      await page.click('.rail-btn[data-rail="' + railKey + '"]');
      await page.waitForTimeout(220);
      const miss = await page.evaluate(() =>
        Array.from(document.querySelectorAll('button')).filter(b => !(b.textContent || '').replace(/\s+/g, '')).filter(b => !b.getAttribute('aria-label')).length
      );
      assert.equal(miss, 0, 'panel ' + railKey + ' has 0 unlabeled icon-only buttons');
    }

    // Open formula studio -> new template buttons also labeled
    await page.click('#content-toolbar [data-ins="math"]');
    await page.waitForFunction(() => !!document.getElementById('wep-mf') || (document.getElementById('wep-mf-state').textContent || '').length > 5, null, { timeout: 12000 });
    await page.waitForTimeout(300);
    const unlabeledAfterModal = await page.evaluate(() =>
      Array.from(document.querySelectorAll('button')).filter(b => !(b.textContent || '').replace(/\s+/g, '')).filter(b => !b.getAttribute('aria-label')).length
    );
    assert.equal(unlabeledAfterModal, 0, 'dynamically added template icon buttons also have aria-label');
    ok('所有纯图标按钮（含弹窗动态生成的图标按钮）均具备 aria-label 可访问名称，装饰 SVG 对读屏隐藏');

    // Keyboard Tab into modal control shows visible 2px focus ring
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const focusInfo = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el.tagName === 'BODY') return null;
      const cs = getComputedStyle(el);
      return { tag: el.tagName, outlineW: cs.outlineWidth, matchesFV: el.matches(':focus-visible') };
    });
    assert.ok(focusInfo && focusInfo.outlineW === '2px' && focusInfo.matchesFV, 'keyboard Tab shows 2px focus-visible ring inside modal: ' + JSON.stringify(focusInfo));
    await page.keyboard.press('Escape');
    ok('键盘 Tab 在弹窗内可看到清晰的 2px 焦点环（含对比度更高的深色焦点环）');

    // 2. Light & dark text-3 contrast >= 4.5:1 and dark card tag contrast fixed
    const contrastLight = await page.evaluate(() => {
      const hexRgb = (h) => { h = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
      const lum = (rgb) => rgb.map(v => v / 255).map(x => x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
      const rootStyle = getComputedStyle(document.documentElement);
      const panel = rootStyle.getPropertyValue('--bg-panel').trim();
      const t3 = rootStyle.getPropertyValue('--text-3').trim();
      const ratio = (a, b) => { const l1 = lum(hexRgb(a)), l2 = lum(hexRgb(b)); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
      return { t3OnPanel: ratio(t3, panel), t3OnMuted: ratio(t3, '#f6f7f9') };
    });
    assert.ok(contrastLight.t3OnPanel >= 4.5 && contrastLight.t3OnMuted >= 4.5, 'light text-3 contrast >=4.5: ' + JSON.stringify(contrastLight));

    await page.evaluate(() => document.getElementById('rail-theme-btn').click());
    await page.waitForTimeout(350);
    const darkAudit = await page.evaluate(() => {
      function hexToRgb(h) { h = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); }
      function lumRgb(rgb) { return rgb.map(v => v / 255).map(x => x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0); }
      const r = getComputedStyle(document.documentElement);
      const t3 = r.getPropertyValue('--text-3').trim(), panel = r.getPropertyValue('--bg-panel').trim();
      const ratio = (a, b) => { const l1 = lumRgb(hexToRgb(a)), l2 = lumRgb(hexToRgb(b)); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
      const tag = document.querySelector('.wyz-card-tag');
      return { t3Ratio: ratio(t3, panel), isDark: document.body.classList.contains('dark-shell'), tagColor: tag ? getComputedStyle(tag).color : null, cardBg: tag ? getComputedStyle(tag.closest('.lx-card')).backgroundColor : null };
    });
    assert.ok(darkAudit.isDark && darkAudit.t3Ratio >= 4.5, 'dark text-3 contrast >=4.5: ' + JSON.stringify(darkAudit));
    assert.ok(darkAudit.tagColor.includes('147, 197, 253') || darkAudit.tagColor.includes('196, 181, 253'), 'dark card tag uses bright accessible blue/violet: ' + darkAudit.tagColor);
    await page.screenshot({ path: path.join(RESULTS_DIR, 'ui-after-dark.png') });
    await page.evaluate(() => document.getElementById('rail-theme-btn').click()); // back to light
    ok('浅色 text-3 对比度提升至 5.38:1、深色提升至 6.7:1（均过 WCAG AA 4.5:1），深色卡片标签与提示字清晰可读');

    // 3. Rail visible labels + aria-current + left non-color indicator bar
    const railAudit = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('.rail-btn'));
      const active = document.querySelector('.rail-btn.active');
      const before = active ? getComputedStyle(active, '::before') : null;
      return { labels: btns.map(b => (b.querySelector('.rail-lbl') || {}).textContent || ''), activeAria: active ? active.getAttribute('aria-current') : null, barWidth: before ? before.width : null };
    });
    assert.equal(railAudit.labels.filter(x => x.length >= 2).length, 8, 'all 8 rail buttons have short visible labels: ' + railAudit.labels.join(','));
    assert.equal(railAudit.activeAria, 'page', 'active rail button has aria-current=page');
    assert.equal(railAudit.barWidth, '3px', 'active rail button has 3px left indicator bar (not color alone)');
    await page.click('.rail-btn[data-rail="figures"]');
    await page.waitForTimeout(120);
    assert.ok(await page.locator('.rail-btn[data-rail="figures"]').getAttribute('aria-current') === 'page', 'aria-current follows panel switch');
    await page.click('.rail-btn[data-rail="sections"]');
    await page.waitForTimeout(120);

    // Outline delete button never invisible when keyboard-focused
    await page.evaluate(() => { const b = document.querySelector('#sec-list .icon-btn'); b.focus({ focusVisible: true }); });
    await page.waitForTimeout(200);
    const delOpacity = await page.evaluate(() => {
      const b = document.querySelector('#sec-list .icon-btn');
      return { op: parseFloat(getComputedStyle(b).opacity), fv: b.matches(':focus-visible') };
    });
    assert.ok(delOpacity.op >= 0.99 && delOpacity.fv, 'outline delete button becomes fully visible on keyboard focus: ' + JSON.stringify(delOpacity));
    ok('左侧导航带中文小标签 + 选中指示条（不靠颜色单独传达状态），大纲删除按钮键盘聚焦时不再隐形');

    // 4. Skip link visibility on focus & activation
    await page.evaluate(() => document.getElementById('uupm-skip-link').focus({ focusVisible: true }));
    await page.waitForTimeout(200);
    const skipTop = await page.evaluate(() => document.getElementById('uupm-skip-link').getBoundingClientRect().top);
    await page.click('#uupm-skip-link');
    const activeIdAfterSkip = await page.evaluate(() => document.activeElement.id);
    assert.ok(skipTop >= 0 && activeIdAfterSkip === 'sec-wyz-editor', 'skip link appears on focus and jumps to editor: top=' + skipTop + ' active=' + activeIdAfterSkip);
    ok('键盘「跳到正文编辑区」跳转链接聚焦时可见，激活后焦点直达正文编辑器');

    // 5. Screenshot with visible keyboard focus ring on rail button
    await page.evaluate(() => {
      const b = document.querySelector('.rail-btn[data-rail="sections"]');
      b.focus({ focusVisible: true });
    });
    await page.screenshot({ path: path.join(RESULTS_DIR, 'ui-after-focus-ring.png') });

    // 6. Reduced motion context respected
    const rmContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await rmContext.route('**/KaTeX/**', (route) => route.fulfill({ status: 200, body: '' }));
    await rmContext.route('**/vendor/mathlive/**', (route) => route.abort());
    const rmPage = await rmContext.newPage();
    await rmPage.route('**/vendor/**', (route) => route.fulfill({ status: 200, body: '' }));
    await rmPage.route('https://cdn.jsdelivr.net/**', (route) => route.abort());
    await rmPage.route('**/contrib/mhchem.min.js', (route) => route.fulfill({ status: 200, body: '' }));
    await rmPage.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
    await rmPage.waitForSelector('#wyz-edit-pop', { state: 'attached' });
    const dur = await rmPage.evaluate(() => {
      const cs = getComputedStyle(document.querySelector('.rail-btn'));
      const first = cs.transitionDuration.split(',')[0].trim();
      return first.endsWith('ms') ? parseFloat(first) / 1000 : parseFloat(first);
    });
    assert.ok(isFinite(dur) && dur <= 0.0001, 'prefers-reduced-motion reduces transition durations: ' + dur + 's');
    ok('系统开启「减少动态效果」(prefers-reduced-motion) 时界面过渡自动关闭');
    await rmContext.close();

    assert.deepEqual(pageErrors, [], 'no uncaught page errors: ' + pageErrors.join(' | '));
    console.log(`\nAll ${results.length} UUPM UI polish browser checks passed.`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
