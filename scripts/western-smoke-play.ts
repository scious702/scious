import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { createWesternHumanPlaySession, advanceToPlayerPhase, buildHumanPlayView, listHumanLegalCommands, executeHumanCommand, endHumanPlayerPhase, beginHumanBattleContact, encodeHumanSessionSave, decodeHumanSessionSave, canonicalSerializeRegionalWorldState, validateRegionalWorldState, buildHumanPublicDevelopments, runHeadlessCampaignFromWorld, createWesternCampaignWorld } from '../src/regional/index.ts';
import type { HumanPlaySession, HumanLegalCommand, FactionId } from '../src/regional/index.ts';
import { runWesternChecks } from './western-test-utils.ts';
const started=performance.now(),folder='artifacts/western-playable-v0.1/smoke';mkdirSync(folder,{recursive:true});
const maxRound=Number(process.argv.find(a=>a.startsWith('--rounds='))?.split('=')[1]??8);
const policies=['breakthrough','intel','rearguard'] as const;
function choose(session:HumanPlaySession,policy:string):HumanLegalCommand|undefined{
  const view=buildHumanPlayView(session),legal=listHumanLegalCommands(session);
  const score=(c:HumanLegalCommand)=>{
    const force=view.ownForces.find(f=>f.id===c.forceId);
    if(c.kind==='RECRUIT')return c.recruitmentMode==='recreate'||force!.strength<=force!.maxStrength!*.25?-1:91;
    if(c.kind==='REST')return force!.strength<=force!.maxStrength!*.5?0:90;
    if(policy==='intel'&&c.kind==='SCOUT'&&view.territories.find(t=>t.id===c.targetTerritoryId)?.ownerFactionId!==view.playerFactionId){
      const reports=view.enemyReports.filter(r=>r.believedTerritoryId===c.targetTerritoryId);if(!reports.length||reports.some(r=>r.freshness==='STALE'||r.freshness==='RECENT'))return 1;
    }
    if(policy==='rearguard'&&c.kind==='REDEPLOY'){
      const target=view.territories.find(t=>t.id===c.targetTerritoryId)!;
      if(!view.ownForces.some(f=>f.status==='ready'&&f.territoryId===target.id)&&target.adjacentTerritoryIds.some(id=>view.territories.find(t=>t.id===id)?.ownerFactionId!==view.playerFactionId))return 1;
    }
    return ({ATTACK:2,WITHDRAW:8,REDEPLOY:3,SCOUT:4,REST:90,RECRUIT:91})[c.kind];
  };
  return legal.sort((a,b)=>score(a)-score(b)||`${a.forceId}/${a.targetTerritoryId}/${a.kind}`.localeCompare(`${b.forceId}/${b.targetTerritoryId}/${b.kind}`))[0];
}
function run(seed:number,policy:string,restore=false,playerFactionId:FactionId='varken'){
  let session=createWesternHumanPlaySession(seed,playerFactionId);advanceToPlayerPhase(session);
  const transcript:unknown[]=[],publicTranscript:unknown[]=[],endOnly:unknown[]=[];let actions=0,restored=false;
  for(let step=0;step<1000;step++){
    const view=buildHumanPlayView(session);validateRegionalWorldState(session.world);
    for(const f of Object.values(session.world.factions))assert.ok(f.commandBudget>=0);
    if(view.winnerFactionId||view.defeatReason||view.round>maxRound)break;
    // Exact enemy truth may change without changing a player-facing report or public view.
    const clone=structuredClone(session);const enemy=Object.values(clone.world.forces).find(f=>f.factionId!==view.playerFactionId);
    if(enemy){enemy.strength=Math.max(1,enemy.strength-1);assert.deepEqual(buildHumanPlayView(clone),view);}
    if(restore&&!restored&&view.round>=Math.ceil(maxRound/2)){
      const decoded=decodeHumanSessionSave(encodeHumanSessionSave(session,[]),session);assert.ok(!('selectionRequired'in decoded));session=decoded.session;restored=true;
    }
    const command=choose(session,policy),historyStart=session.world.history.length;
    if(!command){endOnly.push({round:view.round,reason:view.commandBudget===0?'budget_spent':view.ownForces.every(f=>f.actedThisRound||f.status==='routed')?'acted_or_routed':'no_legal_target'});
      const result=endHumanPlayerPhase(session);transcript.push({round:view.round,kind:'END',phases:result.aiPhasesResolved});publicTranscript.push(...result.publicDevelopments);continue;}
    const force=view.ownForces.find(f=>f.id===command.forceId)!;if(command.recruitmentMode!=='recreate'){assert.equal(force.status,'ready');assert.equal(force.actedThisRound,false);}
    let tactics: {strategy:'frontal_pressure';clashes:['assault','formation','maneuver']}|undefined;
    if(command.kind==='ATTACK'){const contact=beginHumanBattleContact(session,command);if(contact.kind==='battle_contact')tactics={strategy:'frontal_pressure',clashes:['assault','formation','maneuver']};}
    const result=executeHumanCommand(session,{...command,...(tactics?{battleTactics:tactics}:{})});assert.equal(result.commandBudgetAfter,view.commandBudget-(command.kind==='RECRUIT'?2:1));
    if(session.world.forces[command.forceId])assert.equal(session.world.forces[command.forceId].actedThisRound,true);
    transcript.push({round:view.round,command,result});publicTranscript.push(...buildHumanPublicDevelopments(session,historyStart));actions++;
  }
  const view=buildHumanPlayView(session);return {seed,policy,playerFactionId,actions,endRound:view.round,winner:view.winnerFactionId,defeat:view.defeatReason,endOnly,transcript,publicTranscript,canonical:canonicalSerializeRegionalWorldState(session.world),restored};
}
const checks={
  WSM01_ENDED_HEADLESS:()=>{
    const world=createWesternCampaignWorld(42);for(const t of Object.values(world.territories))t.ownerFactionId='varken';
    for(const f of Object.values(world.forces))if(f.factionId!=='varken'){delete world.commanders[f.commanderId];delete world.forces[f.id];}
    world.activeFactionIndex=1;const before=canonicalSerializeRegionalWorldState(world),result=runHeadlessCampaignFromWorld(world,40,{rotateFactionOrderEachRound:true});
    assert.equal(result.summary.winnerFactionId,'varken');assert.deepEqual(result.commandTrace,[]);assert.equal(canonicalSerializeRegionalWorldState(result.world),before);
  },
  WSM02_NINE_EXACT_REPLAYS_AND_SAVE_CONTINUATION:()=>{
    if(maxRound>8)return;
    const summary=[];for(const seed of [42,77,5150])for(const policy of policies){const first=run(seed,policy),repeat=run(seed,policy),restored=run(seed,policy,true);
      assert.deepEqual(repeat,first);assert.equal(restored.restored,true);assert.equal(restored.canonical,first.canonical);assert.deepEqual(restored.transcript,first.transcript);
      writeFileSync(`${folder}/${seed}-${policy}-developer.json`,JSON.stringify(first,null,2));writeFileSync(`${folder}/${seed}-${policy}-public.json`,JSON.stringify(first.publicTranscript,null,2));
      summary.push({seed,policy,actions:first.actions,endRound:first.endRound,defeat:first.defeat,endOnly:first.endOnly.length,exactReplay:true,saveContinuation:true});}
    writeFileSync(`${folder}/nine-session-summary.json`,JSON.stringify(summary,null,2));
  },
  WSM03_LIMITED_LONG_ATTRITION:()=>{
    if(maxRound<=8)return;
    const summaries=[];for(const seed of [42,77,5150]){const result=runHeadlessCampaignFromWorld(createWesternCampaignWorld(seed),40,{rotateFactionOrderEachRound:true});const repeated=runHeadlessCampaignFromWorld(createWesternCampaignWorld(seed),40,{rotateFactionOrderEachRound:true});
      assert.equal(canonicalSerializeRegionalWorldState(result.world),canonicalSerializeRegionalWorldState(repeated.world));assert.deepEqual(result.commandTrace,repeated.commandTrace);validateRegionalWorldState(result.world);summaries.push(result.summary);}
    writeFileSync(`${folder}/long-attrition-summary.json`,JSON.stringify(summaries,null,2));
  },
  WSM04_ALL_FACTIONS_LEGAL_AND_EXACT_REPLAY:()=>{
    const factions=createWesternCampaignWorld(42).factionOrder;assert.equal(factions.length,15);
    const summary=[];
    for(const seed of [42,77,5150])for(const factionId of factions){
      const first=run(seed,'breakthrough',false,factionId),repeat=run(seed,'breakthrough',false,factionId);
      assert.equal(first.playerFactionId,factionId,`${factionId}/${seed} should start as the requested player faction`);
      assert.ok(first.actions>0,`${factionId}/${seed} should execute legal commands`);
      assert.deepEqual(repeat,first,`${factionId}/${seed} exact replay`);
      summary.push({seed,factionId,actions:first.actions,endRound:first.endRound,defeat:first.defeat,endOnly:first.endOnly.length,exactReplay:true});
    }
    writeFileSync(`${folder}/all-factions-summary.json`,JSON.stringify(summary,null,2));
  },
};
await runWesternChecks('Western smoke',Object.fromEntries(Object.entries(checks).filter(([id])=>id==='WSM01_ENDED_HEADLESS'||(maxRound<=8?(id.startsWith('WSM02')||id.startsWith('WSM04')):id.startsWith('WSM03')))));
console.log(`Smoke elapsed ${((performance.now()-started)/1000).toFixed(2)}s`);
