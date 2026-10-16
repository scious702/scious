import assert from 'node:assert/strict';
import { makePermanentNoForces } from './western-recruitment-fixtures.ts';
import * as human from '../src/regional/human-play.ts';
import { WESTERN_FACTION_IDS } from '../src/regional/western-space.ts';
import { canonicalSerializeRegionalWorldState } from '../src/regional/serialization.ts';
import { validateRegionalWorldState } from '../src/regional/validation.ts';
import { runWesternChecks } from './western-test-utils.ts';
import { redeployForce } from '../src/regional/transitions.ts';
import { attackForce } from '../src/regional/battle.ts';
const create=(id:string)=>{
  assert.ok('createWesternHumanPlaySession' in human,'western Human factory must exist');
  return (human as unknown as {createWesternHumanPlaySession:(s:number,id:string)=>human.HumanPlaySession}).createWesternHumanPlaySession(42,id);
};
await runWesternChecks('Western Human',{
  WH01_ALL_FACTIONS_LEGAL_AND_LOCAL_VIEW:()=>{
    for(const id of WESTERN_FACTION_IDS) {
      const session=create(id);session.world.activeFactionIndex=session.world.factionOrder.indexOf(id);
      const view=human.buildHumanPlayView(session);assert.equal(view.ownForces.length,2);assert.equal(view.territories.length,49);
      assert.equal(view.playerFactionId,id);assert.equal(view.enemyReports.length,0);assert.equal(view.emptyTerritoryObservations.length,0);
      assert.ok(view.ownForces.every(f=>f.maxStrength!==undefined));assert.ok(human.listHumanLegalCommands(session).some(c=>c.kind==='SCOUT'));
      assert.equal(JSON.stringify(view).includes('rawBattleRecord'),false);validateRegionalWorldState(session.world);
    }
    assert.throws(()=>create('kingdom'));
  },
  WH02_COMMITTED_DEFENDER_AND_WITHDRAW:()=>{
    const session=create('varken'),w=session.world;w.activeFactionIndex=w.factionOrder.indexOf('varken');
    const target=w.territories.varken_sector_02;w.forces.cardora_vanguard.territoryId=target.id;
    const entry=target.adjacentTerritoryIds.find(id=>!Object.values(w.forces).some(f=>f.factionId==='cardora'&&f.status==='ready'&&f.territoryId===id))!;
    // Captured entry keeps attacker withdrawal legal, while the defender stays committed.
    for(const f of Object.values(w.forces).filter(f=>f.territoryId===entry)){delete w.commanders[f.commanderId];delete w.forces[f.id];}
    w.territories[entry].ownerFactionId='cardora';
    target.activeFront={attackerFactionId:'cardora',attackerForceId:'cardora_vanguard',depth:1,entryTerritoryId:entry};validateRegionalWorldState(w);
    const defender=human.listHumanLegalCommands(session).filter(c=>c.forceId==='varken_guard');
    assert.ok(defender.some(c=>c.kind==='ATTACK'&&c.targetTerritoryId===target.id));assert.ok(defender.some(c=>c.kind==='SCOUT'));
    assert.equal(defender.some(c=>c.kind==='REDEPLOY'||c.kind==='REST'||(c.kind==='ATTACK'&&c.targetTerritoryId!==target.id)),false);
    const invader={...session,playerFactionId:'cardora'};w.activeFactionIndex=0;
    const withdrawal=human.listHumanLegalCommands(invader).find(c=>c.kind==='WITHDRAW'&&c.forceId==='cardora_vanguard');assert.ok(withdrawal);
    const strength=w.forces.cardora_vanguard.strength;human.executeHumanCommand(invader,withdrawal);
    assert.equal(w.forces.cardora_vanguard.territoryId,entry);assert.equal(target.activeFront,null);assert.equal(w.forces.cardora_vanguard.strength,strength);assert.equal(w.factions.cardora.commandBudget,1);
  },
  WH03_HIDDEN_TRUTH_AND_DEEP_COPY:()=>{
    const session=create('rosen_dual_crown');const before=human.buildHumanPlayView(session);
    session.world.forces.cardora_vanguard.strength=1739;session.world.forces.cardora_vanguard.territoryId='cardora_sector_03';validateRegionalWorldState(session.world);
    assert.deepEqual(human.buildHumanPlayView(session),before);before.ownForces[0].strength=1;assert.notEqual(session.world.forces[before.ownForces[0].id].strength,1);
  },
  WH04_TERMINAL_OWN_FORCE_LOSS:()=>{
    const session=create('varken'),w=session.world;for(const id of ['varken_guard','varken_vanguard']){delete w.commanders[w.forces[id].commanderId];delete w.forces[id];}
    makePermanentNoForces(session);const before=canonicalSerializeRegionalWorldState(w),result=human.advanceToPlayerPhase(session);assert.equal(result.defeatReason,'no_forces');
    assert.equal(result.aiPhasesResolved,0);assert.deepEqual(human.listHumanLegalCommands(session),[]);assert.equal(canonicalSerializeRegionalWorldState(w),before);
  },
  WH05_NEW_ID_STACKING_AND_ROUTED_EXECUTION:()=>{
    const session=create('cardora'),w=session.world,before=canonicalSerializeRegionalWorldState(w);
    assert.throws(()=>redeployForce(w,'cardora_guard','cardora_sector_02'));
    assert.equal(canonicalSerializeRegionalWorldState(w),before);
    w.round=2;w.forces.cardora_guard.status='routed';w.forces.cardora_guard.routedAtRound=1;validateRegionalWorldState(w);
    assert.equal(human.listHumanLegalCommands(session).filter(c=>c.forceId==='cardora_guard').length,0);
    const routed=canonicalSerializeRegionalWorldState(w);assert.throws(()=>attackForce(w,'cardora_guard','cardora_sector_02'));assert.equal(canonicalSerializeRegionalWorldState(w),routed);
  },
  WH06_NEW_ID_NO_RETREAT_DESTRUCTION:()=>{
    const w=create('varken').world,target=w.territories.cardora_sector_02;
    w.forces.cardora_guard.territoryId=target.id;w.forces.cardora_guard.strength=1;
    delete w.commanders.cardora_vanguard_commander;delete w.forces.cardora_vanguard;
    for(const id of target.adjacentTerritoryIds)w.territories[id].ownerFactionId='varken';
    w.forces.varken_vanguard.territoryId='varken_sector_01';w.activeFactionIndex=1;validateRegionalWorldState(w);
    attackForce(w,'varken_vanguard',target.id);validateRegionalWorldState(w);
    assert.equal(w.forces.cardora_guard,undefined);assert.ok(w.history.some(e=>e.kind==='force_destroyed_no_retreat'&&e.data?.forceId==='cardora_guard'));
  },
});
