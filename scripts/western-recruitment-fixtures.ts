import { WESTERN_STARTING_PLACEMENT, validateRegionalWorldState, type HumanPlaySession } from '../src/regional/index.ts';
export function removeOwnRecruitmentForces(session:HumanPlaySession):void {
  for(const force of Object.values(session.world.forces))if(force.factionId===session.playerFactionId){delete session.world.commanders[force.commanderId];delete session.world.forces[force.id];}
}
export function makePermanentNoForces(session:HumanPlaySession):void {
  removeOwnRecruitmentForces(session);
  const w=session.world,player=session.playerFactionId,target=w.territories[WESTERN_STARTING_PLACEMENT[player].guard];
  const rival=w.factionOrder.find(id=>id!==player)!;
  for(const territory of Object.values(w.territories))if(territory.ownerFactionId===player&&territory.id!==target.id)territory.ownerFactionId=rival;
  const entry=target.adjacentTerritoryIds.find(id=>w.territories[id].ownerFactionId!==player)!;
  const attacker=w.forces[w.territories[entry].ownerFactionId+'_guard'];
  attacker.territoryId=target.id;target.activeFront={attackerFactionId:attacker.factionId,attackerForceId:attacker.id,entryTerritoryId:entry,depth:1};
  validateRegionalWorldState(w);
}
