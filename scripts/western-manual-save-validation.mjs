import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
const url = process.env.WESTERN_PLAY_URL ?? 'http://127.0.0.1:5186/';
let ownedServer;
try { await fetch(url); } catch {
  ownedServer = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', new URL(url).port || '5186', '--strictPort'], { stdio: 'ignore', windowsHide: true });
  let ready = false;
  for (let i = 0; i < 40; i++) {
    try { await fetch(url); ready = true; break; } catch { await new Promise(resolve => setTimeout(resolve, 250)); }
  }
  if (!ready) { ownedServer.kill(); throw Error('Western graphics server did not start'); }
}
const { chromium } = await import('file:///C:/Users/a/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
const folder = 'artifacts/western-manual-save-recovery-v0.1';
fs.mkdirSync(folder, { recursive: true });
const fixture = fs.readFileSync('scripts/fixtures/western-r446-before-final.json', 'utf8');
const errors = [];
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.on('pageerror', e => errors.push(e.message));
await page.addInitScript(() => {
  window.storageProbeErrors = [];
  window.addEventListener('error', event => window.storageProbeErrors.push(event.message));
  window.addEventListener('unhandledrejection', event => window.storageProbeErrors.push(String(event.reason)));
});
const hash = text => createHash('sha256').update(text).digest('hex');
const waitSaved = () => page.waitForFunction(() => document.querySelector('.message-banner')?.textContent.includes('현재 전황을 브라우저에 저장했습니다.') || window.storageProbeErrors.length);
try {
  await page.goto(url);
  await page.evaluate(raw => { localStorage.clear(); localStorage.setItem('regional-control-graphics-v1', raw); }, fixture);
  await page.reload();
  await page.click('#load-button');
  await page.locator('.command-roster-item[data-force-id="cardora_vanguard"]').click();
  await page.locator('.western-action-list button').filter({ hasText: '재정비' }).first().click();
  const capacity = await page.evaluate(async raw => {
    const api = await import('/src/regional/index.ts');
    const decoded = api.decodeHumanSessionSave(raw);
    if (!('session' in decoded)) throw Error('fixture player missing');
    const command = api.listHumanLegalCommands(decoded.session).find(c => c.kind === 'REST' && c.forceId === 'cardora_vanguard');
    api.executeHumanCommand(decoded.session, command);
    let low = 0, high = 5 * 1024 * 1024, max = 0;
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      try { localStorage.setItem('codex-quota-padding', 'x'.repeat(middle)); max = middle; low = middle + 1; }
      catch (error) { if (error.name !== 'QuotaExceededError') throw error; high = middle - 1; }
    }
    localStorage.setItem('codex-quota-padding', 'x'.repeat(max));
    return { padding: max, canonical: api.canonicalSerializeRegionalWorldState(decoded.session.world) };
  }, fixture);
  await page.click('#save-button');
  await waitSaved();
  assert.deepEqual(errors, [], 'ordinary save quota must not escape the click handler');
  const saved = await page.evaluate(async () => {
    const storage = await import('/src/graphics/battle-commitment-storage.ts');
    const api = await import('/src/regional/index.ts');
    const raw = localStorage.getItem('regional-control-graphics-v1');
    const decoded = api.decodeHumanSessionSave(await storage.readGraphicsSave(localStorage, 'regional-control-graphics-v1'));
    if (!('session' in decoded)) throw Error('saved player missing');
    return { raw, padding:localStorage.getItem('codex-quota-padding').length, canonical:api.canonicalSerializeRegionalWorldState(decoded.session.world) };
  });
  assert.ok(saved.raw.startsWith('regional-control-graphics-save-gzip-v1:'));
  assert.equal(saved.padding, capacity.padding);
  assert.equal(saved.canonical, capacity.canonical);
  console.log('WMS01_ACTUAL_QUOTA_COMPRESSED_MANUAL_SAVE: PASS');
  await page.reload();
  await page.click('#load-button');
  await page.locator('.western-node').first().waitFor();
  assert.match(await page.locator('.command-roster').innerText(), /5,000/);
  assert.match(await page.locator('.topbar').innerText(), /446/);
  console.log('WMS02_COMPRESSED_MANUAL_LOAD: PASS');

  await page.evaluate(() => {
    window.originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === 'regional-control-graphics-v1') throw new DOMException('persistent test quota', 'QuotaExceededError');
      return window.originalSetItem.call(this, key, value);
    };
  });
  await page.click('#save-button');
  await page.waitForFunction(() => document.querySelector('.message-banner')?.textContent.includes('저장 실패'));
  assert.equal(await page.evaluate(() => localStorage.getItem('regional-control-graphics-v1')), saved.raw);
  assert.equal(await page.locator('#save-button').isDisabled(), false);
  await page.evaluate(() => { Storage.prototype.setItem = window.originalSetItem; });
  console.log('WMS03_PERMANENT_FAILURE_PRESERVES_PREVIOUS_SAVE: PASS');

  await page.evaluate(() => localStorage.setItem('regional-control-graphics-v1', 'regional-control-graphics-save-gzip-v1:' + btoa('not gzip')));
  await page.click('#load-button');
  await page.waitForFunction(() => document.querySelector('.message-banner')?.textContent.includes('불러오기 실패'));
  assert.match(await page.locator('.command-roster').innerText(), /5,000/);
  await page.evaluate(raw => localStorage.setItem('regional-control-graphics-v1', raw), saved.raw);
  await page.click('#save-button');
  await waitSaved();
  const afterBadLoad = await page.evaluate(async () => {
    const storage = await import('/src/graphics/battle-commitment-storage.ts');
    const api = await import('/src/regional/index.ts');
    const decoded = api.decodeHumanSessionSave(await storage.readGraphicsSave(localStorage, 'regional-control-graphics-v1'));
    return api.canonicalSerializeRegionalWorldState(decoded.session.world);
  });
  assert.equal(afterBadLoad, capacity.canonical);
  console.log('WMS04_CORRUPT_COMPRESSED_LOAD_PRESERVES_RUNNING_WORLD: PASS');

  await page.evaluate(() => {
    window.originalGetItem = Storage.prototype.getItem;
    Storage.prototype.getItem = () => { throw new DOMException('live storage denied', 'SecurityError'); };
  });
  await page.click('#save-button');
  await page.waitForFunction(() => document.querySelector('.message-banner')?.textContent.includes('저장 실패'));
  assert.match(await page.locator('.command-roster').innerText(), /5,000/);
  console.log('WMS05_LIVE_SAVE_STORAGE_DENIAL_HANDLED: PASS');
  await page.click('#load-button');
  await page.waitForFunction(() => document.querySelector('.message-banner')?.textContent.includes('불러오기 실패'));
  assert.match(await page.locator('.command-roster').innerText(), /5,000/);
  await page.evaluate(() => { Storage.prototype.getItem = window.originalGetItem; });
  console.log('WMS06_LIVE_LOAD_STORAGE_DENIAL_HANDLED: PASS');
  await page.evaluate(async () => {
    const api = await import('/src/regional/index.ts');
    const contactSession = api.createHumanPlaySession(42, 'kingdom');
    const attack = api.listHumanLegalCommands(contactSession).find(command => command.kind === 'ATTACK' && api.ownerReadyForceAt(contactSession.world, command.targetTerritoryId));
    if (!attack) throw Error('actual classic contested contact missing');
    api.beginHumanBattleContact(contactSession, attack);
    localStorage.setItem('regional-control-graphics-v1', api.encodeHumanSessionSave(contactSession, []));
    window.nativeSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === 'regional-control-graphics-v1-battle-commitment') throw new DOMException('commitment storage denied', 'QuotaExceededError');
      return window.nativeSetItem.call(this, key, value);
    };
  });
  await page.click('#load-button');
  await page.waitForFunction(() => document.querySelector('.message-banner')?.textContent.includes('불러오기 실패'));
  assert.match(await page.locator('.topbar').innerText(), /446/, 'failed contact persistence must not replace the running campaign');
  assert.equal(await page.locator('.western-node').count(), 49);
  await page.evaluate(raw => { Storage.prototype.setItem = window.nativeSetItem; localStorage.setItem('regional-control-graphics-v1', raw); }, saved.raw);
  await page.click('#save-button');
  await waitSaved();
  const afterFailedContact = await page.evaluate(async () => {
    const storage = await import('/src/graphics/battle-commitment-storage.ts');
    const api = await import('/src/regional/index.ts');
    const decoded = api.decodeHumanSessionSave(await storage.readGraphicsSave(localStorage, 'regional-control-graphics-v1'));
    return api.canonicalSerializeRegionalWorldState(decoded.session.world);
  });
  assert.equal(afterFailedContact, capacity.canonical);
  console.log('WMS07_FAILED_CONTACT_LOAD_PRESERVES_RUNNING_WORLD: PASS');
  const point = await page.evaluate(() => {
    const selected = document.querySelector('#western-territory-select').value;
    for (const region of document.querySelectorAll('[data-territory-region-id]')) {
      if (region.dataset.territoryRegionId === selected) continue;
      const box = region.getBoundingClientRect();
      for (const fx of [.25,.5,.75]) for (const fy of [.25,.5,.75]) {
        const x=box.x+box.width*fx,y=box.y+box.height*fy;
        const hit=document.elementFromPoint(x,y)?.closest('[data-territory-region-id]');
        if(hit===region) return {x,y,selected};
      }
    }
    throw Error('no visible clickable map polygon for storage race probe');
  });
  await page.evaluate(() => {
    window.nativeCompressionStream = CompressionStream;
    window.CompressionStream = class {
      constructor(format) {
        window.storageCompressionStarted = true;
        const gate = new Promise(resolve => { window.storageCompressionRelease = resolve; });
        const delay = new TransformStream({async transform(chunk, controller){await gate;controller.enqueue(chunk);}});
        return {readable:delay.readable.pipeThrough(new window.nativeCompressionStream(format)),writable:delay.writable};
      }
    };
  });
  await page.click('#save-button');
  await page.waitForFunction(() => window.storageCompressionStarted && document.querySelector('#app').getAttribute('aria-busy') === 'true');
  await page.mouse.click(point.x,point.y);
  assert.equal(await page.locator('#western-territory-select').inputValue(), point.selected, 'map selection cannot render fresh controls during storage');
  assert.equal(await page.locator('#save-button').isDisabled(), true);
  assert.equal(await page.locator('#app').evaluate(app=>app.inert), true);
  await page.evaluate(() => { window.storageCompressionRelease(); window.CompressionStream = window.nativeCompressionStream; });
  await page.waitForFunction(() => !document.querySelector('#app').hasAttribute('aria-busy'));
  assert.equal(await page.locator('#app').evaluate(app=>app.inert), false);
  console.log('WMS08_PENDING_STORAGE_BLOCKS_MAP_AND_RECREATED_CONTROLS: PASS');
  assert.deepEqual(errors, []);
  fs.writeFileSync(`${folder}/result.json`, JSON.stringify({ passed:8, errors, expectedCanonicalSha256:hash(capacity.canonical), storedBytes:Buffer.byteLength(saved.raw), unrelatedPaddingPreserved:true }, null, 2));
  console.log('Western manual save: 8/8 PASS');
} catch (error) {
  fs.writeFileSync(`${folder}/failure.json`, JSON.stringify({ errors, cause:String(error) }, null, 2));
  throw error;
} finally { await browser.close(); ownedServer?.kill(); }
