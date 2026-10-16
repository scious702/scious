import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createHumanPlayCandidateWorld, createNineTerritoryHumanPlayCandidateWorld } from '../src/regional/human-candidate.ts';
import { deserializeRegionalWorldState, serializeRegionalWorldState } from '../src/regional/serialization.ts';
import { validateRegionalWorldState } from '../src/regional/validation.ts';
import type { RegionalWorldState } from '../src/regional/types.ts';
import { runWesternChecks } from './western-test-utils.ts';

const authored = JSON.parse(readFileSync('C:/doc/code1/artifacts/western-territories-v0.1/campaign-space.json', 'utf8'));
const spaceModule = await import('../src/regional/western-space.ts').catch(() => undefined);
const westernFixture = (): RegionalWorldState => ({
  version: 1, campaignId: 'western_campaign_v0_1', seed: 42, round: 1, activeFactionIndex: 0,
  factionOrder: authored.countries.map((c: {id:string}) => c.id),
  factions: Object.fromEntries(authored.countries.map((c: {id:string}) => [c.id,{id:c.id,commandBudget:2,maxCommandBudget:2}])),
  territories: Object.fromEntries(authored.territories.map((t: {id:string;initialFactionId:string;displayName:string}) => [t.id,{
    id:t.id,name:t.displayName,ownerFactionId:t.initialFactionId,defense:0,
    adjacentTerritoryIds:authored.passages.filter((p: {reviewStatus:string;territoryIds:string[]}) => p.reviewStatus==='accepted' && p.territoryIds.includes(t.id)).map((p: {territoryIds:string[]})=>p.territoryIds.find(id=>id!==t.id)).sort(),
    controlPoints:[{id:`${t.id}_cp1`,name:'외곽 방어선',kind:'fort'}],activeFront:null,
  }])), forces:{},commanders:{},history:[],
  knowledge:Object.fromEntries(authored.countries.map((c: {id:string})=>[c.id,{enemyForceReports:{},territoryObservations:{}}])),
});

await runWesternChecks('Western contract', {
  WC01_LOCAL_SPACE: () => {
    assert.ok(spaceModule, 'western local space API must exist');
    assert.deepEqual(spaceModule.WESTERN_SPACE, authored);
    assert.equal(spaceModule.WESTERN_SPACE.countries.length,15);
    assert.equal(spaceModule.WESTERN_SPACE.territories.length,49);
    assert.equal(spaceModule.WESTERN_SPACE.passages.filter(p=>p.reviewStatus==='accepted').length,69);
    assert.equal(spaceModule.WESTERN_SPACE.passages.filter(p=>p.reviewStatus==='candidate').length,2);
    const png=readFileSync('public/assets/western/world-geography-v08.png');
    assert.equal(createHash('sha256').update(png).digest('hex').toUpperCase(), 'CB04E651A26B7EC1CB3B3253236BCD7A126B1D514339ABC8B99FE4717BF27408');
    const neighbors=spaceModule.westernAdjacentTerritoryIds('cardora_sector_03');
    assert.equal(neighbors.includes('erbaine_sector_01'),false,'candidate passage070 must not enter runtime');
    neighbors.length=0;
    assert.ok(spaceModule.westernAdjacentTerritoryIds('cardora_sector_03').length>0,'returns independent adjacency');
  },
  WC02_ACCEPT_WESTERN_ROSTER:()=>validateRegionalWorldState(westernFixture()),
  WC03_UNKNOWN_CAMPAIGN:()=>{
    const w=createHumanPlayCandidateWorld();
    (w as unknown as {campaignId:string}).campaignId='unknown'; assert.throws(()=>validateRegionalWorldState(w),/campaign/i);
  },
  WC04_MIXED_AND_MISSING_IDS:()=>{
    const missing=westernFixture(); delete missing.factions.cardora;
    assert.throws(()=>validateRegionalWorldState(missing));
    const mixed=westernFixture(); mixed.territories.kingdom_home=structuredClone(mixed.territories.cardora_sector_01);
    mixed.territories.kingdom_home.id='kingdom_home'; assert.throws(()=>validateRegionalWorldState(mixed));
    const legacy=createHumanPlayCandidateWorld(); legacy.factions.cardora={id:'cardora',commandBudget:2,maxCommandBudget:2};
    legacy.factionOrder.push('cardora'); legacy.knowledge.cardora={enemyForceReports:{},territoryObservations:{}};
    assert.throws(()=>validateRegionalWorldState(legacy),/faction|roster/i);
  },
  WC05_IMMUTABLE_GRAPH:()=>{
    const w=westernFixture(); const a='cardora_sector_01',b='velasie_sector_04';
    w.territories[a].adjacentTerritoryIds.push(b);w.territories[b].adjacentTerritoryIds.push(a);
    assert.throws(()=>validateRegionalWorldState(w),/adjacen|graph/i);
  },
  WC06_ROOT_AND_ORDER:()=>{
    for(const data of ['null','[]','{}']) assert.throws(()=>deserializeRegionalWorldState(data));
    const w=westernFixture();w.factionOrder[1]=w.factionOrder[0];assert.throws(()=>validateRegionalWorldState(w));
    w.factionOrder=[];assert.throws(()=>validateRegionalWorldState(w));
  },
  WC07_MAX_STRENGTH:()=>{
    const w=westernFixture();w.commanders.cardora_vanguard_commander={id:'cardora_vanguard_commander',factionId:'cardora',doctrine:'aggressive'};
    w.forces.cardora_vanguard={id:'cardora_vanguard',commanderId:'cardora_vanguard_commander',factionId:'cardora',territoryId:'cardora_sector_02',strength:2000,status:'ready',routedAtRound:null,actedThisRound:false};
    assert.throws(()=>validateRegionalWorldState(w),/maxStrength/i);
    w.forces.cardora_vanguard.maxStrength=5000;validateRegionalWorldState(w);
    w.forces.cardora_vanguard.strength=5001;assert.throws(()=>validateRegionalWorldState(w),/maxStrength/i);
  },
  WC08_LEGACY_RAW_AND_ADAPTER:()=>{
    for(const create of [createHumanPlayCandidateWorld,createNineTerritoryHumanPlayCandidateWorld]) {
      const w=create(42);assert.deepEqual(deserializeRegionalWorldState(serializeRegionalWorldState(w)),w);
      const raw=JSON.parse(JSON.stringify(w));for(const k of Object.values(raw.knowledge) as Record<string,unknown>[]) delete k.territoryObservations;
      const restored=deserializeRegionalWorldState(JSON.stringify(raw));
      assert.ok(Object.values(restored.knowledge).every(k=>Object.keys(k.territoryObservations).length===0));
    }
  },
  WC09_WESTERN_ROLE_IDS_AND_BINDING:()=>{
    const w=westernFixture();w.commanders.cardora_vanguard_commander={id:'cardora_vanguard_commander',factionId:'cardora',doctrine:'aggressive'};
    const force={id:'kingdom_vanguard',commanderId:'cardora_vanguard_commander',factionId:'cardora',territoryId:'cardora_sector_02',strength:2000,maxStrength:5000,status:'ready' as const,routedAtRound:null,actedThisRound:false};
    w.forces.kingdom_vanguard=force;assert.throws(()=>validateRegionalWorldState(w),/western.*force|role/i);
    delete w.forces.kingdom_vanguard;force.id='cardora_vanguard';w.forces.cardora_vanguard=force;validateRegionalWorldState(w);
    w.commanders.cardora_guard_commander={id:'cardora_guard_commander',factionId:'cardora',doctrine:'balanced'};force.commanderId='cardora_guard_commander';assert.throws(()=>validateRegionalWorldState(w),/commander|binding/i);
  },
});
