import type { FactionId, RegionalWorldState, TerritoryId } from './types.ts';
import { WESTERN_SPACE, westernAdjacentTerritoryIds } from './western-space.ts';
import { validateRegionalWorldState } from './validation.ts';

export const WESTERN_STARTING_PLACEMENT: Readonly<Record<FactionId,{vanguard:TerritoryId;guard:TerritoryId}>> = Object.freeze({
  cardora:{vanguard:'cardora_sector_02',guard:'cardora_sector_01'},
  varken:{vanguard:'varken_sector_04',guard:'varken_sector_02'},
  erbaine:{vanguard:'erbaine_sector_03',guard:'erbaine_sector_01'},
  kassel:{vanguard:'kassel_sector_02',guard:'kassel_sector_01'},
  rovain:{vanguard:'rovain_sector_01',guard:'rovain_sector_02'},
  scholeria:{vanguard:'scholeria_sector_01',guard:'scholeria_sector_03'},
  harzen:{vanguard:'harzen_sector_02',guard:'harzen_sector_01'},
  rosen_dual_crown:{vanguard:'rosen_dual_crown_sector_01',guard:'rosen_dual_crown_sector_02'},
  westwind_march:{vanguard:'westwind_march_sector_02',guard:'westwind_march_sector_01'},
  arkel_holy_city:{vanguard:'arkel_holy_city_sector_01',guard:'arkel_holy_city_sector_02'},
  nerva:{vanguard:'nerva_sector_01',guard:'nerva_sector_02'},
  landed_principality:{vanguard:'landed_principality_sector_01',guard:'landed_principality_sector_02'},
  serat:{vanguard:'serat_sector_01',guard:'serat_sector_03'},
  seven_houses:{vanguard:'seven_houses_sector_01',guard:'seven_houses_sector_02'},
  velasie:{vanguard:'velasie_sector_01',guard:'velasie_sector_02'},
});

export function createWesternCampaignWorld(seed=42):RegionalWorldState {
  const world:RegionalWorldState={version:1,campaignId:'western_campaign_v0_1',seed,round:1,activeFactionIndex:0,
    factionOrder:WESTERN_SPACE.countries.map(c=>c.id),factions:{},territories:{},forces:{},commanders:{},knowledge:{},history:[]};
  const guardTerritories=new Set(Object.values(WESTERN_STARTING_PLACEMENT).map(p=>p.guard));
  for(const territory of WESTERN_SPACE.territories) {
    const stronghold=guardTerritories.has(territory.id);
    world.territories[territory.id]={id:territory.id,name:territory.displayName,ownerFactionId:territory.initialFactionId,
      adjacentTerritoryIds:westernAdjacentTerritoryIds(territory.id),defense:stronghold?0.1:0,
      controlPoints:[{id:`${territory.id}_cp1`,name:'외곽 방어선',kind:'fort'},
        ...(stronghold?[{id:`${territory.id}_cp2`,name:'주 방어선',kind:'castle' as const}]:[])],activeFront:null};
  }
  for(const country of WESTERN_SPACE.countries) {
    world.factions[country.id]={id:country.id,commandBudget:2,maxCommandBudget:2};
    world.knowledge[country.id]={enemyForceReports:{},territoryObservations:{}};
    for(const role of ['vanguard','guard'] as const) {
      const id=`${country.id}_${role}`,commanderId=`${id}_commander`,strength=role==='vanguard'?5000:4500;
      world.commanders[commanderId]={id:commanderId,factionId:country.id,doctrine:role==='vanguard'?'aggressive':'balanced'};
      world.forces[id]={id,factionId:country.id,commanderId,territoryId:WESTERN_STARTING_PLACEMENT[country.id][role],
        strength,maxStrength:strength,status:'ready',routedAtRound:null,actedThisRound:false};
    }
  }
  validateRegionalWorldState(world);
  return world;
}
