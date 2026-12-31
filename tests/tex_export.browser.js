const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright-core');
const { gotoApp } = require('./helpers/entry');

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
        const ct = fp.endsWith('.js') ? 'application/javascript' : fp.endsWith('.css') ? 'text/css' : 'font/woff2';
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

const PNG_1X1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=';
const BIB_TEXT = '@article{smith2024,\n  title={Valid {Perovskite} Paper},\n  author={Smith, A},\n  year={2024}\n}\n@article{jones2023,\n  title={Another Paper},\n  author={Jones, B},\n  year={2023}\n}\n';
const BS = String.fromCharCode(92);

async function main() {
  const server = await startServer();
  const baseUrl = `http://127.0.0.1:${server.address().port}/`;
  const browser = await launchBrowser();
  const results = [];
  function ok(m) { results.push(m); console.log('  PASS  ' + m); }

  try {
    const context = await browser.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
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
    page.on('pageerror', e => pageErrors.push(String(e)));
    page.on('dialog', d => d.accept());

    await gotoApp(page, baseUrl, { waitUntil: 'load' });
    await page.waitForSelector('#page-wrapper .page');

    // Seed figure + citations into model so export content is non-trivial
    await page.evaluate(({ png, bs }) => {
      data.figures.push({ id: 'fig_tex_ui', name: 'device.png', caption: 'Test device', width: 80, base64: png });
      const figTex = bs + 'begin{figure}[htbp]' + bs + 'centering' + bs + 'includegraphics[width=0.8' + bs + 'textwidth]{fig_tex_ui}' + bs + 'caption{UI device}' + bs + 'label{fig:ui1}' + bs + 'end{figure}';
      data.sections[0].content = (data.sections[0].content || '') + '\n\nSee Fig.~' + bs + 'ref{fig:ui1} and refs ' + bs + 'cite{smith2024,jones2023,missing_cite_key}.\n\n' + figTex;
      renderPreview();
    }, { png: PNG_1X1, bs: BS });

    assert.ok(await page.locator('#btn-tex-package').isVisible(), 'topbar 导出 LaTeX button visible');
    await page.click('#btn-tex-package');
    assert.equal(await page.locator('#tex-export-modal').isVisible(), true, 'LaTeX export modal opens');
    const preflightBefore = await page.locator('#tex-preflight-summary').textContent();
    assert.ok(preflightBefore.includes('独立图片'), 'live preflight panel rendered');

    // Upload .bib through real file input
    await page.setInputFiles('#tex-bib-input', { name: 'library.bib', mimeType: 'application/x-bibtex', buffer: Buffer.from(BIB_TEXT, 'utf8') });
    await page.waitForFunction(() => document.getElementById('tex-bib-status').textContent.includes('2 条'));
    const summary = await page.locator('#tex-preflight-summary').textContent();
    assert.ok(summary.includes('missing_cite_key'), 'preflight lists unmatched citation keys from imported .bib');
    assert.ok(!summary.includes('smith2024,'), 'matched citation not listed as missing');
    await page.screenshot({ path: path.join(RESULTS_DIR, 'tex-export-modal.png') });
    ok('顶栏「导出 LaTeX」打开投稿弹窗，导入 .bib 后实时预检正确区分已匹配与缺失文献键');

    // Browser-generated ZIP bytes verified by Python zipfile CRC32 & content
    const b64 = await page.evaluate(() => window.__texExport.buildCurrentZipBase64());
    const tmpZip = path.join(RESULTS_DIR, 'browser-tex-bundle.zip');
    fs.writeFileSync(tmpZip, Buffer.from(b64, 'base64'));
    const pyRes = execFileSync('python', ['-c',
      'import zipfile,sys,json;z=zipfile.ZipFile(sys.argv[1]);print(json.dumps({"bad":z.testzip(),"names":z.namelist(),"tex":z.read("main.tex").decode("utf-8"),"bib":z.read("references.bib").decode("utf-8")}))',
      tmpZip
    ], { encoding: 'utf8' });
    const info = JSON.parse(pyRes);
    assert.equal(info.bad, null, 'browser ZIP passes CRC check');
    assert.ok(info.names.some(n => n.startsWith('figures/') && n.endsWith('.png')), 'figure PNG exported into figures/');
    assert.ok(info.tex.includes('\\bibliography{references}') && info.bib.includes('smith2024'), 'main.tex links bibliography and .bib preserved');
    assert.ok(!info.tex.includes('\\includegraphics[width=0.8\\textwidth]{fig_tex_ui}'), 'internal figure id rewritten to exported filename');
    ok('浏览器内自研 ZIP 生成器产出的压缩包通过 CRC32 校验，含 main.tex、独立图片与未篡改的 references.bib');

    // Real download event via UI button
    const [dl] = await Promise.all([
      page.waitForEvent('download', { timeout: 10000 }),
      page.click('#tex-dl-zip')
    ]);
    const fname = dl.suggestedFilename();
    assert.ok(fname.endsWith('.zip') && fname.startsWith('LaTeX_submission_'), 'downloaded filename is submission zip: ' + fname);
    const dlPath = path.join(RESULTS_DIR, 'ui-downloaded-tex.zip');
    await dl.saveAs(dlPath);
    assert.ok(fs.statSync(dlPath).size > 2000, 'downloaded zip non-trivial size');

    // Esc closes and returns focus; print media hides modal
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#tex-export-modal').isVisible(), false, 'Esc closes LaTeX export modal');
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'btn-tex-package');
    await page.evaluate(() => document.getElementById('tex-export-modal').classList.add('open'));
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('#tex-export-modal').isVisible(), false, 'export modal never appears in print/PDF');
    await page.emulateMedia({ media: 'screen' });
    ok('点击下载触发真实浏览器 .zip 下载，Esc 关闭归还焦点且不混入 PDF');

    assert.deepEqual(pageErrors, [], 'zero page errors: ' + pageErrors.join('; '));
    ok('全部流程 0 页面脚本错误');
    console.log(`\nLaTeX 源码包导出浏览器测试通过：${results.length} 项`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(e => { console.error(e); process.exit(1); });
