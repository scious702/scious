// Cartographic features for the strategic map (KOEI Three Kingdoms & Civilization
// inspired): organic road curves, growing multi-tier castle/city architecture
// reflecting development & fortification levels, antique parchment fog of war,
// and curved road-following march preview arrows.
import type { HumanLegalCommand, HumanPlayView, TerritoryId } from '../regional/index.ts';

type Pt = { x: number; y: number };

export interface SiteMeta {
  developed: number;
  fortified: number;
  unrest: number;
  occupied: boolean;
  fogged: boolean;
}

/** Symbol, filter, and pattern definitions for the strategic board. */
export const SITE_SYMBOLS = `
  <filter id="map-tone" x="0" y="0" width="100%" height="100%">
    <feColorMatrix type="saturate" values="0.78"/>
    <feComponentTransfer>
      <feFuncR type="linear" slope="0.98" intercept="0.04"/>
      <feFuncG type="linear" slope="0.95" intercept="0.03"/>
      <feFuncB type="linear" slope="0.88" intercept="0.01"/>
    </feComponentTransfer>
  </filter>
  <radialGradient id="map-vignette" cx="50%" cy="50%" r="72%">
    <stop offset="62%" stop-color="#000" stop-opacity="0"/>
    <stop offset="100%" stop-color="#191108" stop-opacity=".36"/>
  </radialGradient>
  <pattern id="fog-parchment" width="36" height="36" patternUnits="userSpaceOnUse">
    <rect width="36" height="36" fill="#2c2318"/>
    <path d="M0,18 H36 M18,0 V36" stroke="#c8b282" stroke-opacity=".08" stroke-width=".6"/>
    <path d="M-9,9 L9,-9 M0,36 L36,0 M27,45 L45,27" stroke="#d8c394" stroke-opacity=".07" stroke-width=".8"/>
    <circle cx="9" cy="9" r=".7" fill="#d8c394" fill-opacity=".12"/>
    <circle cx="27" cy="24" r=".6" fill="#120c06" fill-opacity=".16"/>
  </pattern>
  <pattern id="occ-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
    <line x1="0" y1="0" x2="0" y2="8" stroke="#fff6db" stroke-opacity=".34" stroke-width="2"/>
    <line x1="4" y1="0" x2="4" y2="8" stroke="#181008" stroke-opacity=".28" stroke-width="1.6"/>
  </pattern>

  <!-- Fortification curtain-wall rings rendered beneath settlements -->
  <symbol id="site-wall-1" viewBox="-20 -20 40 40" overflow="visible">
    <ellipse cx="0" cy="4" rx="15" ry="9.5" fill="none" stroke="#23170d" stroke-width="3.6" opacity=".82"/>
    <ellipse cx="0" cy="4" rx="15" ry="9.5" fill="none" stroke="#d5c39c" stroke-width="1.8" stroke-dasharray="5 2.5"/>
  </symbol>
  <symbol id="site-wall-2" viewBox="-22 -22 44 44" overflow="visible">
    <polygon points="0,-9 10,-6 18,2 14,11 0,15 -14,11 -18,2 -10,-6" fill="rgba(42,30,18,0.34)" stroke="#1d130a" stroke-width="3.8" stroke-linejoin="round"/>
    <polygon points="0,-9 10,-6 18,2 14,11 0,15 -14,11 -18,2 -10,-6" fill="none" stroke="#ebd7a7" stroke-width="2" stroke-linejoin="round"/>
    <polygon points="0,-6 8,-3.5 14,2 10.5,8.5 0,11.5 -10.5,8.5 -14,2 -8,-3.5" fill="none" stroke="#c89e4c" stroke-width="1" stroke-dasharray="3 2"/>
  </symbol>

  <!-- Tier 0: Village / Frontier Watchtower -->
  <symbol id="site-tier-0" viewBox="-16 -16 32 32" overflow="visible">
    <ellipse cx="0" cy="9" rx="9" ry="3.5" fill="#140c05" opacity=".42"/>
    <path d="M-8,8 V2 H-5 V-1 H-2 V2 H2 V-4 H5 V-7 L8,-4 V8 Z" fill="#d8c59e" stroke="#26190d" stroke-width="1.25" stroke-linejoin="round"/>
    <path d="M1,-4 L5,-8 L9,-4" fill="#9c4529" stroke="#26190d" stroke-width="1" stroke-linejoin="round"/>
    <rect x="4" y="1" width="2" height="3.2" fill="#26190d"/>
    <path d="M-5.5,-1 V-6 L-1.5,-4.6 L-5.5,-3.2" fill="var(--flag, #c0392b)" stroke="#26190d" stroke-width=".6"/>
  </symbol>

  <!-- Tier 1: Stone Keep / Regional Castle -->
  <symbol id="site-tier-1" viewBox="-16 -16 32 32" overflow="visible">
    <ellipse cx="0" cy="9.5" rx="12" ry="4.4" fill="#140c05" opacity=".48"/>
    <path d="M-10,9 V-1 H-8 V-5 H-5 V-1 H-2.5 V-8 H2.5 V-1 H5 V-5 H8 V-1 H10 V9 Z" fill="#e6d6b4" stroke="#23170d" stroke-width="1.35" stroke-linejoin="round"/>
    <path d="M-10,2 H10" stroke="#9e8760" stroke-width=".85"/>
    <path d="M-2.2,9 V4.2 A2.2,2.2 0 0 1 2.2,4.2 V9" fill="#23170d"/>
    <path d="M-4,-8 L0,-11.5 L4,-8 Z" fill="#8b3b24" stroke="#23170d" stroke-width=".95" stroke-linejoin="round"/>
    <path d="M0,-11.5 V-15.5 L5.5,-13.8 L0,-12" fill="var(--flag, #c0392b)" stroke="#23170d" stroke-width=".65"/>
  </symbol>

  <!-- Tier 2: Walled Metropolis / Developed Citadel -->
  <symbol id="site-tier-2" viewBox="-18 -18 36 36" overflow="visible">
    <ellipse cx="0" cy="10.5" rx="15" ry="5.2" fill="#140c05" opacity=".52"/>
    <path d="M-13,10 V0 H-10.5 V-4 H-7.5 V0 H-5 V-7 H-2.5 V-11 H2.5 V-7 H5 V0 H7.5 V-4 H10.5 V0 H13 V10 Z" fill="#ede0c0" stroke="#21150b" stroke-width="1.35" stroke-linejoin="round"/>
    <path d="M-13,3 H13 M-5,-3 H5" stroke="#a68d62" stroke-width=".85"/>
    <path d="M-12,-4 L-9,-7.5 L-6,-4 Z M6,-4 L9,-7.5 L12,-4 Z" fill="#9a4227" stroke="#21150b" stroke-width=".9" stroke-linejoin="round"/>
    <path d="M-4.5,-11 L0,-15 L4.5,-11 Z" fill="#b44d2c" stroke="#21150b" stroke-width="1" stroke-linejoin="round"/>
    <path d="M-2.6,10 V4.5 A2.6,2.6 0 0 1 2.6,4.5 V10" fill="#21150b"/>
    <path d="M0,-15 V-19.5 L6.5,-17.5 L0,-15.6" fill="var(--flag, #c0392b)" stroke="#21150b" stroke-width=".65"/>
  </symbol>

  <!-- Tier 3: Grand Capital / Imperial Court -->
  <symbol id="site-tier-3" viewBox="-20 -20 40 40" overflow="visible">
    <ellipse cx="0" cy="11.5" rx="17.5" ry="6" fill="#140c05" opacity=".56"/>
    <path d="M-15,11 V0 H-12.5 V-5 H-9 V0 H-6.5 V-8 H-3.5 V-13 H3.5 V-8 H6.5 V0 H9 V-5 H12.5 V0 H15 V11 Z" fill="#f4e8ca" stroke="#1e1309" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M-15,4 H15 M-6.5,-3 H6.5" stroke="#b6985e" stroke-width=".9"/>
    <path d="M-14,-5 L-10.75,-9 L-7.5,-5 Z M7.5,-5 L10.75,-9 L14,-5 Z" fill="#c79535" stroke="#1e1309" stroke-width=".95" stroke-linejoin="round"/>
    <path d="M-6,-13 L0,-18.5 L6,-13 Z" fill="#e6b94c" stroke="#1e1309" stroke-width="1.05" stroke-linejoin="round"/>
    <path d="M-3,11 V4.8 A3,3 0 0 1 3,4.8 V11" fill="#1e1309"/>
    <path d="M-10.75,-9 V-13.5 L-6,-12 L-10.75,-10.5 M10.75,-9 V-13.5 L15.5,-12 L10.75,-10.5" fill="var(--flag, #c0392b)" stroke="#1e1309" stroke-width=".6"/>
    <circle cx="0" cy="-19.5" r="1.6" fill="#fff0b3" stroke="#1e1309" stroke-width=".6"/>
  </symbol>

  <!-- Compact legacy / plate symbols -->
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

const hash = (s: string): number => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
};

/**
 * Shared quadratic Bezier curve between two neighbouring territories so roads
 * and tactical march-preview arrows trace the exact same organic highway.
 */
export const roadCurve = (a: Pt, b: Pt, idA: string, idB: string): { cx: number; cy: number; d: string } => {
  const key = [idA, idB].sort().join('|');
  // Keep bend orientation symmetric regardless of A->B vs B->A traversal order.
  const swap = idA > idB;
  const p0 = swap ? b : a;
  const p1 = swap ? a : b;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;
  const bend = ((hash(key) % 1000) / 1000 - 0.5) * 0.34 * len;
  const cx = (p0.x + p1.x) / 2 - (dy / len) * bend;
  const cy = (p0.y + p1.y) / 2 + (dx / len) * bend;
  return {
    cx,
    cy,
    d: `M${a.x.toFixed(1)},${a.y.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`,
  };
};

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
      const { d } = roadCurve(a, b, t.id, n);
      const main = castle.has(t.id) && castle.has(n);
      out.push(`<path class="road-casing ${main ? 'main' : ''}" d="${d}"/><path class="road ${main ? 'main' : ''}" d="${d}"/>`);
    }
  }
  return out.join('');
};

/**
 * Road-following curved march / attack / scout preview arrows rendered whenever
 * the player selects one of their forces on the strategic board.
 */
export const marchPreviewSvg = (
  originId: TerritoryId | undefined,
  commands: HumanLegalCommand[],
  at: (id: TerritoryId) => Pt | undefined,
): string => {
  if (!originId || commands.length === 0) return '';
  const from = at(originId);
  if (!from) return '';

  // Deduplicate by targetTerritoryId, prioritizing ATTACK > REDEPLOY/WITHDRAW > SCOUT.
  const rank = (k: HumanLegalCommand['kind']) => (k === 'ATTACK' ? 3 : k === 'REDEPLOY' || k === 'WITHDRAW' ? 2 : k === 'SCOUT' ? 1 : 0);
  const byTarget = new Map<TerritoryId, HumanLegalCommand>();
  for (const c of commands) {
    if (c.targetTerritoryId === originId) continue;
    const r = rank(c.kind);
    if (r === 0) continue;
    const prev = byTarget.get(c.targetTerritoryId);
    if (!prev || r > rank(prev.kind)) byTarget.set(c.targetTerritoryId, c);
  }

  const out: string[] = [];
  for (const [tid, cmd] of byTarget) {
    const to = at(tid);
    if (!to) continue;
    const { cx, cy } = roadCurve(from, to, originId, tid);
    // Pull tip slightly back from destination castle center so arrowhead kisses the ring cleanly.
    const tx = to.x - cx;
    const ty = to.y - cy;
    const tlen = Math.hypot(tx, ty) || 1;
    const pull = 16;
    const ex = to.x - (tx / tlen) * pull;
    const ey = to.y - (ty / tlen) * pull;
    const sx = from.x + ((cx - from.x) / (Math.hypot(cx - from.x, cy - from.y) || 1)) * 10;
    const sy = from.y + ((cy - from.y) / (Math.hypot(cx - from.x, cy - from.y) || 1)) * 10;
    const d = `M${sx.toFixed(1)},${sy.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`;
    const kind = cmd.kind === 'ATTACK' ? 'attack' : cmd.kind === 'SCOUT' ? 'scout' : 'move';
    const marker = kind === 'attack' ? 'url(#march-attack)' : kind === 'scout' ? 'url(#march-scout)' : 'url(#march-move)';
    out.push(
      `<path class="march-bg k-${kind}" d="${d}"/>`
      + `<path class="march-path k-${kind}" data-target="${tid}" d="${d}" marker-end="${marker}"/>`,
    );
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

/** Visual settlement tier (0..3) derived from capital seat, castle presence, and economic development. */
export const settlementTierOf = (
  hasCastle: boolean,
  isSeat: boolean,
  developed: number,
): 0 | 1 | 2 | 3 => {
  if (isSeat || developed >= 3) return 3;
  if (developed >= 2 || (hasCastle && developed >= 1)) return 2;
  if (hasCastle || developed >= 1) return 1;
  return 0;
};

/**
 * Architectural settlement layer on the SVG canvas:
 * - Fortification rings (level 1 stone curtain / level 2 star bastion)
 * - Growing multi-tier castle/city sprite with faction pennant
 * - Subtle economic resource marks (farm/mine/port/town) beside the walls
 */
export const sitesSvg = (
  view: HumanPlayView,
  at: (id: TerritoryId) => Pt | undefined,
  courts: Record<string, TerritoryId>,
  flag: (owner: string) => string,
  meta?: Record<string, SiteMeta>,
  mazeCityId?: TerritoryId,
): string => view.territories.map(t => {
  const p = at(t.id);
  if (!p) return '';
  const m = meta?.[t.id];
  if (t.id === mazeCityId) {
    // Keep the Maze City subtle and quiet inside the painted circular hollow.
    return `<g class="site is-maze-city ${m?.fogged ? 'fogged' : ''}" style="--flag:${flag(t.ownerFactionId)}"><use class="site-citadel" href="#site-town" x="${(p.x - 7).toFixed(1)}" y="${(p.y - 14).toFixed(1)}" width="14" height="14"/></g>`;
  }
  const isSeat = courts[t.ownerFactionId] === t.id;
  const hasCastle = t.controlPoints.some(c => c.kind === 'castle');
  const tier = settlementTierOf(hasCastle, isSeat, m?.developed ?? 0);
  const fort = m?.fogged ? 0 : (m?.fortified ?? 0);
  const size = tier === 3 ? 30 : tier === 2 ? 26 : tier === 1 ? 22 : 18;
  const wallSize = size + 12;
  const wallSvg = fort >= 2
    ? `<use class="site-wall" href="#site-wall-2" x="${(p.x - wallSize / 2).toFixed(1)}" y="${(p.y - wallSize / 2 - 4).toFixed(1)}" width="${wallSize}" height="${wallSize}"/>`
    : fort === 1
      ? `<use class="site-wall" href="#site-wall-1" x="${(p.x - wallSize / 2).toFixed(1)}" y="${(p.y - wallSize / 2 - 4).toFixed(1)}" width="${wallSize}" height="${wallSize}"/>`
      : '';
  const citadelSvg = `<use class="site-citadel tier-${tier}" href="#site-tier-${tier}" x="${(p.x - size / 2).toFixed(1)}" y="${(p.y - size / 2 - 6).toFixed(1)}" width="${size}" height="${size}"/>`;
  const kinds = landKind(t.name.split(' · ').at(-1) ?? t.name)
    .map((k, i) => `<use class="site-resource" href="#site-${k}" x="${(p.x + size * 0.42 + i * 11).toFixed(1)}" y="${(p.y - 8).toFixed(1)}" width="11" height="11"/>`)
    .join('');
  return `<g class="site ${m?.fogged ? 'fogged' : ''}" style="--flag:${flag(t.ownerFactionId)}">${wallSvg}${citadelSvg}${kinds}</g>`;
}).join('');
