import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { WESTERN_PORTRAITS, renderCampaignPortrait } from '../src/graphics/campaign-presentation.ts';
import { fileURLToPath } from 'node:url';
import {
  COMMANDER_PORTRAIT_ASSETS,
  CONTROL_POINT_ICON_ASSETS,
  FACTION_EMBLEM_ASSETS,
  VISUAL_ICON_ASSETS,
  renderFactionEmblem,
  renderVisualIcon,
} from '../src/graphics/visual-asset-registry.ts';
import { battlefieldThemeForTerritory } from '../src/graphics/prototype-visual-assets.ts';
import { GRAPHICS_TERRITORY_ORDER } from '../src/graphics/map-layout.ts';
import { createHumanScenarioWorld } from '../src/regional/human-scenarios.ts';
import { WESTERN_SPACE } from '../src/regional/western-space.ts';
import { REGIONAL_TERRITORY_IDS } from '../src/regional/types.ts';
import type { FactionId, TerritoryId } from '../src/regional/types.ts';

const factions: FactionId[] = ['kingdom', 'empire', 'league'];
const world = createHumanScenarioWorld('three_banners_border_war');
const assetFile = (path: string): Buffer => {
  assert.match(path, /^\/assets\/[a-z0-9_/-]+\.(svg|webp|png)$/);
  return readFileSync(fileURLToPath(new URL(`../public${path}`, import.meta.url)));
};
const battleRendererSource = readFileSync(
  fileURLToPath(new URL('../src/graphics/battle-canvas-renderer.ts', import.meta.url)),
  'utf8',
);
const campaignThemeSource = readFileSync(
  fileURLToPath(new URL('../src/graphics/command-theme.css', import.meta.url)),
  'utf8',
);

const RUNTIME_RASTER_ASSETS = [
  '/assets/battle/borderland-field.png',
  '/assets/battle/faction-standards.png',
  '/assets/battle/infantry-pixel-atlas.png',
  '/assets/ui/borderland-terrain.png',
] as const;

const assertKeys = (actual: object, expected: string[], label: string): void => {
  assert.deepEqual(Object.keys(actual).sort(), [...expected].sort(), label);
};

function validateSvg(path: string, viewBox: string): void {
  const source = assetFile(path).toString('utf8');
  assert.match(source, /^<svg\b/, `${path}: SVG root`);
  assert.ok(source.includes('xmlns="http://www.w3.org/2000/svg"'), `${path}: SVG namespace`);
  assert.ok(source.includes(`viewBox="${viewBox}"`), `${path}: shared viewBox`);
  assert.ok(source.includes('stroke-width="2"'), `${path}: shared stroke width`);
  assert.match(source, /<svg[^>]*fill="none"/, `${path}: transparent background`);
  assert.doesNotMatch(source, /<(script|foreignObject|image|text|rect)\b|\bon\w+\s*=|\bhref\s*=/i,
    `${path}: no executable content, external resources, text, or background rectangle`);
  const stack: string[] = [];
  const tags = source.match(/<[^>]+>/g) ?? [];
  let shapes = 0;
  for (const tag of tags) {
    const name = tag.match(/^<\/?([a-zA-Z]+)/)?.[1];
    assert.ok(name && ['svg', 'path', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'g'].includes(name),
      `${path}: supported SVG element`);
    if (tag.startsWith('</')) assert.equal(stack.pop(), name, `${path}: balanced SVG tags`);
    else {
      if (name !== 'svg' && name !== 'g') shapes += 1;
      if (!tag.endsWith('/>')) stack.push(name);
    }
  }
  assert.equal(stack.length, 0, `${path}: all SVG tags closed`);
  assert.ok(shapes > 0, `${path}: visible geometry`);
}

function validatePng(path: string, minWidth = 64, minHeight = 64): void {
  const bytes = assetFile(path);
  assert.ok(bytes.length > 1024, `${path}: PNG has non-trivial content`);
  assert.equal(
    bytes.subarray(0, 8).toString('hex'),
    '89504e470d0a1a0a',
    `${path}: PNG signature`,
  );
  assert.equal(bytes.subarray(12, 16).toString('ascii'), 'IHDR', `${path}: IHDR first chunk`);
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  const bitDepth = bytes[24];
  const colorType = bytes[25];
  assert.ok(width >= minWidth, `${path}: width >= ${minWidth}`);
  assert.ok(height >= minHeight, `${path}: height >= ${minHeight}`);
  assert.ok([1, 2, 4, 8, 16].includes(bitDepth), `${path}: valid PNG bit depth`);
  assert.ok([0, 2, 3, 4, 6].includes(colorType), `${path}: valid PNG color type`);
}

assertKeys(FACTION_EMBLEM_ASSETS, factions, 'all three faction emblems are registered');
assertKeys(COMMANDER_PORTRAIT_ASSETS, Object.keys(world.commanders), 'all six canonical commanders have portraits');
assertKeys(VISUAL_ICON_ASSETS, [
  'vanguard', 'guard', 'ready', 'acted', 'routed', 'recovering',
  'attack', 'scout', 'redeploy', 'withdraw', 'warning', 'recent_change', 'unknown_intel',
], 'all thirteen unit, status, and UI icons are registered');
assertKeys(CONTROL_POINT_ICON_ASSETS, ['fort', 'castle', 'town', 'gate', 'special'], 'five control-point assets are registered');

const allPaths = [
  ...Object.values(FACTION_EMBLEM_ASSETS), ...Object.values(COMMANDER_PORTRAIT_ASSETS),
  ...Object.values(VISUAL_ICON_ASSETS), ...Object.values(CONTROL_POINT_ICON_ASSETS),
  ...RUNTIME_RASTER_ASSETS,
];
assert.equal(new Set(allPaths).size, 31, 'all thirty-one classic assets have distinct paths');
const westernMap = '/assets/western/world-geography-v08.png';
allPaths.push(...Object.values(WESTERN_PORTRAITS), westernMap);
assert.equal(Object.keys(WESTERN_PORTRAITS).length, 30, 'all fifteen western countries have both commander portraits');
assert.equal(new Set(allPaths).size, 62, 'all sixty-two shipped assets have distinct paths');
const shipped = readdirSync(new URL('../public/assets/', import.meta.url), { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => `${entry.parentPath}/${entry.name}`.replaceAll('\\', '/').split('/public')[1]);
assert.deepEqual(shipped.sort(), [...allPaths].sort(), 'every public asset is registered and every registered asset exists');
const expectedWesternPortraitIds = WESTERN_SPACE.countries.flatMap(country =>
  ['vanguard', 'guard'].map(role => `${country.id}_${role}_commander`),
);
assert.deepEqual(Object.keys(WESTERN_PORTRAITS).sort(), expectedWesternPortraitIds.sort(), 'every country role has an exact portrait mapping');
for (const [commanderId, path] of Object.entries(WESTERN_PORTRAITS)) {
  const bytes = assetFile(path);
  assert.ok(bytes.length > 1024, `${path}: portrait content`);
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', `${path}: RIFF header`);
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', `${path}: WebP format`);
  assert.equal(bytes.readUInt32LE(4) + 8, bytes.length, `${path}: complete container`);
  const frameType = bytes.toString('ascii', 12, 16);
  if (frameType === 'VP8X') {
    assert.equal(bytes.readUInt32LE(16), 10, `${path}: VP8X header size`);
    assert.equal(bytes.readUIntLE(24, 3) + 1, 768, `${path}: canvas width`);
    assert.equal(bytes.readUIntLE(27, 3) + 1, 768, `${path}: canvas height`);
  } else {
    assert.equal(frameType, 'VP8 ', `${path}: supported lossy WebP frame`);
    assert.equal(bytes.subarray(23, 26).toString('hex'), '9d012a', `${path}: valid VP8 start code`);
    assert.equal(bytes.readUInt16LE(26) & 0x3fff, 768, `${path}: frame width`);
    assert.equal(bytes.readUInt16LE(28) & 0x3fff, 768, `${path}: frame height`);
  }
  const factionId = commanderId.replace(/_(vanguard|guard)_commander$/, '');
  assert.ok(renderCampaignPortrait(commanderId, factionId, 'test').includes(`src="${path}"`), `${path}: runtime portrait mapping`);
}
validatePng(westernMap);
assert.equal(assetFile(westernMap).readUInt32BE(16), 1536, 'western map width');
assert.equal(assetFile(westernMap).readUInt32BE(20), 1024, 'western map height');
assert.ok(readFileSync(new URL('../src/graphics/main.ts', import.meta.url), 'utf8').includes(westernMap), 'western map runtime reference');
console.log(`PASS: ${Object.keys(WESTERN_PORTRAITS).length} western WebP portraits and western PNG map have valid containers, dimensions, and runtime references`);
for (const path of Object.values(FACTION_EMBLEM_ASSETS)) validateSvg(path, '0 0 64 64');
for (const path of [...Object.values(VISUAL_ICON_ASSETS), ...Object.values(CONTROL_POINT_ICON_ASSETS)]) {
  validateSvg(path, '0 0 32 32');
}
console.log('PASS: 3 faction emblems and 18 small SVG icons have valid geometry, dimensions, and safe markup');

for (const [commanderId, path] of Object.entries(COMMANDER_PORTRAIT_ASSETS)) {
  assert.equal(path, `/assets/commanders/commander_${commanderId.replace(/_commander$/, '')}.webp`);
  const bytes = assetFile(path);
  assert.ok(bytes.length > 1024, `${path}: portrait image has content`);
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', `${path}: RIFF header`);
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', `${path}: actual WebP format`);
  assert.equal(bytes.readUInt32LE(4) + 8, bytes.length, `${path}: complete WebP container`);
  // These shipped portraits use lossy VP8; inspect the real encoded frame dimensions.
  assert.equal(bytes.toString('ascii', 12, 16), 'VP8 ', `${path}: expected VP8 image frame`);
  assert.equal(bytes.subarray(23, 26).toString('hex'), '9d012a', `${path}: valid VP8 start code`);
  assert.equal(bytes.readUInt16LE(26) & 0x3fff, 768, `${path}: 768-pixel width`);
  assert.equal(bytes.readUInt16LE(28) & 0x3fff, 768, `${path}: 768-pixel height`);
}
console.log('PASS: 6 canonical commander portraits exist as complete WebP files');

validatePng('/assets/battle/borderland-field.png');
validatePng('/assets/battle/faction-standards.png');
validatePng('/assets/battle/infantry-pixel-atlas.png', 1774, 873);
validatePng('/assets/ui/borderland-terrain.png');
assert.ok(
  battleRendererSource.includes("'/assets/battle/borderland-field.png'") &&
    battleRendererSource.includes("'/assets/battle/faction-standards.png'") &&
    battleRendererSource.includes("'/assets/battle/infantry-pixel-atlas.png'"),
  'battle renderer references all three shipped battle raster assets',
);
assert.ok(
  campaignThemeSource.includes("url('/assets/battle/borderland-field.png')") &&
    campaignThemeSource.includes("url('/assets/ui/borderland-terrain.png')"),
  'campaign theme references the shipped field and terrain raster assets',
);
console.log('PASS: 4 shipped PNG raster assets have valid headers, dimensions, and live runtime references');

assertKeys(world.territories, [...REGIONAL_TERRITORY_IDS], 'standard scenario covers all nine territory IDs');
assert.deepEqual([...GRAPHICS_TERRITORY_ORDER].sort(), [...REGIONAL_TERRITORY_IDS].sort(), 'graphics map covers the same nine territories');
const expectedThemes: Record<TerritoryId, string> = {
  kingdom_home: 'royal_gate',
  kingdom_frontier: 'bran_frontier',
  kingdom_league_frontier: 'stone_crossroads',
  empire_home: 'northern_road',
  empire_frontier: 'bran_ford',
  empire_kingdom_frontier: 'northern_road',
  league_home: 'league_fortress',
  league_frontier: 'stone_crossroads',
  league_empire_frontier: 'bran_ford',
};
for (const territory of Object.values(world.territories)) {
  assert.equal(battlefieldThemeForTerritory(territory.id), expectedThemes[territory.id], `${territory.id}: existing visual theme preserved`);
  for (const point of territory.controlPoints) {
    assert.ok(point.kind === 'fort' || point.kind === 'castle', `${point.id}: active rules retain only fort/castle`);
    assert.ok(CONTROL_POINT_ICON_ASSETS[point.kind], `${point.id}: active control-point icon exists`);
  }
}
console.log('PASS: all 9 territory themes and active fort/castle mappings are covered');

const decoration = renderVisualIcon('attack');
assert.match(decoration, /alt="" aria-hidden="true"/);
assert.match(decoration, /class="visual-icon"/);
const label = renderVisualIcon('scout', 'Scout "north" <gate> & return');
assert.match(label, /alt="Scout &quot;north&quot; &lt;gate&gt; &amp; return"/);
assert.doesNotMatch(label, /aria-hidden/);
for (const factionId of factions) {
  assert.match(renderFactionEmblem(factionId), /class="visual-emblem"/);
  assert.match(renderFactionEmblem(factionId), /alt="" aria-hidden="true"/);
  assert.ok(renderFactionEmblem(factionId, factionId).includes(`alt="${factionId}"`));
}
console.log('PASS: icon and emblem helpers keep decorative images hidden and labeled images accessible');
console.log('VISUAL ASSETS PASS: 62 files (31 classic + 31 western), 30 western portraits, 6 classic commanders, 3 factions, 13 UI icons, 5 control-point icons, 4 runtime PNGs, 9 territory mappings');
