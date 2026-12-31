// Real LaTeX compilation test of the exported submission ZIP using local MiKTeX (or TeX Live).
// Auto-skips on machines without pdflatex/bibtex so CI and non-LaTeX contributors stay green.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');

const HTML = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
const scriptMatch = HTML.match(/<script id="tex-package-exporter">([\s\S]*?)<\/script>/);
assert.ok(scriptMatch, 'inline tex-package-exporter script present in index.html');
const mod = { exports: {} };
new Function('module', 'exports', scriptMatch[1])(mod, mod.exports);
const X = mod.exports;

function findTeXBinary(name) {
  const exe = process.platform === 'win32' ? name + '.exe' : name;
  const envDir = process.env.MIKTEX_BIN_DIR;
  const candidates = [
    envDir && path.join(envDir, exe),
    process.platform === 'win32' ? 'D:\\软件安装\\MiKTeX\\miktex\\bin\\x64\\' + exe : null,
    process.platform === 'win32' && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs', 'MiKTeX', 'miktex', 'bin', 'x64', exe) : null,
    process.platform === 'win32' ? 'C:\\Program Files\\MiKTeX\\miktex\\bin\\x64\\' + exe : null
  ].filter(Boolean);
  for (const p of candidates) if (fs.existsSync(p)) return p;
  // PATH fallback
  const which = process.platform === 'win32' ? 'where' : 'which';
  const r = spawnSync(which, [exe], { encoding: 'utf8' });
  if (r.status === 0 && r.stdout.trim()) return r.stdout.trim().split(/\r?\n/)[0];
  return null;
}

// Build a real, decodable 32x24 RGB PNG (zlib + CRC32) so pdflatex can actually read the image.
function makeRealPngB64() {
  function chunk(type, data) {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(X.crc32(td) >>> 0, 0);
    return Buffer.concat([len, td, crc]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(32, 0); ihdr.writeUInt32BE(24, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0; // 8-bit truecolor
  const rows = [];
  for (let y = 0; y < 24; y++) {
    const row = Buffer.alloc(1 + 32 * 3);
    for (let x = 0; x < 32; x++) {
      row[1 + x * 3] = 40 + x * 3; row[2 + x * 3] = 110; row[3 + x * 3] = 200 - y * 4;
    }
    rows.push(row);
  }
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0))
  ]);
  return 'data:image/png;base64,' + png.toString('base64');
}

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: 120000, maxBuffer: 16 * 1024 * 1024 });
  return { rc: r.status, out: String(r.stdout || '') + String(r.stderr || ''), err: r.error };
}

const pdflatex = findTeXBinary('pdflatex');
const bibtex = findTeXBinary('bibtex');

const SAMPLE_BIB = [
  '@article{smith2024, title = {Halide Perovskite Photovoltaics}, author = {Smith, John and Doe, Jane}, journal = {Adv. Mater.}, year = {2024}, volume = {36}, pages = {2301234}}',
  '@article{lee2022, title = {Ion Migration and Passivation}, author = {Lee, Minho and Kim, Sora}, journal = {Energy Environ. Sci.}, year = {2022}, volume = {15}, pages = {1120--1132}}',
  ''
].join('\n\n');

function fixtureData() {
  const img = makeRealPngB64();
  return {
    title: 'Interface Passivation for Perovskite Solar Cells',
    authors: [
      { name: 'Alice Zhang', affiliation: 'inst1', email: 'alice@example.edu', corresponding: true },
      { name: 'Bob Li', affiliation: 'inst1,inst2', email: '', corresponding: false, cofirst: true }
    ],
    affiliations: [
      { id: 'inst1', text: 'Department of Materials, University A, Shanghai 200240, China' },
      { id: 'inst2', text: 'Institute of Photonics, University B, Beijing 100871, China' }
    ],
    abstract: 'Cells reach $PCE = 25.3\\%$ with \\ce{H2O} stability test. See \\cite{smith2024}.',
    keywords: ['Perovskite', 'Passivation'],
    highlights: ['PCE exceeds 25%', 'Stable in humid air'],
    nomenclature: [{ symbol: '$V_{OC}$', definition: 'Open-circuit voltage' }],
    sections: [
      {
        id: 's1', title: '1. Introduction',
        content: 'Cells are stable at $85\\,^{\\circ}\\mathrm{C}$ \\cite{smith2024,lee2022} (Eq.~\\eqref{eq:eff}, Fig.~\\ref{fig:cell}).\n\n\\begin{equation}\n\\eta = \\frac{V_{OC} J_{SC} FF}{P_{in}} \\label{eq:eff}\n\\end{equation}\n\n\\begin{figure}[htbp]\n\\centering\n\\includegraphics[width=0.6\\textwidth]{fig1}\n\\caption{Device curve}\n\\label{fig:cell}\n\\end{figure}'
      },
      {
        id: 's2', title: '2. Results',
        content: 'Table~\\ref{tab:cond} and \\todo{verify}.\n\n\\begin{table}[htbp]\n\\centering\n\\caption{Parameters}\n\\label{tab:cond}\n\\begin{tabular}{lc}\n\\toprule\nDevice & PCE (\\%) \\\\\n\\midrule\nTarget & 25.3 \\\\\n\\bottomrule\n\\end{tabular}\n\\end{table}'
      },
      { id: 'references', title: 'References', content: '[1] plain text reference skipped in bib mode' }
    ],
    figures: [{ id: 'fig1', name: 'curve.png', caption: 'Curve', width: 80, base64: img }],
    credit: 'Alice Zhang: Writing. Bob Li: Investigation.',
    declaration: 'No conflict of interest.',
    dataAvailability: 'Available on request.',
    acknowledgements: 'NSFC support.'
  };
}

test('LaTeX real compilation (MiKTeX pdflatex + bibtex): elsarticle preprint/review, article, achemso all compile cleanly', (t) => {
  if (!pdflatex || !bibtex) {
    t.skip('pdflatex/bibtex not found on this machine — skipping real TeX compilation');
    return;
  }
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tex-miktex-verify-'));
  t.after(() => { try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch (_) {} });

  const cases = [
    ['elsarticle-preprint', 'elsevier'],
    ['elsarticle-review', 'elsevier'],
    ['article', 'wiley'],
    ['achemso', 'acs']
  ];
  const summary = [];

  for (const [choice, publisher] of cases) {
    const res = X.buildPackage(fixtureData(), {
      classChoice: choice, bibMode: 'bib', bibText: SAMPLE_BIB,
      template: { publisher, name: 'Test Journal', badge: 'T' }
    });
    const dir = path.join(tmpRoot, choice);
    fs.mkdirSync(dir, { recursive: true });
    for (const f of res.files) {
      const p = path.join(dir, f.name);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, Buffer.from(f.data));
    }
    const flags = ['-disable-installer', '-interaction=nonstopmode', '-file-line-error'];
    const r1 = run(pdflatex, [...flags, 'main.tex'], dir);
    const rb = run(bibtex, ['main'], dir);
    const r2 = run(pdflatex, [...flags, 'main.tex'], dir);
    const r3 = run(pdflatex, [...flags, 'main.tex'], dir);

    assert.equal(r1.rc, 0, `${choice} pass1 failed:\n` + r1.out.slice(-2000));
    assert.equal(rb.rc, 0, `${choice} bibtex failed:\n` + rb.out.slice(-1500));
    assert.equal(r2.rc, 0, `${choice} pass2 failed:\n` + r2.out.slice(-2000));
    assert.equal(r3.rc, 0, `${choice} pass3 failed:\n` + r3.out.slice(-2000));

    const log = fs.readFileSync(path.join(dir, 'main.log'), 'utf8');
    assert.ok(!/Undefined control sequence|LaTeX Error/.test(log), `${choice} log must have no LaTeX errors`);
    assert.ok(!/LaTeX Warning: (?:Reference|Citation).*undefined/.test(log), `${choice} all citations and refs resolved`);
    const bbl = fs.readFileSync(path.join(dir, 'main.bbl'), 'utf8');
    assert.ok((bbl.match(/\\bibitem/g) || []).length === 2, `${choice} both bib entries appear in bbl`);
    const pdf = fs.readFileSync(path.join(dir, 'main.pdf'));
    assert.equal(pdf.subarray(0, 5).toString('ascii'), '%PDF-', `${choice} valid PDF produced`);
    assert.ok(pdf.length > 10000, `${choice} PDF non-trivial size`);
    summary.push(`${choice}: PDF ${pdf.length} bytes OK`);
  }
  console.log('  MiKTeX real compile summary ->', summary.join(' | '));
});
