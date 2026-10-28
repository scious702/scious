// The city on the rim of the Great Maze (LORE 15-1: a walled city can cling to
// the pit's edge). The one territory every realm around the pit wants: whoever
// holds it takes the ertum trade. On only in new campaigns (the game calls
// establishMazeCity at the start); older worlds keep their map as it was.
import type { FactionId, RegionalWorldState, TerritoryId } from './types.ts';

/** The territory nearest the pit becomes the city. */
export const MAZE_CITY_TERRITORY: TerritoryId = 'westwind_march_sector_03';
/** Territories whose land reaches the open ground around the pit: all of them border the city. */
export const MAZE_RIM_TERRITORIES: TerritoryId[] = [
  'landed_principality_sector_01', 'westwind_march_sector_01', 'rovain_sector_02', 'landed_principality_sector_02',
  'rovain_sector_01', 'westwind_march_sector_02', 'nerva_sector_02',
];
export const MAZE_CITY_NAME = '대마궁 도시';
/** Gold the ertum trade brings its holder each round (before tax). */
export const MAZE_CITY_GOLD = 150;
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
  for (const id of MAZE_RIM_TERRITORIES) {
    const t = world.territories[id];
    if (!t || id === city.id) continue;
    if (!t.adjacentTerritoryIds.includes(city.id)) t.adjacentTerritoryIds.push(city.id);
    if (!city.adjacentTerritoryIds.includes(id)) city.adjacentTerritoryIds.push(id);
  }
  city.adjacentTerritoryIds.sort();
  for (const id of MAZE_RIM_TERRITORIES) world.territories[id]?.adjacentTerritoryIds.sort();
};
