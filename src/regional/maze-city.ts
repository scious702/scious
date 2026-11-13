// The city on the rim of the Great Maze (LORE 15-1: a walled city can cling to
// the pit's edge). The one territory every realm around the pit wants: whoever
// holds it takes the ertum trade. On only in new campaigns (the game calls
// establishMazeCity at the start); older worlds keep their map as it was.
import type { FactionId, RegionalWorldState, TerritoryId } from './types.ts';
import { WESTERN_V2_ADJACENCY } from '../graphics/western-layout-v2.ts';

/** The territory nearest the pit becomes the city. */
export const MAZE_CITY_TERRITORY: TerritoryId = 'westwind_march_sector_03';
/**
 * Territories whose slice of the open ground runs up to the pit (the same
 * twelve the map draws as pizza slices): each reaches the maze down its own
 * crack, and all of them border the city.
 */
export const MAZE_RIM_TERRITORIES: TerritoryId[] = [
  'kassel_sector_03', 'landed_principality_sector_01', 'landed_principality_sector_02', 'landed_principality_sector_03',
  'landed_principality_sector_04', 'nerva_sector_02', 'rosen_dual_crown_sector_01', 'rosen_dual_crown_sector_03',
  'rovain_sector_01', 'rovain_sector_02', 'westwind_march_sector_01', 'westwind_march_sector_02',
];
/** The city's ground is only the ring at the pit's edge; the land of its old territory is drawn as this neighbour's. */
export const MAZE_CITY_HEIR: TerritoryId = 'westwind_march_sector_02';
export const MAZE_CITY_NAME = '대마궁 도시';
/**
 * Gold the ertum trade brings each round (before tax). Every realm on the rim
 * reaches the maze down its own cracks; the city sits on the pit's edge where
 * goods move far more easily, so holding it is worth much more (user decision
 * 2026-11-08: the city helps toward mastery of the west).
 */
export const MAZE_CITY_GOLD = 150;
export const MAZE_CRACK_GOLD = 35;
/** What holding it adds to the chronicle's score. */
export const MAZE_CITY_SCORE = 40;

export const mazeCityOf = (world: RegionalWorldState): TerritoryId | undefined =>
  world.mazeCity && world.territories[world.mazeCity] ? world.mazeCity : undefined;

export const holdsMazeCity = (world: RegionalWorldState, f: FactionId): boolean => {
  const id = mazeCityOf(world);
  return Boolean(id && world.territories[id].ownerFactionId === f);
};

/** Raise the city: rename it and open roads to it from every territory on the rim. */
export const establishMazeCity = (world: RegionalWorldState): void => {
  const city = world.territories[MAZE_CITY_TERRITORY];
  if (!city) return;
  world.mazeCity = city.id;
  const owner = city.name.split(' · ')[0];
  city.name = `${owner} · ${MAZE_CITY_NAME}`;
  // On the gap-free map the city's neighbours are whoever reaches its ring there.
  if (world.layout === 'v2') return;
  for (const id of MAZE_RIM_TERRITORIES) {
    const t = world.territories[id];
    if (!t || id === city.id) continue;
    if (!t.adjacentTerritoryIds.includes(city.id)) t.adjacentTerritoryIds.push(city.id);
    if (!city.adjacentTerritoryIds.includes(id)) city.adjacentTerritoryIds.push(id);
  }
  city.adjacentTerritoryIds.sort();
  for (const id of MAZE_RIM_TERRITORIES) world.territories[id]?.adjacentTerritoryIds.sort();
};

/** Territories that reach the city (and so the maze by their own cracks). */
export const rimTerritoriesOf = (world: RegionalWorldState): TerritoryId[] =>
  world.layout === 'v2' && world.mazeCity ? [...(world.territories[world.mazeCity]?.adjacentTerritoryIds ?? [])] : MAZE_RIM_TERRITORIES;

/** Switch a fresh western world to the gap-free map: its borders become the rules' borders. */
export const applyLayoutV2 = (world: RegionalWorldState): void => {
  world.layout = 'v2';
  for (const [id, neighbours] of Object.entries(WESTERN_V2_ADJACENCY)) {
    if (world.territories[id]) world.territories[id].adjacentTerritoryIds = [...neighbours];
  }
};
