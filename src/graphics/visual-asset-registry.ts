import type { FactionId } from '../regional/types.ts';

export const FACTION_EMBLEM_ASSETS: Record<FactionId, string> = {
  kingdom: '/assets/factions/faction_emblem_kingdom.svg',
  empire: '/assets/factions/faction_emblem_empire.svg',
  league: '/assets/factions/faction_emblem_league.svg',
};

export const COMMANDER_PORTRAIT_ASSETS: Record<string, string> = {
  kingdom_vanguard_commander: '/assets/commanders/commander_kingdom_vanguard.webp',
  kingdom_guard_commander: '/assets/commanders/commander_kingdom_guard.webp',
  empire_vanguard_commander: '/assets/commanders/commander_empire_vanguard.webp',
  empire_guard_commander: '/assets/commanders/commander_empire_guard.webp',
  league_vanguard_commander: '/assets/commanders/commander_league_vanguard.webp',
  league_guard_commander: '/assets/commanders/commander_league_guard.webp',
};

export const VISUAL_ICON_ASSETS = {
  vanguard: '/assets/units/vanguard.svg',
  guard: '/assets/units/guard.svg',
  ready: '/assets/status/ready.svg',
  acted: '/assets/status/acted.svg',
  routed: '/assets/status/routed.svg',
  recovering: '/assets/status/recovering.svg',
  attack: '/assets/ui/attack.svg',
  scout: '/assets/ui/scout.svg',
  redeploy: '/assets/ui/redeploy.svg',
  withdraw: '/assets/ui/withdraw.svg',
  warning: '/assets/ui/warning.svg',
  recent_change: '/assets/ui/recent_change.svg',
  unknown_intel: '/assets/ui/unknown_intel.svg',
} as const;

// Town, gate, and special are reserved artwork; the rules still only use fort/castle.
export const CONTROL_POINT_ICON_ASSETS = {
  fort: '/assets/control-points/fort.svg',
  castle: '/assets/control-points/castle.svg',
  town: '/assets/control-points/town.svg',
  gate: '/assets/control-points/gate.svg',
  special: '/assets/control-points/special.svg',
} as const;

const escapeAttribute = (value: string): string => value
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

const renderAsset = (source: string, className: string, label?: string): string =>
  `<img class="${className}" src="${source}" alt="${escapeAttribute(label ?? '')}"${label ? '' : ' aria-hidden="true"'} draggable="false" />`;

export const renderVisualIcon = (key: keyof typeof VISUAL_ICON_ASSETS, label?: string): string =>
  renderAsset(VISUAL_ICON_ASSETS[key], 'visual-icon', label);

export const renderFactionEmblem = (factionId: FactionId, label?: string): string =>
  renderAsset(FACTION_EMBLEM_ASSETS[factionId], 'visual-emblem', label);
