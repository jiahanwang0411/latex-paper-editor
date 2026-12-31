const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');
const zlib = require('zlib');

const REPO_ROOT = path.resolve(__dirname, '..');
const LC = require(path.join(REPO_ROOT, 'scripts', 'local_compile_server.js'));

function httpReq(port, method, p, bodyObj, headers = {}) {
  return new Promise((resolve, reject) => {
    const body = bodyObj ? Buffer.from(JSON.stringify(bodyObj), 'utf8') : null;
    const req = http.request({
      host: '127.0.0.1', port, path: p, method,
      agent: false,
      headers: {
        'Connection': 'close',
        ...(body ? { 'Content-Type': 'application/json', 'Content-Length': body.length } : {}),
        ...headers
      }
    }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(raw.toString('utf8')); } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, raw, json });
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function makeValidPngB64() {
  function chunk(type, data) {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0);
    return Buffer.concat([len, td, crc]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(16, 0); ihdr.writeUInt32BE(16, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  const rawRows = [];
  for (let y = 0; y < 16; y++) rawRows.push(Buffer.alloc(1 + 16 * 3, 90));
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rawRows))), chunk('IEND', Buffer.alloc(0))
  ]);
  return png.toString('base64');
}

function b64Text(s) { return Buffer.from(s, 'utf8').toString('base64'); }

test('Local compile server (Node): health, static serving, TeX env detection, real PDF compile, error parsing and security guards', async (t) => {
  const server = await LC.startServer(0, '127.0.0.1');
  t.after(() => {
    try { if (server.closeAllConnections) server.closeAllConnections(); } catch (_) {}
    server.close();
  });
  const port = server.address().port;

  const health = await httpReq(port, 'GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.service, 'local-latex-compile');

  const home = await httpReq(port, 'GET', '/');
  assert.equal(home.status, 200);
  assert.ok(home.raw.toString('utf8').includes('local-compile-bridge-ui'), 'root serves editor with local compile bridge UI');

  // Path traversal on static GET blocked
  const travGet = await httpReq(port, 'GET', '/../../package.json');
  assert.ok([400, 403, 404].includes(travGet.status));

  const envRes = await httpReq(port, 'GET', '/api/latex-env');
  assert.equal(envRes.status, 200);
  assert.equal(envRes.json.ok, true);
  if (!envRes.json.available) {
    t.skip('No local pdflatex installed — skipping real compile assertions');
    return;
  }
  assert.ok(envRes.json.pdflatex.toLowerCase().includes('pdflatex'));
  assert.ok(envRes.json.bibtex && fs.existsSync(envRes.json.bibtex), 'bibtex found alongside pdflatex');

  const mainTex = [
    '\\documentclass{article}',
    '\\usepackage{graphicx}',
    '\\usepackage{amsmath}',
    '\\graphicspath{{figures/}}',
    '\\title{Local Bridge Verification}',
    '\\author{Alice Zhang}',
    '\\begin{document}',
    '\\maketitle',
    'Citations \\cite{smith2024} and Eq.~\\eqref{eq:1} and Fig.~\\ref{fig:1}.',
    '\\begin{equation} E=mc^2 \\label{eq:1} \\end{equation}',
    '\\begin{figure}[htbp]\\centering\\includegraphics[width=0.3\\textwidth]{pic.png}\\caption{Tiny}\\label{fig:1}\\end{figure}',
    '\\bibliographystyle{plain}',
    '\\bibliography{references}',
    '\\end{document}'
  ].join('\n');
  const bib = '@article{smith2024, title={Paper One}, author={Smith, John}, journal={Nature}, year={2024}}\n';

  const goodFiles = [
    { name: 'main.tex', b64: b64Text(mainTex) },
    { name: 'references.bib', b64: b64Text(bib) },
    { name: 'figures/pic.png', b64: makeValidPngB64() }
  ];
  const goodRes = await httpReq(port, 'POST', '/api/compile', { files: goodFiles });
  assert.equal(goodRes.status, 200);
  assert.equal(goodRes.json.success, true, 'compile failed: ' + JSON.stringify(goodRes.json.errors) + ' passes=' + JSON.stringify(goodRes.json.passes));
  assert.equal(goodRes.json.bibtexRan, true);
  assert.equal(goodRes.json.errors.length, 0);
  const pdfBuf = Buffer.from(goodRes.json.pdfBase64, 'base64');
  assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(pdfBuf.length > 5000);

  const badMain = mainTex.replace('Citations', 'Bad \\undefinedbridgecmd{1}\nCitations');
  const badRes = await httpReq(port, 'POST', '/api/compile', {
    files: [
      { name: 'main.tex', b64: b64Text(badMain) },
      { name: 'references.bib', b64: b64Text(bib) },
      { name: 'figures/pic.png', b64: makeValidPngB64() }
    ]
  });
  assert.equal(badRes.status, 200);
  assert.equal(badRes.json.success, false);
  assert.ok(badRes.json.errors.some(e => /Undefined control sequence/.test(e.message)), 'undefined control sequence captured: ' + JSON.stringify(badRes.json.errors.slice(0, 3)));

  const trav = await httpReq(port, 'POST', '/api/compile', { files: [{ name: '../escape.tex', b64: b64Text('x') }] });
  assert.equal(trav.status, 400);
  const batFile = await httpReq(port, 'POST', '/api/compile', { files: [{ name: 'run.bat', text: 'echo bad' }] });
  assert.equal(batFile.status, 400);

  const badOrigin = await httpReq(port, 'POST', '/api/compile', { files: goodFiles }, { Origin: 'https://evil.example.com' });
  assert.equal(badOrigin.status, 403);
});
