// What makes the strategic board read as a campaign map rather than a
// painting: roads between neighbouring territories, castles and watchtowers
// where the defence lines stand, towns, ports, mines and farmland by what the
// land is, and a crown where each ruler holds court. All drawn here as SVG
// (no image assets); the painted terrain underneath is toned down by a filter.
import type { HumanPlayView, TerritoryId } from '../regional/index.ts';

type Pt = { x: number; y: number };

/** Symbol definitions, used with <use href="#site-…">. Drawn on a 20×20 box centred on 0,0. */
export const SITE_SYMBOLS = `
  <filter id="map-tone" x="0" y="0" width="100%" height="100%">
    <feColorMatrix type="saturate" values="0.55"/>
    <feComponentTransfer>
      <feFuncR type="linear" slope="0.95" intercept="0.10"/>
      <feFuncG type="linear" slope="0.92" intercept="0.08"/>
      <feFuncB type="linear" slope="0.88" intercept="0.05"/>
    </feComponentTransfer>
  </filter>
  <radialGradient id="map-vignette" cx="50%" cy="50%" r="70%">
    <stop offset="60%" stop-color="#000" stop-opacity="0"/>
    <stop offset="100%" stop-color="#1a1006" stop-opacity=".3"/>
  </radialGradient>
  <symbol id="site-castle" viewBox="-10 -10 20 20" overflow="visible">
    <path d="M-8,8 V-2 H-6 V-5 H-4 V-2 H-1 V-7 H1 V-2 H4 V-5 H6 V-2 H8 V8 Z" fill="#e9dcc0" stroke="#2a1d10" stroke-width="1.3" stroke-linejoin="round"/>
    <path d="M-2,8 V4 A2,2 0 0 1 2,4 V8" fill="#2a1d10"/>
    <path d="M0,-7 V-11 L4,-9.5 L0,-8" fill="var(--flag, #c0392b)" stroke="#2a1d10" stroke-width=".6"/>
  </symbol>
  <symbol id="site-tower" viewBox="-10 -10 20 20" overflow="visible">
    <path d="M-3.5,7 V-3 H-4.5 V-6 H-2.5 V-4.5 H-1 V-6 H1 V-4.5 H2.5 V-6 H4.5 V-3 H3.5 V7 Z" fill="#d8c9a6" stroke="#2a1d10" stroke-width="1.1" stroke-linejoin="round"/>
    <rect x="-1" y="0" width="2" height="3" fill="#2a1d10"/>
  </symbol>
  <symbol id="site-town" viewBox="-10 -10 20 20" overflow="visible">
    <path d="M-8,7 V0 L-5,-3 L-2,0 V7 Z M-2,7 V-2 L2,-6 L6,-2 V7 Z" fill="#e3cfa4" stroke="#2a1d10" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="M-8,0 L-5,-3 L-2,0 M-2,-2 L2,-6 L6,-2" fill="none" stroke="#8a3a22" stroke-width="1.6"/>
  </symbol>
  <symbol id="site-port" viewBox="-10 -10 20 20" overflow="visible">
    <circle cx="0" cy="-5.5" r="1.8" fill="none" stroke="#1d3346" stroke-width="1.4"/>
    <path d="M0,-3.7 V6 M-4,-1 H4 M-6,2 Q-5,6 0,6 Q5,6 6,2" fill="none" stroke="#1d3346" stroke-width="1.6" stroke-linecap="round"/>
  </symbol>
  <symbol id="site-mine" viewBox="-10 -10 20 20" overflow="visible">
    <path d="M-6,6 L5,-5 M-5,-3 Q0,-8 6,-3" fill="none" stroke="#2a1d10" stroke-width="2" stroke-linecap="round"/>
    <path d="M-6,6 L5,-5" stroke="#b9a07a" stroke-width="1" stroke-linecap="round"/>
  </symbol>
  <symbol id="site-farm" viewBox="-10 -10 20 20" overflow="visible">
    <path d="M0,7 V-5 M0,-1 L-3,-4 M0,-1 L3,-4 M0,2 L-3,-1 M0,2 L3,-1 M0,-5 L-2,-7.5 M0,-5 L2,-7.5" fill="none" stroke="#7a5a12" stroke-width="1.6" stroke-linecap="round"/>
  </symbol>
  <symbol id="site-crown" viewBox="-10 -10 20 20" overflow="visible">
    <path d="M-6,4 L-7,-4 L-3,0 L0,-6 L3,0 L7,-4 L6,4 Z" fill="#f2c14e" stroke="#2a1d10" stroke-width="1.2" stroke-linejoin="round"/>
  </symbol>`;

const hash = (s: string): number => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };

/**
 * Roads: one between every pair of neighbouring territories, gently bent so
 * the network does not look ruled. Main roads join two castle territories.
 */
export const roadsSvg = (view: HumanPlayView, at: (id: TerritoryId) => Pt | undefined): string => {
  const seen = new Set<string>();
  const castle = new Set(view.territories.filter(t => t.controlPoints.some(c => c.kind === 'castle')).map(t => t.id));
  const out: string[] = [];
  for (const t of view.territories) {
    for (const n of t.adjacentTerritoryIds) {
      const key = [t.id, n].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      const a = at(t.id);
      const b = at(n);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const bend = ((hash(key) % 1000) / 1000 - 0.5) * 0.35 * len;
      const cx = (a.x + b.x) / 2 - (dy / len) * bend;
      const cy = (a.y + b.y) / 2 + (dx / len) * bend;
      const main = castle.has(t.id) && castle.has(n);
      const d = `M${a.x.toFixed(1)},${a.y.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
      out.push(`<path class="road-casing ${main ? 'main' : ''}" d="${d}"/><path class="road ${main ? 'main' : ''}" d="${d}"/>`);
    }
  }
  return out.join('');
};

/** What kind of place a territory is, read from its name. */
const landKind = (name: string): ('town' | 'port' | 'mine' | 'farm')[] => {
  const kinds: ('town' | 'port' | 'mine' | 'farm')[] = [];
  if (/도시|성도|공화국|연맹|수도/.test(name)) kinds.push('town');
  if (/항|연안|해양|반도|만\b/.test(name)) kinds.push('port');
  if (/광산/.test(name)) kinds.push('mine');
  if (/곡창|평야|하곡|분지|하류/.test(name)) kinds.push('farm');
  return kinds.slice(0, 2);
};

/**
 * Sites around each territory's marker: its strongest defence line (castle or
 * watchtower) above-left, what the land is to the right, and a crown on the
 * seat of each court. Castle names show when zoomed in.
 */
export const sitesSvg = (
  view: HumanPlayView, at: (id: TerritoryId) => Pt | undefined, courts: Record<string, TerritoryId>, flag: (owner: string) => string,
): string => view.territories.map(t => {
  const p = at(t.id);
  if (!p) return '';
  const castle = t.controlPoints.find(c => c.kind === 'castle');
  const main = castle
    ? `<use href="#site-castle" x="${p.x - 26}" y="${p.y - 30}" width="20" height="20" style="--flag:${flag(t.ownerFactionId)}"/>`
    : `<use href="#site-tower" x="${p.x - 22}" y="${p.y - 24}" width="14" height="14"/>`;
  const kinds = landKind(t.name).map((k, i) => `<use href="#site-${k}" x="${p.x + 12 + i * 13}" y="${p.y - 22}" width="13" height="13"/>`).join('');
  const seat = Object.entries(courts).some(([f, id]) => id === t.id && f === t.ownerFactionId)
    ? `<use href="#site-crown" x="${p.x - 7}" y="${p.y - 34}" width="14" height="14"/>`
    : '';
  return `<g class="site">${main}${kinds}${seat}</g>`;
}).join('');
