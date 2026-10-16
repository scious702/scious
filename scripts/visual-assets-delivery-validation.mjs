import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Test-only decoder: use the same installed browser as the existing western checks.
const { chromium } = await import('file:///C:/Users/a/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
const project = fileURLToPath(new URL('../', import.meta.url));
const assetArg = process.argv.find(arg => arg.startsWith('--asset-root='));
const assetRoot = assetArg ? resolve(assetArg.slice('--asset-root='.length)) : resolve(project, 'public/assets');
const checkDist = process.argv.includes('--dist');
assert.ok(!assetArg || !checkDist, 'fixture decoding cannot verify the production dist');
const entries = readdirSync(assetRoot, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => resolve(entry.parentPath, entry.name)).sort();
assert.equal(entries.length, 62, 'ADE02: all 62 shipped image files exist');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const results = [];
try {
  const page = await browser.newPage();
  for (const file of entries) {
    const path = relative(assetRoot, file).replaceAll('\\', '/');
    const bytes = readFileSync(file);
    const mime = { '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' }[extname(file)];
    assert.ok(mime, `${path}: supported image type`);
    let size;
    try {
      size = await page.evaluate(async src => {
        const image = new Image();
        image.src = src;
        await image.decode();
        return [image.naturalWidth, image.naturalHeight];
      }, `data:${mime};base64,${bytes.toString('base64')}`);
    } catch (error) {
      throw new Error(`ADE03: image decode failed: /assets/${path}`, { cause: error });
    }
    assert.ok(size[0] > 0 && size[1] > 0, `${path}: decoded dimensions`);
    if (path.endsWith('.webp')) assert.deepEqual(size, [768, 768], `${path}: decoded portrait dimensions`);
    if (path === 'western/world-geography-v08.png') assert.deepEqual(size, [1536, 1024], `${path}: decoded map dimensions`);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    if (checkDist) {
      const built = readFileSync(resolve(project, 'dist/assets', path));
      assert.equal(createHash('sha256').update(built).digest('hex'), sha256, `ADE04: dist copy matches /assets/${path}`);
    }
    results.push({ path: `/assets/${path}`, width: size[0], height: size[1], sha256, distChecked: checkDist });
  }
} finally {
  await browser.close();
}
if (!assetArg) {
  const output = resolve(project, 'artifacts/visual-asset-delivery-v0.1');
  mkdirSync(output, { recursive: true });
  writeFileSync(resolve(output, 'delivery-result.json'), JSON.stringify({ files: results.length, checkDist, results }, null, 2));
}
console.log(`VISUAL ASSET DELIVERY PASS: ${results.length}/62 decoded${checkDist ? ', 62/62 dist copies byte-identical' : ''}`);
