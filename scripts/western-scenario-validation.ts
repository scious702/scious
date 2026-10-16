import assert from 'node:assert/strict';
import { canonicalSerializeRegionalWorldState } from '../src/regional/serialization.ts';
import { validateRegionalWorldState } from '../src/regional/validation.ts';
import { createHumanScenarioWorld, HUMAN_SCENARIOS, scenarioTerritoryCounts, type HumanScenarioId } from '../src/regional/human-scenarios.ts';
import { runWesternChecks } from './western-test-utils.ts';
const campaign = await import('../src/regional/western-campaign.ts').catch(()=>undefined);
const content = await import('../src/regional/western-content.ts').catch(()=>undefined);
const placements: Record<string,[string,string]> = {
  cardora:['02','01'],varken:['04','02'],erbaine:['03','01'],kassel:['02','01'],rovain:['01','02'],
  scholeria:['01','03'],harzen:['02','01'],rosen_dual_crown:['01','02'],westwind_march:['02','01'],
  arkel_holy_city:['01','02'],nerva:['01','02'],landed_principality:['01','02'],serat:['01','03'],
  seven_houses:['01','02'],velasie:['01','02'],
};
const create=()=>{assert.ok(campaign?.createWesternCampaignWorld,'western world factory must exist');return campaign.createWesternCampaignWorld(42);};
await runWesternChecks('Western scenario',{
  WS01_SETUP:()=>{
    const w=create();validateRegionalWorldState(w);
    assert.equal(w.campaignId,'western_campaign_v0_1');assert.equal(w.seed,42);assert.equal(w.round,1);
    assert.deepEqual(w.factionOrder,Object.keys(placements));assert.equal(w.activeFactionIndex,0);
    assert.equal(Object.keys(w.territories).length,49);assert.equal(Object.keys(w.forces).length,30);assert.equal(Object.keys(w.commanders).length,30);
    for(const [id,[v,g]] of Object.entries(placements)) {
      const vanguard=w.forces[`${id}_vanguard`],guard=w.forces[`${id}_guard`];
      assert.equal(vanguard.territoryId,`${id}_sector_${v}`);assert.equal(guard.territoryId,`${id}_sector_${g}`);
      assert.equal(vanguard.strength,5000);assert.equal(vanguard.maxStrength,5000);
      assert.equal(guard.strength,4500);assert.equal(guard.maxStrength,4500);
      for(const force of [vanguard,guard]) {assert.equal(force.status,'ready');assert.equal(force.actedThisRound,false);assert.equal(force.routedAtRound,null);}
      assert.equal(w.commanders[vanguard.commanderId].doctrine,'aggressive');assert.equal(w.commanders[guard.commanderId].doctrine,'balanced');
      assert.deepEqual(w.factions[id],{id,commandBudget:2,maxCommandBudget:2});
      assert.deepEqual(w.knowledge[id],{enemyForceReports:{},territoryObservations:{}});
    }
  },
  WS02_CP:()=>{
    const w=create();const guards=new Set(Object.values(w.forces).filter(f=>f.id.endsWith('_guard')).map(f=>f.territoryId));
    let strongholds=0;
    for(const t of Object.values(w.territories)) {
      const strong=guards.has(t.id);assert.equal(t.defense,strong?.1:0);assert.deepEqual(t.controlPoints.map(cp=>cp.kind),strong?['fort','castle']:['fort']);
      assert.equal(t.activeFront,null);if(strong)strongholds++;
    }
    assert.equal(strongholds,15);
  },
  WS03_DETERMINISTIC_AND_INDEPENDENT:()=>{
    const a=create(),b=create();assert.equal(canonicalSerializeRegionalWorldState(a),canonicalSerializeRegionalWorldState(b));
    a.forces.varken_vanguard.strength=4000;assert.equal(b.forces.varken_vanguard.strength,5000);
    a.territories.varken_sector_04.adjacentTerritoryIds.length=0;assert.ok(b.territories.varken_sector_04.adjacentTerritoryIds.length>0);
  },
  WS04_SCENARIO:()=>{
    const id='western_campaign' as HumanScenarioId;
    assert.ok(HUMAN_SCENARIOS[id],'western scenario must be registered');
    assert.equal(HUMAN_SCENARIOS[id].title,'《서부 군웅전》');
    assert.deepEqual(scenarioTerritoryCounts(id,42),{cardora:3,varken:4,erbaine:4,kassel:3,rovain:2,scholeria:4,harzen:3,rosen_dual_crown:4,westwind_march:3,arkel_holy_city:2,nerva:3,landed_principality:4,serat:4,seven_houses:2,velasie:4});
    assert.equal(canonicalSerializeRegionalWorldState(createHumanScenarioWorld(id,42)),canonicalSerializeRegionalWorldState(create()));
  },
  WS05_NAMES:()=>{
    assert.ok(content);assert.equal(content.westernFactionName('rosen_dual_crown'),'로젠 쌍왕관국');
    assert.equal(content.westernForceName('westwind_march_guard'),'서풍 변경공국 수비군');
    assert.equal(content.westernCommanderName('cardora_vanguard_commander'),'헬가');
    assert.equal(content.westernCommanderName('erbaine_vanguard_commander'),'발도');
    assert.equal(content.westernCommanderName('varken_guard_commander'),'마틸데');
    assert.equal(content.westernCommanderName('unknown'),'unknown');
  },
});
