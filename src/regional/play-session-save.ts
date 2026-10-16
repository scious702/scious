import type { RegionalWorldState } from './types.ts';
import type { HumanPlaySession } from './human-play.ts';
import { buildHumanPlayView, beginHumanBattleContact, resolveHumanBattleTactics } from './human-play.ts';
import { HUMAN_SCENARIOS, type HumanScenarioId } from './human-scenarios.ts';
import { campaignIdForWorld } from './campaign-rules.ts';
import { deserializeRegionalWorldState, serializeRegionalWorldState } from './serialization.ts';
import { isClashTactic, isGrandStrategy, type ClashTactic, type GrandStrategy } from './battle-tactics.ts';

export interface SavedBattleReplay {
  attackerStrategy?:GrandStrategy;
  attackerTactics:ClashTactic[];
  encounterAcknowledged:boolean;
}

export type DecodedHumanSessionSave =
  | {session:HumanPlaySession;seenMomentIds:string[];battleReplay?:SavedBattleReplay}
  | {selectionRequired:true;world:RegionalWorldState;scenarioId:HumanScenarioId;seenMomentIds:string[]};
const record=(value:unknown):value is Record<string,unknown>=>!!value && typeof value==='object' && !Array.isArray(value);
const scenarioFor=(world:RegionalWorldState,value:unknown):HumanScenarioId=>{
  const fallback=world.campaignId==='western_campaign_v0_1'?'western_campaign':'three_banners_border_war';
  if(value===undefined)return fallback;
  if(typeof value!=='string'||!Object.hasOwn(HUMAN_SCENARIOS,value))throw new Error('unknown save scenario');
  if((world.campaignId==='western_campaign_v0_1')!==(value==='western_campaign'))throw new Error('save campaign/scenario mismatch');
  return value as HumanScenarioId;
};
const moments=(value:unknown):string[]=>{
  if(value===undefined)return [];
  if(!Array.isArray(value)||value.some(id=>typeof id!=='string'||id.length===0))throw new Error('seenMomentIds must be string IDs');
  return [...new Set(value as string[])].sort();
};

export function encodeHumanSessionSave(session:HumanPlaySession,seenMomentIds:readonly string[]):string {
  buildHumanPlayView(session);
  const scenarioId=scenarioFor(session.world,session.scenarioId);
  return JSON.stringify({format:'regional-control-human-play-v2',campaignId:campaignIdForWorld(session.world),scenarioId,
    playerFactionId:session.playerFactionId,rotateFactionOrderEachRound:session.rotateFactionOrderEachRound,
    world:serializeRegionalWorldState(session.world),seenMomentIds:moments(seenMomentIds),
    ...(session.pendingBattleContact?{pendingBattleContact:{...session.pendingBattleContact}}:{})});
}

export function decodeHumanSessionSave(text:string,currentSession?:HumanPlaySession):DecodedHumanSessionSave {
  const parsed:unknown=JSON.parse(text);
  if(!record(parsed))throw new Error('save must be an object');
  if(parsed.format===undefined) {
    const world=deserializeRegionalWorldState(text);
    const sameCampaign=currentSession && campaignIdForWorld(currentSession.world)===campaignIdForWorld(world);
    const scenarioId=scenarioFor(world,sameCampaign?currentSession.scenarioId:undefined);
    if(!currentSession || !Object.hasOwn(world.factions,currentSession.playerFactionId))return {selectionRequired:true,world,scenarioId,seenMomentIds:[]};
    const session:HumanPlaySession={world,scenarioId,playerFactionId:currentSession.playerFactionId,rotateFactionOrderEachRound:currentSession.rotateFactionOrderEachRound};
    buildHumanPlayView(session);return {session,seenMomentIds:[]};
  }
  const accepted=['regional-control-human-play-v1','regional-control-human-play-v2',
    'regional-control-graphics-v1','regional-control-graphics-v2','regional-control-graphics-battle-v1','regional-control-graphics-battle-v2'];
  if(typeof parsed.format!=='string'||!accepted.includes(parsed.format))throw new Error('unsupported save format');
  if(typeof parsed.world!=='string')throw new Error('save world must be serialized text');
  const world=deserializeRegionalWorldState(parsed.world),campaignId=campaignIdForWorld(world);
  const v2=parsed.format.endsWith('-v2');
  if((v2||parsed.campaignId!==undefined)&&parsed.campaignId!==campaignId)throw new Error('save campaign mismatch');
  const scenarioId=scenarioFor(world,parsed.scenarioId);
  if(typeof parsed.playerFactionId!=='string'||!Object.hasOwn(world.factions,parsed.playerFactionId))throw new Error('save player faction does not belong to campaign');
  if(parsed.rotateFactionOrderEachRound!==undefined&&typeof parsed.rotateFactionOrderEachRound!=='boolean')throw new Error('save rotate flag must be boolean');
  if(v2&&typeof parsed.rotateFactionOrderEachRound!=='boolean')throw new Error('save is missing rotate flag');
  const session:HumanPlaySession={world,scenarioId,playerFactionId:parsed.playerFactionId,rotateFactionOrderEachRound:parsed.rotateFactionOrderEachRound??true};
  const seenMomentIds=moments(parsed.seenMomentIds);
  buildHumanPlayView(session);
  if(parsed.format==='regional-control-graphics-battle-v1'||parsed.format==='regional-control-graphics-battle-v2') {
    if(typeof parsed.forceId!=='string'||typeof parsed.targetTerritoryId!=='string'
      ||!Array.isArray(parsed.attackerTactics)||parsed.attackerTactics.length>3||!parsed.attackerTactics.every(isClashTactic)
      ||(parsed.attackerStrategy!==undefined&&!isGrandStrategy(parsed.attackerStrategy))
      ||(parsed.attackerTactics.length>0&&parsed.attackerStrategy===undefined)
      ||typeof parsed.encounterAcknowledged!=='boolean')throw new Error('invalid saved battle commitment');
    const command={kind:'ATTACK' as const,forceId:parsed.forceId,targetTerritoryId:parsed.targetTerritoryId};
    const contact=beginHumanBattleContact(session,command);
    if(contact.kind!=='battle_contact')throw new Error('saved battle commitment has no defender');
    if(parsed.pendingBattleContact!==undefined){
      const saved=parsed.pendingBattleContact;
      if(!record(saved)||Object.keys(contact).some(key=>saved[key]!==contact[key as keyof typeof contact]))throw new Error('saved battle contact does not match commitment');
    }
    const battleReplay:SavedBattleReplay={
      ...(parsed.attackerStrategy!==undefined?{attackerStrategy:parsed.attackerStrategy}:{}),
      attackerTactics:[...parsed.attackerTactics],encounterAcknowledged:parsed.encounterAcknowledged,
    };
    resolveHumanBattleTactics(session,command,battleReplay.attackerStrategy??'frontal_pressure',battleReplay.attackerTactics);
    return {session,seenMomentIds,battleReplay};
  }else if(parsed.pendingBattleContact!==undefined) {
    const saved=parsed.pendingBattleContact;
    if(!record(saved)||typeof saved.attackerForceId!=='string'||typeof saved.targetTerritoryId!=='string')throw new Error('invalid saved battle contact');
    const contact=beginHumanBattleContact(session,{kind:'ATTACK',forceId:saved.attackerForceId,targetTerritoryId:saved.targetTerritoryId});
    if(contact.kind!=='battle_contact'||Object.keys(contact).some(key=>saved[key]!==contact[key as keyof typeof contact]))throw new Error('saved battle contact does not match world');
    resolveHumanBattleTactics(session,{kind:'ATTACK',forceId:contact.attackerForceId,targetTerritoryId:contact.targetTerritoryId},'frontal_pressure',[]);
  }
  return {session,seenMomentIds};
}
