import type { CampaignId, CommanderDoctrine, FactionId, ForceState, RegionalWorldState, TerritoryId } from './types.ts';
import { WESTERN_FACTION_IDS } from './western-space.ts';

export type WesternRecruitmentMode='reinforce'|'recreate';
export interface WesternRecruitmentSlot {
  forceId:string;commanderId:string;factionId:FactionId;role:'vanguard'|'guard';maxStrength:number;doctrine:CommanderDoctrine;
}
export interface WesternRecruitmentCandidate {
  forceId:string;targetTerritoryId:TerritoryId;mode:WesternRecruitmentMode;strengthBefore:number;strengthAfter:number;
}
export interface WesternRecruitmentView {
  campaignId?:CampaignId;factionId:FactionId;commandBudget:number;
  /** Gold in the treasury when the campaign has an economy; recruits cost gold. */
  gold?:number;
  ownForces:Record<string,Pick<ForceState,'id'|'factionId'|'commanderId'|'territoryId'|'strength'|'maxStrength'|'status'|'actedThisRound'>>;
  territories:Record<string,{id:TerritoryId;ownerFactionId:FactionId;activeFront:null|{attackerFactionId:FactionId}}>;
}
export function westernRecruitmentSlot(factionId:FactionId,forceId:string):WesternRecruitmentSlot|undefined {
  if(!WESTERN_FACTION_IDS.includes(factionId))return undefined;
  const role=forceId===`${factionId}_vanguard`?'vanguard':forceId===`${factionId}_guard`?'guard':undefined;
  return role?{forceId,commanderId:`${forceId}_commander`,factionId,role,maxStrength:role==='vanguard'?5000:4500,doctrine:role==='vanguard'?'aggressive':'balanced'}:undefined;
}
export function buildWesternRecruitmentView(world:RegionalWorldState,factionId:FactionId):WesternRecruitmentView {
  return {campaignId:world.campaignId,factionId,commandBudget:world.factions[factionId]?.commandBudget??0,
    ...(world.economy?{gold:world.economy.factions[factionId]?.gold??0}:{}),
    ownForces:Object.fromEntries(Object.values(world.forces).filter(f=>f.factionId===factionId).map(f=>[f.id,{...f}])),
    territories:Object.fromEntries(Object.values(world.territories).map(t=>[t.id,{id:t.id,ownerFactionId:t.ownerFactionId,activeFront:t.activeFront?{attackerFactionId:t.activeFront.attackerFactionId}:null}]))};
}
export function listWesternRecruitmentCandidates(view:WesternRecruitmentView):WesternRecruitmentCandidate[] {
  if(view.campaignId!=='western_campaign_v0_1'||view.commandBudget<2)return [];
  const result:WesternRecruitmentCandidate[]=[];
  for(const role of ['guard','vanguard'] as const){
    const slot=westernRecruitmentSlot(view.factionId,`${view.factionId}_${role}`);if(!slot)continue;
    const force=view.ownForces[slot.forceId];
    if(force){
      const territory=view.territories[force.territoryId];
      if(force.factionId===view.factionId&&force.status==='ready'&&!force.actedThisRound&&force.maxStrength!==undefined&&force.strength<force.maxStrength&&territory?.ownerFactionId===view.factionId&&!territory.activeFront){
        result.push({forceId:force.id,targetTerritoryId:force.territoryId,mode:'reinforce',strengthBefore:force.strength,strengthAfter:Math.min(force.maxStrength,force.strength+Math.ceil(force.maxStrength*0.25))});
      }
    }else{
      for(const territory of Object.values(view.territories).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)){
        if(territory.ownerFactionId===view.factionId&&!territory.activeFront&&!Object.values(view.ownForces).some(f=>f.status==='ready'&&f.territoryId===territory.id)){
          result.push({forceId:slot.forceId,targetTerritoryId:territory.id,mode:'recreate',strengthBefore:0,strengthAfter:Math.ceil(slot.maxStrength*0.25)});
        }
      }
    }
  }
  return view.gold===undefined?result:result.filter(c=>Math.ceil((c.strengthAfter-c.strengthBefore)*0.3)<=view.gold!);
}
export function hasWesternRecreationBase(world:RegionalWorldState,factionId:FactionId):boolean {
  const view=buildWesternRecruitmentView(world,factionId);view.commandBudget=2;
  return listWesternRecruitmentCandidates(view).some(c=>c.mode==='recreate');
}
