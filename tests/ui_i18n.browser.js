const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright-core');

const REPO = path.resolve(__dirname, '..');
const KATEX_DIST = path.join(REPO, 'node_modules', 'katex', 'dist');
const SHOT_DIR = path.join(REPO, 'test-results', 'i18n-shots');

async function startServer() {
  return new Promise((resolve, reject) => {
    const srv = spawn(process.execPath, [path.join(REPO, 'scripts', 'local_compile_server.js'), '--port', '0', '--no-browser'], { cwd: REPO });
    let buf = '';
    const timer = setTimeout(() => { try { srv.kill(); } catch (_) {} reject(new Error('compile server start timeout')); }, 20000);
    srv.stdout.on('data', (d) => {
      buf += d.toString();
      const m = buf.match(/LOCAL_COMPILE_SERVER_READY (\{.*\})/);
      if (m) {
        clearTimeout(timer);
        const info = JSON.parse(m[1]);
        resolve({ proc: srv, url: info.url });
      }
    });
  });
}

(async () => {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const srv = await startServer();
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const page = await context.newPage();
    await page.route('**/*', (route) => {
      const u = route.request().url();
      if (u.includes('/KaTeX/0.16.9/')) {
        const rel = decodeURIComponent(u.split('/KaTeX/0.16.9/')[1].split('?')[0]);
        const fp = path.join(KATEX_DIST, rel);
        if (fs.existsSync(fp)) return route.fulfill({ path: fp });
      }
      route.continue();
    });

    // 1. Boot directly with ?lang=en
    // 0. Entry gate translated with ?lang=en, click Enter Editor to enter
    await page.goto(srv.url + 'index.html?lang=en', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__i18n && window.__i18n.get() === 'en', { timeout: 15000 });
    await page.waitForTimeout(400);
    assert.ok((await page.locator('#entry-enter-btn').innerText()).includes('Enter Editor'), 'gate CTA translated');
    await page.screenshot({ path: path.join(SHOT_DIR, 'en-gate.png') });
    await page.click('#entry-enter-btn');
    await page.waitForTimeout(600);

    // Manuscript snapshot before toggling
    const beforeData = await page.evaluate(() => JSON.stringify(window.eval('data.sections')));

    // Check rail labels fit inside 56px rail without horizontal overflow
    const railFit = await page.evaluate(() => {
      return [...document.querySelectorAll('.rail-lbl')].map((el) => {
        const r = el.getBoundingClientRect();
        const rail = document.querySelector('.rail').getBoundingClientRect();
        return { text: el.textContent, left: r.left, right: r.right, railLeft: rail.left, railRight: rail.right, w: r.width, parentW: el.parentElement.getBoundingClientRect().width };
      });
    });
    for (const r of railFit) {
      assert.ok(r.w <= r.parentW + 2, `rail label "${r.text}" overflows button: w=${r.w} parentW=${r.parentW}`);
      assert.ok(r.left >= r.railLeft - 1 && r.right <= r.railRight + 1, `rail label "${r.text}" outside rail bounds`);
    }

    // Check topbar buttons don't wrap onto multiple lines / push outside topbar
    const barInfo = await page.evaluate(() => {
      const bar = document.querySelector('.app-topbar').getBoundingClientRect();
      return [...document.querySelectorAll('.app-topbar .tb-right .btn')].map((b) => {
        const r = b.getBoundingClientRect();
        return { id: b.id, top: r.top, bottom: r.bottom, barTop: bar.top, barBottom: bar.bottom, h: r.height };
      });
    });
    for (const b of barInfo) {
      assert.ok(b.top >= b.barTop - 2 && b.bottom <= b.barBottom + 2, `topbar button ${b.id} extends outside topbar height`);
    }

    await page.screenshot({ path: path.join(SHOT_DIR, 'en-main.png') });

    // Open template modal in English
    await page.click('#btn-tpl-pill');
    await page.waitForSelector('#tpl-modal.open');
    await page.waitForTimeout(500);
    for (const tab of ['elsevier', 'wiley', 'acs', 'custom']) {
      const sel = tab === 'custom' ? '#pub-tab-custom' : `#pub-seg button[data-pub="${tab}"]`;
      if (await page.locator(sel).count()) {
        await page.click(sel);
        await page.waitForTimeout(300);
      }
    }
    const modalInfo = await page.evaluate(() => {
      const m = document.getElementById('tpl-modal');
      return {
        h2: m.querySelector('h2').textContent,
        txt: m.innerText,
        railOverflow: [...m.querySelectorAll('.btn')].filter((b) => b.scrollWidth > b.clientWidth + 2).map((b) => b.textContent)
      };
    });
    assert.equal(modalInfo.h2, 'Choose Journal Template');
    assert.ok(!modalInfo.txt.includes('上传 / 管理自定义模板'), 'custom upload button translated in modal');
    assert.ok(!modalInfo.txt.includes('选择期刊模板'), 'no leftover Chinese modal title');
    assert.deepEqual(modalInfo.railOverflow, [], 'no overflowing buttons in template modal');
    await page.screenshot({ path: path.join(SHOT_DIR, 'en-template-modal.png') });

    await page.click('#tpl-modal-close');
    await page.waitForTimeout(250);

    // Switch back to zh, then reload without ?lang= -> should persist zh
    await page.click('#btn-ui-lang');
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.__i18n.get()), 'zh');
    await page.goto(srv.url + 'index.html?agent=1', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__i18n && window.__i18n.get() === 'zh', { timeout: 15000 });
    assert.equal(await page.locator('.rail-btn[data-rail="sections"] .rail-lbl').textContent(), '正文', 'zh persists after reload');

    // Switch to en and reload -> persists en
    await page.click('#btn-ui-lang');
    await page.waitForTimeout(150);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__i18n && window.__i18n.get() === 'en', { timeout: 15000 });
    assert.equal(await page.locator('.rail-btn[data-rail="sections"] .rail-lbl').textContent(), 'Text', 'en persists after reload');

    // Manuscript unchanged
    const afterData = await page.evaluate(() => JSON.stringify(window.eval('data.sections')));
    assert.equal(afterData, beforeData, 'manuscript sections unchanged');

    console.log('UI I18N BROWSER TEST PASSED. Shots saved to', SHOT_DIR);
  } finally {
    await browser.close();
    try { process.kill(srv.proc.pid); } catch (_) {}
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
