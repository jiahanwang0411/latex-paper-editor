async function dismissEntryGate(page) {
  const gate = page.locator('#entry-gate');
  if (await gate.count() === 0) return;
  if (await gate.isVisible().catch(() => false)) {
    await page.locator('#entry-enter-btn').click();
    await gate.waitFor({ state: 'hidden', timeout: 6000 });
  }
}

async function gotoApp(page, url, opts) {
  const resp = await page.goto(url, opts);
  await dismissEntryGate(page);
  return resp;
}

async function reloadApp(page, opts) {
  const resp = await page.reload(opts);
  await dismissEntryGate(page);
  return resp;
}

module.exports = { dismissEntryGate, gotoApp, reloadApp };
