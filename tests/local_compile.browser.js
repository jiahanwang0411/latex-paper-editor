// Browser end-to-end test for the local LaTeX compile bridge UI.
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
    const timer = setTimeout(() => reject(new Error('Local compile server ready timeout: ' + buf)), 15000);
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

// 1x1 white PNG (standard valid base64)
const PNG_1X1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const BIB = '@article{smith2024, title={Perovskite Passivation}, author={Smith, John}, journal={Adv. Mater.}, year={2024}}\n';
const BS = String.fromCharCode(92);

async function main() {
  const srv = await startCompileServer();
  const baseUrl = srv.info.url;
  const browser = await launchBrowser();
  let passed = 0;
  function ok(m) { passed++; console.log('  PASS  ' + m); }

  try {
    const envCheck = await (await fetch(baseUrl + 'api/latex-env')).json();
    if (!envCheck.available) {
      console.log('Local TeX engine not installed on this machine — skipping browser local-compile run.');
      return;
    }

    const context = await browser.newContext({ viewport: { width: 1560, height: 980 }, acceptDownloads: true });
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
    const errors = [];
    page.on('pageerror', e => errors.push(String(e && e.message || e)));

    await gotoApp(page, baseUrl, { waitUntil: 'domcontentloaded' });

    // 1. Open LaTeX export modal -> local env auto-detected
    await page.click('#btn-tex-package');
    await page.waitForSelector('#tex-export-modal.open');
    await page.waitForFunction(() => {
      const b = document.getElementById('tex-lc-badge');
      return b && b.classList.contains('ok');
    }, { timeout: 20000 });
    const badgeText = await page.textContent('#tex-lc-badge');
    assert.ok(badgeText.includes('已连接'), 'badge shows connected TeX distro: ' + badgeText);
    const state1 = await page.evaluate(() => window.__localCompile.getState());
    assert.equal(state1.serviceConnected, true);
    assert.equal(state1.envInfo.available, true);
    const compileDisabled = await page.isDisabled('#tex-lc-compile-btn');
    assert.equal(compileDisabled, false);
    if (envCheck.texstudio) assert.equal(await page.isDisabled('#tex-lc-texstudio-btn'), false);
    await page.locator('#tex-local-compile-card').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(RESULTS_DIR, 'local-compile-card.png') });
    ok('本机真编译卡自动探测 MiKTeX 成功，一键编译按钮可用' + (envCheck.texstudio ? '，TeXstudio 也已识别' : ''));

    // 2. Inject clean realistic paper data + import .bib via input
    await page.evaluate(({ png }) => {
      data.title = 'Local Bridge Clean Compile Test';
      data.authors = [{ name: 'Alice Zhang', affiliation: 'inst1', email: 'alice@example.edu', corresponding: true }];
      data.affiliations = [{ id: 'inst1', text: 'Department of Materials, University A' }];
      data.abstract = 'Clean abstract with ' + '\\cite{smith2024}' + '.';
      data.keywords = ['Perovskite'];
      data.highlights = ['PCE over 25%'];
      data.nomenclature = [];
      data.credit = ''; data.declaration = ''; data.dataAvailability = ''; data.acknowledgements = '';
      data.figures = [{ id: 'fig1', name: 'fig1.png', caption: 'Curve', width: 60, base64: png }];
      data.sections = [
        { id: 's1', title: '1. Introduction', content: 'Body citation \\cite{smith2024} and Eq.~\\eqref{eq:1} (Fig.~\\ref{fig:1}).\n\n\\begin{equation}a+b=c\\label{eq:1}\\end{equation}\n\n\\begin{figure}[htbp]\\centering\\includegraphics[width=0.5\\textwidth]{fig1}\\caption{Curve}\\label{fig:1}\\end{figure}' },
        { id: 'references', title: 'References', content: '' }
      ];
      if (typeof saveData === 'function') saveData();
    }, { png: PNG_1X1 });
    await page.setInputFiles('#tex-bib-input', { name: 'refs.bib', mimeType: 'application/x-bibtex', buffer: Buffer.from(BIB, 'utf8') });
    await page.waitForTimeout(250);
    await page.selectOption('#tex-class-select', 'elsarticle-preprint');
    await page.waitForTimeout(150);

    // 3. Click real compile -> preview modal with real PDF opens
    await page.click('#tex-lc-compile-btn');
    await page.waitForSelector('#tex-pdf-preview-modal.open', { timeout: 180000 });
    const bannerOk = await page.evaluate(() => document.getElementById('tex-pv-banner').className);
    assert.ok(bannerOk.includes('ok'), 'clean compile banner is ok, got ' + bannerOk);
    const frameSrc = await page.getAttribute('#tex-pv-frame', 'src');
    assert.ok(frameSrc && frameSrc.startsWith('blob:'), 'PDF iframe uses local blob URL');
    const rstate = await page.evaluate(() => window.__localCompile.getState().lastResult);
    assert.equal(rstate.success, true);
    assert.equal(rstate.bibtexRan, true, 'bibtex pass actually ran');
    assert.equal(rstate.errors.length, 0);
    assert.ok(rstate.passes.length === 4);
    // Wait a moment for Chromium PDF viewer to paint
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(RESULTS_DIR, 'local-compile-pdf-preview.png') });
    ok('一键真编译走通 pdflatex + bibtex 四遍流水线，生成干净 PDF 并在预览窗打开（用时 ' + (rstate.durationMs / 1000).toFixed(1) + ' s）');

    // 4. Download real PDF from preview modal -> %PDF- header
    const dlPromise = page.waitForEvent('download', { timeout: 15000 });
    await page.click('#tex-pv-download');
    const dl = await dlPromise;
    const dlPath = path.join(RESULTS_DIR, 'downloaded-real-compile.pdf');
    await dl.saveAs(dlPath);
    const head = Buffer.alloc(5);
    const fd = fs.openSync(dlPath, 'r'); fs.readSync(fd, head, 0, 5, 0); fs.closeSync(fd);
    assert.equal(head.toString('ascii'), '%PDF-');
    ok('从预览窗下载得到真实 PDF 文件（' + Math.round(fs.statSync(dlPath).size / 1024) + ' KB）');

    // 5. Esc closes ONLY preview modal, not the export modal underneath
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => document.getElementById('tex-pdf-preview-modal').classList.contains('open')), false);
    assert.equal(await page.evaluate(() => document.getElementById('tex-export-modal').classList.contains('open')), true);
    ok('Esc 只关闭上层 PDF 预览，底层导出弹窗保持打开不丢上下文');

    // 6. Error path: inject broken macro -> error card with line number and macro context
    await page.evaluate(() => {
      data.sections[0].content = 'First line ok.\nSecond line has ' + String.fromCharCode(92) + 'brokenmacroxyz{1} here.\n\n' + data.sections[0].content.split('\n\n').slice(1).join('\n\n');
    });
    await page.click('#tex-lc-compile-btn');
    await page.waitForFunction(() => {
      const st = window.__localCompile.getState();
      return st && st.lastResult && st.lastResult.success === false && !st.busy;
    }, { timeout: 120000 });
    await page.waitForSelector('#tex-lc-errors .tx-lc-err');
    const errText = await page.locator('#tex-lc-errors').innerText();
    assert.ok(errText.includes('Undefined control sequence'), 'error card shows undefined control sequence: ' + errText.slice(0, 300));
    assert.ok(errText.includes('第 '), 'error card shows line number');
    assert.equal(await page.evaluate(() => document.getElementById('tex-pdf-preview-modal').classList.contains('open')), false, 'failure keeps error list visible instead of auto-covering it');
    ok('故意写入错误宏时，编译失败并直接展示带行号与上下文代码的错误卡片（不遮挡报错）');

    assert.deepEqual(errors, [], 'zero page script errors: ' + errors.join('; '));
    ok('全部流程 0 页面脚本错误');
    console.log('\n本地真编译桥浏览器测试通过：' + passed + ' 项');
  } finally {
    await browser.close().catch(() => {});
    stopServer(srv);
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
