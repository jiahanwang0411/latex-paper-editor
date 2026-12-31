// Browser E2E: upload a real DEFLATE-compressed official-style LaTeX template .zip,
// verify auto-detection, registration in template picker, persistence across reload,
// bundled files in ZIP, real local compilation using the uploaded .cls/.sty/.bst, presets & delete.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('child_process');
const { chromium } = require('playwright-core');
const { gotoApp, reloadApp } = require('./helpers/entry');

const REPO_ROOT = path.resolve(__dirname, '..');
const KATEX_DIST = path.join(REPO_ROOT, 'node_modules', 'katex', 'dist');
const SERVER_JS = path.join(REPO_ROOT, 'scripts', 'local_compile_server.js');
const RESULTS_DIR = path.join(REPO_ROOT, 'test-results');
fs.mkdirSync(RESULTS_DIR, { recursive: true });

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[i] = c >>> 0; }
  return t;
})();
function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

function makeDeflateZip(entries) {
  // entries: [{ name, data: Buffer }]
  const localParts = [], centralParts = [];
  let offset = 0;
  for (const e of entries) {
    const nameB = Buffer.from(e.name, 'utf8');
    const comp = zlib.deflateRawSync(e.data);
    const crc = crc32(e.data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(e.data.length, 22); lh.writeUInt16LE(nameB.length, 26);
    localParts.push(lh, nameB, comp);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(e.data.length, 24);
    ch.writeUInt16LE(nameB.length, 28); ch.writeUInt32LE(offset, 42);
    centralParts.push(ch, nameB);
    offset += lh.length + nameB.length + comp.length;
  }
  const cd = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, cd, eocd]);
}

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVER_JS, '--port', '0', '--no-browser'], {
      cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
      env: Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1' })
    });
    let buf = '';
    const timer = setTimeout(() => reject(new Error('Server start timeout: ' + buf)), 15000);
    child.stdout.on('data', d => {
      buf += d.toString('utf8');
      const m = buf.match(/LOCAL_COMPILE_SERVER_READY (\{[^\n]+\})/);
      if (m) { clearTimeout(timer); resolve({ child, url: JSON.parse(m[1]).url }); }
    });
    child.on('error', reject);
  });
}

function stopServer(srv) {
  if (!srv || !srv.child) return;
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/F', '/T', '/PID', String(srv.child.pid)], { stdio: 'ignore' });
    else srv.child.kill('SIGKILL');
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

const PNG_1X1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const BIB = '@article{smith2024, title={Perovskite Study}, author={Smith, John}, journal={Nature}, year={2024}}\n';

async function main() {
  const srv = await startServer();
  const envInfo = await (await fetch(srv.url + 'api/latex-env')).json();
  if (!envInfo.available) { console.log('pdflatex not available — skipping custom template browser test'); stopServer(srv); return; }

  const bstSrc = fs.readFileSync('D:\\软件安装\\MiKTeX\\bibtex\\bst\\bibtex\\unsrt.bst');
  const clsText = [
    '\\NeedsTeXFormat{LaTeX2e}',
    '\\ProvidesClass{jpcls}[2026/12/31 Custom uploaded journal class]',
    '\\LoadClass[11pt]{article}',
    '\\RequirePackage{jphelper}',
    '\\AtBeginDocument{\\renewcommand{\\abstractname}{Uploaded Template Abstract}}',
    '\\endinput'
  ].join('\n');
  const styText = '\\NeedsTeXFormat{LaTeX2e}\\ProvidesPackage{jphelper}\\endinput\n';
  const sampleTex = [
    '\\documentclass[12pt]{jpcls}',
    '\\usepackage{graphicx}',
    '\\bibliographystyle{jpnum}',
    '\\begin{document}\\title{Sample}\\author{Test}\\maketitle',
    'Hello world.\\bibliography{refs}\\end{document}'
  ].join('\n');

  const zipBuf = makeDeflateZip([
    { name: 'JPCLS_LaTeX_Template/jpcls.cls', data: Buffer.from(clsText, 'utf8') },
    { name: 'JPCLS_LaTeX_Template/jphelper.sty', data: Buffer.from(styText, 'utf8') },
    { name: 'JPCLS_LaTeX_Template/jpnum.bst', data: bstSrc },
    { name: 'JPCLS_LaTeX_Template/jpcls-sample.tex', data: Buffer.from(sampleTex, 'utf8') },
    { name: 'JPCLS_LaTeX_Template/guide.pdf', data: Buffer.from('%PDF-1.4 fake sample doc binary', 'ascii') }
  ]);

  const browser = await launchBrowser();
  let passed = 0;
  const ok = m => { passed++; console.log('  PASS  ' + m); };

  try {
    const context = await browser.newContext({ viewport: { width: 1560, height: 1020 } });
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
    page.on('pageerror', e => pageErrors.push(String(e && e.message || e)));

    await gotoApp(page, srv.url, { waitUntil: 'domcontentloaded' });

    // 1. Template picker custom tab
    await page.click('#btn-tpl-pill');
    await page.waitForSelector('#tpl-modal.open');
    await page.click('#pub-tab-custom');
    await page.waitForSelector('#ctpl-add-card');
    await page.click('#ctpl-add-card');
    await page.waitForSelector('#ctpl-modal.open');

    // 2. Upload real DEFLATE zip
    await page.setInputFiles('#ctpl-file-input', { name: 'official-template.zip', mimeType: 'application/zip', buffer: zipBuf });
    await page.waitForFunction(() => {
      const p = document.getElementById('ctpl-edit-panel');
      return p && p.style.display !== 'none' && document.getElementById('ctpl-cls-name').value === 'jpcls';
    }, { timeout: 15000 });
    assert.equal(await page.inputValue('#ctpl-cls-opts'), '12pt', 'documentclass option 12pt detected from sample .tex');
    assert.equal(await page.inputValue('#ctpl-bst-name'), 'jpnum', 'custom bst name detected');
    assert.equal(await page.inputValue('#ctpl-fm-family'), 'generic', 'frontmatter family detected');
    const sumText = await page.textContent('#ctpl-detect-summary');
    assert.ok(sumText.includes('jpcls.cls') && sumText.includes('jphelper.sty') && sumText.includes('jpnum.bst'), 'all build files listed for bundling');
    assert.ok(sumText.includes('跳过 1 个非代码附件'), 'binary guide.pdf skipped');
    await page.screenshot({ path: path.join(RESULTS_DIR, 'custom-template-upload-modal.png') });
    ok('上传 DEFLATE 压缩官方模板 .zip 后自动解压识别 .cls/参数/.bst/前言结构，自动跳过二进制附件');

    // 3. Save & apply
    await page.click('#ctpl-save-btn');
    await page.waitForFunction(() => window.__customTemplates.list().length === 1 && document.getElementById('ctpl-save-msg').textContent.includes('已保存并启用'));
    const pillLabel = await page.textContent('#tpl-pill-label');
    assert.equal(pillLabel, 'jpcls');
    const activeTplInfo = await page.evaluate(() => ({ customTex: getCurrentTpl().customTex, cls: getCurrentTpl().customClsName }));
    assert.deepEqual(activeTplInfo, { customTex: true, cls: 'jpcls' });
    await page.click('#ctpl-close');

    // Verify custom card in template picker custom tab
    await page.click('#pub-tab-custom');
    const cardCount = await page.locator('#tpl-cards-grid [data-ctpl-card]').count();
    assert.equal(cardCount, 1);
    await page.screenshot({ path: path.join(RESULTS_DIR, 'custom-template-tab.png') });
    await page.click('#tpl-modal-close');
    ok('自定义模板保存后出现在模板选择弹窗的「自定义」页签中并可一键切换');

    // 4. Reload persistence
    await reloadApp(page, { waitUntil: 'domcontentloaded' });
    const afterReload = await page.evaluate(() => ({ cls: getCurrentTpl().customClsName, ctplCount: window.__customTemplates.list().length }));
    assert.deepEqual(afterReload, { cls: 'jpcls', ctplCount: 1 });
    ok('刷新页面后自定义模板与当前选用状态持久化保留');

    // 5. Export modal preflight & real local compile using uploaded class files
    await page.click('#btn-tex-package');
    await page.waitForSelector('#tex-export-modal.open');
    await page.waitForFunction(() => {
      const bar = document.getElementById('tex-ctpl-bar-text');
      return bar && bar.textContent.includes('jpcls') && document.getElementById('tex-preflight-summary').textContent.includes('jpcls');
    });
    const bstOptions = await page.evaluate(() => Array.from(document.querySelectorAll('#tex-bst-select option[data-ctpl-bst="1"]')).map(o => o.value));
    assert.ok(bstOptions.includes('jpnum'), 'uploaded bst option added to bst select: ' + bstOptions.join(','));

    await page.evaluate(({ png }) => {
      data.title = 'Paper Compiled With Author Uploaded Template';
      data.authors = [{ name: 'Alice Zhang', affiliation: 'inst1', email: 'alice@example.edu', corresponding: true }];
      data.affiliations = [{ id: 'inst1', text: 'Department of Materials, University A' }];
      data.abstract = 'Abstract citing \\cite{smith2024}.';
      data.keywords = ['Custom Template'];
      data.highlights = ['Uses uploaded cls'];
      data.nomenclature = [];
      data.credit = ''; data.declaration = ''; data.dataAvailability = ''; data.acknowledgements = '';
      data.figures = [{ id: 'f1', name: 'f1.png', caption: 'Fig', width: 60, base64: png }];
      data.sections = [
        { id: 's1', title: '1. Results', content: 'Cite \\cite{smith2024}.\n\n\\begin{equation}E=mc^2\\end{equation}\n\n\\begin{figure}[htbp]\\centering\\includegraphics[width=0.4\\textwidth]{f1}\\caption{F}\\end{figure}' },
        { id: 'references', title: 'References', content: '' }
      ];
      if (typeof saveData === 'function') saveData();
    }, { png: PNG_1X1 });
    await page.setInputFiles('#tex-bib-input', { name: 'refs.bib', mimeType: 'application/x-bibtex', buffer: Buffer.from(BIB, 'utf8') });
    await page.waitForTimeout(200);
    await page.selectOption('#tex-class-select', 'auto');
    await page.evaluate(() => window.__texExport.refresh());

    await page.click('#tex-lc-compile-btn');
    await page.waitForSelector('#tex-pdf-preview-modal.open', { timeout: 180000 });
    const lr = await page.evaluate(() => window.__localCompile.getState().lastResult);
    assert.equal(lr.success, true, 'real compile with uploaded template failed: ' + JSON.stringify(lr.errors));
    assert.equal(lr.bibtexRan, true, 'bibtex ran using bundled custom-named bst');
    assert.ok(lr.mainTex.includes('\\documentclass[12pt]{jpcls}') && lr.mainTex.includes('\\bibliographystyle{jpnum}'));
    assert.ok(await page.evaluate(() => document.getElementById('tex-pv-banner').classList.contains('ok')));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(120);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(120);

    const bundledList = await page.evaluate(() => window.__texExport.buildPackage().stats.bundledTemplateFiles);
    assert.ok(bundledList.includes('jpcls.cls') && bundledList.includes('jphelper.sty') && bundledList.includes('jpnum.bst'), 'ZIP bundles all uploaded template files: ' + bundledList.join(','));
    ok('本机一键编译直接调用上传的官方 .cls + .sty + .bst 编出干净 PDF，导出的 ZIP 同步捆绑这些文件');

    // 6. Preset chip + 2-click delete safety
    await page.evaluate(() => window.__customTemplates.openModal());
    await page.click('[data-ctpl-preset="cas-sc"]');
    assert.equal(await page.inputValue('#ctpl-cls-name'), 'cas-sc');
    assert.equal(await page.inputValue('#ctpl-fm-family'), 'elsarticle');
    assert.equal(await page.inputValue('#ctpl-kw-style'), 'keywordsEnv');
    await page.click('#ctpl-save-btn');
    assert.equal(await page.evaluate(() => window.__customTemplates.list().length), 2);
    const casId = await page.evaluate(() => window.__customTemplates.list().find(r => r.clsName === 'cas-sc').id);
    await page.click(`#ctpl-saved-list [data-ctpl-act="del"][data-id="${casId}"]`);
    assert.equal(await page.evaluate(() => window.__customTemplates.list().length), 2, 'first delete click only asks confirmation');
    await page.click(`#ctpl-saved-list [data-ctpl-act="del"][data-id="${casId}"]`);
    assert.equal(await page.evaluate(() => window.__customTemplates.list().length), 1, 'second click deletes');
    ok('常见官方类快速预设自动带出推荐参数，删除模板需二次确认防误删');

    assert.deepEqual(pageErrors, [], 'zero page script errors: ' + pageErrors.join('; '));
    ok('全部流程 0 页面脚本错误');
    console.log('\n自定义 LaTeX 模板上传浏览器测试通过：' + passed + ' 项');
  } finally {
    await browser.close().catch(() => {});
    stopServer(srv);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
