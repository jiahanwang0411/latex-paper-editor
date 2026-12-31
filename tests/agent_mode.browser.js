// Black-box GUI-Agent (Computer Use) test for the LaTeX Paper Live Editor.
// Strict rule: this test never touches internal JS state/APIs (no window.__*, no `data`,
// no page.evaluate into app functions). It interacts the way an external computer-use
// agent does: URL navigation, accessible labels, real mouse clicks, real keyboard typing,
// native form selection, and reading visible DOM text / input values.
const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('child_process');
const { chromium } = require('playwright-core');

const REPO_ROOT = path.resolve(__dirname, '..');
const KATEX_DIST = path.join(REPO_ROOT, 'node_modules', 'katex', 'dist');
const SERVER_JS = path.join(REPO_ROOT, 'scripts', 'local_compile_server.js');
const RESULTS_DIR = path.join(REPO_ROOT, 'test-results');
fs.mkdirSync(RESULTS_DIR, { recursive: true });

const BS = String.fromCharCode(92); // backslash

const MD_DRAFT = [
  '# Defect Passivation of Perovskite Solar Cells',
  '',
  'Authors: Haibo Shi; Lin Chen',
  'Affiliation: Department of Materials Science and Engineering, Shanghai Jiao Tong University',
  '',
  '## Abstract',
  'Perovskite solar cells reach a power conversion efficiency of 25.8% under standard illumination [1]. Surface passivation reduces non-radiative recombination [2].',
  '',
  'Keywords: perovskite solar cells; surface passivation; stability',
  '',
  '## 1. Introduction',
  'Metal halide perovskites have emerged as leading photovoltaic absorbers [1,2]. Retaining 95% efficiency after aging is critical for modules.',
  '',
  '## 2. Methods',
  'Inverted devices were fabricated and measured under AM 1.5G simulated sunlight.',
  '',
  '## 3. Results and Discussion',
  'The passivated devices outperform the control group.',
  '',
  BS + 'begin{table}[htbp]',
  BS + 'centering',
  BS + 'caption{Device performance summary}',
  BS + 'begin{tabular}{lc}',
  'Method & PCE (%) ' + BS + BS,
  BS + 'hline',
  'Control & 23.1 ' + BS + BS,
  'Passivated & 25.8 ' + BS + BS,
  BS + 'end{tabular}',
  BS + 'end{table}',
  '',
  BS + 'begin{equation}',
  BS + 'eta = ' + BS + 'frac{V_{OC} J_{SC} FF}{P_{in}}',
  BS + 'label{eq:eff}',
  BS + 'end{equation}',
  '',
  '## References',
  '[1] J. Smith, A. Doe, Perovskite interfaces, Adv. Mater. 36 (2024) 2301234.',
  '[2] M. Lee, S. Kim, Defect chemistry, Energy Environ. Sci. 15 (2022) 1120-1132.'
].join('\n');

const JSON_DRAFT = '```json\n' + JSON.stringify({
  title: 'JSON Imported Perovskite Draft',
  abstract: 'Abstract imported from a JSON object.',
  keywords: ['perovskite', 'JSON'],
  authors: ['Haibo Shi', 'Lin Chen'],
  sections: [
    { title: 'Introduction', content: 'JSON section one body.' },
    { title: 'Conclusion', content: 'JSON section two body.' }
  ]
}, null, 2) + '\n```';

function startCompileServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVER_JS, '--port', '0', '--no-browser'], {
      cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
      env: Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1' })
    });
    let buf = '';
    const timer = setTimeout(() => reject(new Error('Server ready timeout: ' + buf)), 15000);
    child.stdout.on('data', chunk => {
      buf += chunk.toString('utf8');
      const m = buf.match(/LOCAL_COMPILE_SERVER_READY (\{[^\n]+\})/);
      if (m) {
        clearTimeout(timer);
        resolve({ child, info: JSON.parse(m[1]) });
      }
    });
    child.on('error', reject);
  });
}

function stopServer(srv) {
  if (!srv || !srv.child) return;
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/F', '/T', '/PID', String(srv.child.pid)], { stdio: 'ignore' });
    else srv.child.kill('SIGTERM');
  } catch (_) {}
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
    page.on('pageerror', e => pageErrors.push(String((e && e.message) || e)));

    // ── 1. Navigate directly with ?agent=1 (no helper, no JS calls) ──
    await page.goto(baseUrl + '?agent=1', { waitUntil: 'domcontentloaded' });
    await page.locator('#entry-gate').waitFor({ state: 'hidden', timeout: 5000 });
    await page.locator('#agent-status-bar').waitFor({ state: 'visible' });
    await page.locator('#agent-quick-sec-input').waitFor({ state: 'visible' });
    assert.ok(!(await page.locator('#wyz-edit-pop').isVisible()), 'math popup hidden on entry');
    await page.screenshot({ path: path.join(RESULTS_DIR, 'agent-mode-entry.png') });
    ok('?agent=1 自动跳过进门门厅、无庆祝/公式弹窗遮挡，底部常驻 Agent 状态条与快速录入框可见');

    // ── 2. Open draft import & fill via <label> association ──
    await page.click('#agent-btn-import-draft');
    await page.waitForSelector('#draft-import-modal.open');
    const draftArea = page.getByLabel('粘贴 AI 生成的 Markdown 或 JSON 全文');
    await draftArea.fill(MD_DRAFT);
    await page.click('#draft-parse-btn');
    await page.waitForFunction(() => {
      const t = (document.getElementById('draft-preview-summary') || {}).textContent || '';
      return t.includes('正文小节 3 个') && t.includes('参考文献条目 2 条');
    });
    const summaryText = await page.locator('#draft-preview-summary').innerText();
    assert.ok(summaryText.includes('作者 2 位') && summaryText.includes('单位 1 个'), summaryText);
    await page.screenshot({ path: path.join(RESULTS_DIR, 'agent-draft-preview.png') });

    await page.click('#draft-apply-btn');
    await page.waitForFunction(() => ((document.getElementById('agent-st-last') || {}).textContent || '').includes('已成功导入 AI 初稿'));
    assert.equal(await page.locator('#draft-import-modal.open').count(), 0, 'draft modal closed after import');
    assert.equal(await page.locator('#sec-list .sec-btn').count(), 4, '3 body sections + References');
    assert.equal(await page.getByLabel('论文标题').inputValue(), 'Defect Passivation of Perovskite Solar Cells');
    const previewText = await page.locator('#page-wrapper').innerText();
    assert.ok(previewText.includes('Defect Passivation of Perovskite Solar Cells'), 'preview shows imported title');
    assert.ok(previewText.includes('25.8'), 'preview shows abstract body');
    ok('仅靠 label 定位与点击完成 Markdown 初稿整篇导入：标题、摘要、作者、3 节正文与文献表进入编辑器并刷新预览');

    // ── 3. Select Methods section via visible outline text; type LaTeX via real keyboard ──
    await page.locator('#sec-list .sec-btn', { hasText: 'Methods' }).click();
    await page.waitForFunction(() => ((document.getElementById('agent-quick-sec-hint') || {}).textContent || '').includes('Methods'));
    const quickBox = page.getByLabel('快速录入本节 LaTeX 正文');
    await quickBox.click();
    await page.keyboard.press('Control+A');
    const typedLatex = 'Typed by keyboard $E=mc^2$ and ' + BS + 'textbf{passivated} layer ' + BS + 'cite{draftref1} [bracket].';
    await page.keyboard.type(typedLatex, { delay: 4 });
    assert.equal(await quickBox.inputValue(), typedLatex, 'keyboard typing produces exact LaTeX (no smart-pair doubling)');
    assert.ok(!(await page.locator('#wyz-edit-pop').isVisible()), 'no popup during plain typing');

    await page.click('#agent-quick-write-btn');
    await page.waitForFunction(() => ((document.getElementById('agent-st-last') || {}).textContent || '').includes('已写入小节「Methods」'));
    assert.equal(await page.getByLabel('当前小节 LaTeX 正文源码').inputValue(), typedLatex);
    const previewAfter = await page.locator('#page-wrapper').innerText();
    assert.ok(previewAfter.includes('Typed by keyboard'), 'preview updated with typed section content');
    await page.screenshot({ path: path.join(RESULTS_DIR, 'agent-quick-section.png') });
    ok('点击大纲切换小节 + 真实键盘逐字输入 LaTeX（$E=mc^2$、\\textbf、\\cite、方括号）零干扰写入并刷新预览');

    // ── 4. Switch to 图文模式 and verify $ never pops formula dialog in Agent mode ──
    await page.locator('.mode-seg-btn[data-sec-mode="wyz"]').click();
    await page.locator('#sec-wyz-editor').waitFor({ state: 'visible' });
    await page.click('#sec-wyz-editor');
    await page.keyboard.press('End');
    await page.keyboard.press('$');
    await page.waitForTimeout(200);
    assert.ok(!(await page.locator('#wyz-edit-pop').isVisible()), '$ in WYZ suppressed in agent mode');
    await page.keyboard.press('Backspace'); // remove probe '$' so math mode stays balanced for compile
    await page.waitForTimeout(800); // allow WYZ debounced model writeback to settle
    await page.locator('.mode-seg-btn[data-sec-mode="code"]').click();
    ok('Agent 模式下即使切回图文富文本编辑器，敲 $ 也不会弹出公式窗口打断 Agent 流程');

    // ── 5. Real local LaTeX compile from status bar; then click status bar through open modals ──
    const envCheck = await (await fetch(baseUrl + 'api/latex-env')).json();
    await page.click('#agent-btn-compile');
    await page.waitForSelector('#tex-export-modal.open');
    if (envCheck.available) {
      await page.waitForSelector('#tex-lc-badge.ok', { timeout: 20000 });
      // Native <select> dropdown selection via its <label>
      await page.getByLabel('文档类 \\documentclass', { exact: true }).selectOption('elsarticle-preprint');
      await page.click('#tex-lc-compile-btn');
      await Promise.race([
        page.waitForSelector('#tex-pdf-preview-modal.open', { timeout: 180000 }),
        page.waitForSelector('#tex-lc-errors .tx-lc-err', { timeout: 180000 }).then(async () => {
          throw new Error('LaTeX compile failed: ' + (await page.locator('#tex-lc-errors').innerText()).slice(0, 1200));
        })
      ]);
      await page.waitForFunction(() => ((document.getElementById('tex-pv-banner') || {}).className || '').includes('ok'), { timeout: 15000 });
      await page.waitForTimeout(1200);
      // Status bar stays above all modals: save a screenshot of compile preview + bar
      await page.screenshot({ path: path.join(RESULTS_DIR, 'agent-compile-preview.png') });

      const dlPromise = page.waitForEvent('download', { timeout: 15000 });
      await page.click('#tex-pv-download');
      const dl = await dlPromise;
      const pdfPath = path.join(RESULTS_DIR, 'agent-compiled-paper.pdf');
      await dl.saveAs(pdfPath);
      const fd = fs.openSync(pdfPath, 'r');
      const head = Buffer.alloc(5);
      fs.readSync(fd, head, 0, 5, 0);
      fs.closeSync(fd);
      assert.equal(head.toString('ascii'), '%PDF-');
      ok('从 Agent 模式直接发起本机 LaTeX 真编译，Markdown 草稿（含表格 PCE (%) 与文献表）编译成功并下载真实 PDF（' + Math.round(fs.statSync(pdfPath).size / 1024) + ' KB）');

      // Both #tex-export-modal and #tex-pdf-preview-modal are still open -> click emergency button on status bar
      assert.equal(await page.locator('#tex-export-modal.open').count(), 1);
      assert.equal(await page.locator('#tex-pdf-preview-modal.open').count(), 1);
      await page.click('#agent-reset-ui-btn'); // real mouse click; z-index 14000 puts it above modals
      await page.waitForFunction(() => !document.querySelector('#tex-export-modal.open') && !document.querySelector('#tex-pdf-preview-modal.open'));
      assert.ok((await page.locator('#agent-st-last').innerText()).includes('已收起全部弹窗'));
      ok('在两层弹窗同时遮挡的情况下，真实鼠标点击底部状态条「收起弹窗」一击清场（z-index 14000 生效）');
    } else {
      console.log('  SKIP  未检测到本机 TeX 环境，跳过真实编译段');
      await page.click('#agent-reset-ui-btn');
    }

    // ── 6. Copy agent guide to clipboard ──
    await page.click('#agent-btn-guide');
    await page.waitForFunction(() => ((document.getElementById('agent-st-last') || {}).textContent || '').includes('已复制'));
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    assert.ok(clip.includes('AI Agent 操作指南') && clip.includes('?agent=1'), 'clipboard holds agent guide');
    ok('「复制操作指南」一键写入剪贴板，可直接交给外部 Computer Use 模型');

    // ── 7. JSON fenced draft via top-right menu + Undo ──
    await page.getByRole('button', { name: '更多选项菜单' }).click();
    await page.locator('#menu-draft-import').click();
    await page.waitForSelector('#draft-import-modal.open');
    await page.getByLabel('粘贴 AI 生成的 Markdown 或 JSON 全文').fill(JSON_DRAFT);
    await page.click('#draft-parse-btn');
    await page.waitForFunction(() => ((document.getElementById('draft-preview-summary') || {}).textContent || '').includes('JSON 初稿'));
    await page.click('#draft-apply-btn');
    await page.waitForFunction(() => ((document.getElementById('agent-st-last') || {}).textContent || '').includes('已成功导入 AI 初稿'));
    assert.equal(await page.getByLabel('论文标题').inputValue(), 'JSON Imported Perovskite Draft');
    assert.equal(await page.locator('#sec-list .sec-btn').count(), 2);

    await page.click('#agent-btn-import-draft');
    await page.waitForSelector('#draft-import-modal.open');
    await page.click('#draft-undo-btn');
    await page.waitForFunction(() => ((document.getElementById('agent-st-last') || {}).textContent || '').includes('已撤销上次 AI 初稿导入'));
    assert.equal(await page.getByLabel('论文标题').inputValue(), 'Defect Passivation of Perovskite Solar Cells');
    assert.equal(await page.locator('#sec-list .sec-btn').count(), 4);
    ok('通过顶部菜单导入带 ```json 围栏的 JSON 初稿（2 节），再用「撤销上次导入」完整恢复原文');

    await page.screenshot({ path: path.join(RESULTS_DIR, 'agent-mode-final.png') });
    assert.deepEqual(pageErrors, [], 'no uncaught page errors during entire black-box run');
    ok('全程黑盒操作无任何未捕获 JS 异常');

    await context.close();
    console.log('\nagent_mode.browser.js: ALL ' + passed + ' checks passed.');
  } finally {
    try { await browser.close(); } catch (_) {}
    stopServer(srv);
  }
}

main().catch(err => { console.error(err); process.exit(1); });
