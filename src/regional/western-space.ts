import space from './data/western-campaign-space.json' with { type: 'json' };
import type { TerritoryId } from './types.ts';

// The approved geography is content, never mutable ownership or Knowledge.
const freezeSpace = <T>(value: T): T => {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freezeSpace(child);
    Object.freeze(value);
  }
  return value;
};
export const WESTERN_SPACE = freezeSpace(space);
export const WESTERN_FACTION_IDS: readonly string[] = Object.freeze(space.countries.map(c => c.id));
export const WESTERN_TERRITORY_IDS: readonly string[] = Object.freeze(space.territories.map(t => t.id));
const adjacency = new Map(space.territories.map(t => [t.id, [] as string[]]));
for (const passage of space.passages) {
  if (passage.reviewStatus !== 'accepted') continue;
  const [a, b] = passage.territoryIds;
  adjacency.get(a)!.push(b); adjacency.get(b)!.push(a);
}
for (const neighbors of adjacency.values()) neighbors.sort();
export function westernAdjacentTerritoryIds(id: TerritoryId): TerritoryId[] {
  const neighbors = adjacency.get(id);
  if (!neighbors) throw new Error(`unknown western territory ${id}`);
  return [...neighbors];
}
