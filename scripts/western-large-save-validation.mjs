import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
const url = process.env.WESTERN_PLAY_URL ?? 'http://127.0.0.1:5186/';
let ownedServer;
try { await fetch(url); } catch {
  const port = new URL(url).port || '5186';
  ownedServer = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', port, '--strictPort'], { stdio: 'ignore', windowsHide: true });
  let ready = false;
  for (let i = 0; i < 40; i++) {
    try { await fetch(url); ready = true; break; } catch { await new Promise(resolve => setTimeout(resolve, 250)); }
  }
  if (!ready) { ownedServer.kill(); throw Error('Western graphics server did not start'); }
}
const { chromium } = await import('file:///C:/Users/a/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
const folder = 'artifacts/western-large-save-recovery-v0.1';
fs.mkdirSync(folder, {recursive:true});
const before = fs.readFileSync('scripts/fixtures/western-r446-before-final.json', 'utf8');
const expected = JSON.parse(fs.readFileSync('scripts/fixtures/western-r446-metadata.json', 'utf8'));
const last = expected.lastCommand;
const errors = [], failed = [];
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.on('pageerror', e => errors.push(e.message));
page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
page.on('response', r => { if (r.status() >= 400) failed.push(r.url()); });
try {
  await page.goto(url);
  await page.evaluate(save => {
    localStorage.clear();
    localStorage.setItem('regional-control-graphics-v1', save);
  }, before);
  await page.reload();
  await page.click('#load-button');
  assert.equal(await page.locator('.western-node').count(), 49);
  await page.locator(`.command-roster-item[data-force-id="${last.forceId}"]`).click();
  await page.selectOption('#western-territory-select', last.targetTerritoryId);
  await page.screenshot({ path: `${folder}/actual-r446-before-victory.png`, fullPage: true });
  await page.locator('.western-action-list button').filter({ hasText: '공격' }).first().click();
  await page.click('#prebattle-confirm-button');
  await page.click('[data-grand-strategy="frontal_pressure"]');
  for (let i = 0; i < 3; i++) {
    if (await page.locator('#encounter-continue-button').count()) await page.click('#encounter-continue-button');
    await page.locator('[data-clash-tactic="assault"]').waitFor();
    await page.click('[data-clash-tactic="assault"]');
    await page.waitForSelector('.clash-playback-overlay', { state: 'detached', timeout: 15000 });
    if (i === 0) {
      const stored = await page.evaluate(async () => {
        const storage = await import('/src/graphics/battle-commitment-storage.ts');
        const raw = localStorage.getItem('regional-control-graphics-v1-battle-commitment');
        const decoded = await storage.readBattleCommitment(localStorage, 'regional-control-graphics-v1-battle-commitment');
        return {raw, decoded, manual:localStorage.getItem('regional-control-graphics-v1')};
      });
      assert.ok(stored.raw.startsWith('regional-control-graphics-battle-gzip-v1:'));
      assert.deepEqual(JSON.parse(stored.decoded).attackerTactics, ['assault']);
      assert.equal(stored.manual, before, 'manual save preserved byte-for-byte');
      fs.writeFileSync(`${folder}/storage-size-result.json`, JSON.stringify({manualBytes:Buffer.byteLength(before),plainBattleBytes:Buffer.byteLength(stored.decoded),compressedBattleBytes:Buffer.byteLength(stored.raw)},null,2));
      await page.reload();
      await page.locator('[data-clash-tactic="assault"]').waitFor();
      const restored = await page.evaluate(async () => {
        const storage = await import('/src/graphics/battle-commitment-storage.ts');
        return storage.readBattleCommitment(localStorage, 'regional-control-graphics-v1-battle-commitment');
      });
      assert.equal(restored, stored.decoded);
      console.log('WLS01_ACTUAL_QUOTA_COMPRESSED_CONTACT_RELOAD: PASS');
    }
  }
  if (await page.locator('#encounter-continue-button').count()) await page.click('#encounter-continue-button');
  if (await page.locator('#tactical-resolve-button').count()) await page.click('#tactical-resolve-button');
  await page.locator('#battle-return-button').waitFor();
  await page.click('#battle-return-button');
  await page.locator('.winner-overlay').waitFor();
  assert.equal(await page.locator('#end-turn-button').isDisabled(), true);
  assert.equal(await page.locator('[data-map-command-index]').count(), 0);
  const winnerText = await page.locator('.winner-overlay').innerText();
  fs.writeFileSync(`${folder}/actual-winner-public.txt`, winnerText);
  assert.doesNotMatch(winnerText, /rawBattleRecord|entryTerritoryId|attackerStrength|defenderStrength/);
  await page.screenshot({ path: `${folder}/actual-r446-victory-pc.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${folder}/actual-r446-victory-mobile.png`, fullPage: true });
  await page.click('#winner-close-button');
  // Any public reaction is presentation-only; dismiss it before using the toolbar.
  for (let i = 0; i < 10 && await page.locator('#strategic-reaction-continue-button').count(); i++) await page.click('#strategic-reaction-continue-button');
  await page.click('#save-button');
  const actual = await page.evaluate(async () => {
    const api = await import('/src/regional/index.ts');
    const decoded = api.decodeHumanSessionSave(localStorage.getItem('regional-control-graphics-v1'));
    if (!('session' in decoded)) throw Error('Unexpected player selection');
    const view = api.buildHumanPlayView(decoded.session);
    return { canonical: api.canonicalSerializeRegionalWorldState(decoded.session.world), winner: view.winnerFactionId, round: view.round, playerFactionId: view.playerFactionId, legal: api.listHumanLegalCommands(decoded.session) };
  });
  assert.equal(createHash('sha256').update(actual.canonical).digest('hex'), expected.expectedCanonicalSha256);
  assert.equal(actual.winner, 'cardora');
  assert.equal(actual.round, 446);
  assert.deepEqual(actual.legal, []);
  await page.reload();
  await page.click('#load-button');
  await page.locator('.winner-overlay').waitFor();
  assert.equal(await page.locator('#end-turn-button').isDisabled(), true);
  console.log('WLS02_ACTUAL_FINAL_ATTACK_WIN_SAVE_RELOAD: PASS');
  const codec = await page.evaluate(async () => {
    const {readBattleCommitment, writeBattleCommitment} = await import('/src/graphics/battle-commitment-storage.ts');
    let value = 'old-value', calls = 0;
    const permanentQuota = {setItem(){calls++;throw new DOMException('test quota', 'QuotaExceededError');}};
    let quotaRejected = false;
    try {await writeBattleCommitment(permanentQuota, 'key', 'new-value');} catch(error){quotaRejected=error.name==='QuotaExceededError';}
    const legacy = '{"format":"regional-control-graphics-battle-v1"}';
    const memory = {setItem(key, payload){value=payload;},getItem(){return value;}};
    await writeBattleCommitment(memory, 'key', legacy);
    const plain = await readBattleCommitment(memory, 'key');
    let securityCalls = 0, securityRejected = false;
    try {await writeBattleCommitment({setItem(){securityCalls++;throw new DOMException('denied', 'SecurityError');}}, 'key', legacy);} catch(error){securityRejected=error.name==='SecurityError';}
    return {calls,quotaRejected,plain,legacy,securityCalls,securityRejected};
  });
  assert.equal(codec.calls,2);
  assert.equal(codec.quotaRejected,true);
  assert.equal(codec.plain,codec.legacy);
  assert.equal(codec.securityCalls,1);
  assert.equal(codec.securityRejected,true);
  console.log('WLS03_LEGACY_AND_STORAGE_FAILURE_CONTRACT: PASS');
  await page.evaluate(() => localStorage.setItem('regional-control-graphics-v1-battle-commitment', 'regional-control-graphics-battle-gzip-v1:'+btoa('not gzip')));
  await page.reload();
  await page.locator('#load-button').waitFor();
  assert.match(await page.locator('body').innerText(), /접촉 전투 복원 실패/);
  assert.equal(await page.evaluate(()=>localStorage.getItem('regional-control-graphics-v1-battle-commitment')), '');
  await page.click('#load-button');
  await page.locator('.winner-overlay').waitFor();
  console.log('WLS04_CORRUPT_COMPRESSED_CONTACT_PRESERVES_MANUAL_SAVE: PASS');
  const deniedPage = await browser.newPage();
  const deniedErrors = [];
  deniedPage.on('pageerror', error => deniedErrors.push(error.message));
  await deniedPage.addInitScript(() => {
    Storage.prototype.getItem = () => { throw new DOMException('storage denied', 'SecurityError'); };
    Storage.prototype.setItem = () => { throw new DOMException('storage denied', 'SecurityError'); };
  });
  await deniedPage.goto(url);
  await deniedPage.locator('#start-button').waitFor();
  assert.match(await deniedPage.locator('.message-banner').innerText(), /접촉 전투 복원 실패.*storage denied/);
  assert.equal(await deniedPage.locator('#load-button').isDisabled(), true);
  assert.deepEqual(deniedErrors, []);
  await deniedPage.close();
  console.log('WLS05_STORAGE_DENIED_START_SCREEN_STILL_RENDERS: PASS');
  assert.deepEqual(errors, []);
  assert.deepEqual(failed, []);
  fs.writeFileSync(`${folder}/browser-result.json`, JSON.stringify({ actualFinalAttack: true, round: 446, winner: 'cardora', territories: 49, canonicalMatchesHeadless: true, finalSaveLoad: true, noLegalCommands: true, endDisabled: true, errors, failed }, null, 2));
  console.log('Western large save: 5/5 PASS');
} catch (error) {
  fs.writeFileSync(`${folder}/browser-failure-result.json`, JSON.stringify({errors, failed, cause: String(error)}, null, 2));
  fs.writeFileSync(`${folder}/browser-failure-body.txt`, await page.locator('body').innerText());
  await page.screenshot({ path: `${folder}/browser-failure.png`, fullPage: true });
  throw error;
} finally {
  await browser.close();
  ownedServer?.kill();
}
