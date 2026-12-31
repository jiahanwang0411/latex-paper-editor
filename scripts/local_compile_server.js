#!/usr/bin/env node
/**
 * LaTeX Paper Live Editor — Local LaTeX Compile Bridge (no Overleaf required).
 *
 * Zero-dependency pure Node.js implementation. Serves the editor on
 * http://127.0.0.1:<port> and compiles exported LaTeX bundles with the user's
 * local pdflatex + bibtex (MiKTeX or TeX Live).
 *
 * Usage:
 *   node scripts/local_compile_server.js [--port 7865] [--no-browser]
 */
'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const SCRIPT_DIR = __dirname;
const REPO_ROOT = path.dirname(SCRIPT_DIR);
const IS_WIN = process.platform === 'win32';
const MAX_BODY_BYTES = 220 * 1024 * 1024;

const ALLOWED_EXTS = new Set([
  '.tex', '.bib', '.cls', '.sty', '.bst', '.def', '.cfg',
  '.png', '.jpg', '.jpeg', '.pdf', '.eps', '.txt', '.md', '.csv', '.dat'
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8'
};

let envCache = { time: 0, data: null };

function isFile(p) {
  try { return !!p && fs.statSync(p).isFile(); } catch (_) { return false; }
}

function isDir(p) {
  try { return !!p && fs.statSync(p).isDirectory(); } catch (_) { return false; }
}

function safeRelName(raw) {
  if (!raw || typeof raw !== 'string') throw new Error('Empty file name');
  const s = raw.replace(/\\/g, '/').trim();
  if (s.startsWith('/') || /^[a-zA-Z]:/.test(s)) throw new Error('Absolute paths are not allowed: ' + raw);
  const parts = s.split('/').filter(p => p !== '' && p !== '.');
  if (parts.some(p => p === '..') || parts.length === 0) throw new Error('Parent directory traversal is not allowed: ' + raw);
  const rel = parts.join('/');
  if (rel.length > 200 || parts.length > 5) throw new Error('Path too long/deep: ' + raw);
  const ext = path.posix.extname(rel).toLowerCase();
  if (!ALLOWED_EXTS.has(ext)) throw new Error('File extension not allowed for LaTeX build: ' + rel);
  return rel;
}

function normalizePayloadFiles(files) {
  if (!Array.isArray(files) || files.length === 0) throw new Error('files list must be a non-empty array');
  if (files.length > 400) throw new Error('Too many files in one build (max 400)');
  const out = [];
  const names = new Set();
  let total = 0;
  for (const item of files) {
    if (!item || typeof item !== 'object') throw new Error('Each file entry must be an object');
    const rel = safeRelName(String(item.name || ''));
    const data = item.text !== undefined && item.text !== null
      ? Buffer.from(String(item.text), 'utf8')
      : Buffer.from(String(item.b64 || ''), 'base64');
    total += data.length;
    if (total > 180 * 1024 * 1024) throw new Error('Total uncompressed build size exceeds 180 MB');
    if (names.has(rel)) continue;
    names.add(rel);
    out.push({ rel, data });
  }
  if (!names.has('main.tex')) throw new Error('Package must include main.tex');
  return out;
}

function writeFilesToDir(baseDir, pairs) {
  for (const { rel, data } of pairs) {
    const dest = path.join(baseDir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data);
  }
}

function killTree(proc) {
  if (!proc || proc.exitCode !== null || proc.signalCode) return;
  try {
    if (IS_WIN) {
      spawnSync('taskkill', ['/F', '/T', '/PID', String(proc.pid)], { stdio: 'ignore', timeout: 10000 });
    } else {
      try { process.kill(-proc.pid, 'SIGKILL'); } catch (_) { try { proc.kill('SIGKILL'); } catch (__) {} }
    }
  } catch (_) {
    try { proc.kill('SIGKILL'); } catch (__) {}
  }
}

// Simpler accurate runProc with explicit timeout tracking
function execTimed(cmd, args, cwd, timeoutMs) {
  return new Promise((resolve) => {
    const start = Date.now();
    let timedOut = false;
    let child;
    try {
      child = spawn(cmd, args, {
        cwd, stdio: ['ignore', 'pipe', 'pipe'], shell: false, windowsHide: true, detached: !IS_WIN
      });
    } catch (e) {
      return resolve({ cmd: path.basename(cmd), rc: -1, timedOut: false, ms: 0, out: String(e.message || e) });
    }
    const chunks = [];
    let totalBytes = 0;
    const onData = d => {
      if (totalBytes < 32 * 1024 * 1024) { chunks.push(d); totalBytes += d.length; }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    let done = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
    }, timeoutMs);
    const finish = code => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({
        cmd: path.basename(cmd),
        rc: timedOut ? -999 : (typeof code === 'number' ? code : -1),
        timedOut,
        ms: Date.now() - start,
        out: Buffer.concat(chunks).toString('utf8')
      });
    };
    child.on('error', () => finish(-1));
    child.on('close', code => finish(code));
  });
}

function findOnPath(exeName) {
  const pathEnv = process.env.PATH || '';
  const sep = IS_WIN ? ';' : ':';
  const suffixes = IS_WIN ? ['', '.exe', '.cmd', '.bat'] : [''];
  for (const dir of pathEnv.split(sep).filter(Boolean)) {
    for (const suf of suffixes) {
      const p = path.join(dir.replace(/^"|"$/g, ''), exeName + suf);
      if (isFile(p) && (!IS_WIN || suf !== '.cmd' || !exeName.endsWith('.exe'))) {
        if (suf === '.exe' || !IS_WIN || suf === '') return p;
      }
    }
  }
  return null;
}

function extractExeFromIni(val) {
  if (!val) return null;
  let m = val.match(/"([^"]+\.exe)"/i);
  if (m && isFile(m[1])) return m[1];
  m = val.match(/([^\s"]+pdflatex[^\s"]*?\.exe)/i);
  if (m && isFile(m[1])) return m[1];
  const first = val.trim().replace(/^"|"$/g, '').split(' ')[0];
  if (isFile(first)) return first;
  return null;
}

async function detectTexEnv(force = false) {
  const now = Date.now();
  if (!force && envCache.data && (now - envCache.time) < 15000) return envCache.data;

  const pdCands = [];
  const bibCands = [];
  const wPd = findOnPath('pdflatex.exe');
  if (wPd) pdCands.push(wPd);
  const wBib = findOnPath('bibtex.exe');
  if (wBib) bibCands.push(wBib);
  if (!IS_WIN) {
    for (const d of (process.env.PATH || '').split(':')) {
      if (isFile(path.join(d, 'pdflatex'))) pdCands.push(path.join(d, 'pdflatex'));
      if (isFile(path.join(d, 'bibtex'))) bibCands.push(path.join(d, 'bibtex'));
    }
  }

  // Parse TeXstudio settings for the exact engine configured there
  const appdata = process.env.APPDATA || '';
  const iniPaths = [];
  if (appdata) {
    iniPaths.push(path.join(appdata, 'texstudio', 'texstudio.ini'));
    iniPaths.push(path.join(appdata, 'texstudio', 'Texmaker.ini'));
  }
  iniPaths.push(path.join(os.homedir(), '.config', 'texstudio', 'texstudio.ini'));
  for (const ip of iniPaths) {
    if (!isFile(ip)) continue;
    try {
      const lines = fs.readFileSync(ip, 'utf8').split(/\r?\n/);
      for (const ln of lines) {
        const eq = ln.indexOf('=');
        if (eq < 0) continue;
        const key = ln.slice(0, eq).trim().toLowerCase();
        const val = ln.slice(eq + 1);
        if (key.endsWith('commands\\pdflatex')) {
          const exe = extractExeFromIni(val);
          if (exe) pdCands.push(exe);
        } else if (key.endsWith('commands\\bibtex')) {
          const exe = extractExeFromIni(val);
          if (exe) bibCands.push(exe);
        }
      }
    } catch (_) {}
  }

  const dirs = [];
  if (IS_WIN) {
    dirs.push(
      'D:\\软件安装\\MiKTeX\\miktex\\bin\\x64',
      path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs', 'MiKTeX', 'miktex', 'bin', 'x64'),
      'C:\\Program Files\\MiKTeX\\miktex\\bin\\x64',
      'C:\\Program Files (x86)\\MiKTeX\\miktex\\bin\\x64'
    );
    // Non-recursive shallow scan of drive roots to find <Drive>:\<any>\MiKTeX\miktex\bin\x64 or TeX Live
    for (const root of ['C:\\', 'D:\\', 'E:\\']) {
      if (!isDir(root)) continue;
      let l1 = [];
      try { l1 = fs.readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => path.join(root, e.name)); } catch (_) {}
      for (const p1 of l1) {
        const base = path.basename(p1).toLowerCase();
        if (base === 'windows' || base === 'program files' || base === 'program files (x86)') {
          // still check MiKTeX inside Program Files handled above
        }
        const direct = path.join(p1, 'miktex', 'bin', 'x64');
        if (isDir(direct)) dirs.push(direct);
        try {
          const l2 = fs.readdirSync(p1, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => path.join(p1, e.name));
          for (const p2 of l2) {
            if (path.basename(p2).toLowerCase() === 'miktex') {
              const b = path.join(p2, 'miktex', 'bin', 'x64');
              if (isDir(b)) dirs.push(b);
            }
          }
        } catch (_) {}
      }
    }
    for (const root of ['C:\\texlive', 'D:\\texlive']) {
      if (isDir(root)) {
        for (const e of fs.readdirSync(root, { withFileTypes: true })) {
          if (e.isDirectory()) dirs.push(path.join(root, e.name, 'bin', 'windows'));
        }
      }
    }
  } else {
    dirs.push('/Library/TeX/texbin', '/usr/texbin', '/usr/local/bin', '/usr/bin');
    const tlBase = '/usr/local/texlive';
    if (isDir(tlBase)) {
      for (const y of fs.readdirSync(tlBase)) {
        const b = path.join(tlBase, y, 'bin');
        if (isDir(b)) for (const arch of fs.readdirSync(b)) dirs.push(path.join(b, arch));
      }
    }
  }

  for (const d of dirs) {
    pdCands.push(path.join(d, IS_WIN ? 'pdflatex.exe' : 'pdflatex'));
    bibCands.push(path.join(d, IS_WIN ? 'bibtex.exe' : 'bibtex'));
  }

  const pdflatex = pdCands.find(p => isFile(p)) || null;
  let bibtex = bibCands.find(p => isFile(p)) || null;
  if (pdflatex && !bibtex) {
    const sib = path.join(path.dirname(pdflatex), IS_WIN ? 'bibtex.exe' : 'bibtex');
    if (isFile(sib)) bibtex = sib;
  }

  let version = '';
  if (pdflatex) {
    const vr = await execTimed(pdflatex, ['--version'], REPO_ROOT, 12000);
    const lines = vr.out.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    version = lines[0] || '';
  }

  let tsExe = IS_WIN ? findOnPath('texstudio.exe') : findOnPath('texstudio');
  if (!tsExe && IS_WIN) {
    const cands = [
      'C:\\Program Files\\texstudio\\texstudio.exe',
      'C:\\Program Files (x86)\\texstudio\\texstudio.exe',
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'texstudio', 'texstudio.exe')
    ];
    tsExe = cands.find(p => isFile(p)) || null;
  } else if (!tsExe && !IS_WIN && isFile('/Applications/TeXstudio.app/Contents/MacOS/texstudio')) {
    tsExe = '/Applications/TeXstudio.app/Contents/MacOS/texstudio';
  }

  const distro = version.includes('MiKTeX') ? 'MiKTeX' : (version.includes('TeX Live') ? 'TeX Live' : (pdflatex ? 'TeX' : ''));
  const data = {
    ok: true,
    available: !!pdflatex,
    pdflatex,
    bibtex,
    binDir: pdflatex ? path.dirname(pdflatex) : '',
    version,
    distro,
    texstudio: tsExe && isFile(tsExe) ? tsExe : null,
    platform: process.platform,
    checkedAt: new Date().toLocaleString()
  };
  envCache = { time: now, data };
  return data;
}

function stripTexComments(tex) {
  return tex.split('\n').map(line => {
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '%') {
        let bs = 0, j = i - 1;
        while (j >= 0 && line[j] === '\\') { bs++; j--; }
        if (bs % 2 === 0) return line.slice(0, i);
      }
    }
    return line;
  }).join('\n');
}

function parseLatexErrors(log) {
  const errors = [];
  const seen = new Set();
  const re = /^([^\r\n:<>]+?\.tex):(\d+):\s*([^\r\n]+)$/gm;
  let m;
  while ((m = re.exec(log)) !== null && errors.length < 40) {
    const lineNo = parseInt(m[2], 10);
    const msg = m[3].trim();
    const key = lineNo + '|' + msg;
    if (seen.has(key)) continue;
    seen.add(key);
    const mEnd = m.index + m[0].length;
    const tail = log.slice(mEnd, mEnd + 420).split(/\r?\n/);
    const ctx = [];
    for (const ln of tail) {
      const s = ln.trim();
      if (!s || s.startsWith('***')) continue;
      ctx.push(s);
      if (ctx.length >= 3 || s.startsWith('l.')) break;
    }
    errors.push({ file: path.basename(m[1]), line: lineNo, message: msg, context: ctx.join('  |  ').slice(0, 320) });
  }
  if (!errors.length) {
    const re2 = /^!\s+(.+)$/gm;
    while ((m = re2.exec(log)) !== null && errors.length < 40) {
      const mEnd = m.index + m[0].length;
      const tail = log.slice(mEnd, mEnd + 400).split(/\r?\n/);
      let lno = 0;
      const ctx = [];
      for (const ln of tail) {
        const s = ln.trim();
        if (!s) continue;
        if (s.startsWith('l.') && !lno) { const lm = s.match(/^l\.(\d+)/); if (lm) lno = parseInt(lm[1], 10); }
        ctx.push(s);
        if (ctx.length >= 3) break;
      }
      const key = lno + '|' + m[1].trim();
      if (seen.has(key)) continue;
      seen.add(key);
      errors.push({ file: 'main.tex', line: lno, message: m[1].trim(), context: ctx.join('  |  ').slice(0, 320) });
    }
  }
  return errors;
}

async function compileLatex(payload) {
  const env = await detectTexEnv(true);
  if (!env.available || !env.pdflatex) {
    return { ok: false, success: false, code: 'TEX_NOT_FOUND', error: '本机未找到 pdflatex，请先安装 MiKTeX 或 TeX Live。' };
  }
  const pairs = normalizePayloadFiles(payload.files);
  const enableInstaller = payload.enableInstaller !== false;
  const passTimeout = Number(payload.passTimeout) > 0 ? Number(payload.passTimeout) : 150000;
  const t0 = Date.now();

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lpc-'));
  try {
    writeFilesToDir(tmpDir, pairs);
    const mainTex = fs.readFileSync(path.join(tmpDir, 'main.tex'), 'utf8');
    const cleaned = stripTexComments(mainTex);
    const hasBibCmd = /\\bibliography\s*\{/.test(cleaned) && payload.bibMode !== 'plain';

    const passes = [];
    const pdBase = ['-interaction=nonstopmode', '-file-line-error'];
    const p1 = await execTimed(env.pdflatex, [(enableInstaller ? '-enable-installer' : '-disable-installer')].concat(pdBase, ['main.tex']), tmpDir, passTimeout);
    passes.push({ step: 'pdflatex #1', rc: p1.rc, ms: p1.ms, timedOut: p1.timedOut });

    let bibRan = false, bibRc = 0, bibLogTail = '';
    const bibErrors = [];
    if (hasBibCmd && env.bibtex) {
      bibRan = true;
      const br = await execTimed(env.bibtex, ['main'], tmpDir, 90000);
      bibRc = br.rc;
      passes.push({ step: 'bibtex main', rc: br.rc, ms: br.ms, timedOut: br.timedOut });
      const blgPath = path.join(tmpDir, 'main.blg');
      if (isFile(blgPath)) bibLogTail = fs.readFileSync(blgPath, 'utf8').slice(-2200);
      if (bibRc !== 0) {
        const blines = bibLogTail.split(/\r?\n/);
        blines.forEach((ln, i) => {
          const low = ln.toLowerCase();
          if (low.startsWith('i found no ') || low.startsWith('illegal') || low.startsWith("i'm skipping") || low.startsWith("i couldn't open") || low.includes('---line ')) {
            bibErrors.push({ file: 'references.bib / BibTeX', line: 0, message: ln.trim(), context: blines.slice(i, i + 3).map(x => x.trim()).join('  |  ').slice(0, 280) });
          }
        });
        if (!bibErrors.length) {
          bibErrors.push({ file: 'references.bib / BibTeX', line: 0, message: 'BibTeX 返回错误码 ' + bibRc, context: bibLogTail.slice(-300).replace(/\n/g, ' | ') });
        }
      }
    }

    for (const stepName of ['pdflatex #2', 'pdflatex #3']) {
      const pr = await execTimed(env.pdflatex, ['-disable-installer'].concat(pdBase, ['main.tex']), tmpDir, Math.min(passTimeout, 120000));
      passes.push({ step: stepName, rc: pr.rc, ms: pr.ms, timedOut: pr.timedOut });
    }

    const logPath = path.join(tmpDir, 'main.log');
    const logTxt = isFile(logPath) ? fs.readFileSync(logPath, 'utf8') : '';
    const errors = parseLatexErrors(logTxt).concat(bibErrors);

    const undefRefs = [];
    const seenU = new Set();
    const reU = /LaTeX Warning: (?:Citation|Reference)[^\r\n]*undefined[^\r\n]*/g;
    let um;
    while ((um = reU.exec(logTxt)) !== null && undefRefs.length < 12) {
      if (!seenU.has(um[0])) { seenU.add(um[0]); undefRefs.push(um[0].trim()); }
    }
    const overfullCount = (logTxt.match(/Overfull \\hbox/g) || []).length;

    const pdfPath = path.join(tmpDir, 'main.pdf');
    const pdfBuf = isFile(pdfPath) ? fs.readFileSync(pdfPath) : Buffer.alloc(0);
    const pdPasses = passes.filter(x => x.step.indexOf('pdflatex') === 0);
    const lastPdRc = pdPasses.length ? pdPasses[pdPasses.length - 1].rc : -1;
    const success = pdfBuf.length > 0 && lastPdRc === 0 && errors.length === 0 && (!bibRan || bibRc === 0);

    return {
      ok: true,
      success,
      passes,
      bibtexRan: bibRan,
      bibtexRc: bibRc,
      bibtexLogTail: bibRc !== 0 ? bibLogTail : '',
      errors,
      warnings: { undefinedRefs: undefRefs, overfullCount },
      pdfBytes: pdfBuf.length,
      pdfBase64: pdfBuf.length ? pdfBuf.toString('base64') : '',
      mainTex,
      durationMs: Date.now() - t0,
      distro: env.distro,
      texstudioAvailable: !!env.texstudio
    };
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
}

function openInTexstudio(payload) {
  return detectTexEnv().then(env => {
    const ts = env.texstudio;
    if (!ts) return { status: 400, body: { ok: false, error: '本机未检测到 TeXstudio 可执行文件。' } };
    const pairs = normalizePayloadFiles(payload.files);
    const buildRoot = path.join(REPO_ROOT, '.latex-compile-builds');
    fs.mkdirSync(buildRoot, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '-' + Math.random().toString(16).slice(2, 8);
    const jobDir = path.join(buildRoot, stamp);
    fs.mkdirSync(jobDir, { recursive: true });
    writeFilesToDir(jobDir, pairs);
    const mainAbs = path.join(jobDir, 'main.tex');
    try {
      const ch = spawn(ts, [mainAbs], { cwd: jobDir, detached: true, stdio: 'ignore', windowsHide: false });
      ch.unref();
    } catch (e) {
      return { status: 500, body: { ok: false, error: '启动 TeXstudio 失败：' + (e.message || e), dir: jobDir } };
    }
    return { status: 200, body: { ok: true, dir: jobDir, mainTex: mainAbs } };
  });
}

function readBody(req, limitBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', d => {
      total += d.length;
      if (total > limitBytes) {
        reject(new Error('Body too large'));
        try { req.destroy(); } catch (_) {}
        return;
      }
      chunks.push(d);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function createLocalCompileServer(options = {}) {
  const repoRoot = options.repoRoot || REPO_ROOT;

  const server = http.createServer(async (req, res) => {
    const serverPort = server.address() ? server.address().port : (options.port || 0);
    const localOrigins = new Set([
      'http://127.0.0.1:' + serverPort,
      'http://localhost:' + serverPort,
      'http://[::1]:' + serverPort
    ]);
    const origin = req.headers.origin || '';
    const originOk = !origin || origin === 'null' || localOrigins.has(origin);

    const sendJson = (status, obj) => {
      const body = Buffer.from(JSON.stringify(obj), 'utf8');
      const headers = {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': body.length,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      };
      if (localOrigins.has(origin)) headers['Access-Control-Allow-Origin'] = origin;
      res.writeHead(status, headers);
      res.end(body);
    };

    if (req.method === 'OPTIONS') {
      if (!originOk) { sendJson(403, { ok: false, error: 'Forbidden cross-origin request' }); return; }
      const headers = { 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600', 'Content-Length': '0' };
      if (localOrigins.has(origin)) headers['Access-Control-Allow-Origin'] = origin;
      res.writeHead(204, headers);
      res.end();
      return;
    }

    const qIdx = req.url.indexOf('?');
    const rawPath = qIdx >= 0 ? req.url.slice(0, qIdx) : req.url;
    const query = qIdx >= 0 ? req.url.slice(qIdx + 1) : '';

    try {
      if (req.method === 'GET') {
        if (rawPath === '/api/health') { sendJson(200, { ok: true, service: 'local-latex-compile', version: 1 }); return; }
        if (rawPath === '/api/latex-env') { sendJson(200, await detectTexEnv(query.includes('refresh=1'))); return; }
        if (rawPath.startsWith('/api/')) { sendJson(404, { ok: false, error: 'Unknown API endpoint' }); return; }

        let rel = decodeURIComponent(rawPath).replace(/^\/+/, '');
        if (rel === '' || rel === 'index.html') rel = 'index.html';
        const parts = path.posix.normalize(rel).split('/').filter(p => p && p !== '.');
        if (parts.includes('..') || parts.includes('.git')) { sendJson(403, { ok: false, error: 'Forbidden path' }); return; }
        const absPath = path.resolve(repoRoot, ...parts);
        if (absPath !== repoRoot && !absPath.startsWith(repoRoot + path.sep)) { sendJson(403, { ok: false, error: 'Forbidden path' }); return; }
        if (!isFile(absPath)) { sendJson(404, { ok: false, error: 'Not found' }); return; }
        const ext = path.extname(absPath).toLowerCase();
        const st = fs.statSync(absPath);
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Content-Length': st.size,
          'Cache-Control': ['.html', '.js', '.css'].includes(ext) ? 'no-cache' : 'public, max-age=3600',
          'X-Content-Type-Options': 'nosniff'
        });
        fs.createReadStream(absPath).pipe(res);
        return;
      }

      if (req.method === 'POST') {
        if (!originOk) { sendJson(403, { ok: false, error: 'Forbidden cross-origin request' }); return; }
        if (rawPath !== '/api/compile' && rawPath !== '/api/open-texstudio') { sendJson(404, { ok: false, error: 'Unknown API endpoint' }); return; }
        const len = parseInt(req.headers['content-length'] || '0', 10);
        if (len > MAX_BODY_BYTES) { sendJson(413, { ok: false, error: 'Request body too large' }); return; }
        const buf = await readBody(req, MAX_BODY_BYTES);
        let payload;
        try { payload = JSON.parse(buf.toString('utf8')); } catch (_) { sendJson(400, { ok: false, error: 'Invalid JSON body' }); return; }
        try {
          if (rawPath === '/api/compile') {
            const out = await compileLatex(payload);
            sendJson(200, out);
          } else {
            const r = await openInTexstudio(payload);
            sendJson(r.status, r.body);
          }
        } catch (e) {
          sendJson(400, { ok: false, success: false, error: String(e && e.message || e) });
        }
        return;
      }

      sendJson(405, { ok: false, error: 'Method not allowed' });
    } catch (e) {
      sendJson(500, { ok: false, error: String(e && e.message || e) });
    }
  });

  server.requestTimeout = 0; // allow multi-pass LaTeX compiles without Node's default 300s socket abort
  server.headersTimeout = 60000;
  return server;
}

function startServer(port = 7865, host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    if (port === 0) {
      const srv = createLocalCompileServer({ port: 0 });
      srv.once('error', reject);
      srv.listen(0, host, () => resolve(srv));
      return;
    }
    let attempt = 0;
    const tryPort = p => {
      const srv = createLocalCompileServer({ port: p });
      srv.once('error', err => {
        if (err && err.code === 'EADDRINUSE' && attempt < 24) {
          attempt++;
          tryPort(p + 1);
        } else reject(err);
      });
      srv.listen(p, host, () => resolve(srv));
    };
    tryPort(port);
  });
}

function openBrowser(url) {
  try {
    if (IS_WIN) {
      spawn('cmd.exe', ['/c', 'start', '', url], { stdio: 'ignore', detached: true, windowsHide: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
    } else {
      spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref();
    }
  } catch (_) {}
}

async function mainCli() {
  const args = process.argv.slice(2);
  const getArg = (name, def) => {
    const i = args.indexOf(name);
    return (i >= 0 && args[i + 1]) ? args[i + 1] : def;
  };
  const port = parseInt(getArg('--port', '7865'), 10);
  const noBrowser = args.includes('--no-browser');
  const srv = await startServer(port, '127.0.0.1');
  const actualPort = srv.address().port;
  const url = 'http://127.0.0.1:' + actualPort + '/';
  console.log('LOCAL_COMPILE_SERVER_READY ' + JSON.stringify({ port: actualPort, url }));
  console.log('Local LaTeX compile editor running at ' + url + ' (Ctrl+C to stop)');
  if (!noBrowser) setTimeout(() => openBrowser(url), 600);
}

module.exports = {
  createLocalCompileServer, startServer, detectTexEnv, compileLatex,
  safeRelName, normalizePayloadFiles, parseLatexErrors
};

if (require.main === module) {
  mainCli().catch(e => { console.error(e); process.exit(1); });
}
