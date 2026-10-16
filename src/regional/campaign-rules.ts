import type { CampaignId, FactionId, RegionalWorldState } from './types.ts';
import { WESTERN_TERRITORY_IDS } from './western-space.ts';
import { hasWesternRecreationBase } from './western-recruitment.ts';

export const campaignIdForWorld = (world:RegionalWorldState):CampaignId => world.campaignId??'regional_prototype';
export function countPublicTerritories(world:RegionalWorldState):Record<FactionId,number> {
  const counts=Object.fromEntries(world.factionOrder.map(id=>[id,0]));
  for(const territory of Object.values(world.territories))counts[territory.ownerFactionId]++;
  return counts;
}
export function westernWinner(world:RegionalWorldState):FactionId|undefined {
  if(campaignIdForWorld(world)!=='western_campaign_v0_1')return undefined;
  const counts=countPublicTerritories(world);
  return world.factionOrder.find(id=>counts[id]===WESTERN_TERRITORY_IDS.length &&
    !Object.values(world.territories).some(t=>t.activeFront && t.activeFront.attackerFactionId!==id));
}
export function isWesternFactionEliminated(world:RegionalWorldState,factionId:FactionId):boolean {
  return campaignIdForWorld(world)==='western_campaign_v0_1' &&
    !Object.values(world.territories).some(t=>t.ownerFactionId===factionId || t.activeFront?.attackerFactionId===factionId);
}
export function westernPlayerDefeatReason(world:RegionalWorldState,player:FactionId):'country_eliminated'|'no_forces'|undefined {
  if(campaignIdForWorld(world)!=='western_campaign_v0_1' || westernWinner(world)===player)return undefined;
  if(isWesternFactionEliminated(world,player))return 'country_eliminated';
  if(!Object.values(world.forces).some(f=>f.factionId===player)&&!hasWesternRecreationBase(world,player))return 'no_forces';
  return undefined;
}
export function assertCampaignActionOpen(world:RegionalWorldState):void {
  if(westernWinner(world))throw new Error('campaign already has a winner');
}
export function isCampaignRoundStartPhase(world:RegionalWorldState):boolean {
  if(campaignIdForWorld(world)!=='western_campaign_v0_1')return world.activeFactionIndex===0;
  return world.factionOrder[world.activeFactionIndex]===world.factionOrder.find(id=>!isWesternFactionEliminated(world,id));
}
