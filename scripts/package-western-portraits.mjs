import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WESTERN_PORTRAITS } from '../src/graphics/campaign-presentation.ts';
import { WESTERN_SPACE } from '../src/regional/western-space.ts';

const project = fileURLToPath(new URL('../', import.meta.url));
const vanguardSources = resolve(project, 'artifacts/western-missing-vanguard-portraits-v0.1');
const guardSources = resolve(project, 'artifacts/western-defender-portraits-v0.1');
const outputDirectory = resolve(project, 'artifacts/western-portrait-production-v0.1');
const publicDirectory = resolve(project, 'public/assets/western/portraits');
const url = 'http://127.0.0.1:5187/';
const countryIds = WESTERN_SPACE.countries.map(country => country.id);
const roleIds = countryIds.flatMap(countryId => ['vanguard', 'guard'].map(role => `${countryId}_${role}_commander`));
assert.equal(roleIds.length, 30);
assert.deepEqual(Object.keys(WESTERN_PORTRAITS).sort(), roleIds.sort(), 'all 30 western role IDs have mapped production targets');

const assets = [];
for (const countryId of countryIds) {
  for (const role of ['vanguard', 'guard']) {
    const commanderId = `${countryId}_${role}_commander`;
    const target = resolve(project, `public${WESTERN_PORTRAITS[commanderId]}`);
    if (existsSync(target)) {
      assets.push({ commanderId, countryId, role, target, source: null, preserved: true });
      continue;
    }
    const sourceName = role === 'vanguard'
      ? `portrait-${countryId}-vanguard-charcoal-v02.png`
      : `portrait-${countryId}-guard-v01.png`;
    const source = resolve(role === 'vanguard' ? vanguardSources : guardSources, sourceName);
    assert.ok(existsSync(source), `${commanderId}: selected candidate exists at ${source}`);
    assets.push({ commanderId, countryId, role, target, source, preserved: false });
  }
}
assert.equal(assets.filter(asset => !asset.preserved).length, 22, 'exactly the 22 missing portraits are packaged');

let ownedServer;
let browser;
try {
  try {
    await fetch(url);
  } catch {
    ownedServer = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5187', '--strictPort'], { cwd: project, stdio: 'ignore', windowsHide: true });
    let ready = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      try { await fetch(url); ready = true; break; } catch { await new Promise(resolve => setTimeout(resolve, 250)); }
    }
    assert.ok(ready, 'local Vite asset server starts');
  }

  const { chromium } = await import('file:///C:/Users/a/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
  browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const page = await browser.newPage();
  await page.goto(url);
  const outputManifest = [];
  for (const asset of assets) {
    if (asset.preserved) {
      outputManifest.push({ commanderId: asset.commanderId, path: `/${relative(project, asset.target).replaceAll('\\', '/')}`, preserved: true, sha256: createHash('sha256').update(readFileSync(asset.target)).digest('hex') });
      continue;
    }
    const relativeSource = relative(project, asset.source).replaceAll('\\', '/');
    const result = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = `/${src}`;
      await image.decode();
      if (image.naturalWidth !== 1254 || image.naturalHeight !== 1254) throw new Error(`unexpected source dimensions ${image.naturalWidth}x${image.naturalHeight}: ${src}`);
      const canvas = document.createElement('canvas');
      canvas.width = 768;
      canvas.height = 768;
      const context = canvas.getContext('2d', { alpha: false });
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, 768, 768);
      return canvas.toDataURL('image/webp', 0.92);
    }, relativeSource);
    assert.ok(result.startsWith('data:image/webp;base64,'), `${asset.commanderId}: Chromium emits WebP`);
    const bytes = Buffer.from(result.slice('data:image/webp;base64,'.length), 'base64');
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    mkdirSync(resolve(asset.target, '..'), { recursive: true });
    writeFileSync(asset.target, bytes, { flag: 'wx' });
    outputManifest.push({
      commanderId: asset.commanderId,
      source: relativeSource,
      sourceSha256: createHash('sha256').update(readFileSync(asset.source)).digest('hex'),
      path: `/${relative(project, asset.target).replaceAll('\\', '/')}`,
      dimensions: [768, 768],
      format: 'WebP',
      quality: 0.92,
      alpha: false,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      preserved: false,
    });
    console.log(`PACKAGED ${asset.commanderId} <- ${relativeSource}`);
  }
  const manifestPath = resolve(outputDirectory, 'runtime-asset-manifest.json');
  writeFileSync(manifestPath, JSON.stringify({
    createdAt: new Date().toISOString(),
    method: 'Chromium canvas high-quality downscale, 1254x1254 PNG to opaque 768x768 WebP at quality 0.92',
    preservedExistingRuntimePortraits: 8,
    newlyPackagedPortraits: outputManifest.filter(asset => !asset.preserved).length,
    portraits: outputManifest,
  }, null, 2));
  console.log(`Western portrait packaging: ${outputManifest.length}/30 mapped, 22 newly packaged. Manifest: ${manifestPath}`);
} finally {
  await browser?.close();
  ownedServer?.kill();
}
