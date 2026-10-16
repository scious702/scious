import assert from 'node:assert/strict';
import { createWesternCampaignWorld } from '../src/regional/western-campaign.ts';
import { buildFactionAiView, generateCommandCandidates, executeProposedCommand, type ProposedCommand } from '../src/regional/ai.ts';
import { proposeSeededCommandForForce } from '../src/regional/seeded-ai.ts';
import { scenarioAiContext } from '../src/regional/human-scenarios.ts';
import { canonicalSerializeRegionalWorldState } from '../src/regional/serialization.ts';
import { validateRegionalWorldState } from '../src/regional/validation.ts';
import { runWesternChecks } from './western-test-utils.ts';
const fresh=()=>{const w=createWesternCampaignWorld();w.activeFactionIndex=w.factionOrder.indexOf('varken');return w;};
// Small public-view graph: short route a-b-c, longer route a-x-y-c, enemy at e.
const inlandView=()=>{
  const view=buildFactionAiView(fresh(),'varken');
  const template=view.territories.varken_sector_04;
  const edges:Record<string,string[]>={a:['b','x'],b:['a','c'],c:['b','y','e'],x:['a','y'],y:['x','c'],e:['c']};
  view.territories=Object.fromEntries(Object.entries(edges).map(([id,adjacentTerritoryIds])=>
    [id,{...structuredClone(template),id,adjacentTerritoryIds,ownerFactionId:id==='e'?'cardora':'varken',activeFront:null}]));
  delete view.ownForces.varken_guard;
  view.ownForces.varken_vanguard.territoryId='a';
  view.enemyForceReports={};view.territoryObservations={};view.objectiveTerritoryIds=[];
  return view;
};
const inlandMoves=(view:ReturnType<typeof inlandView>)=>generateCommandCandidates(view,'varken_vanguard')
  .filter(c=>c.rationale==='redeploy_through_own_inland_to_public_border');
await runWesternChecks('Western AI',{
  WA01_ALL_FACTIONS_VALID_AND_REPEAT:()=>{
    const w=createWesternCampaignWorld();for(const [index,id] of w.factionOrder.entries()) {
      w.activeFactionIndex=index;
      for(const f of Object.values(w.forces).filter(f=>f.factionId===id)) {
        const a=proposeSeededCommandForForce(w,f.id,0,scenarioAiContext('western_campaign',w,id));
        assert.equal(a.factionId,id);assert.deepEqual(a,proposeSeededCommandForForce(w,f.id,0,scenarioAiContext('western_campaign',w,id)));
      }
    }
  },
  WA02_REST_THRESHOLD_SINGLE_CANDIDATE:()=>{
    const w=fresh();w.forces.varken_vanguard.strength=2500;
    let view=buildFactionAiView(w,'varken');assert.deepEqual(generateCommandCandidates(view,'varken_vanguard'),[{kind:'REST',targetTerritoryId:'varken_sector_04',priorityBand:'high',rationale:'rest_understrength'}]);
    const proposal=proposeSeededCommandForForce(w,'varken_vanguard');assert.equal(proposal.kind,'REST');
    assert.deepEqual(proposal,proposeSeededCommandForForce(w,'varken_vanguard'));executeProposedCommand(w,proposal);
    assert.equal(w.forces.varken_vanguard.strength,3000);assert.equal(w.factions.varken.commandBudget,1);assert.equal(w.forces.varken_vanguard.actedThisRound,true);
    const moderate=fresh();moderate.forces.varken_vanguard.strength=2501;view=buildFactionAiView(moderate,'varken');assert.equal(generateCommandCandidates(view,'varken_vanguard').some(c=>c.kind==='REST'),false);
  },
  WA03_REST_STALE_TARGET_ATOMIC:()=>{
    const w=fresh();w.forces.varken_vanguard.strength=2500;
    const proposal={...proposeSeededCommandForForce(w,'varken_vanguard'),kind:'REST',targetTerritoryId:'varken_sector_03'} as ProposedCommand;
    const before=canonicalSerializeRegionalWorldState(w);assert.throws(()=>executeProposedCommand(w,proposal));assert.equal(canonicalSerializeRegionalWorldState(w),before);
  },
  WA04_PUBLIC_VICTORY_PRESSURE_AND_HOLD:()=>{
    const w=fresh();w.round=2;const view=buildFactionAiView(w,'varken');const force=view.ownForces.varken_vanguard;
    const target=view.territories[force.territoryId].adjacentTerritoryIds[0];
    for(const t of Object.values(view.territories))t.ownerFactionId='cardora';view.territories[force.territoryId].ownerFactionId='varken';
      view.enemyForceReports.memory_cardora={forceId:'memory_cardora',believedTerritoryId:target,estimatedStrength:15000,believedStatus:'ready',observedAtRound:1};
      const emptyObjectiveCandidate=generateCommandCandidates(view,force.id).find(c=>c.targetTerritoryId===target);
      assert.ok(emptyObjectiveCandidate);assert.equal(emptyObjectiveCandidate.priorityBand,'high');assert.ok(emptyObjectiveCandidate.rationale.endsWith('|near_winner_pressure'));
      view.objectiveTerritoryIds=[force.territoryId];
      let candidate=generateCommandCandidates(view,force.id).find(c=>c.targetTerritoryId===target);assert.ok(candidate);assert.equal(candidate.priorityBand,'medium');assert.ok(candidate.rationale.endsWith('|near_winner_pressure'));
    for(const t of Object.values(view.territories))t.ownerFactionId='varken';view.territories[target].ownerFactionId='cardora';
      candidate=generateCommandCandidates(view,force.id).find(c=>c.targetTerritoryId===target);assert.ok(candidate);assert.equal(candidate.priorityBand,'medium');assert.ok(candidate.rationale.endsWith('|own_win_pressure'));
      view.objectiveTerritoryIds=[];
      candidate=generateCommandCandidates(view,force.id).find(c=>c.targetTerritoryId===target);assert.ok(candidate);assert.equal(candidate.priorityBand,'high');assert.ok(candidate.rationale.endsWith('|own_win_pressure'));
    view.ownCommanderDoctrines[force.commanderId]='cautious';view.enemyForceReports.memory_cardora.observedAtRound=2;
    assert.equal(generateCommandCandidates(view,force.id).some(c=>c.kind==='ATTACK'),false);
    assert.ok(generateCommandCandidates(view,force.id).some(c=>c.kind==='HOLD'));
  },
  WA05_UNOBSERVED_TRUTH_DOES_NOT_CHANGE_VIEW_OR_PROPOSAL:()=>{
    const w=fresh();const before=buildFactionAiView(w,'varken'),proposal=proposeSeededCommandForForce(w,'varken_vanguard');
    w.forces.cardora_vanguard.strength=1739;w.forces.cardora_vanguard.territoryId='cardora_sector_03';validateRegionalWorldState(w);
    assert.deepEqual(buildFactionAiView(w,'varken'),before);assert.deepEqual(proposeSeededCommandForForce(w,'varken_vanguard'),proposal);
    before.ownForces.varken_vanguard.strength=1;before.territories.varken_sector_04.adjacentTerritoryIds.length=0;
    assert.equal(w.forces.varken_vanguard.strength,5000);assert.ok(w.territories.varken_sector_04.adjacentTerritoryIds.length>0);
    assert.equal(JSON.stringify(buildFactionAiView(w,'varken')).includes('1739'),false);
  },
  WA06_INLAND_SHORTEST_FIRST_STEP_AND_NO_VIEW_MUTATION:()=>{
    const view=inlandView(),before=structuredClone(view);
    assert.deepEqual(inlandMoves(view),[{kind:'REDEPLOY',targetTerritoryId:'b',priorityBand:'low',rationale:'redeploy_through_own_inland_to_public_border'}]);
    assert.deepEqual(generateCommandCandidates(view,'varken_vanguard'),generateCommandCandidates(view,'varken_vanguard'));
    assert.deepEqual(view,before);
  },
  WA07_INLAND_AVOIDS_READY_STACKING_AND_CONTESTED_PATH:()=>{
    const view=inlandView();view.ownForces.blocker={...view.ownForces.varken_vanguard,id:'blocker',territoryId:'b'};
    assert.equal(inlandMoves(view)[0]?.targetTerritoryId,'x');
    view.territories.x.activeFront={attackerFactionId:'cardora',depth:1};
    assert.deepEqual(inlandMoves(view),[]);
    delete view.ownForces.blocker;view.territories.b.activeFront={attackerFactionId:'cardora',depth:1};
    assert.deepEqual(inlandMoves(view),[]);
  },
  WA08_INLAND_DOES_NOT_REPLACE_BORDER_DOCTRINE_OR_EXISTING_MOVE:()=>{
    const view=inlandView();view.ownForces.varken_vanguard.territoryId='b';
    assert.deepEqual(inlandMoves(view),[]); // Existing direct REDEPLOY to c stays authoritative.
    assert.ok(generateCommandCandidates(view,'varken_vanguard').some(c=>c.kind==='REDEPLOY'&&c.targetTerritoryId==='c'));
    view.ownForces.varken_vanguard.territoryId='c';
    view.ownCommanderDoctrines[view.ownForces.varken_vanguard.commanderId]='cautious';
    view.enemyForceReports.enemy={forceId:'enemy',believedTerritoryId:'e',estimatedStrength:50000,believedStatus:'ready',observedAtRound:view.round};
    assert.deepEqual(inlandMoves(view),[]);assert.equal(generateCommandCandidates(view,'varken_vanguard').some(c=>c.kind==='ATTACK'),false);
    assert.ok(generateCommandCandidates(view,'varken_vanguard').some(c=>c.kind==='HOLD'));
  },
  WA09_INLAND_WESTERN_ONLY_AND_FORCE_AVAILABILITY:()=>{
    const view=inlandView();delete view.campaignId;assert.deepEqual(inlandMoves(view),[]);
    view.campaignId='western_campaign_v0_1';view.ownForces.varken_vanguard.actedThisRound=true;assert.deepEqual(inlandMoves(view),[]);
    view.ownForces.varken_vanguard.actedThisRound=false;view.ownForces.varken_vanguard.status='routed';assert.deepEqual(inlandMoves(view),[]);
    view.ownForces.varken_vanguard.status='ready';view.commandBudget=0;assert.deepEqual(inlandMoves(view),[]);
  },
  WA10_INLAND_NO_ROUTE_AND_ACTIVE_FRONT_RESTRICTIONS:()=>{
    const view=inlandView();view.territories.e.ownerFactionId='varken';assert.deepEqual(inlandMoves(view),[]);
    view.territories.e.ownerFactionId='cardora';view.territories.a.activeFront={attackerFactionId:'cardora',depth:1};assert.deepEqual(inlandMoves(view),[]);
    view.territories.a.ownerFactionId='cardora';view.territories.a.activeFront={attackerFactionId:'varken',depth:1,ownAttackerForceId:'varken_vanguard',ownEntryTerritoryId:'b'};
    assert.deepEqual(inlandMoves(view),[]);
  },
  WA11_ALREADY_PUBLIC_BORDER_WITH_CONTESTED_ENEMY_NO_INLAND_FALLBACK:()=>{
    const view=inlandView();view.territories.a.adjacentTerritoryIds.push('e');
    view.territories.e.adjacentTerritoryIds.push('a');
    view.territories.e.activeFront={attackerFactionId:'kassel',depth:1};
    assert.deepEqual(inlandMoves(view),[]);
  },
});
