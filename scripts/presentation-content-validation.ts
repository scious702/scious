import assert from 'node:assert/strict';
import {
  FACTION_PRESENTATION_CONTENT,
  presentationContentForScenario,
  SUNKEN_THREE_GATES_PRESENTATION_CONTENT,
  TERRITORY_PRESENTATION_CONTENT,
  THREE_BANNERS_PRESENTATION_CONTENT,
} from '../src/regional/index.ts';
import { REGIONAL_TERRITORY_IDS, type FactionId } from '../src/regional/types.ts';

const factionIds: FactionId[] = ['kingdom', 'empire', 'league'];
let passed = 0;
const check = (label: string, run: () => void): void => {
  run();
  passed += 1;
  console.log(`PASS CONTENT_${String(passed).padStart(2, '0')} ${label}`);
};

check('existing three scenarios resolve to the unchanged Three Banners package', () => {
  for (const scenarioId of [
    'three_banners_border_war',
    'three_banners_budget_one_experiment',
    'broken_balance',
  ] as const) {
    const content = presentationContentForScenario(scenarioId);
    assert.equal(content, THREE_BANNERS_PRESENTATION_CONTENT);
    assert.equal(content.factions, FACTION_PRESENTATION_CONTENT);
    assert.equal(content.territories, TERRITORY_PRESENTATION_CONTENT);
  }
});

check('Sunken Three Gates resolves to an isolated presentation package', () => {
  const content = presentationContentForScenario('sunken_three_gates_candidate');
  assert.equal(content, SUNKEN_THREE_GATES_PRESENTATION_CONTENT);
  assert.notEqual(content.factions, FACTION_PRESENTATION_CONTENT);
  assert.notEqual(content.territories, TERRITORY_PRESENTATION_CONTENT);
});

check('both packages cover all runtime faction and territory role slots', () => {
  for (const content of [
    THREE_BANNERS_PRESENTATION_CONTENT,
    SUNKEN_THREE_GATES_PRESENTATION_CONTENT,
  ]) {
    assert.deepEqual(Object.keys(content.factions).sort(), [...factionIds].sort());
    assert.deepEqual(
      Object.keys(content.territories).sort(),
      [...REGIONAL_TERRITORY_IDS].sort(),
    );
    for (const factionId of factionIds) {
      assert.equal(content.factions[factionId].id, factionId);
    }
    for (const territoryId of REGIONAL_TERRITORY_IDS) {
      assert.equal(content.territories[territoryId].id, territoryId);
    }
  }
});

check('Sunken package maps all six runtime commander slots to the audited candidate characters', () => {
  const names = factionIds.flatMap(factionId =>
    Object.values(SUNKEN_THREE_GATES_PRESENTATION_CONTENT.factions[factionId].commanders)
      .map(commander => commander.name),
  );
  assert.deepEqual(
    names.sort(),
    ['세린 바르카', '로웬 하르트', '카시르 렌', '이벨 라우', '타린 노아', '메이라 셀'].sort(),
  );
});

check('Sunken package exposes the nine audited territory display roles without changing runtime IDs', () => {
  const shortRoles = Object.values(SUNKEN_THREE_GATES_PRESENTATION_CONTENT.territories)
    .map(territory => territory.shortRole);
  for (const role of [
    '백맥 본거지',
    '회백문 서측',
    '회백문 동측',
    '복원령 본거지',
    '청동문 북측',
    '청동문 남측',
    '연맹 본거지',
    '흑수문 북측',
    '흑수문 남측',
  ]) {
    assert.ok(shortRoles.includes(role), `missing Sunken territory role: ${role}`);
  }
});

check('existing global presentation constants remain Three Banners content', () => {
  assert.equal(FACTION_PRESENTATION_CONTENT.kingdom.name, '왕국');
  assert.equal(FACTION_PRESENTATION_CONTENT.empire.name, '제국');
  assert.equal(FACTION_PRESENTATION_CONTENT.league.name, '연맹');
  assert.equal(TERRITORY_PRESENTATION_CONTENT.kingdom_home.shortRole, '왕국 본거지');
  assert.equal(TERRITORY_PRESENTATION_CONTENT.empire_home.shortRole, '제국 본거지');
  assert.equal(TERRITORY_PRESENTATION_CONTENT.league_home.shortRole, '연맹 본거지');
});

check('unknown presentation IDs fail instead of silently falling back to Three Banners', () => {
  assert.throws(
    () => presentationContentForScenario('unknown' as never),
    /unknown ScenarioPresentationContentId/,
  );
});

console.log(`Presentation content validation: ${passed}/${passed} PASS`);
