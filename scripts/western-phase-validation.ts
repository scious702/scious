import assert from 'node:assert/strict';
import { makePermanentNoForces } from './western-recruitment-fixtures.ts';
import { createWesternCampaignWorld } from '../src/regional/western-campaign.ts';
import { canonicalSerializeRegionalWorldState } from '../src/regional/serialization.ts';
import { validateRegionalWorldState } from '../src/regional/validation.ts';
import { scenarioWinner } from '../src/regional/human-scenarios.ts';
import { attackForce } from '../src/regional/battle.ts';
import { scoutTerritory } from '../src/regional/knowledge.ts';
import { advanceFactionPhase, currentFactionId, redeployForce, withdrawFrontAttacker } from '../src/regional/transitions.ts';
import { buildFactionAiView, executeProposedCommand } from '../src/regional/ai.ts';
import { buildHumanPlayView, executeHumanCommand, endHumanPlayerPhase, listHumanLegalCommands, previewNextPlayerPhases, advanceToPlayerPhase } from '../src/regional/human-play.ts';
import { resolveRoundStartStrategicEvent } from '../src/regional/events.ts';
import { runWesternChecks } from './western-test-utils.ts';
const rules=await import('../src/regional/campaign-rules.ts').catch(()=>undefined);
export const winnerFixture=()=>{
  const w=createWesternCampaignWorld();
  for(const t of Object.values(w.territories))t.ownerFactionId='varken';
  for(const [id,f] of Object.entries(w.forces))if(f.factionId!=='varken'){delete w.commanders[f.commanderId];delete w.forces[id];}
  w.activeFactionIndex=w.factionOrder.indexOf('varken');validateRegionalWorldState(w);return w;
};
await runWesternChecks('Western phase/rules',{
  WP01_WIN_REQUIRES_ALL_AND_NO_ENEMY_FRONT:()=>{
    assert.ok(rules);const w=winnerFixture();assert.equal(rules.westernWinner(w),'varken');
    assert.equal(scenarioWinner('western_campaign',w),'varken');
    w.territories.cardora_sector_03.ownerFactionId='cardora';assert.equal(rules.westernWinner(w),undefined);
    w.territories.cardora_sector_03.ownerFactionId='varken';
    const target=w.territories.cardora_sector_01;
    w.commanders.cardora_vanguard_commander={id:'cardora_vanguard_commander',factionId:'cardora',doctrine:'aggressive'};
    w.forces.cardora_vanguard={id:'cardora_vanguard',factionId:'cardora',commanderId:'cardora_vanguard_commander',territoryId:target.id,strength:5000,maxStrength:5000,status:'ready',actedThisRound:false,routedAtRound:null};
    target.activeFront={attackerFactionId:'cardora',attackerForceId:'cardora_vanguard',depth:1,entryTerritoryId:'cardora_sector_02'};
    validateRegionalWorldState(w);assert.equal(rules.westernWinner(w),undefined);assert.equal(scenarioWinner('western_campaign',w),undefined);
  },
  WP02_INVADER_SURVIVES_ZERO_OWNERSHIP:()=>{
    assert.ok(rules);const w=createWesternCampaignWorld();
    for(const t of Object.values(w.territories))if(t.ownerFactionId==='varken')t.ownerFactionId='erbaine';
    delete w.commanders.varken_guard_commander;delete w.forces.varken_guard;
    const target=w.territories.varken_sector_02;w.forces.varken_vanguard.territoryId=target.id;
    target.activeFront={attackerFactionId:'varken',attackerForceId:'varken_vanguard',depth:1,entryTerritoryId:target.adjacentTerritoryIds[0]};
    validateRegionalWorldState(w);assert.equal(rules.isWesternFactionEliminated(w,'varken'),false);
    assert.equal(rules.westernPlayerDefeatReason(w,'varken'),undefined);
    target.activeFront=null;delete w.forces.varken_vanguard;delete w.commanders.varken_vanguard_commander;
    validateRegionalWorldState(w);assert.equal(rules.isWesternFactionEliminated(w,'varken'),true);
    assert.equal(rules.westernPlayerDefeatReason(w,'varken'),'country_eliminated');
  },
  WP03_FORCELESS_HUMAN_ENDS_AI_COUNTRY_REMAINS:()=>{
    assert.ok(rules);const w=createWesternCampaignWorld();
    for(const id of ['varken_vanguard','varken_guard']){delete w.commanders[w.forces[id].commanderId];delete w.forces[id];}
    w.activeFactionIndex=w.factionOrder.indexOf('varken');makePermanentNoForces({world:w,playerFactionId:'varken',rotateFactionOrderEachRound:true});validateRegionalWorldState(w);
    assert.equal(rules.isWesternFactionEliminated(w,'varken'),false);assert.equal(rules.westernPlayerDefeatReason(w,'varken'),'no_forces');
    const session={world:w,playerFactionId:'varken',rotateFactionOrderEachRound:true,scenarioId:'western_campaign' as const};
    assert.equal(buildHumanPlayView(session).defeatReason,'no_forces');assert.deepEqual(listHumanLegalCommands(session),[]);
    const before=canonicalSerializeRegionalWorldState(w);assert.throws(()=>endHumanPlayerPhase(session));assert.equal(canonicalSerializeRegionalWorldState(w),before);
  },
  WP04_FINISHED_CORE_COMMANDS_ATOMIC:()=>{
    const w=winnerFixture(),before=canonicalSerializeRegionalWorldState(w);
    const actions=[()=>attackForce(w,'varken_vanguard','varken_sector_03'),()=>scoutTerritory(w,'varken_vanguard','varken_sector_04'),
      ()=>redeployForce(w,'varken_vanguard','varken_sector_03'),()=>withdrawFrontAttacker(w,'varken_vanguard'),()=>advanceFactionPhase(w),
      ()=>executeProposedCommand(w,{id:'hold',factionId:'varken',forceId:'varken_vanguard',commanderId:'varken_vanguard_commander',kind:'HOLD',proposedAtRound:1,priorityBand:'low',rationale:'test'})];
    for(const action of actions){assert.throws(action);assert.equal(canonicalSerializeRegionalWorldState(w),before);}
    const session={world:w,playerFactionId:'varken',rotateFactionOrderEachRound:true,scenarioId:'western_campaign' as const};
    assert.throws(()=>executeHumanCommand(session,{kind:'SCOUT',forceId:'varken_vanguard',targetTerritoryId:'varken_sector_04'}));
  },
  WP05_FIFTEEN_CYCLIC_PREVIEW:()=>{
    for(const player of ['cardora','rosen_dual_crown','velasie']) {
      const w=createWesternCampaignWorld();w.activeFactionIndex=w.factionOrder.indexOf(player);
      const session={world:w,playerFactionId:player,rotateFactionOrderEachRound:true,scenarioId:'western_campaign' as const};
      const before=canonicalSerializeRegionalWorldState(w),preview=previewNextPlayerPhases(session);
      assert.equal(canonicalSerializeRegionalWorldState(w),before);assert.ok(preview.length<=28);
      if(player==='cardora')assert.equal(preview.length,28);
      const actual=[];for(let i=0;i<31;i++){advanceFactionPhase(w,{rotateFactionOrderOnNewRound:true});if(currentFactionId(w)===player)break;actual.push(currentFactionId(w));}
      assert.deepEqual(actual,preview);assert.equal(currentFactionId(w),player);
    }
  },
  WP06_ELIMINATED_PHASE_SKIP_AND_RESET:()=>{
    const w=createWesternCampaignWorld();w.forces={};w.commanders={};
    for(const t of Object.values(w.territories))t.ownerFactionId=t.id.startsWith('velasie_')?'velasie':'varken';
    w.activeFactionIndex=w.factionOrder.indexOf('velasie');
    w.factions.varken.commandBudget=0;w.factions.velasie.commandBudget=0;
    advanceFactionPhase(w,{rotateFactionOrderOnNewRound:true});
    assert.equal(w.round,2);assert.equal(currentFactionId(w),'varken');assert.equal(w.factions.varken.commandBudget,2);
    assert.equal(w.history.filter(e=>e.kind==='round_started').length,1);
    assert.equal(w.history.filter(e=>e.kind==='faction_phase_started').length,1);
    assert.equal(w.factionOrder[0],'varken');
    advanceFactionPhase(w,{rotateFactionOrderOnNewRound:true});assert.equal(currentFactionId(w),'velasie');
    assert.equal(w.round,2);assert.equal(w.history.filter(e=>e.kind==='round_started').length,1);
  },
  WP07_INVALID_AND_DEFEATED_PLAYER:()=>{
    const w=createWesternCampaignWorld();const invalid={world:w,playerFactionId:'missing',rotateFactionOrderEachRound:true,scenarioId:'western_campaign' as const};
    assert.throws(()=>previewNextPlayerPhases(invalid),/player|faction/i);
    for(const id of ['varken_vanguard','varken_guard']){delete w.commanders[w.forces[id].commanderId];delete w.forces[id];}
    const session={...invalid,playerFactionId:'varken'};makePermanentNoForces(session);const before=canonicalSerializeRegionalWorldState(w);
    assert.deepEqual(previewNextPlayerPhases(session),[]);const result=advanceToPlayerPhase(session);
    assert.equal(result.playerTurnReady,false);assert.equal(result.defeatReason,'no_forces');assert.equal(result.aiPhasesResolved,0);
    assert.equal(canonicalSerializeRegionalWorldState(w),before);
  },
  WP08_WEST_AI_VIEW_CONTEXT_FOR_TURN_LOOP:()=>{
    const w=createWesternCampaignWorld();for(const id of w.factionOrder){
      const view=buildFactionAiView(w,id);assert.deepEqual(view.objectiveTerritoryIds,[]);assert.equal(view.victoryTerritoryThreshold,49);
    }
  },
  WP09_EVENT_WINDOW_WITH_FIRST_FACTION_ELIMINATED:()=>{
    const w=createWesternCampaignWorld();w.forces={};w.commanders={};w.round=2;
    for(const t of Object.values(w.territories))t.ownerFactionId=t.id.startsWith('velasie_')?'velasie':'rosen_dual_crown';
    w.activeFactionIndex=w.factionOrder.indexOf('rosen_dual_crown');validateRegionalWorldState(w);
    const resolution=resolveRoundStartStrategicEvent(w);
    assert.ok(['triggered','not_triggered','no_eligible'].includes(resolution.status));
    assert.ok(w.history.some(e=>['event_triggered','event_skipped'].includes(e.kind)));
  },
  WP10_EVENT_ALREADY_RESOLVED_AFTER_LEADER_ELIMINATION:()=>{
    const w=createWesternCampaignWorld();w.round=2;resolveRoundStartStrategicEvent(w);
    w.factions.cardora.commandBudget=1;
    for(const t of Object.values(w.territories))if(t.ownerFactionId==='cardora')t.ownerFactionId='varken';
    for(const f of Object.values(w.forces))if(f.factionId==='cardora'){delete w.commanders[f.commanderId];delete w.forces[f.id];}
    w.activeFactionIndex=1;validateRegionalWorldState(w);const before=canonicalSerializeRegionalWorldState(w);
    assert.equal(resolveRoundStartStrategicEvent(w).status,'already_resolved');assert.equal(canonicalSerializeRegionalWorldState(w),before);
  },
});
