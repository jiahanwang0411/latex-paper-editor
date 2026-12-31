// Browser E2E for custom template backup / sharing ZIP:
// Machine A uploads 2 custom templates sharing a same-named common.sty with different contents,
// exports single & full backup zips via real UI download buttons; Machine B (fresh context)
// imports via real file chooser button and normal dropzone input, verifying lossless round-trip,
// non-colliding common.sty files, idempotent re-import, and CRC32 integrity of every zip entry.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('child_process');
const { chromium } = require('playwright-core');
const { gotoApp } = require('./helpers/entry');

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

function readZipChecked(buf) {
  // Parse EOCD -> central directory -> local entries, verify CRC32 of every file
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  assert.ok(eocd >= 0, 'EOCD found');
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  const files = {};
  const names = [];
  for (let n = 0; n < count; n++) {
    assert.equal(buf.readUInt32LE(off), 0x02014b50);
    const method = buf.readUInt16LE(off + 10);
    const expectedCrc = buf.readUInt32LE(off + 16);
    const compSize = buf.readUInt32LE(off + 20);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const localOff = buf.readUInt32LE(off + 42);
    const name = buf.toString('utf8', off + 46, off + 46 + nameLen);
    assert.ok(/^[\x20-\x7E]+$/.test(name), 'ASCII-safe zip entry name: ' + name);
    const lNameLen = buf.readUInt16LE(localOff + 26);
    const lExtraLen = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const comp = buf.subarray(dataStart, dataStart + compSize);
    const data = method === 0 ? comp : zlib.inflateRawSync(comp);
    assert.equal(crc32(data), expectedCrc, 'CRC32 matches for ' + name);
    files[name] = data.toString('utf8');
    names.push(name);
    off += 46 + nameLen + extraLen + commentLen;
  }
  return { files, names };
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

function miniOfficialZip(clsName, clsOpts) {
  return makeDeflateZip([
    { name: clsName + '.cls', data: Buffer.from(`\\NeedsTeXFormat{LaTeX2e}\\ProvidesClass{${clsName}}\\LoadClass{article}\\endinput\n`, 'utf8') },
    { name: 'common.sty', data: Buffer.from(`% COMMON_STY_FOR_${clsName}\n`, 'utf8') },
    { name: `${clsName}-sample.tex`, data: Buffer.from(`\\documentclass[${clsOpts}]{${clsName}}\n\\begin{document}hi\\end{document}`, 'utf8') }
  ]);
}

async function saveOfficialZip(page, clsName, clsOpts) {
  if (!await page.evaluate(() => document.getElementById('ctpl-modal').classList.contains('open'))) {
    await page.evaluate(() => window.__customTemplates.openModal());
  }
  await page.setInputFiles('#ctpl-file-input', { name: clsName + '-pkg.zip', mimeType: 'application/zip', buffer: miniOfficialZip(clsName, clsOpts) });
  await page.waitForFunction(cn => document.getElementById('ctpl-cls-name').value === cn && document.getElementById('ctpl-edit-panel').style.display !== 'none', clsName);
  await page.click('#ctpl-save-btn');
  await page.waitForFunction(cn => window.__customTemplates.list().some(r => r.clsName === cn), clsName);
}

async function main() {
  const srv = await startServer();
  const browser = await launchBrowser();
  let passed = 0;
  const ok = m => { passed++; console.log('  PASS  ' + m); };

  try {
    const contextA = await browser.newContext({ viewport: { width: 1560, height: 1020 }, acceptDownloads: true });
    const routeKaTeX = (route) => {
      const u = new URL(route.request().url());
      const rel = u.pathname.slice(u.pathname.indexOf('/KaTeX/0.16.9/') + '/KaTeX/0.16.9/'.length);
      const fp = path.join(KATEX_DIST, rel);
      if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
        const ct = fp.endsWith('.js') ? 'application/javascript' : fp.endsWith('.css') ? 'text/css' : 'font/woff2';
        route.fulfill({ status: 200, contentType: ct, body: fs.readFileSync(fp) });
      } else route.fulfill({ status: 200, body: '' });
    };
    await contextA.route('**/KaTeX/**', routeKaTeX);
    const pageA = await contextA.newPage();
    const errors = [];
    pageA.on('pageerror', e => errors.push('A: ' + String(e && e.message || e)));

    await gotoApp(pageA, srv.url, { waitUntil: 'domcontentloaded' });
    await saveOfficialZip(pageA, 'clsAlpha', '11pt');
    await saveOfficialZip(pageA, 'clsBeta', '12pt');
    assert.equal(await pageA.evaluate(() => window.__customTemplates.list().length), 2);

    // Export single backup via per-row button
    const idA = await pageA.evaluate(() => window.__customTemplates.list().find(r => r.clsName === 'clsAlpha').id);
    const [dlOne] = await Promise.all([
      pageA.waitForEvent('download', { timeout: 15000 }),
      pageA.click(`#ctpl-saved-list [data-ctpl-act="share"][data-id="${idA}"]`)
    ]);
    assert.ok(dlOne.suggestedFilename().endsWith('.zip') && dlOne.suggestedFilename().includes('clsAlpha'));
    const onePath = path.join(RESULTS_DIR, dlOne.suggestedFilename());
    await dlOne.saveAs(onePath);
    const oneParsed = readZipChecked(fs.readFileSync(onePath)); // also asserts all ASCII names & CRCs
    const oneManifest = JSON.parse(oneParsed.files['latex-templates-backup.json']);
    assert.equal(oneManifest.templates.length, 1);
    assert.equal(oneManifest.templates[0].clsName, 'clsAlpha');
    assert.ok(oneParsed.files['README_备份说明.txt'] || Object.keys(oneParsed.files).some(n => n.includes('README')), 'README inside backup zip');
    const alphaCommonKey = Object.keys(oneParsed.files).find(k => k.endsWith('/common.sty'));
    assert.ok(oneParsed.files[alphaCommonKey].includes('clsAlpha'), 'single share zip contains clsAlpha common.sty');
    ok('单套「备份分享」按钮下载真实 .zip，含清单、README 与该类全部文件且 CRC32/ASCII 文件名全部合格');

    // Export all backup via header button
    const [dlAll] = await Promise.all([
      pageA.waitForEvent('download', { timeout: 15000 }),
      pageA.click('#ctpl-export-all-btn')
    ]);
    const allPath = path.join(RESULTS_DIR, dlAll.suggestedFilename());
    await dlAll.saveAs(allPath);
    const allParsed = readZipChecked(fs.readFileSync(allPath));
    const allManifest = JSON.parse(allParsed.files['latex-templates-backup.json']);
    assert.equal(allManifest.templates.length, 2);
    const commonPaths = allParsed.names.filter(n => n.endsWith('/common.sty'));
    assert.equal(commonPaths.length, 2, 'two templates common.sty stored in separate folders without collision');
    ok('「导出全部备份」打包两套模板，同名 common.sty 分目录存放互不覆盖');

    // ── Machine B: completely fresh browser context (no shared localStorage) ──
    const contextB = await browser.newContext({ viewport: { width: 1560, height: 1020 }, acceptDownloads: true });
    await contextB.route('**/KaTeX/**', routeKaTeX);
    const pageB = await contextB.newPage();
    pageB.on('pageerror', e => errors.push('B: ' + String(e && e.message || e)));
    await gotoApp(pageB, srv.url, { waitUntil: 'domcontentloaded' });
    await pageB.evaluate(() => window.__customTemplates.openModal());
    assert.equal(await pageB.evaluate(() => window.__customTemplates.list().length), 0, 'machine B starts with zero custom templates');

    // Click 导入备份包 -> real native file chooser event -> set backup zip file
    const [chooser] = await Promise.all([
      pageB.waitForEvent('filechooser', { timeout: 10000 }),
      pageB.click('#ctpl-import-backup-btn')
    ]);
    await chooser.setFiles({ name: 'shared-backup.zip', mimeType: 'application/zip', buffer: fs.readFileSync(allPath) });
    await pageB.waitForFunction(() => window.__customTemplates.list().length === 2, { timeout: 15000 });
    await pageB.waitForFunction(() => document.getElementById('ctpl-upload-status').textContent.includes('成功导入 2 套'));

    const st = await pageB.evaluate(() => {
      const list = window.__customTemplates.list();
      const a = list.find(r => r.clsName === 'clsAlpha');
      const b = list.find(r => r.clsName === 'clsBeta');
      const active = getCurrentTpl();
      return {
        aOpts: a && a.clsOpts, bOpts: b && b.clsOpts,
        aCommon: a.files.find(f => f.name === 'common.sty').text,
        bCommon: b.files.find(f => f.name === 'common.sty').text,
        activeIsCustom: !!(active && active.customTex)
      };
    });
    assert.equal(st.aOpts, '11pt');
    assert.equal(st.bOpts, '12pt');
    assert.ok(st.aCommon.includes('clsAlpha') && !st.aCommon.includes('clsBeta'), 'clsAlpha common.sty restored cleanly');
    assert.ok(st.bCommon.includes('clsBeta') && !st.bCommon.includes('clsAlpha'), 'clsBeta common.sty restored cleanly');
    assert.equal(st.activeIsCustom, false, 'importing into library does not forcibly switch current paper template');
    await pageB.screenshot({ path: path.join(RESULTS_DIR, 'custom-template-share-imported.png') });
    ok('全新电脑环境通过「导入备份包」按钮真实文件选择框恢复全部参数与文件，且不强制改动当前论文模板');

    // Enable imported template from saved list -> exporter uses its files
    const bNewId = await pageB.evaluate(() => window.__customTemplates.list().find(r => r.clsName === 'clsAlpha').id);
    await pageB.click(`#ctpl-saved-list [data-ctpl-act="apply"][data-id="${bNewId}"]`);
    await pageB.waitForFunction(() => getCurrentTpl() && getCurrentTpl().customClsName === 'clsAlpha');
    ok('恢复后的模板可正常一键启用');

    // Re-import via regular official upload input -> idempotent update, no duplicates, no staging pollution
    await pageB.setInputFiles('#ctpl-file-input', { name: 'one-backup.zip', mimeType: 'application/zip', buffer: fs.readFileSync(onePath) });
    await pageB.waitForFunction(() => document.getElementById('ctpl-upload-status').textContent.includes('成功导入 1 套') && document.getElementById('ctpl-upload-status').textContent.includes('更新同名 1 套'));
    assert.equal(await pageB.evaluate(() => window.__customTemplates.list().length), 2, 're-importing same clsName updates instead of duplicating');
    ok('把备份包拖进普通上传框也会自动识别为备份恢复；重复导入同名模板幂等更新不重复建项');

    assert.deepEqual(errors, [], 'zero page script errors: ' + errors.join('; '));
    ok('两台模拟浏览器环境全程 0 页面脚本错误');
    console.log('\n自定义模板备份/分享浏览器测试通过：' + passed + ' 项');
  } finally {
    await browser.close().catch(() => {});
    stopServer(srv);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
