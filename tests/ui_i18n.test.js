const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEditor } = require('./helpers/loadEditor');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function scopedTextSnapshot(document) {
  const out = [];
  ['.app-topbar', '.rail', '#tpl-modal'].forEach((sel) => {
    document.querySelectorAll(sel).forEach((root) => {
      const w = document.createTreeWalker(root, 4);
      let n;
      while ((n = w.nextNode())) {
        const v = n.nodeValue.trim();
        if (v) out.push(n.parentElement && n.parentElement.id + ':' + v);
      }
    });
  });
  return out.join('|');
}

test('UI i18n phase 1: default zh, English switch, dynamic labels, lossless zh restore, localStorage persistence', async (t) => {
  const ed = await loadEditor();
  t.after(() => ed.close());
  const w = ed.window;
  const doc = w.document;

  await sleep(80);

  assert.equal(w.__i18n.get(), 'zh', 'default language is Chinese');
  const langBtn = doc.getElementById('btn-ui-lang');
  assert.ok(langBtn, 'language toggle button exists in topbar');
  const railSecLbl = doc.querySelector('.rail-btn[data-rail="sections"] .rail-lbl');
  assert.equal(railSecLbl.textContent, '正文', 'rail label starts in Chinese');
  const railAndBarBase = {
    bar: (() => { const c = doc.querySelector('.app-topbar').cloneNode(true); c.querySelectorAll('#save-status').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, ' ').trim(); })(),
    rail: doc.querySelector('.rail').textContent.replace(/\s+/g, ' ').trim(),
  };
  const sectionsBefore = w.eval('JSON.stringify(data.sections)');
  const pillBefore = doc.getElementById('tpl-pill-label').textContent;

  // Switch to English by clicking topbar toggle
  langBtn.click();
  await sleep(80);

  assert.equal(w.__i18n.get(), 'en', 'click toggles to English');
  assert.equal(w.localStorage.getItem('lp_ui_lang'), 'en', 'language preference saved to localStorage');
  assert.equal(railSecLbl.textContent, 'Text', 'rail label translated to Text');
  assert.equal(doc.querySelector('.rail-btn[data-rail="meta"] .rail-lbl').textContent, 'Meta');
  assert.ok(doc.getElementById('btn-tex-package').textContent.includes('Export LaTeX'), 'Export LaTeX button translated');
  assert.equal(doc.getElementById('topbar-preview-txt').textContent, 'Hide Preview');
  assert.ok(doc.getElementById('menu-switch-tpl').textContent.includes('Switch Journal Template'), 'More menu translated');
  assert.equal(doc.getElementById('tpl-pill-label').textContent, pillBefore, 'template pill label never translated');

  // Dynamic text change while in English (preview collapse/expand)
  doc.getElementById('btn-topbar-preview').click();
  await sleep(120);
  assert.equal(doc.getElementById('topbar-preview-txt').textContent, 'Show Preview', 'dynamic label translated by observer');
  doc.getElementById('btn-topbar-preview').click();
  await sleep(120);
  assert.equal(doc.getElementById('topbar-preview-txt').textContent, 'Hide Preview');

  // Template modal scope
  doc.getElementById('tpl-modal').classList.add('open');
  doc.getElementById('btn-tpl-pill').click();
  await sleep(100);
  const h2 = doc.querySelector('#tpl-modal h2');
  assert.equal(h2.textContent, 'Choose Journal Template', 'template modal heading translated');
  const segBtns = [...doc.querySelectorAll('#pub-seg button')];
  const customTab = segBtns.find((b) => b.textContent.trim() === 'Custom');
  assert.ok(customTab, 'Custom tab translated and present');
  customTab.click();
  await sleep(150);
  assert.ok(doc.getElementById('tpl-modal').textContent.includes('Upload / Manage Custom Templates'), 'Custom upload button translated');
  assert.ok(!doc.getElementById('tpl-modal').textContent.includes('上传 / 管理'), 'no leftover Chinese custom upload label');
  doc.getElementById('tpl-modal').classList.remove('open');

  // Manuscript / LaTeX untouched
  assert.equal(w.eval('JSON.stringify(data.sections)'), sectionsBefore, 'manuscript data unchanged by language switch');

  // Switch back to Chinese -> exact round-trip restore
  langBtn.click();
  await sleep(80);
  assert.equal(w.__i18n.get(), 'zh', 'toggled back to Chinese');
  assert.equal(w.localStorage.getItem('lp_ui_lang'), 'zh', 'zh preference saved');
  assert.equal(railSecLbl.textContent, '正文');
  // Round-trip check on chrome labels (exclude auto-save timestamp #save-status and dynamically populated card grid)
  const railAndBar = (rootSel) => {
    const el = doc.querySelector(rootSel).cloneNode(true);
    el.querySelectorAll('#save-status').forEach((n) => n.remove());
    return el.textContent.replace(/\s+/g, ' ').trim();
  };
  assert.equal(railAndBar('.app-topbar'), railAndBarBase.bar, 'topbar labels restored losslessly to Chinese');
  assert.equal(railAndBar('.rail'), railAndBarBase.rail, 'rail labels restored losslessly to Chinese');
  assert.equal(h2.textContent, '选择期刊模板', 'template modal heading restored to Chinese');
  assert.equal(doc.getElementById('pub-tab-custom').textContent, '自定义', 'custom tab restored to Chinese');
  assert.equal(doc.getElementById('btn-ctpl-from-picker').textContent.trim(), '上传 / 管理自定义模板', 'custom upload button restored to Chinese');
});

test('UI i18n persists across page loads via localStorage', async (t) => {
  const ed = await loadEditor({ lang: 'en' });
  t.after(() => ed.close());
  await sleep(80);
  assert.equal(ed.window.__i18n.get(), 'en', 'boots directly in English from saved localStorage');
  assert.equal(ed.document.querySelector('.rail-btn[data-rail="sections"] .rail-lbl').textContent, 'Text', 'rail label rendered in English on initial boot');
});
