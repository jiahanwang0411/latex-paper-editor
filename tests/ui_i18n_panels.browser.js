const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright-core');

const REPO = path.resolve(__dirname, '..');
const KATEX_DIST = path.join(REPO, 'node_modules', 'katex', 'dist');

async function startServer() {
  return new Promise((resolve, reject) => {
    const srv = spawn(process.execPath, [path.join(REPO, 'scripts', 'local_compile_server.js'), '--port', '0', '--no-browser'], { cwd: REPO });
    let buf = '';
    const timer = setTimeout(() => { try { srv.kill(); } catch (_) {} reject(new Error('server timeout')); }, 20000);
    srv.stdout.on('data', (d) => {
      buf += d.toString();
      const m = buf.match(/LOCAL_COMPILE_SERVER_READY (\{.*\})/);
      if (m) {
        clearTimeout(timer);
        resolve({ proc: srv, url: JSON.parse(m[1]).url });
      }
    });
  });
}

function leftoverCjk(page, selector) {
  return page.evaluate((sel) => {
    const set = new Set();
    document.querySelectorAll(sel).forEach((root) => {
      if (!root) return;
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = walk.nextNode())) {
        const p = n.parentElement;
        if (!p || p.closest('script,style,textarea,[contenteditable="true"],#sec-list')) continue;
        const t = n.nodeValue.trim();
        if (t && /[一-鿿]/.test(t)) set.add(t);
      }
    });
    return [...set];
  }, selector);
}

(async () => {
  const srv = await startServer();
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.route('**/*', (route) => {
      const u = route.request().url();
      if (u.includes('/KaTeX/0.16.9/')) {
        const rel = decodeURIComponent(u.split('/KaTeX/0.16.9/')[1].split('?')[0]);
        const fp = path.join(KATEX_DIST, rel);
        if (fs.existsSync(fp)) return route.fulfill({ path: fp });
      }
      if (u.includes('cdnjs.cloudflare.com')) return route.fulfill({ status: 200, body: '' });
      route.continue();
    });

    await page.goto(srv.url + 'index.html?agent=1&lang=en', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__i18n && window.__i18n.get() === 'en', { timeout: 15000 });
    await page.waitForTimeout(900);
    const beforeData = await page.evaluate(() => JSON.stringify(window.eval('data.sections')));

    // 1. All 6 sidebar panels have no leftover Chinese chrome labels
    for (const rail of ['meta', 'sections', 'figures', 'tables', 'highlights', 'back']) {
      await page.evaluate((r) => document.querySelector('.rail-btn[data-rail="' + r + '"]').click(), rail);
      await page.waitForTimeout(250);
      const left = await leftoverCjk(page, '.sidebar');
      assert.deepEqual(left, [], 'sidebar panel ' + rail + ' has leftover Chinese: ' + JSON.stringify(left.slice(0, 5)));
    }

    // 2. Main modals translated with zero CJK except file names / paths
    const modalChecks = [
      ['menu-draft-import', '#draft-import-modal'],
      ['btn-tex-package', '#tex-export-modal'],
      ['menu-shortcuts', '#kbd-modal'],
      ['menu-guide', '#guide-modal']
    ];
    for (const [trg, sel] of modalChecks) {
      await page.evaluate((t) => document.getElementById(t)?.click(), trg);
      await page.waitForTimeout(500);
      const left = await leftoverCjk(page, sel);
      const unexpected = left.filter((s) => !s.includes('.bat') && !/^[A-Za-z]:\\/.test(s) && s !== '中文');
      assert.deepEqual(unexpected, [], 'modal ' + sel + ' unexpected Chinese strings: ' + JSON.stringify(unexpected.slice(0, 5)));
      await page.evaluate((s) => document.querySelectorAll(s).forEach((m) => m.classList.remove('open')), sel);
    }

    // 3. Preflight numeric lines read cleanly in English
    await page.evaluate(() => document.getElementById('btn-tex-package').click());
    await page.waitForTimeout(800);
    const preText = await page.locator('#tex-preflight-summary').innerText();
    assert.ok(preText.includes('Figures:'), 'preflight shows Figures label in English');
    assert.ok(!preText.includes('个'), 'no Chinese classifier 个 left in preflight');
    await page.evaluate(() => document.getElementById('tex-export-modal').classList.remove('open'));

    // 4. Switching back to zh restores Chinese sidebar labels and preserves manuscript
    await page.evaluate(() => window.__i18n.set('zh'));
    await page.waitForTimeout(200);
    const secBtnText = await page.evaluate(() => document.getElementById('btn-add-sec').textContent);
    assert.ok(secBtnText.includes('新建章节') || secBtnText.includes('节'), 'add-section button restored to Chinese');
    const afterData = await page.evaluate(() => JSON.stringify(window.eval('data.sections')));
    assert.equal(afterData, beforeData, 'manuscript data unchanged after full language round-trip');

    console.log('UI I18N PANELS BROWSER TEST PASSED');
  } finally {
    await browser.close();
    try { process.kill(srv.proc.pid); } catch (_) {}
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
