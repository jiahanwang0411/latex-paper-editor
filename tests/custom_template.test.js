const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const HTML = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
const m = HTML.match(/<script id="tex-package-exporter">([\s\S]*?)<\/script>/);
const mod = { exports: {} };
new Function('module', 'exports', m[1])(mod, mod.exports);
const X = mod.exports;
const LC = require(path.resolve(__dirname, '..', 'scripts', 'local_compile_server.js'));

function baseData() {
  return {
    title: 'Custom Template Frontmatter Verification',
    authors: [
      { name: 'Alice Zhang', affiliation: 'inst1', email: 'alice@example.edu', corresponding: true },
      { name: 'Bob Li', affiliation: 'inst2', email: '', corresponding: false }
    ],
    affiliations: [
      { id: 'inst1', text: 'Department of Physics, University A' },
      { id: 'inst2', text: 'Institute of Optics, University B' }
    ],
    abstract: 'Abstract with citation \\cite{smith2024} and $E=mc^2$.',
    keywords: ['Custom Class', 'Perovskite'],
    sections: [
      { id: 's1', title: '1. Introduction', content: 'Body text cites \\cite{smith2024} and Eq.~\\eqref{eq:1}.\n\\begin{equation}a=b\\label{eq:1}\\end{equation}' },
      { id: 'references', title: 'References', content: '[1] skip me' }
    ],
    figures: []
  };
}

const BIB = '@article{smith2024, title={A Study}, author={Smith, John}, journal={Nature}, year={2024}}\n';

test('Custom template export: Elsevier frontmatter family + keywords env + bundled cls/sty/bst into ZIP', () => {
  const tpl = {
    publisher: 'custom', name: 'Test CAS', customTex: true, customClsName: 'cas-sc', customClassOpts: 'a4paper,fleqn',
    customBst: 'cas-model1-num-names', customFmFamily: 'elsarticle', customKeywordStyle: 'keywordsEnv', customKeywordSep: true,
    extraTemplateFiles: [
      { name: 'cas-sc.cls', text: '% official cas-sc cls placeholder' },
      { name: 'cas common.sty', text: '% helper sty with space in name' },
      { name: 'cas-model1-num-names.bst', text: '% bst content' },
      { name: 'sample.tex', text: 'SAMPLE TEX SHOULD NOT BE BUNDLED AT ROOT' }
    ]
  };
  const r = X.buildPackage(baseData(), { template: tpl, classChoice: 'auto', bibMode: 'bib', bibText: BIB });
  const t = r.mainTex;
  assert.ok(t.includes('\\documentclass[a4paper,fleqn]{cas-sc}'));
  assert.ok(t.includes('\\begin{frontmatter}') && t.includes('\\end{frontmatter}'));
  assert.ok(t.includes('\\begin{keywords}\nCustom Class \\sep Perovskite\n\\end{keywords}'));
  assert.ok(t.includes('\\bibliographystyle{cas-model1-num-names}') && t.includes('\\bibliography{references}'));
  assert.ok(t.includes('\\usepackage{hyperref}') && t.includes('\\hypersetup{'), 'hyperref loaded without option clash');
  const names = r.files.map(f => f.name);
  assert.ok(names.includes('cas-sc.cls') && names.includes('cas-model1-num-names.bst') && names.includes('cas_common.sty'), 'space sanitized to underscore for TeX-safe filename');
  assert.ok(!names.includes('sample.tex'), 'sample .tex not dumped into root');
  assert.equal(r.stats.bundledTemplateFileCount, 3);
  assert.ok(r.checklist.includes('cas-sc.cls') && !r.checklist.includes('包内未捆绑'));
  assert.equal(r.stats.braceDiff, 0);
  assert.deepEqual(r.stats.envErrs, []);
});

test('Custom template export: Springer svjour, IEEEtran, ACS-family and generic frontmatter profiles', () => {
  const sv = X.buildPackage(baseData(), {
    template: { publisher: 'custom', customTex: true, customClsName: 'svjour3', customFmFamily: 'svjour', extraTemplateFiles: [] },
    classChoice: 'auto', bibMode: 'bib', bibText: BIB
  });
  assert.ok(sv.mainTex.includes('\\documentclass{svjour3}') && sv.mainTex.includes('\\institute{') && sv.mainTex.includes(' \\at '));
  assert.ok(sv.mainTex.includes('\\keywords{Custom Class \\and Perovskite}'));

  const ie = X.buildPackage(baseData(), {
    template: { publisher: 'custom', customTex: true, customClsName: 'IEEEtran', customFmFamily: 'ieee', extraTemplateFiles: [] },
    classChoice: 'auto', bibMode: 'bib', bibText: BIB
  });
  assert.ok(ie.mainTex.includes('\\IEEEauthorblockN{Alice Zhang}') && ie.mainTex.includes('\\begin{IEEEkeywords}'));

  const acsLike = X.buildPackage(baseData(), {
    template: { publisher: 'custom', customTex: true, customClsName: 'myacs', customFmFamily: 'achemso', customBst: 'achemso', extraTemplateFiles: [] },
    classChoice: 'auto', bibMode: 'bib', bibText: BIB
  });
  const bdIdx = acsLike.mainTex.indexOf('\\begin{document}');
  assert.ok(acsLike.mainTex.indexOf('\\author{Alice Zhang}') < bdIdx && acsLike.mainTex.includes('\\affiliation{'));

  // Explicit dropdown class override should beat template default class
  const overridden = X.buildPackage(baseData(), {
    template: { publisher: 'custom', customTex: true, customClsName: 'cas-sc', customFmFamily: 'elsarticle', extraTemplateFiles: [] },
    classChoice: 'article', bibMode: 'bib', bibText: BIB
  });
  assert.ok(overridden.mainTex.includes('\\documentclass[12pt]{article}'));
});

test('Custom template files compile for real in MiKTeX (bundled custom .cls + helper .sty + custom-named .bst)', async (t) => {
  const env = await LC.detectTexEnv(true);
  if (!env.available) { t.skip('MiKTeX not installed'); return; }

  // Find a real standard .bst on this machine to pack under our custom bst filename
  const unsrtCandidates = [
    'D:\\软件安装\\MiKTeX\\bibtex\\bst\\bibtex\\unsrt.bst',
    env.binDir ? path.resolve(env.binDir, '..', '..', '..', 'bibtex', 'bst', 'bibtex', 'unsrt.bst') : ''
  ].filter(Boolean);
  const unsrtPath = unsrtCandidates.find(p => fs.existsSync(p));
  if (!unsrtPath) { t.skip('unsrt.bst source not found locally'); return; }
  const bstContent = fs.readFileSync(unsrtPath, 'utf8');

  const clsContent = [
    '\\NeedsTeXFormat{LaTeX2e}',
    '\\ProvidesClass{jpcustom}[2026/12/31 Custom journal class test]',
    '\\LoadClass[11pt]{article}',
    '\\RequirePackage{jphelper}',
    '\\AtBeginDocument{\\renewcommand{\\abstractname}{Custom Template Abstract}}',
    '\\endinput'
  ].join('\n');
  const styContent = '\\NeedsTeXFormat{LaTeX2e}\\ProvidesPackage{jphelper}\\RequirePackage{xcolor}\\definecolor{jpblue}{RGB}{20,60,160}\\endinput\n';

  const r = X.buildPackage(baseData(), {
    template: {
      publisher: 'custom', customTex: true, name: 'JP Custom', customClsName: 'jpcustom', customClassOpts: '12pt',
      customBst: 'jpcustom-num', customFmFamily: 'generic', customKeywordStyle: 'inline',
      extraTemplateFiles: [
        { name: 'jpcustom.cls', text: clsContent },
        { name: 'jphelper.sty', text: styContent },
        { name: 'jpcustom-num.bst', text: bstContent }
      ]
    },
    classChoice: 'auto', bibMode: 'bib', bibText: BIB
  });

  assert.ok(r.mainTex.includes('\\documentclass[12pt]{jpcustom}'));
  assert.ok(r.mainTex.includes('\\bibliographystyle{jpcustom-num}'));

  const res = await LC.compileLatex({
    files: r.files.map(f => ({ name: f.name, b64: Buffer.from(f.data).toString('base64') })),
    enableInstaller: true
  });
  assert.equal(res.success, true, 'custom class compile failed: ' + JSON.stringify(res.errors) + ' bibRc=' + res.bibtexRc);
  assert.equal(res.bibtexRan, true);
  assert.equal(res.warnings.undefinedRefs.length, 0, 'citations resolved using bundled custom bst');
  assert.ok(res.pdfBase64.length > 1000);
});
