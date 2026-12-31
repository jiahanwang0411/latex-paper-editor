const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const HTML = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
const scriptMatch = HTML.match(/<script id="tex-package-exporter">([\s\S]*?)<\/script>/);
assert.ok(scriptMatch, 'inline tex-package-exporter script present in index.html');
const mod = { exports: {} };
new Function('module', 'exports', scriptMatch[1])(mod, mod.exports);
const X = mod.exports;

function makePngHeaderB64(width, height, totalBytes = 64) {
  const b = Buffer.alloc(Math.max(24, totalBytes), 0);
  Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]).copy(b, 0);
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  return 'data:image/png;base64,' + b.toString('base64');
}

const BS = String.fromCharCode(92);

function richData() {
  return {
    title: 'High-Efficiency Perovskite Modules & Stability',
    authors: [
      { name: 'Alice Zhang', affiliation: 'inst1', email: 'alice@uni.edu', corresponding: true },
      { name: 'Bob Li', affiliation: 'inst1,inst2', email: '', corresponding: false, cofirst: true }
    ],
    affiliations: [
      { id: 'inst1', text: 'Dept. of Energy & Materials, University A' },
      { id: 'inst2', text: 'Institute of Photonics, University B' }
    ],
    abstract: 'We report a cell with \\textbf{high efficiency} and $PCE > 25\\%$ and water \\ce{H2O}. See \\cite{smith2024}.',
    keywords: ['Perovskite', 'Solar & Cells'],
    highlights: ['PCE exceeds 25%', 'Stable under 85% humidity'],
    nomenclature: [{ symbol: '$T$', definition: 'Temperature (K)' }],
    sections: [
      {
        id: 's1', title: '1. Introduction',
        content: 'Introduction cites \\cite{smith2024, lee2022} and \\eqref{eq:eff}.\n\n\\begin{figure}[htbp]\\centering\\includegraphics[width=0.8\\textwidth]{fig1}\\caption{Device \\textbf{A} with $x < 10$}\\label{fig:cell}\\end{figure}'
      },
      {
        id: 's2', title: '2. Results',
        content: 'Missing ref image below and \\todo{check this} and \\SI{25}{\\%}.\n\n\\begin{equation} \\eta = \\frac{V J}{P_{in}} \\label{eq:eff}\\end{equation}\n\n\\includegraphics{missing_asset_xyz}\n\n\\includegraphics{fig2}'
      },
      { id: 'references', title: 'References', content: '[1] OLD PLAIN REFERENCE LINE THAT MUST BE SKIPPED IN BIB MODE' }
    ],
    figures: [
      { id: 'fig1', name: 'device_photo.png', caption: 'Device', width: 80, base64: makePngHeaderB64(600, 400) },
      { id: 'fig2', name: 'SEM图.png', caption: 'SEM', width: 60, base64: makePngHeaderB64(2400, 1600) }
    ],
    credit: 'Alice Zhang: Writing – original draft, Supervision & Funding',
    declaration: 'The authors declare no conflict of interest.',
    dataAvailability: 'Data available on request.',
    acknowledgements: 'Supported by NSFC.'
  };
}

const SAMPLE_BIB = [
  '@article{smith2024,',
  '  title = {A {Nested} {Perovskite} Study},',
  '  author = {Smith, John and Doe, Jane},',
  '  journal = {Adv. Mater.},',
  '  year = {2024}',
  '}',
  '@book{lee2022, title={Book Title}, publisher={Springer}, year={2022}}',
  ''
].join('\n');

test('LaTeX export: CRC32 vector and zero-dependency ZIP binary pass Python zipfile CRC check', () => {
  assert.equal(X.crc32(new TextEncoder().encode('123456789')).toString(16), 'cbf43926');
  const r = X.buildPackage(richData(), { template: { publisher: 'elsevier', name: 'elsarticle' }, bibText: SAMPLE_BIB });
  const tmp = path.join(os.tmpdir(), 'tex-export-test-' + process.pid + '-' + Date.now());
  fs.mkdirSync(tmp, { recursive: true });
  const zp = path.join(tmp, 'pkg.zip');
  fs.writeFileSync(zp, Buffer.from(r.zipBytes));
  const out = execFileSync('python', ['-c',
    'import zipfile,sys,json;z=zipfile.ZipFile(sys.argv[1]);bad=z.testzip();print(json.dumps({"bad":bad,"names":z.namelist(),"main":z.read("main.tex").decode("utf-8")}))',
    zp
  ], { encoding: 'utf8' });
  const parsed = JSON.parse(out);
  assert.equal(parsed.bad, null, 'zipfile.testzip() must find zero CRC errors');
  assert.ok(parsed.names.includes('main.tex') && parsed.names.includes('references.bib') && parsed.names.includes('CHECKLIST.txt'));
  assert.ok(parsed.names.filter(n => n.startsWith('figures/')).length === 2);
  assert.equal(parsed.main, r.mainTex, 'ZIP main.tex bytes round-trip UTF-8 exactly');
  // all archive entry names ASCII-safe
  parsed.names.forEach(n => assert.ok(/^[\x20-\x7E]+$/.test(n), 'zip entry name ASCII-only: ' + n));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('LaTeX export: elsarticle preamble, title number cleanup, image filename remap and missing refs flagged', () => {
  const r = X.buildPackage(richData(), { template: { publisher: 'elsevier', name: 'elsarticle' }, bibText: SAMPLE_BIB });
  const t = r.mainTex;
  assert.ok(t.includes('\\documentclass[preprint,12pt]{elsarticle}'));
  assert.ok(t.includes('\\usepackage{siunitx}') && t.includes('\\usepackage{mhchem}') && t.includes('\\providecommand{\\todo}'));
  assert.ok(t.includes('\\section{Introduction}'), 'manual section number stripped so LaTeX numbers once');
  assert.ok(!t.includes('OLD PLAIN REFERENCE LINE'), 'plain References section skipped in bib mode');
  assert.ok(t.includes('\\bibliography{references}'));
  // fig1 mapped to exported file
  assert.ok(!/\\includegraphics\[width=0\.8\\textwidth\]\{fig1\}/.test(t), 'fig1 reference rewritten to exported filename');
  assert.ok(/\\includegraphics\[width=0\.8\\textwidth\]\{fig_01_fig1\.png\}/.test(t));
  // fig2 matched by filename without extension (myfig -> SEM图.png name lookup via f.name base? f.name is SEM图.png; myfig is NOT fig2!)
  assert.deepEqual(r.stats.missingGraphics, ['missing_asset_xyz'], 'only the unmatched ref reported, all real ones mapped');
  // brace & env balance
  assert.equal(r.stats.braceDiff, 0, 'main.tex braces balanced');
  assert.deepEqual(r.stats.envErrs, [], 'all environments matched');
  // citations & bib match
  assert.deepEqual(r.stats.missingCites, []); // richData cites smith2024 and lee2022 both in SAMPLE_BIB
  assert.ok(r.stats.citeCount === 2 && r.stats.matchedCiteCount === 2);
  // DPI warning for 600px image at 80% textwidth (<300dpi), not for 2400px image
  assert.ok(r.stats.dpiWarningCount >= 1, 'low-resolution bitmap flagged in preflight');
  assert.ok(r.checklist.includes('dpi'));
});

test('LaTeX export: BibTeX nested braces parsed, missing cite keys reported and bibMode plain preserved', () => {
  const d = richData();
  d.sections[0].content += '\n\nExtra citation \\cite{unknown_key_99}.';
  const r = X.buildPackage(d, { template: { publisher: 'elsevier' }, bibText: SAMPLE_BIB });
  assert.deepEqual(r.stats.missingCites, ['unknown_key_99']);
  assert.ok(r.checklist.includes('unknown_key_99'), 'missing key listed in CHECKLIST');
  // bibMode plain keeps References section and no \bibliography
  const rp = X.buildPackage(d, { template: { publisher: 'elsevier' }, bibMode: 'plain', bibText: SAMPLE_BIB });
  assert.ok(rp.mainTex.includes('OLD PLAIN REFERENCE LINE'), 'plain mode keeps references section text');
  assert.ok(!rp.mainTex.includes('\\bibliography{references}'), 'plain mode omits \\bibliography');
});

test('LaTeX export: Wiley fallback uses article + explicit Wiley note, ACS uses achemso class', () => {
  const rw = X.buildPackage(richData(), { template: { publisher: 'wiley', name: 'Adv. Mater.' }, classChoice: 'auto', bibMode: 'bib' });
  assert.ok(rw.mainTex.includes('\\documentclass[12pt]{article}'));
  assert.ok(rw.mainTex.includes('Wiley note: replace documentclass'));
  assert.ok(rw.mainTex.includes('\\maketitle'));
  assert.equal(rw.stats.braceDiff, 0);
  assert.deepEqual(rw.stats.envErrs, []);

  const ra = X.buildPackage(richData(), { template: { publisher: 'acs', name: 'JACS' }, classChoice: 'auto', bibText: SAMPLE_BIB });
  assert.ok(ra.mainTex.includes('\\documentclass{achemso}'));
  // achemso requires title/author metadata BEFORE \begin{document}
  const beginDocIdx = ra.mainTex.indexOf('\\begin{document}');
  assert.ok(ra.mainTex.indexOf('\\title{') > 0 && ra.mainTex.indexOf('\\title{') < beginDocIdx, 'achemso title in preamble');
  assert.ok(ra.mainTex.indexOf('\\author{Alice Zhang}') < beginDocIdx, 'achemso author in preamble');
  assert.ok(ra.mainTex.includes('\\affiliation{') && ra.mainTex.includes('\\email{alice@uni.edu}'), 'achemso affil & email commands');
  assert.ok(!ra.mainTex.includes('\\date{'), 'achemso must not use generic \\date block');
  assert.ok(!ra.mainTex.includes('\\bibliographystyle'), 'achemso manages bst itself; extra \\bibliographystyle breaks bibtex');
  assert.ok(ra.mainTex.includes('\\bibliography{references}'));
  assert.equal(ra.stats.braceDiff, 0);
  assert.deepEqual(ra.stats.envErrs, []);
});

test('LaTeX export: conditional siunitx/mhchem loading and legacy celsius warning', () => {
  const plain = richData();
  plain.abstract = 'Plain abstract with $T_{eff}$ only.';
  plain.sections = [{ id: 's1', title: '1. Introduction', content: 'No special unit or chemistry macros here.' }];
  const rPlain = X.buildPackage(plain, { template: { publisher: 'elsevier' }, bibText: SAMPLE_BIB });
  assert.ok(!rPlain.mainTex.includes('usepackage{siunitx}'), 'siunitx omitted when unused');
  assert.ok(!rPlain.mainTex.includes('usepackage{mhchem}'), 'mhchem omitted when unused');

  const withSi = richData();
  withSi.abstract = 'No chemistry macros in abstract.';
  withSi.sections = [{ id: 's1', title: '1. Introduction', content: 'Anneal at \\SI{85}{\\celsius} and \\SI{25}{\\%}.' }];
  const rSi = X.buildPackage(withSi, { template: { publisher: 'elsevier' }, bibText: SAMPLE_BIB });
  assert.ok(rSi.mainTex.includes('\\usepackage{siunitx}'));
  assert.ok(!rSi.mainTex.includes('\\usepackage{mhchem}'));
  assert.ok(rSi.checklist.includes('\\degreeCelsius'), 'legacy \\celsius warning recorded in CHECKLIST');
});
