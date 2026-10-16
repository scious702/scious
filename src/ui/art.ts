// Visual pieces shared by screens: faction colors, emblems, portraits.
// The image assets themselves come from the imported project (src/graphics).
import {
  renderCampaignEmblem,
  renderCampaignPortrait,
  westernColor,
} from '../graphics/campaign-presentation.ts';
import type { FactionId } from '../regional/index.ts';
import { esc } from './text.ts';

const SMALL_SCENARIO_COLORS: Record<string, string> = {
  kingdom: '#4d79b8',
  empire: '#b8504d',
  league: '#4f9a72',
};

export const factionColor = (factionId: FactionId): string =>
  westernColor(factionId) ?? SMALL_SCENARIO_COLORS[factionId] ?? '#888888';

export const emblem = (factionId: FactionId): string =>
  `<span class="emblem">${renderCampaignEmblem(factionId)}</span>`;

/** Commander portrait. `id` is a commander id or force id. */
export const portrait = (
  factionId: FactionId,
  id: string,
  label: string,
  size: 'sm' | 'md' | 'lg' = 'md',
): string =>
  `<span class="portrait portrait-${size}" style="--owner:${factionColor(factionId)}" aria-label="${esc(label)}">${renderCampaignPortrait(id, factionId, label)}</span>`;

export const unknownPortrait = (factionId: FactionId, size: 'sm' | 'md' | 'lg' = 'md'): string =>
  `<span class="portrait portrait-${size} portrait-unknown" style="--owner:${factionColor(factionId)}" aria-label="정보 없음">?</span>`;

export const pips = (current: number, max: number): string =>
  `<span class="pips" aria-label="${current} / ${max}">${Array.from({ length: max }, (_, i) =>
    `<i class="${i < current ? 'on' : ''}"></i>`).join('')}</span>`;
