import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, unlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const project = fileURLToPath(new URL('../', import.meta.url));
const temp = mkdtempSync(resolve(tmpdir(), 'regional-asset-regression-'));
assert.equal(dirname(temp), resolve(tmpdir()), 'cleanup is confined to our fresh temporary directory');
const source = resolve(project, 'public/assets');
const cases = [
  ['ADR01', 'western/portraits/cardora.webp', bytes => Buffer.from('CORRUPTED-TEST-FIXTURE'), 'ADE03'],
  ['ADR02', 'western/world-geography-v08.png', bytes => Buffer.from('CORRUPTED-TEST-FIXTURE'), 'ADE03'],
  // Retain a valid PNG signature/IHDR and enough bytes to pass the old header check.
  ['ADR03', 'western/world-geography-v08.png', bytes => bytes.subarray(0, 2048), 'ADE03'],
  ['ADR04', 'western/portraits/cardora.webp', () => null, 'ADE02'],
];
try {
  for (const [id, path, mutate, expected] of cases) {
    const root = resolve(temp, id);
    cpSync(source, root, { recursive: true });
    const file = resolve(root, path);
    const mutated = mutate(readFileSync(file));
    if (mutated === null) unlinkSync(file);
    else writeFileSync(file, mutated);
    const run = spawnSync(process.execPath, [resolve(project, 'scripts/visual-assets-delivery-validation.mjs'), `--asset-root=${root}`], { encoding: 'utf8', timeout: 30000 });
    assert.equal(run.error, undefined, `${id}: decoder process started and finished`);
    assert.notEqual(run.status, 0, `${id}: damaged image rejected`);
    assert.match(run.stderr, new RegExp(expected), `${id}: rejected for the expected contract`);
    if (expected === 'ADE03') assert.ok(run.stderr.includes(`/assets/${path}`), `${id}: exact failed asset reported`);
    console.log(`PASS ${id}: ${path} rejected (${expected})`);
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
console.log('VISUAL ASSET DELIVERY REGRESSION PASS: 4/4');
