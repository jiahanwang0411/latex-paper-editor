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
const SHOTS_DIR = path.join(RESULTS_DIR, 'ux-shots');
fs.mkdirSync(RESULTS_DIR, { recursive: true });
fs.mkdirSync(SHOTS_DIR, { recursive: true });

const PNG_A = Buffer.from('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', 'base64');
const PNG_B = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAoAAAAGQCAIAAACxkUZyAAAIkElEQVR4nO3cvXEVVxiAYcEoYkjcgAtw7BrcB404cCP04RocU4AbIPGQygEeRh68WEJ79z0/zxOD9hslr87ee75XDw8PdwDAtV5f/DwAQIABoOEEDAABAQaAgAADQECAASAgwAAQEGAACAgwAAQEGAACAgwAAQEGgIAAA0BAgAEgIMAAEBBgAAgIMAAEBBgAAgIMAAEBBoCAAANAQIABICDAABAQYAAICDAABAQYAAICDAABAQaAgAADQOD+LvLHhz+rRwPAYz//9OPd5ZyAAWCnE3D4RwcA5K9jnYABICDAABAQYAAICDAABAQYAAICDAABAQaAgAADQECAASAgwAAQEGAACAgwAAQEGAACAgwAAQEGgIAAA0BAgAEgIMAAEBBgAAgIMAAEBBgAAgIMAAEBBoCAAANAQIABICDAABAQYAAICDAABAQYAAICDAABAQaAgAADQECAASAgwAAQEGAACAgwAAQEGAACAgwAAQEGgIAAA0BAgAEgIMAAEBBgAAgIMAAEBBgAAgIMAAEBBoCAAANAQIABICDAABAQYAAICDAABAQYAAICDAABAQaAgAADQECAASAgwAAQEGAACAgwAAQEGAACAgwAAQEGgIAAA0BAgAEgIMAAEBBgAAgIMAAEBBgAAgIMAAEBBoCAAANAQIABICDAABAQYAAICDAABAQYAAICDAABAQaAgAADQECAASAgwAAQEGAACAgwAAQEGAACAgwAAQEGgMB98VDg0Kf3b7/923nz7i+/PliAAMME0T36x2IM8xJgmCa9R/9dhmFGAgzzdffopykxTMSXsGDu+l7zk4HTOQHDdS4IpJfSMAsnYLjIlcdTR2EYnwDDmkXUYBicAMOyLdRgGJkAw8oV1GAYlgDD4v0bYQbgawIM65dvnEmALwQYtmjeaPMAAgy71G7MqWBbAgwAAQGGjQ6aI88GuxFg2Ktw408ImxBgAAgIMAAEBBi2e7s7y5ywNgEGgIAAw47HyrmmhSUJMAAEBBgAAgIMAAEBhk0/Up1xZliJAANAQIABICDAABAQYAAICDAABAQYAAICDAABAQaAgAADQECAASAgwHCCN+/+mu73OOPMsBIBBoCAAANAQIABICDAsONHqnNNC0sSYAAICDBsd6ycZU5YmwADQECAASAgwLDX293xJ4RNCDBsVLiRZ4PdCDAABAQYdjlojjkVbEuAYYvajTYPIMBwK+M0b5xJgC8EGBYv3wgzAF8TYFi5f+oLwxJgWLaC6gsjE2BYs4XqC4MTYFiwiOoL47uvB4CNfO7ip/dvb/0IYHxOwHC12zVSfWEiTsAQ+FLKU07DugszEmCY+KW09MK8BBh6jzv6vzEWXViDAMNY9BU24UtYABAQYAAICDAABAQYAAICDAABAQaAgAADQECAASAgwAAQEGAACAgwAAQEGAACAgwAAQEGgIAAA0BAgAEgIMAAEBBgAAgIMAAEBBgAAgIMAAEBBoCAAANAQIABICDAABAQYAAICDAABAQYAAICDAABAQaAgAADQECAASAgwAAQEGAACAgwAAQEGAACAgwAAQEGgIAAA0BAgAEgIMAAEBBgAAgIMAAEBBgAAgIMAAEBBoCAAANAQIABICDAABAQYAAICDAABAQYAAICDAABAQaAgAADQGDKAP/w+2/1CADwIvd3czpq8Mdffr18FgDYJsBHhBmAKawW4CPCDMBQdgnwEWEGIDFlgI8+6D3xy1mPf5TPlQE43ZQBvjjMYgzA6ZYK8AVh9soagFNsEeAjwgxAZesAPyXMJ76+PnoEABsS4Oti/JgwA2xOgMf99vVTHg3ApAT4BMIMwHMJ8A0JMwBHBDhgkQgAAjwQi0QA9iHAE3BfGWA9AjwxYQaYlwAvyCIRgPEJ8OIsEgEYkwBvxLUogHEIMMIMEBBgDjkxA9yOAPNsFokAvJwAcxqLRACeToC5OfeVAb4mwGSEGdiZADMci0SAHQgwQ7NIBFiVADMN16KAlQgw0xNmYEYCzLKEGRiZALMdi0SAEQgw/MMiEeBKAgz/w31l4BYEGL6TMAMvIcBwMotEgKcQYLghi0SAIwIMF3EtCnhMgCEmzLAnAYZBCTOsTYBhMhaJwBoEGBZhkQjMRYBhce4rw5gEGDYlzNASYOBfLBKBawgwcMgiEbgdAQaexLUoOJcAAy8izPB9BBi4CWGGbxNg4FIWicBnAgwMwSIRdiPAwNDcV2ZVAgxMSZiZnQADS7FIhFkIMLAsi0QYmQADW3AtitEIMLA1YaYiwAD/QZi5NQEGeAaLRDiLAAOcwCIRnkuAAW7IfWWOCDBAQJgRYICBWCSyDwEGGJRFImsTYIAJuBa1HgEGmJgwz0uAARYkzOMTYICNWCQyDgEGwCIRAQZgJO4r344TMADPJswvJ8AAnMYikacTYABmWiSyDAEGYIVvX09HgAHIfNw4zAIMwHA+bhDm1/UAAPDSMM9IgAEgIMAAEBBgAAgIMAAEBBgAAgIMAAEBBoCAAANAQIABICDAABAQYAAICDAABAQYAAICDAABAQaAgAADQECAASAgwAAQEGAACAgwAAQEGAACAgwAAQEGgIAAA0BAgAEgIMAAEBBgAAgIMAAEBBgAAgIMAAEBBoCAAANAQIABICDAABAQYAAICDAABAQYAAICDAABAQaAgAADQECAASAgwAAQEGAACAgwAATu71J/fPizHQAAEk7AABB49fDwUDwXALbmBAwAAQEGgIAAA0BAgAEgIMAAEBBgAAgIMAAEBBgAAgIMAAEBBoCAAANAQIABICDAABAQYAAICDAABAQYAAICDAABAQaAgAADQECAASAgwAAQEGAACAgwAAQEGAACAgwAAQEGgIAAA0BAgAEgIMAAEBBgAAgIMAAEBBgAAgIMAAEBBoCAAANAQIABICDAABAQYAC4u97f23FBzETLQTgAAAAASUVORK5CYII=', 'base64');

function startServer() {
  const html = fs.readFileSync(path.join(REPO_ROOT, 'index.html'));
  const server = http.createServer((req, res) => {
    if (req.url === '/' || req.url.startsWith('/index.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    } else if (req.url.split('?')[0].startsWith('/vendor/')) {
      const fp = path.join(REPO_ROOT, req.url.split('?')[0]);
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
  for (const fn of candidates) {
    try { return await fn(); } catch (_) {}
  }
  throw new Error('Could not launch Edge or Chrome');
}

async function main() {
  const server = await startServer();
  const baseUrl = `http://127.0.0.1:${server.address().port}/`;
  const browser = await launchBrowser();
  const results = [];
  function ok(name) { results.push(name); console.log('  PASS  ' + name); }

  try {
    const context = await browser.newContext({
      viewport: { width: 1600, height: 1000 },
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    await context.route('**/KaTeX/**', (route) => {
      const u = new URL(route.request().url());
      const idx = u.pathname.indexOf('/KaTeX/0.16.9/');
      const rel = idx !== -1 ? u.pathname.slice(idx + '/KaTeX/0.16.9/'.length) : '';
      let fp = rel === 'katex.min.js' ? path.join(KATEX_DIST, 'katex.min.js')
        : rel === 'katex.min.css' ? path.join(KATEX_DIST, 'katex.min.css') : path.join(KATEX_DIST, rel);
      if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
        const ct = fp.endsWith('.js') ? 'application/javascript' : fp.endsWith('.css') ? 'text/css' : 'font/woff2';
        route.fulfill({ status: 200, contentType: ct, body: fs.readFileSync(fp) });
      } else route.fulfill({ status: 404, body: '' });
    });

    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));
    page.on('dialog', (d) => d.accept());

    await gotoApp(page, baseUrl, { waitUntil: 'load' });
    await page.waitForSelector('#page-wrapper .page');
    // Legacy LaTeX-source suites run in explicit code mode; WYZ mode covered by wyz.browser.js
    await page.click('[data-sec-mode="code"]');

    // ── 1. Free pane resizing (breaks old 640px clamp & CSS !important lock) ──
    const w0 = await page.locator('#sidebar').evaluate(el => el.getBoundingClientRect().width);
    assert.ok(Math.abs(w0 - 420) < 2, `default sidebar width ~420, got ${w0}`);
    const rz = await page.locator('#sidebar-resizer').boundingBox();
    await page.mouse.move(rz.x + rz.width / 2, rz.y + 200);
    await page.mouse.down();
    await page.mouse.move(rz.x + 480, rz.y + 200, { steps: 12 });
    await page.mouse.up();
    const wDrag = await page.locator('#sidebar').evaluate(el => el.getBoundingClientRect().width);
    assert.ok(wDrag > 860 && wDrag < 930, `sidebar resized freely to ~900px, got ${wDrag}`);

    await reloadApp(page, { waitUntil: 'load' });
    await page.waitForSelector('#page-wrapper .page');
    const wPersist = await page.locator('#sidebar').evaluate(el => el.getBoundingClientRect().width);
    assert.ok(Math.abs(wPersist - wDrag) < 2, `custom width persisted after reload (${wPersist} vs ${wDrag})`);

    await page.locator('#sidebar-resizer').dblclick();
    const wReset = await page.locator('#sidebar').evaluate(el => el.getBoundingClientRect().width);
    assert.ok(Math.abs(wReset - 420) < 2, `double click resets width to 420, got ${wReset}`);

    // Keyboard nudge on separator
    await page.locator('#sidebar-resizer').focus();
    await page.keyboard.press('ArrowRight');
    assert.ok(Math.abs(await page.locator('#sidebar').evaluate(el => el.getBoundingClientRect().width) - 444) < 2);

    // Collapse left sidebar & re-open via rail icon
    await page.click('#btn-collapse-sidebar');
    assert.equal(await page.locator('#sidebar').isVisible(), false, 'left sidebar collapses');
    await page.click('.rail-btn[data-rail="sections"]');
    assert.equal(await page.locator('#sidebar').isVisible(), true, 'rail icon re-opens sidebar');

    // Collapse preview (full-width editing) and restore
    await page.click('#btn-collapse-preview');
    assert.equal(await page.locator('#preview-area').isVisible(), false, 'preview can be hidden for full-width editing');
    await page.click('#btn-more');
    await page.click('#menu-toggle-preview');
    assert.equal(await page.locator('#preview-area').isVisible(), true, 'preview restored via menu');
    ok('两侧宽度自由拖拽（>900px 不受旧上限限制）、记忆持久化、双击复位、左右栏折叠与恢复');

    // ── 2. Word-like text input behaviors ──
    await page.click('#sec-list .sec-btn >> nth=0');
    await page.click('#inp-sec-content');
    await page.keyboard.press('Control+A');
    await page.keyboard.type('First paragraph text.');
    await page.keyboard.press('Enter');
    let secVal = await page.inputValue('#inp-sec-content');
    assert.ok(secVal.endsWith('First paragraph text.\n\n'), 'Enter creates a LaTeX blank-line paragraph break');
    await page.keyboard.type('Second para');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('soft break');
    secVal = await page.inputValue('#inp-sec-content');
    assert.ok(secVal.includes('Second para\nsoft break'), 'Shift+Enter inserts soft single newline');
    assert.equal(await page.locator('#page-wrapper .p-body[data-sec-id]').nth(1).locator('p').count() > 0, true);

    // Ctrl+B wraps selection in \textbf{} and Ctrl+Z undo works for toolbar insertion
    await page.click('#content-toolbar [data-ins="cite"]');
    let vAfterCite = await page.inputValue('#inp-sec-content');
    assert.ok(vAfterCite.includes('\\cite{'));
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(120);
    const vAfterUndo = await page.inputValue('#inp-sec-content');
    assert.ok(!vAfterUndo.includes('\\cite{'), `Ctrl+Z undoes toolbar snippet insertion (${vAfterUndo.slice(-40)})`);

    // Ctrl+F find & replace inside editor (native browser find does not search textareas)
    await page.keyboard.press('Control+f');
    assert.equal(await page.locator('#sec-find-bar').isVisible(), true);
    await page.fill('#sec-find-bar .find-q', 'soft');
    await page.click('#sec-find-bar .f-toggle-r');
    await page.fill('#sec-find-bar .find-r', 'hard');
    await page.click('#sec-find-bar .f-rep-all');
    assert.ok((await page.inputValue('#inp-sec-content')).includes('hard break'));
    await page.click('#sec-find-bar .f-close');

    // Paste Word HTML -> LaTeX inline formatting & paragraph breaks
    await page.evaluate(() => {
      const ta = document.getElementById('inp-sec-content');
      ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
      const dt = new DataTransfer();
      dt.setData('text/html', '<p class="MsoNormal">Pasted <b>bold</b> and <i>italic</i> from Word.</p><p>Water H<sub>2</sub>O</p>');
      dt.setData('text/plain', 'Pasted bold and italic from Word.\nWater H2O');
      ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    secVal = await page.inputValue('#inp-sec-content');
    assert.ok(secVal.includes('\\textbf{bold}') && secVal.includes('\\textit{italic}') && secVal.includes('$_{2}$'), 'Word HTML converted to LaTeX formatting: ' + secVal.slice(-180));
    assert.ok(secVal.includes('Word.\n\nWater'), 'Word paragraphs separated by blank line');
    assert.ok(await page.locator('#page-wrapper strong', { hasText: 'bold' }).count() > 0);

    // Ctrl+F from abstract (Meta tab) also opens sidebar find bar
    await page.click('.rail-btn[data-rail="meta"]');
    await page.click('#inp-abstract');
    await page.keyboard.press('Control+f');
    assert.equal(await page.locator('#sec-find-bar').isVisible(), true, 'find bar works on non-section tabs');
    await page.keyboard.press('Escape');
    await page.click('.rail-btn[data-rail="sections"]');
    ok('Word 式输入（Enter 分段、Shift+Enter 换行、Ctrl+Z 撤销、查找替换、Word 富文本粘贴转 LaTeX）');

    // ── 3. Word-style Focus Writer modal (paper sheet, zoom, dock preview, sync) ──
    await page.fill('#inp-sec-content', 'Perovskite solar cells exhibit high power conversion efficiency.\n\nWe investigated charge transport dynamics in detail.');
    await page.click('#btn-expand-sec-writer');
    assert.equal(await page.locator('#writer-modal').isVisible(), true);
    const paperBg = await page.locator('#writer-page').evaluate(el => getComputedStyle(el).backgroundColor);
    assert.equal(paperBg, 'rgb(255, 255, 255)', 'writer sheet is pure white like a Word page');
    const taFont = await page.locator('#writer-ta').evaluate(el => getComputedStyle(el).fontFamily);
    assert.ok(taFont.includes('Times New Roman'), 'writer uses serif Word-like font: ' + taFont);

    // Type at end and verify live sync to model & preview
    await page.click('#writer-ta');
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' New typed sentence in writer.');
    await page.waitForTimeout(200);
    assert.ok((await page.inputValue('#inp-sec-content')).includes('New typed sentence in writer.'), 'writer syncs back to sidebar editor');
    assert.ok((await page.locator('#page-wrapper').textContent()).includes('New typed sentence in writer.'), 'writer text appears in live preview');

    // Ribbon bold with active state
    await page.click('#writer-zoom-in');
    await page.click('#writer-zoom-in');
    assert.equal(await page.locator('#writer-zoom-val').textContent(), '110%');

    // Dock preview side-by-side
    await page.click('#writer-toggle-dock');
    assert.equal(await page.evaluate(() => document.body.classList.contains('writer-preview-dock')), true);
    const pvRect = await page.locator('#preview-area').evaluate(el => {
      const r = el.getBoundingClientRect();
      return { left: r.left, width: r.width, top: r.top };
    });
    assert.ok(Math.abs(pvRect.top - 90) < 2, 'docked preview sits below writer ribbon aligned with writer page');
    assert.ok(pvRect.left > 800 && pvRect.width > 680, 'docked preview occupies right ~44vw');
    await page.screenshot({ path: path.join(SHOTS_DIR, 'ux-writer-dock.png') });

    await page.click('#writer-toggle-dock'); // undock
    await page.locator('#writer-scroll').evaluate(el => el.scrollTop = 0);
    await page.screenshot({ path: path.join(SHOTS_DIR, 'ux-writer-page.png') });

    // Esc exits writer and restores normal layout
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#writer-modal').isVisible(), false);
    assert.equal(await page.evaluate(() => document.body.classList.contains('writer-preview-dock')), false);
    assert.equal(await page.locator('#preview-area').isVisible(), true);
    ok('Word 式放大写作稿纸（白页衬线、自动延展、缩放、实时同步、右侧对照预览、Esc 退出）');

    // ── 4. Intuitive figure workflows ──
    // Upload two images into library via Figures tab
    await page.click('.rail-btn[data-rail="figures"]');
    await page.setInputFiles('#fig-file-input', [
      { name: 'curve_a.png', mimeType: 'image/png', buffer: PNG_A },
      { name: 'device_b.png', mimeType: 'image/png', buffer: PNG_B },
    ]);
    await page.waitForSelector('#fig-list .fig-card >> nth=1');
    assert.equal(await page.locator('#fig-list .fig-card').count(), 2);

    // One-click "插入正文" from library card (no manual copy/paste)
    const blocksBefore = await page.locator('#page-wrapper .figure-block').count();
    await page.click('#fig-list .fig-card >> nth=0 >> .fig-insert-at-cursor-btn');
    await page.waitForTimeout(500);
    assert.equal(await page.locator('.rail-btn[data-rail="sections"]').evaluate(el => el.classList.contains('active')), true, 'switches back to sections after direct insert');
    assert.equal(await page.locator('#page-wrapper .figure-block').count(), blocksBefore + 1, 'figure directly inserted into paper preview');
    assert.ok((await page.locator('#page-wrapper .figure-block img').count()) >= 1, 'inserted figure renders actual image');
    const cardPill = await page.locator('#fig-list .fig-card').nth(0).locator('.fig-status-pill').textContent();
    assert.ok(cardPill.startsWith('Fig.'), 'library card shows real figure number badge: ' + cardPill);

    // Click image in preview -> floating editor: width & caption update source
    await page.locator('#page-wrapper .figure-block img').first().click();
    assert.equal(await page.locator('#fig-pop-editor').isVisible(), true, 'preview figure popover opens on image click');
    await page.click('.fpe-preset[data-w="50"]');
    await page.waitForTimeout(200);
    assert.ok((await page.inputValue('#inp-sec-content')).includes('width=0.5\\textwidth'), 'width preset writes 0.5\\textwidth back to LaTeX source');
    await page.fill('#fpe-cap', 'Updated photocurrent curve from preview');
    await page.waitForTimeout(450);
    assert.ok((await page.locator('#page-wrapper .fig-caption').allTextContents()).some(t => t.includes('Updated photocurrent curve from preview')), 'caption edit updates preview');
    assert.ok((await page.inputValue('#inp-sec-content')).includes('Updated photocurrent curve from preview'), 'caption edit updates LaTeX source');
    await page.screenshot({ path: path.join(SHOTS_DIR, 'ux-fig-popover.png') });

    // Delete block from preview popover (library image preserved)
    await page.click('#fpe-del');
    await page.waitForTimeout(200);
    assert.ok(!(await page.inputValue('#inp-sec-content')).includes('Updated photocurrent curve from preview'), 'block deleted from source');
    await page.click('.rail-btn[data-rail="figures"]');
    assert.equal(await page.locator('#fig-list .fig-card').count(), 2, 'library image kept after deleting block');

    // Picker from toolbar: visual thumbnail grid inserts at cursor
    await page.click('.rail-btn[data-rail="sections"]');
    await page.click('#btn-tb-fig-picker');
    assert.equal(await page.locator('#fig-picker-pop').isVisible(), true);
    await page.screenshot({ path: path.join(SHOTS_DIR, 'ux-fig-picker.png') });
    const fpCount = await page.locator('#page-wrapper .figure-block').count();
    await page.click('#fp-grid .fp-item >> nth=1');
    await page.waitForTimeout(350);
    assert.equal(await page.locator('#fig-picker-pop').isVisible(), false, 'picker closes after selection');
    assert.equal(await page.locator('#page-wrapper .figure-block').count(), fpCount + 1, 'picker item inserted figure');

    // Ctrl+V paste screenshot directly into section text editor
    const figLibBefore = await page.evaluate(() => data.figures.length);
    const blocksBeforePaste = await page.locator('#page-wrapper .figure-block').count();
    await page.evaluate(() => {
      const ta = document.getElementById('inp-sec-content');
      ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
    });
    await page.evaluate(async (b64) => {
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const f = new File([arr], 'clipboard-shot.png', { type: 'image/png' });
      const dt = new DataTransfer(); dt.items.add(f);
      const ta = document.getElementById('inp-sec-content');
      ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, PNG_B.toString('base64'));
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => data.figures.length), figLibBefore + 1, 'pasted image auto-added to figure library');
    assert.equal(await page.locator('#page-wrapper .figure-block').count(), blocksBeforePaste + 1, 'pasted image inserted figure block in preview');
    assert.ok((await page.inputValue('#inp-sec-content')).includes('clipboard shot'), 'pasted image caption derived from filename in source');

    // Click empty placeholder in preview to upload & fill via real file chooser
    await page.fill('#inp-sec-content', (await page.inputValue('#inp-sec-content')) + '\n\n\\begin{figure}[htbp]\n\\centering\n\\includegraphics{my_unfilled_ref}\n\\caption{Placeholder figure caption}\n\\label{fig:ph_test}\n\\end{figure}\n');
    await page.waitForSelector('#page-wrapper .fig-placeholder');
    const fcPromise = page.waitForEvent('filechooser');
    await page.locator('#page-wrapper .fig-placeholder').first().click();
    const fc = await fcPromise;
    await fc.setFiles({ name: 'filled_asset.png', mimeType: 'image/png', buffer: PNG_A });
    await page.waitForTimeout(500);
    assert.equal(await page.locator('#page-wrapper .fig-placeholder').count(), 0, 'placeholder replaced with real image');
    assert.ok((await page.evaluate(() => data.figures.some(f => f.id === 'my_unfilled_ref'))), 'library entry uses original ref id so other refs also resolve');

    // Drag image file onto textarea -> drop handler inserts
    const blocksBeforeDrop = await page.locator('#page-wrapper .figure-block').count();
    await page.evaluate(async (b64) => {
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const f = new File([arr], 'dragged_file.png', { type: 'image/png' });
      const dt = new DataTransfer(); dt.items.add(f);
      const ta = document.getElementById('inp-sec-content');
      const r = ta.getBoundingClientRect();
      ta.dispatchEvent(new DragEvent('dragover', { clientX: r.left + 60, clientY: r.top + 40, dataTransfer: dt, bubbles: true, cancelable: true }));
      ta.dispatchEvent(new DragEvent('drop', { clientX: r.left + 60, clientY: r.top + 40, dataTransfer: dt, bubbles: true, cancelable: true }));
    }, PNG_A.toString('base64'));
    await page.waitForTimeout(500);
    assert.equal(await page.locator('#page-wrapper .figure-block').count(), blocksBeforeDrop + 1, 'drag-and-drop image onto textarea inserts figure');

    // Screenshot main view with custom wider sidebar for visual review
    await page.evaluate(() => { document.documentElement.style.setProperty('--sidebar-w', '560px'); });
    await page.click('.rail-btn[data-rail="figures"]');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(SHOTS_DIR, 'ux-main-figures-v2.png') });
    ok('图片新交互（一键插入正文、缩略图选图器、预览点图改宽度/图注/删块、Ctrl+V 贴图、占位图点击填图、拖图入文）');

    // ── 5. PDF export stays clean with custom sidebar width & hidden UI ──
    await page.click('.rail-btn[data-rail="sections"]');
    const editorPages = Number(await page.locator('#page-count').textContent());
    const pdfPath = path.join(RESULTS_DIR, 'ux-export.pdf');
    await page.pdf({ path: pdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true });
    const pdfCheck = [
      'import json, sys',
      'from pypdf import PdfReader',
      'r = PdfReader(sys.argv[1])',
      'txt = "\\n".join(p.extract_text() or "" for p in r.pages)',
      'print(json.dumps({"pages": len(r.pages), "text": txt}))',
    ].join('; ');
    const pdfJson = JSON.parse(execFileSync('python', ['-c', pdfCheck, pdfPath], { encoding: 'utf8' }));
    assert.equal(pdfJson.pages, editorPages, 'PDF pages match editor even with custom sidebar width');
    assert.ok(!pdfJson.text.includes('插入正文') && !pdfJson.text.includes('对照预览') && !pdfJson.text.includes('未插入正文'), 'PDF has no new UI strings');
    ok('自定义侧栏宽度下 PDF 导出页数一致且无新增界面文字混入');

    assert.deepEqual(pageErrors, [], 'no uncaught page errors: ' + pageErrors.join('; '));
    ok('零未捕获浏览器异常');

    console.log(`\nUX E2E: ${results.length} checks passed.`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => { console.error('\nUX E2E FAILED:', err); process.exit(1); });
