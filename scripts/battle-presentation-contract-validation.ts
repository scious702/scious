import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as battleCanvas from '../src/graphics/battle-canvas-renderer.ts';
import {
  PROTOTYPE_COMMANDER_TACTICS,
  PROTOTYPE_COMMANDER_DOCTRINES,
  TERRITORY_PRESENTATION_CONTENT,
  createFirstRegionalWorld,
} from '../src/regional/index.ts';
import {
  PROTOTYPE_PORTRAIT_IDS,
  battlefieldThemeForTerritory,
  renderPrototypeCommanderPortrait,
  signatureEffectForCommander,
} from '../src/graphics/prototype-visual-assets.ts';

let passed = 0;

const check = (condition: unknown, label: string): void => {
  assert.ok(condition, label);
  passed += 1;
  console.log(`PASS ${passed}: ${label}`);
};

const commanderIds = Object.keys(PROTOTYPE_COMMANDER_TACTICS);
check(commanderIds.length === 6, 'prototype combat presentation covers six commanders');
const fixtureWorld = createFirstRegionalWorld(42);

const signatureNames = new Set<string>();
for (const commanderId of commanderIds) {
  const profile = PROTOTYPE_COMMANDER_TACTICS[commanderId];
  const factionId = commanderId.startsWith('kingdom_')
    ? 'kingdom'
    : commanderId.startsWith('empire_')
      ? 'empire'
      : 'league';
  check(PROTOTYPE_PORTRAIT_IDS.includes(commanderId), `portrait exists: ${commanderId}`);
  check(
    renderPrototypeCommanderPortrait(commanderId, factionId, commanderId).startsWith('<img ')
      && renderPrototypeCommanderPortrait(commanderId, factionId, commanderId).includes(`commander_${commanderId.replace('_commander', '')}.webp`),
    `portrait renders its assigned image: ${commanderId}`,
  );
  check(typeof signatureEffectForCommander(commanderId) === 'string', `signature effect exists: ${commanderId}`);
  check(profile.signatureSkill.trim().length > 0, `signature skill name exists: ${commanderId}`);
  check(
    fixtureWorld.commanders[commanderId]?.doctrine === PROTOTYPE_COMMANDER_DOCTRINES[commanderId],
    `world commander doctrine matches tactical presentation doctrine: ${commanderId}`,
  );
  signatureNames.add(profile.signatureSkill);
}
check(signatureNames.size === commanderIds.length, 'prototype commander signature skill names are unique');

const territoryIds = Object.keys(TERRITORY_PRESENTATION_CONTENT) as Array<keyof typeof TERRITORY_PRESENTATION_CONTENT>;
check(territoryIds.length === 9, 'prototype battlefield presentation covers nine graphical territories');
for (const territoryId of territoryIds) {
  check(typeof battlefieldThemeForTerritory(territoryId) === 'string', `battlefield theme exists: ${territoryId}`);
}

const rendererSource = readFileSync('src/graphics/battle-canvas-renderer.ts', 'utf8');
const graphicsMainSource = readFileSync('src/graphics/main.ts', 'utf8');
const forbiddenCoreTokens = [
  'WorldState',
  'executeHumanCommand',
  'attackForce(',
  'resolveBattle(',
  'serializeRegionalWorldState',
];
for (const token of forbiddenCoreTokens) {
  check(!rendererSource.includes(token), `battle canvas renderer does not access core token: ${token}`);
}

check(
  rendererSource.includes("record.result === 'attacker_edge'") &&
    rendererSource.includes("record.result === 'defender_edge'"),
  'battle canvas presentation branches only from resolved clash result',
);
check(
  graphicsMainSource.includes('beginHumanBattleContact(session, command)'),
  'three-clash tactical presentation begins from committed battle contact',
);
check(
  !graphicsMainSource.includes('id="tactical-cancel-button"'),
  'committed battle contact has no free tactical cancel path',
);
check(
  graphicsMainSource.includes('session.pendingBattleContact'),
  'graphics save path recognizes pending battle contact',
);
check(
  graphicsMainSource.includes('접촉 전투를 해결한 뒤 불러올 수 있습니다.') &&
    graphicsMainSource.includes('전투 중 불러오기 불가'),
  'graphics load path cannot use committed battle contact as free scouting',
);
check(
  graphicsMainSource.includes('BATTLE_COMMITMENT_KEY') &&
    graphicsMainSource.includes('await persistBattleCommitment();') &&
    graphicsMainSource.includes('await readBattleCommitment(localStorage, BATTLE_COMMITMENT_KEY)') &&
    graphicsMainSource.includes('await writeBattleCommitment(localStorage, BATTLE_COMMITMENT_KEY, JSON.stringify(payload))') &&
    graphicsMainSource.includes('restoreBattleCommitment().then(() => render()'),
  'committed battle contact survives browser refresh through a dedicated commitment snapshot',
);
check(
  graphicsMainSource.includes('attackerTactics: ClashTactic[]') &&
    graphicsMainSource.includes('clashes.map(clash => clash.attackerTactic)') &&
    graphicsMainSource.includes('parsed.attackerTactics'),
  'battle commitment preserves already chosen tactical decisions instead of reopening them after refresh',
);
check(
  graphicsMainSource.includes('id="new-button"') &&
    graphicsMainSource.includes('session?.pendingBattleContact || localStorage.getItem(BATTLE_COMMITMENT_KEY)'),
  'committed battle contact cannot be escaped through the new-campaign control',
);
check(
  graphicsMainSource.includes("id=\"end-turn-button\" ${winner || view.defeatReason || session.pendingBattleContact ? 'disabled' : ''}") &&
    graphicsMainSource.includes("? '전투 해결 중 · 지휘 종료 불가'") &&
    graphicsMainSource.includes("? '접촉 전투를 먼저 해결하세요'"),
  'graphics end-turn control visibly locks during battle contact',
);
check(
  !graphicsMainSource.includes('tacticalBattleSession = null;\n  executeCommand(command);'),
  'tactical session is not discarded before core battle resolution succeeds',
);
check(
  !graphicsMainSource.includes('id="clash-playback-continue-button"'),
  'clash playback no longer requires a manual result-confirm button',
);
check(
  graphicsMainSource.includes('continueAfterClashPlayback(tactical, clash)'),
  'clash playback completion automatically advances tactical flow',
);
check(
  graphicsMainSource.includes('tactical.state?.clashes.length === 3') &&
    graphicsMainSource.includes('resolveTacticalBattleToCore();'),
  'third clash automatically proceeds to core battle resolution',
);
check(
  graphicsMainSource.includes('ownCommanderId: ownForce?.commanderId'),
  'battle result screen carries actual player commander identity from pre-battle view',
);
check(
  graphicsMainSource.includes('battleScreenFromPlayerAttack(beforeView, result, battleContact)'),
  'player tactical battle result carries committed battle contact into result presentation',
);
check(
  graphicsMainSource.includes('commanderId: battleContact.defenderCommanderId'),
  'battle result prefers actual contacted defender commander over stale pre-battle report identity',
);

// Catch separated formations, one-sided recoil, reversed result motion, and
// frame-history dependence in the actual presentation used by the renderer.
check(typeof battleCanvas.buildBattleCanvasFrame === 'function', 'soldier playback exposes the frame calculation used by the canvas');
const frameFor = battleCanvas.buildBattleCanvasFrame;
const tactics = ['assault', 'maneuver', 'formation'] as const;
for (const attackerTactic of tactics) for (const defenderTactic of tactics) {
  const clash = { attackerTactic, defenderTactic, result: 'even' as const, momentumDelta: 0 };
  const frame = frameFor(960, 390, clash, 0.4);
  check(
    frame.attackerPoses.slice(0, 6).every((pose, lane) => {
      const opponent = frame.defenderPoses[lane];
      return opponent.x > pose.x && opponent.x - pose.x < 100 && Math.abs(opponent.y - pose.y) < 18;
    }),
    `opposing weapons can meet in matching lanes: ${attackerTactic}/${defenderTactic}`,
  );
}
const evenClash = { attackerTactic: 'assault' as const, defenderTactic: 'formation' as const, result: 'even' as const, momentumDelta: 0 };
const exchanges = Array.from({ length: 61 }, (_, index) => frameFor(960, 390, evenClash, 0.30 + index * 0.006));
check(
  exchanges.some(frame => frame.frontX > 484) && exchanges.some(frame => frame.frontX < 476),
  'contested contact line visibly moves both ways during exchanges',
);
check(
  exchanges.some(frame => frame.attackerPoses.some(pose => pose.recoilAmount > 0.5)) &&
    exchanges.some(frame => frame.defenderPoses.some(pose => pose.recoilAmount > 0.5)),
  'both sides brace and recoil even when neither wins the clash',
);
for (const [result, direction] of [['attacker_edge', 1], ['defender_edge', -1], ['even', 0]] as const) {
  const final = frameFor(960, 390, { ...evenClash, result }, 1);
  check(direction === 0 ? final.frontX === 480 : (final.frontX - 480) * direction > 20,
    `final contact line follows the resolved result: ${result}`);
}
const repeated = frameFor(960, 390, evenClash, 0.54);
frameFor(960, 390, { ...evenClash, result: 'defender_edge' }, 1);
check(JSON.stringify(repeated) === JSON.stringify(frameFor(960, 390, evenClash, 0.54)),
  'same resolved feedback and timestamp reproduce the exact frame without prior frame state');
for (const width of [640, 960, 1180]) {
  const frames = [0, 0.4, 0.7, 1].map(time => frameFor(width, 320, evenClash, time));
  check(frames.every(frame => [...frame.attackerPoses, ...frame.defenderPoses].every(pose =>
    Number.isFinite(pose.x) && Number.isFinite(pose.y) && pose.x > 0 && pose.x < width && pose.y > 70 && pose.y < 300)),
  `soldiers stay within the battlefield at width ${width}`);
}
// A recoil must not show an attack, and an unfinished fall must not immediately
// become a corpse. These are the actual atlas frames consumed by the renderer.
const marching = frameFor(960, 390, evenClash, 0.1);
check(marching.attackerPoses.every(pose => pose.spriteFrame === 0 || pose.spriteFrame === 1),
  'approaching troops use marching frames');
check(exchanges.some(frame => frame.attackerPoses.some(pose => pose.spriteFrame === 3)) &&
  exchanges.some(frame => frame.defenderPoses.some(pose => pose.spriteFrame === 3)),
  'both sides visibly strike with the attack sprite');
check(exchanges.every(frame => [...frame.attackerPoses, ...frame.defenderPoses]
  .filter(pose => !pose.down && pose.recoilAmount > 0.25).every(pose => pose.spriteFrame === 4)),
  'strong recoil uses the brace sprite instead of a forward strike');
const falling = frameFor(960, 390, evenClash, 0.70);
check([...falling.attackerPoses, ...falling.defenderPoses]
  .filter(pose => pose.down && pose.fallProgress < 0.55).every(pose => pose.spriteFrame === 4),
  'early falls retain the hit frame before lying down');
const fallen = frameFor(960, 390, evenClash, 1);
check([...fallen.attackerPoses, ...fallen.defenderPoses]
  .filter(pose => pose.down).every(pose => pose.spriteFrame === 5),
  'completed falls use the ground sprite');
const infantryPng = readFileSync('public/assets/battle/infantry-pixel-atlas.png');
check(infantryPng.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
  infantryPng.readUInt32BE(16) >= 1774 && infantryPng.readUInt32BE(20) >= 873 && infantryPng[25] === 6,
  'local infantry atlas is an RGBA PNG large enough for every measured frame');
console.log(`\nBattle presentation contract validation PASS: ${passed} checks.`);
