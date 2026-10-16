import * as battleStorage from '../src/graphics/battle-commitment-storage.ts';
import * as westernLayout from '../src/graphics/western-map-layout.ts';
import * as campaignVisuals from '../src/graphics/campaign-presentation.ts';
import * as campaignContent from '../src/regional/campaign-content.ts';
import * as westernSpace from '../src/regional/western-space.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import * as regional from '../src/regional/index.ts';
import * as layout from '../src/graphics/map-layout.ts';
import * as visuals from '../src/graphics/prototype-visual-assets.ts';
import * as assets from '../src/graphics/visual-asset-registry.ts';
import * as canvas from '../src/graphics/battle-canvas-renderer.ts';
import * as reactions from '../src/graphics/strategic-reactions.ts';

// Execute the actual renderer and event handlers. This harness checks state/output;
// it does not claim browser layout or canvas playback coverage.
const source = fs.readFileSync(new URL('../src/graphics/main.ts', import.meta.url), 'utf8');
const script = stripTypeScriptTypes(source).replace(/^import\s+(?:[\s\S]*?\sfrom\s+)?['"][^'"]+['"];\s*/gm, '').replace('void restoreBattleCommitment().then', 'globalThis.startupReady = restoreBattleCommitment().then');
async function makeUI(saved = new Map()) {
  const buttons = new Map();
  const app = {
    html: '',
    attributes: new Map(),
    querySelectorAll() { return [...buttons.values()]; },
    setAttribute(name, value) { this.attributes.set(name, value); },
    removeAttribute(name) { this.attributes.delete(name); },
    set innerHTML(value) {
      this.html = value;
      buttons.clear();
      for (const match of value.matchAll(/<button\b[^>]*id="([^"]+)"[^>]*>/g)) {
        buttons.set(`#${match[1]}`, { disabled: /\sdisabled(?:\s|>)/.test(match[0]), addEventListener(kind, fn) { this[kind] = fn; } });
      }
    },
    get innerHTML() { return this.html; },
  };
  const context = vm.createContext({ ...battleStorage, ...regional, ...layout, ...visuals, ...assets, ...canvas, ...reactions, ...westernLayout, ...westernSpace, ...campaignVisuals,
    FACTION_PRESENTATION_CONTENT:campaignContent.CAMPAIGN_FACTION_CONTENT,TERRITORY_PRESENTATION_CONTENT:campaignContent.CAMPAIGN_TERRITORY_CONTENT,
    renderFactionEmblem:campaignVisuals.renderCampaignEmblem,renderPrototypeCommanderPortrait:campaignVisuals.renderCampaignPortrait,
    document: { querySelector: selector => selector === '#app' ? app : selector === '.winner-overlay'
      ? { remove() { app.html = app.html.replace('winner-overlay', 'removed-overlay'); } }
      : buttons.get(selector) ?? null, querySelectorAll: () => [] },
    localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) },
    setTimeout: () => 1, clearTimeout: () => {}, navigator: { clipboard: { writeText: async () => {} } },
  });
  vm.runInContext(script + `\nglobalThis.testUI = { beginCampaign, executeCommand, startTacticalBattle,
    chooseGrandStrategy, chooseClashTactic, resolveTacticalBattleToCore, battleScreensFromDevelopments,
    render, selectTerritoryFromMap, saveGame, loadGame, restoreBattleCommitment,
    getState: () => ({ session, scenarioId, selectedForceId, selectedTerritoryId, tacticalBattleSession }),
    selectForce: id => { selectedForceId = id; selectedTerritoryId = session.world.forces[id].territoryId; },
    app };`, context);
  await context.startupReady;
  return { ...context.testUI, saved, click(selector) {
    const button = buttons.get(selector);
    assert.ok(button?.click, `missing wired button ${selector}`);
    return button.click({ currentTarget: button });
  } };
}

const tests = [];
function test(name, run) { tests.push({ name, run }); }
test('auto-selected next force retains its territory and contextual roster', async () => {
  const ui = await makeUI();
  ui.beginCampaign('three_banners_border_war', 'kingdom', 42);
  ui.selectForce('kingdom_guard');
  const command = regional.listHumanLegalCommands(ui.getState().session).find(command =>
    command.kind === 'SCOUT' && command.forceId === 'kingdom_guard' && command.targetTerritoryId === 'kingdom_home');
  ui.executeCommand(command);
  assert.equal(ui.getState().selectedForceId, 'kingdom_vanguard');
  assert.equal(ui.getState().selectedTerritoryId, 'kingdom_frontier');
  assert.ok(ui.app.innerHTML.includes('class="force-strip"'));
});
test('direct battle participant and estimates override unrelated and stale reports', async () => {
  const ui = await makeUI();
  ui.beginCampaign('three_banners_border_war', 'kingdom', 42);
  const beforeView = regional.buildHumanPlayView(ui.getState().session);
  const battle = { kind: 'own_battle', round: 2, territoryId: 'kingdom_home', ownForceId: 'kingdom_guard',
    ownRole: 'defender', result: 'held', opponentFactionId: 'empire', opponentForceId: 'empire_vanguard',
    opponentEstimatedStrengthBefore: 4500, opponentEstimatedStrengthAfter: 2500,
    opponentStatusAfter: 'routed', ownStrengthBefore: 6000, ownStrengthAfter: 4500 };
  beforeView.enemyReports = [
    { forceId: 'empire_guard', believedTerritoryId: 'kingdom_home', estimatedStrength: 7000,
      believedStatus: 'routed', freshness: 'STALE', observedAtRound: 0, ageRounds: 1 },
    { forceId: 'empire_vanguard', believedTerritoryId: 'kingdom_home', estimatedStrength: 6500,
      believedStatus: 'routed', freshness: 'STALE', observedAtRound: 0, ageRounds: 1 },
  ];
  for (const reports of [beforeView.enemyReports, []]) {
    beforeView.enemyReports = reports;
    const screen = ui.battleScreensFromDevelopments([battle], beforeView)[0];
    assert.equal(screen.opponentEstimate.forceId, 'empire_vanguard');
    assert.equal(screen.opponentEstimate.strength, 4500);
    assert.equal(screen.opponentEstimate.status, 'ready');
    assert.equal(screen.opponentEstimate.freshness, 'CURRENT');
    assert.equal(screen.opponentEstimateAfter.strength, 2500);
  }
});
function makeWinner(ui, faction = 'kingdom') {
  const world = ui.getState().session.world;
  const rule = regional.HUMAN_SCENARIOS.three_banners_border_war.victoryRule;
  assert.equal(rule.kind, 'capture_rival_homes');
  for (const rivalFactionId of world.factionOrder.filter(id => id !== faction)) {
    world.territories[rule.homeTerritories[rivalFactionId]].ownerFactionId = faction;
  }
  for (const territory of Object.values(world.territories)) territory.activeFront = null;
  for (const [id, force] of Object.entries(world.forces)) if (force.factionId !== faction) {
    delete world.forces[id]; delete world.commanders[force.commanderId];
  }
  ui.render();
}
test('winner dismissal survives map renders and resets for campaign start/load', async () => {
  const ui = await makeUI();
  ui.beginCampaign('three_banners_border_war', 'kingdom', 42);
  makeWinner(ui);
  assert.ok(ui.app.innerHTML.includes('winner-overlay'));
  await ui.saveGame();
  ui.click('#winner-close-button');
  ui.selectTerritoryFromMap('kingdom_home'); ui.render();
  assert.ok(!ui.app.innerHTML.includes('winner-overlay'), 'dismissed overlay reappeared after map selection');
  await ui.loadGame();
  assert.ok(ui.app.innerHTML.includes('winner-overlay'), 'loaded campaign must show its result');
  ui.click('#winner-close-button');
  ui.beginCampaign('three_banners_border_war', 'kingdom', 42);
  makeWinner(ui);
  assert.ok(ui.app.innerHTML.includes('winner-overlay'), 'new campaign inherited dismissal');
});
test('rendered tactical trajectory matches contact/Core for both scenarios and all factions', async () => {
  const strategies = ['frontal_pressure', 'flanking_maneuver', 'feigned_counter'];
  const tactics = ['assault', 'maneuver', 'formation'];
  let cases = 0;
  const matchups = [];
  for (const scenario of ['three_banners_border_war', 'broken_balance']) for (const faction of ['kingdom', 'empire', 'league']) {
    const ui = await makeUI();
    ui.beginCampaign(scenario, faction, 42);
    const initial = ui.getState().session;
    const attacks = regional.listHumanLegalCommands(initial).filter(command => command.kind === 'ATTACK' &&
      (initial.world.territories[command.targetTerritoryId].ownerFactionId === faction
        ? initial.world.territories[command.targetTerritoryId].activeFront
        : regional.ownerReadyForceAt(initial.world, command.targetTerritoryId)));
    assert.ok(attacks.length, `${scenario}/${faction} has no contested starting matchup`);
    for (const attack of attacks) {
      matchups.push(`${scenario}/${faction}/${attack.forceId}/${attack.targetTerritoryId}`);
      for (const strategy of strategies) for (const a of tactics) for (const b of tactics) for (const c of tactics) {
        ui.beginCampaign(scenario, faction, 42);
        const session = ui.getState().session;
        await ui.startTacticalBattle(attack);
        assert.ok(session.pendingBattleContact, 'UI must commit contact before tactics');
        await ui.chooseGrandStrategy(strategy);
        for (const tactic of [a, b, c]) await ui.chooseClashTactic(tactic);
        const state = ui.getState().tacticalBattleSession.state;
        const shown = regional.finalizeTacticalBattle(state);
        const attacker = session.world.forces[attack.forceId];
        const defender = session.world.forces[session.pendingBattleContact.defenderForceId];
        const territory = session.world.territories[attack.targetTerritoryId];
        // Independent contact configuration oracle: use actual authored World
        // doctrines directly with the existing pure Core functions. This catches
        // a shared UI/settlement helper accidentally selecting prototype doctrine.
        const defenderDoctrine = session.world.commanders[defender.commanderId].doctrine;
        const seed = regional.tacticalBattleSeed(session.world.round, attacker.id, territory.id);
        const side = (force, chosenStrategy) => ({ factionId: force.factionId,
          commanderId: force.commanderId, doctrine: session.world.commanders[force.commanderId].doctrine,
          commander: regional.PROTOTYPE_COMMANDER_TACTICS[force.commanderId],
          strategist: regional.PROTOTYPE_STRATEGISTS[force.factionId], strategy: chosenStrategy });
        let oracle = regional.createTacticalBattleState({ seed, attacker: side(attacker, strategy),
          defender: side(defender, regional.chooseDoctrineStrategy(defenderDoctrine, seed, defender.commanderId)) });
        for (const tactic of [a, b, c]) {
          const enemyTactic = regional.chooseDoctrineTactic(defenderDoctrine, oracle.clashes.length + 1,
            seed, defender.commanderId, oracle.momentum);
          oracle = regional.maybeResolveEncounter(regional.resolveTacticalClash(oracle, tactic, enemyTactic));
        }
        const expectedCue = oracle.spec.defender.strategy === 'feigned_counter'
          ? 'reserved_posture'
          : 'forward_activity';
        assert.equal(state.defenderStrategyCue, expectedCue);
        assert.ok(!Object.hasOwn(state.spec.defender, 'strategy'), 'renderer retained exact defender strategy');
        assert.equal(JSON.stringify(state.clashes), JSON.stringify(oracle.clashes));
        assert.equal(JSON.stringify(state.encounter), JSON.stringify(oracle.encounter));
        assert.equal(state.momentum, oracle.momentum);
        // Invasions resolve the next point; owner counterattacks retake the last occupied point.
        const pointIndex = territory.ownerFactionId === faction
          ? Math.max(0, (territory.activeFront?.depth ?? 1) - 1)
          : Math.min(territory.activeFront?.depth ?? 0, territory.controlPoints.length - 1);
        const controlPointKind = territory.controlPoints[pointIndex].kind;
        const predictedBattle = regional.resolveBattle({ attackerForceId: attacker.id, defenderForceId: defender.id,
          attackerFactionId: attacker.factionId, defenderFactionId: defender.factionId,
          attackerStrength: attacker.strength, defenderStrength: defender.strength,
          territoryId: territory.id, territoryDefense: territory.defense,
          territoryOwnerFactionId: territory.ownerFactionId, controlPointKind },
        { attackerMultiplier: shown.attackerPowerMultiplier, defenderMultiplier: shown.defenderPowerMultiplier });
        ui.resolveTacticalBattleToCore();
        const actual = session.world.history.filter(item => item.kind === 'battle_resolved').at(-1).data;
        // History omits both multiplier fields when both are neutral (1).
        assert.equal(actual.attackerTacticalMultiplier ?? 1, shown.attackerPowerMultiplier,
          `${scenario}/${faction}/${strategy}/${a},${b},${c} attacker multiplier`);
        assert.equal(actual.defenderTacticalMultiplier ?? 1, shown.defenderPowerMultiplier);
        assert.equal(actual.winner, predictedBattle.winner);
        assert.equal(actual.powerRatio, predictedBattle.powerRatio);
        if (scenario === 'three_banners_border_war' && attack.forceId === 'kingdom_vanguard' &&
          attack.targetTerritoryId === 'empire_kingdom_frontier' && strategy === 'frontal_pressure' && a === 'assault' && b === 'formation' && c === 'assault') {
          // The nine-territory opening changed this authored matchup from empire_home
          // to empire_kingdom_frontier, which intentionally changes tacticalBattleSeed.
          assert.equal(state.momentum, 23); assert.equal(shown.attackerPowerMultiplier, 1.092);
          assert.equal(shown.defenderPowerMultiplier, 0.931);
        }
        cases++;
      }
    }
  }
  console.log(`  ${cases} real UI/contact/Core trajectories across ${matchups.length} authored starting matchups`);
});
test('renderer battle state omits hidden doctrines and helper rejects uncommitted contact', async () => {
  const ui = await makeUI();
  ui.beginCampaign('three_banners_border_war', 'kingdom', 42);
  const session = ui.getState().session;
  const attack = regional.listHumanLegalCommands(session).find(command => command.kind === 'ATTACK');
  await ui.startTacticalBattle(attack); await ui.chooseGrandStrategy('frontal_pressure');
  const state = ui.getState().tacticalBattleSession.state;
  assert.ok(!Object.hasOwn(state.spec.defender, 'doctrine'), 'renderer retained hidden defender doctrine');
  assert.ok(!Object.hasOwn(state.spec.defender, 'strategy'), 'renderer retained exact defender strategy');
  assert.ok(!Object.hasOwn(state.spec.attacker, 'doctrine'));
  assert.equal(typeof regional.resolveHumanBattleTactics, 'function');
  assert.throws(() => regional.resolveHumanBattleTactics({ ...session, pendingBattleContact: undefined }, attack,
    'frontal_pressure', []), /matching committed battle contact/);
  assert.throws(() => regional.resolveHumanBattleTactics(session, { ...attack, targetTerritoryId: 'league_home' },
    'frontal_pressure', []), /committed battle contact/);
});
test('battle commitment restores contact and chosen tactics after refresh', async () => {
  const saved = new Map();
  const ui = await makeUI(saved);
  ui.beginCampaign('three_banners_border_war', 'kingdom', 42);
  const session = ui.getState().session;
  const attack = regional.listHumanLegalCommands(session).find(command =>
    command.kind === 'ATTACK' &&
    regional.ownerReadyForceAt(session.world, command.targetTerritoryId));
  assert.ok(attack, 'expected a defended opening attack');

  await ui.startTacticalBattle(attack);
  const contactBefore = ui.getState().session.pendingBattleContact;
  assert.ok(contactBefore && contactBefore.kind === 'battle_contact');
  await ui.chooseGrandStrategy('frontal_pressure');
  await ui.chooseClashTactic('assault');
  assert.equal(ui.getState().tacticalBattleSession.state.clashes.length, 1);
  assert.ok(saved.get('regional-control-graphics-v1-battle-commitment'));

  const refreshed = await makeUI(saved);
  const restored = refreshed.getState();
  assert.ok(restored.session?.pendingBattleContact, 'refresh lost committed battle contact');
  assert.equal(restored.session.pendingBattleContact.defenderForceId, contactBefore.defenderForceId);
  assert.equal(restored.tacticalBattleSession.command.forceId, attack.forceId);
  assert.equal(restored.tacticalBattleSession.command.targetTerritoryId, attack.targetTerritoryId);
  assert.equal(restored.tacticalBattleSession.attackerStrategy, 'frontal_pressure');
  assert.equal(restored.tacticalBattleSession.state.clashes.length, 1);
  assert.equal(restored.tacticalBattleSession.state.clashes[0].attackerTactic, 'assault');

  await refreshed.saveGame();
  assert.equal(saved.get('regional-control-graphics-v1'), undefined);
  refreshed.click('#new-button');
  assert.ok(refreshed.getState().session?.pendingBattleContact);

  await refreshed.chooseClashTactic('formation');
  await refreshed.chooseClashTactic('maneuver');
  assert.equal(refreshed.getState().tacticalBattleSession.state.clashes.length, 3);

  const refreshedAgain = await makeUI(saved);
  const complete = refreshedAgain.getState();
  assert.equal(complete.tacticalBattleSession.state.clashes.length, 3);
  assert.equal(complete.tacticalBattleSession.state.clashes[2].attackerTactic, 'maneuver');
  refreshedAgain.resolveTacticalBattleToCore();
  assert.equal(refreshedAgain.getState().session.pendingBattleContact, undefined);
  assert.equal(saved.get('regional-control-graphics-v1-battle-commitment'), '');
});
test('normal load preserves battle commitment choices and final settlement', async () => {
  const source=await makeUI();source.beginCampaign('three_banners_border_war','kingdom',42);
  const attack=regional.listHumanLegalCommands(source.getState().session).find(c=>c.kind==='ATTACK');
  await source.startTacticalBattle(attack);await source.chooseGrandStrategy('flanking_maneuver');await source.chooseClashTactic('formation');
  const raw=source.saved.get('regional-control-graphics-v1-battle-commitment');assert.ok(raw);
  const loaded=await makeUI();loaded.beginCampaign('western_campaign','cardora',77);
  loaded.saved.set('regional-control-graphics-v1',raw);await loaded.loadGame();
  const restored=loaded.getState();assert.ok(restored.session.pendingBattleContact);
  assert.equal(restored.tacticalBattleSession.attackerStrategy,'flanking_maneuver');
  assert.deepEqual(Array.from(restored.tacticalBattleSession.state.clashes,c=>c.attackerTactic),['formation']);
  assert.equal(restored.tacticalBattleSession.encounterAcknowledged,source.getState().tacticalBattleSession.encounterAcknowledged);
  for(const ui of [source,loaded]){await ui.chooseClashTactic('maneuver');await ui.chooseClashTactic('assault');ui.resolveTacticalBattleToCore();}
  assert.equal(regional.serializeRegionalWorldState(loaded.getState().session.world),regional.serializeRegionalWorldState(source.getState().session.world));
});
test('malformed battle wrapper on normal load preserves running world', async () => {
  const source=await makeUI();source.beginCampaign('three_banners_border_war','kingdom',42);
  await source.startTacticalBattle(regional.listHumanLegalCommands(source.getState().session).find(c=>c.kind==='ATTACK'));
  const invalid=JSON.parse(source.saved.get('regional-control-graphics-v1-battle-commitment'));invalid.forceId='missing';
  const ui=await makeUI();ui.beginCampaign('western_campaign','cardora',77);
  const before=ui.getState(),canonical=regional.serializeRegionalWorldState(before.session.world);
  ui.saved.set('regional-control-graphics-v1',JSON.stringify(invalid));await ui.loadGame();
  assert.equal(ui.getState().session,before.session);assert.equal(regional.serializeRegionalWorldState(ui.getState().session.world),canonical);
});
test('budget-one experiment consumes the single faction command before the other force acts', async () => {
  const ui = await makeUI();
  ui.beginCampaign('three_banners_budget_one_experiment', 'kingdom', 42);
  const session = ui.getState().session;
  assert.equal(regional.buildHumanPlayView(session).commandBudget, 1);

  const opening = regional.listHumanLegalCommands(session);
  const actionableForceIds = [...new Set(opening.map(command => command.forceId))];
  assert.equal(actionableForceIds.length, 2);
  const chosen = opening.find(command => command.kind === 'SCOUT') ?? opening[0];
  assert.ok(chosen);
  const otherForceId = actionableForceIds.find(forceId => forceId !== chosen.forceId);
  assert.ok(otherForceId);
  assert.equal(session.world.forces[otherForceId].actedThisRound, false);

  ui.executeCommand(chosen);

  assert.equal(regional.buildHumanPlayView(session).commandBudget, 0);
  assert.equal(session.world.forces[otherForceId].actedThisRound, false);
  assert.equal(regional.listHumanLegalCommands(session).length, 0);
});

test('command column retains both own forces independently of selected territory', async () => {
  const ui = await makeUI();
  ui.beginCampaign('three_banners_border_war', 'kingdom', 42);
  const column = ui.app.innerHTML.match(/<aside class="commander-column"[\s\S]*?<\/aside>/)?.[0];
  assert.ok(column, 'dedicated own commander column missing');
  assert.ok(column.includes('data-force-id="kingdom_vanguard"'));
  assert.ok(column.includes('data-force-id="kingdom_guard"'));
  assert.ok(!column.includes('data-force-id="empire_guard"'));
});
test('own public front roles distinguish committed defender, attacker and routed unit', async () => {
  const fixtures = [
    ['kingdom', 'kingdom_guard', '수비고정'],
    ['league', 'league_vanguard', '전선투입'],
    ['empire', 'empire_guard', '패주'],
  ];
  for (const [faction, forceId, expected] of fixtures) {
    const ui = await makeUI();
    ui.beginCampaign('broken_balance', faction, 42);
    ui.selectForce(forceId);
    ui.render();
    const column = ui.app.innerHTML.match(/<aside class="commander-column"[\s\S]*?<\/aside>/)?.[0];
    assert.ok(column?.includes(expected), `${forceId}: missing own role ${expected}`);
  }
});

test('routed own commander explains recovery blocker from own public forces', async () => {
  const ui = await makeUI();
  ui.beginCampaign('broken_balance', 'empire', 42);
  ui.selectForce('empire_guard'); ui.render();
  const column = ui.app.innerHTML.match(/<aside class="commander-column"[\s\S]*?<\/aside>/)?.[0];
  assert.ok(column?.includes('R2 패주'), 'own routed round missing');
  assert.ok(column?.includes('발테르') && column?.includes('재편을 막고'), 'own ready recovery blocker missing');
});

test('failed normal load preserves current scenario and authoritative session', async () => {
  const ui=await makeUI();ui.beginCampaign('three_banners_border_war','kingdom',42);
  const before=ui.getState(),canonical=regional.serializeRegionalWorldState(before.session.world);
  ui.saved.set('regional-control-graphics-v1',JSON.stringify({format:'regional-control-graphics-v1',scenarioId:'broken_balance',playerFactionId:'kingdom',rotateFactionOrderEachRound:true,world:'{bad'}));
  await ui.loadGame();const after=ui.getState();
  assert.equal(after.scenarioId,before.scenarioId);assert.equal(after.session,before.session);
  assert.equal(regional.serializeRegionalWorldState(after.session.world),canonical);
});
test('failed battle restore preserves already running session', async () => {
  const ui=await makeUI();ui.beginCampaign('three_banners_border_war','kingdom',42);
  const before=ui.getState(),canonical=regional.serializeRegionalWorldState(before.session.world);
  ui.saved.set('regional-control-graphics-v1-battle-commitment','{"format":"unknown"}');
  assert.equal(await ui.restoreBattleCommitment(),false);
  assert.equal(ui.getState().session,before.session);assert.equal(regional.serializeRegionalWorldState(ui.getState().session.world),canonical);
});
test('western recruitment renderer shows correct cost, missing slots and own result', async () => {
  const ui=await makeUI();ui.beginCampaign('western_campaign','cardora',42);
  const session=ui.getState().session;session.world.forces.cardora_vanguard.strength=1250;ui.selectForce('cardora_vanguard');ui.render();
  assert.match(ui.app.html, /충원 · [^<]+<small>명령력 2/);
  const c=regional.listHumanLegalCommands(session).find(c=>c.kind==='RECRUIT'&&c.forceId==='cardora_vanguard');ui.executeCommand(c);
  assert.match(ui.app.html,/충원.*1,250 → 2,500/);assert.doesNotMatch(ui.app.html,/공격 해결/);
  for(const f of Object.values(session.world.forces))if(f.factionId==='cardora'){delete session.world.commanders[f.commanderId];delete session.world.forces[f.id];}
  session.world.factions.cardora.commandBudget=2;ui.render();assert.match(ui.app.html,/국가 군세 · 재창설/);assert.match(ui.app.html,/data-recruit-role="vanguard"/);
});

test('reinforcement previews capped numerical gain before spending budget two', async () => {
  const ui=await makeUI();ui.beginCampaign('western_campaign','cardora',42);ui.getState().session.world.forces.cardora_vanguard.strength=4990;ui.selectForce('cardora_vanguard');ui.render();
  assert.match(ui.app.html,/충원 · [^<]+<small>명령력 2[^<]+증가 \+10 · 4,990 → 5,000/);
});

test('campaign ending uses its full public roster for rival count in victory and defeat', async () => {
  for (const [scenario, player, winner, rivals] of [
    ['western_campaign','varken','varken',14],
    ['western_campaign','varken','kassel',14],
    ['three_banners_border_war','kingdom','kingdom',2],
  ]) {
    const ui=await makeUI();ui.beginCampaign(scenario,player,42);
    const world=ui.getState().session.world;
    for(const territory of Object.values(world.territories))territory.ownerFactionId=winner;
    for(const force of Object.values(world.forces))if(force.factionId!==winner){delete world.commanders[force.commanderId];delete world.forces[force.id];}
    regional.validateRegionalWorldState(world);ui.render();
    assert.match(ui.app.html,new RegExp(`교전한 경쟁 세력</span><b>0 / ${rivals}</b>`));
    assert.match(ui.app.html,/winner-overlay/);
  }
});

test('western committed defender exposes REST while attacker cannot rest or recruit on the front', async () => {
  const ui=await makeUI();ui.beginCampaign('western_campaign','varken',42);
  const session=ui.getState().session,world=session.world,target=world.territories.varken_sector_02;
  world.forces.varken_guard.strength=2000;world.forces.cardora_vanguard.territoryId=target.id;
  target.activeFront={attackerFactionId:'cardora',attackerForceId:'cardora_vanguard',depth:1,entryTerritoryId:target.adjacentTerritoryIds[0]};
  regional.validateRegionalWorldState(world);ui.selectForce('varken_guard');ui.render();
  assert.match(ui.app.html,/수비고정/);assert.match(ui.app.html,/재정비 · [^<]+<small>명령력 1 · 부대 행동 1회 · 최대 병력 10% 회복/);
  const command=regional.listHumanLegalCommands(session).find(c=>c.kind==='REST'&&c.forceId==='varken_guard');assert.ok(command);ui.executeCommand(command);
  assert.match(ui.app.html,/재정비.*2,000 → 2,450/);assert.equal(world.forces.varken_guard.actedThisRound,true);assert.ok(target.activeFront);
  world.activeFactionIndex=world.factionOrder.indexOf('cardora');world.forces.cardora_vanguard.strength=1000;
  const legal=regional.listHumanLegalCommands({...session,playerFactionId:'cardora'}).filter(c=>c.forceId==='cardora_vanguard');
  assert.equal(legal.some(c=>c.kind==='REST'||c.kind==='RECRUIT'||c.kind==='REDEPLOY'),false);
});

let failed = 0;
for (const { name, run } of tests) {
  try { await run(); console.log(`PASS ${name}`); }
  catch (error) { failed++; console.error(`FAIL ${name}\n${error.stack}`); }
}
console.log(`${tests.length - failed}/${tests.length} graphics behavior regressions passed`);
process.exitCode = failed ? 1 : 0;
