import type { FactionId, TerritoryId } from '../regional/index.ts';
import { COMMANDER_PORTRAIT_ASSETS } from './visual-asset-registry.ts';

export type PrototypeBattlefieldTheme =
  | 'royal_gate'
  | 'bran_frontier'
  | 'northern_road'
  | 'bran_ford'
  | 'league_fortress'
  | 'stone_crossroads';

export type PrototypeSignatureEffect =
  | 'royal_breakthrough'
  | 'royal_guard'
  | 'iron_blood'
  | 'north_wall'
  | 'gale_shadow'
  | 'flow_counter';

const SIGNATURE_EFFECTS: Record<string, PrototypeSignatureEffect> = {
  kingdom_vanguard_commander: 'royal_breakthrough',
  kingdom_guard_commander: 'royal_guard',
  empire_vanguard_commander: 'iron_blood',
  empire_guard_commander: 'north_wall',
  league_vanguard_commander: 'gale_shadow',
  league_guard_commander: 'flow_counter',
};

const esc = (value: string): string => value
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

export const prototypeCommanderIdForForce = (forceId: string): string =>
  forceId.endsWith('_commander') ? forceId : `${forceId}_commander`;

export const signatureEffectForCommander = (commanderOrForceId: string): PrototypeSignatureEffect => {
  const commanderId = prototypeCommanderIdForForce(commanderOrForceId);
  return SIGNATURE_EFFECTS[commanderId] ?? 'royal_breakthrough';
};

export const renderPrototypeCommanderPortrait = (
  commanderOrForceId: string,
  _factionId: FactionId,
  label: string,
): string => {
  const commanderId = prototypeCommanderIdForForce(commanderOrForceId);
  const asset = COMMANDER_PORTRAIT_ASSETS[commanderId];
  // An unknown commander must never acquire another commander's identity.
  if (!asset) return `<span class="portrait-unidentified" role="img" aria-label="${esc(label)}">?</span>`;
  return `<img class="prototype-portrait-image" src="${asset}" alt="${esc(label)}" width="768" height="768" decoding="async">`;
};
export const battlefieldThemeForTerritory = (territoryId: TerritoryId): PrototypeBattlefieldTheme => {
  if (territoryId === 'kingdom_home') return 'royal_gate';
  if (territoryId === 'kingdom_frontier') return 'bran_frontier';
  if (territoryId === 'kingdom_league_frontier') return 'stone_crossroads';
  if (territoryId === 'empire_home') return 'northern_road';
  if (territoryId === 'empire_frontier') return 'bran_ford';
  if (territoryId === 'empire_kingdom_frontier') return 'northern_road';
  if (territoryId === 'league_home') return 'league_fortress';
  if (territoryId === 'league_empire_frontier') return 'bran_ford';
  return 'stone_crossroads';
};

export const PROTOTYPE_PORTRAIT_IDS = Object.freeze(Object.keys(COMMANDER_PORTRAIT_ASSETS));
