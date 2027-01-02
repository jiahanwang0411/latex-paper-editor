const fs = require('fs');
const path = require('path');
const { JSDOM, requestInterceptor } = require('jsdom');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const INDEX_HTML = path.join(REPO_ROOT, 'index.html');
const KATEX_DIST = path.join(REPO_ROOT, 'node_modules', 'katex', 'dist');
const REPO_VENDOR = path.join(REPO_ROOT, 'vendor');

const katexInterceptor = requestInterceptor((request) => {
  const url = request.url;
  if (url.includes('example.test/vendor/')) {
    const rel = decodeURIComponent(url.split('example.test/vendor/')[1].split('?')[0]);
    const fp = path.join(REPO_ROOT, 'vendor', rel);
    if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
      const ct = fp.endsWith('.js') ? 'application/javascript' : fp.endsWith('.css') ? 'text/css' : fp.endsWith('.woff2') ? 'font/woff2' : 'application/octet-stream';
      return new Response(fs.readFileSync(fp), { status: 200, headers: { 'Content-Type': ct } });
    }
    return new Response('', { status: 404 });
  }
  if (url.includes('KaTeX/0.16.9/katex.min.js')) {
    return new Response(fs.readFileSync(path.join(KATEX_DIST, 'katex.min.js')), {
      status: 200,
      headers: { 'Content-Type': 'application/javascript' },
    });
  }
  if (url.includes('KaTeX/0.16.9/katex.min.css')) {
    return new Response(fs.readFileSync(path.join(KATEX_DIST, 'katex.min.css')), {
      status: 200,
      headers: { 'Content-Type': 'text/css' },
    });
  }
  // Stub font files and block all other external requests for deterministic offline tests
  if (/\.(woff2?|ttf|otf)(\?|$)/.test(url)) {
    return new Response(Buffer.alloc(0), { status: 200, headers: { 'Content-Type': 'font/woff2' } });
  }
  if (url.startsWith('https://cdnjs.cloudflare.com/')) {
    return new Response('', { status: 200 });
  }
  return undefined;
});

/**
 * Boots the real index.html in jsdom with real KaTeX.
 * @param {object} opts
 * @param {object} [opts.paperData] Pre-seeded localStorage paper data
 * @param {string} [opts.templateId] Pre-selected template ID (skips landing page)
 */
async function loadEditor(opts = {}) {
  const html = fs.readFileSync(INDEX_HTML, 'utf8');
  const templateId = opts.templateId || 'elsevier-base';

  const dom = new JSDOM(html, {
    url: 'https://example.test/index.html',
    runScripts: 'dangerously',
    resources: { interceptors: [katexInterceptor] },
    pretendToBeVisual: true,
    beforeParse(window) {
      window.localStorage.setItem('selected_template', templateId);
      if (opts.lang) window.localStorage.setItem('lp_ui_lang', opts.lang);
      if (opts.paperData) {
        window.localStorage.setItem('solar_energy_paper_v5', JSON.stringify(opts.paperData));
      }
      if (!window.CSS.escape) window.CSS.escape = (s) => String(s).replace(/[^a-zA-Z0-9_-]/g, '_');
        if (!window.ResizeObserver) {
          window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
        }
        window.confirm = () => true;
      window.alert = () => {};
      if (window.Element && !window.Element.prototype.scrollTo) {
        window.Element.prototype.scrollTo = function () {};
      }
    }
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for editor load')), 15000);
    dom.window.addEventListener('load', () => {
      clearTimeout(timer);
      setTimeout(resolve, 50); // let initEditor finish
    });
  });

  const { window } = dom;
  const document = window.document;
  return {
    dom,
    window,
    document,
    eval: (code) => window.eval(code),
    close: () => window.close(),
  };
}

module.exports = { loadEditor };
