// 16-bit pixel-art cinematic cut-in & screen-shake / floating popup VFX
// for tactical cards and RPS Counter-Breaks. Pure presentation layer.
import { TACTIC_CARDS } from '../arena/cards.ts';
import type { Battle, TacticVisualEvent } from '../arena/sim.ts';
import { getBannerSprite, getUnitSprite } from './arena-pixel-sprites.ts';

interface ActiveCutin {
  event: TacticVisualEvent;
  startedAt: number;
  durationMs: number;
}

interface FloatingCallout {
  text: string;
  sub?: string;
  color: string;
  x: number; // FIELD coords
  y: number;
  startedAt: number;
  durationMs: number;
}

let lastSeenSeq = 0;
let lastBattleSeed = -1;
let activeCutin: ActiveCutin | null = null;
let shakeUntil = 0;
let shakePower = 0;
let callouts: FloatingCallout[] = [];

export const resetCutinState = (): void => {
  lastSeenSeq = 0;
  lastBattleSeed = -1;
  activeCutin = null;
  shakeUntil = 0;
  shakePower = 0;
  callouts = [];
};

/** Polls battle.tactics.lastEvent to trigger cut-ins, shake, and popups once per event. */
export const syncTacticVfx = (b: Battle, now: number): void => {
  if (b.seed !== lastBattleSeed || b.tick < 2) {
    lastBattleSeed = b.seed;
    lastSeenSeq = b.tactics.eventSeq;
    activeCutin = null;
    callouts = [];
    return;
  }
  const ev = b.tactics.lastEvent;
  if (!ev || ev.seq <= lastSeenSeq) return;
  lastSeenSeq = ev.seq;

  const isBreak = ev.kind === 'break';
  const durationMs = isBreak ? 1550 : ev.side === 'player' ? 1350 : 950;
  activeCutin = { event: ev, startedAt: now, durationMs };

  if (isBreak) {
    shakeUntil = now + 420;
    shakePower = 5;
  } else if (ev.cardId === 'wedge_charge' || ev.cardId === 'iron_phalanx') {
    shakeUntil = now + 220;
    shakePower = 2.5;
  }

  const target = b.armies.find(a => a.id === (ev.enemyId ?? ev.armyId));
  if (target) {
    callouts.push({
      text: isBreak ? '⚡ 상성 역전!' : `${TACTIC_CARDS[ev.cardId].name}!`,
      sub: isBreak ? 'COUNTER BREAK' : undefined,
      color: isBreak ? '#ffe066' : TACTIC_CARDS[ev.cardId].color,
      x: target.x,
      y: target.y - 7,
      startedAt: now,
      durationMs: isBreak ? 1900 : 1250,
    });
  }
};

export const getShakeOffset = (now: number): { dx: number; dy: number } => {
  if (now >= shakeUntil) return { dx: 0, dy: 0 };
  const remain = (shakeUntil - now) / 420;
  const amp = shakePower * Math.min(1, remain);
  return {
    dx: Math.round((Math.sin(now * 0.09) + Math.cos(now * 0.17)) * amp),
    dy: Math.round(Math.sin(now * 0.13) * amp * 0.7),
  };
};

/** Draws the 16-bit pixel letterbox cut-in directly onto the 480x270 pixel buffer. */
export const drawPixelCutin = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  now: number,
): { title: string; speaker: string; line: string; isBreak: boolean; accent: string; alpha: number } | null => {
  if (!activeCutin) return null;
  const elapsed = now - activeCutin.startedAt;
  if (elapsed >= activeCutin.durationMs) {
    activeCutin = null;
    return null;
  }

  const p = elapsed / activeCutin.durationMs; // 0..1
  const ev = activeCutin.event;
  const card = TACTIC_CARDS[ev.cardId];
  const isBreak = ev.kind === 'break';
  const fromRight = ev.side === 'enemy';
  const dir = fromRight ? -1 : 1;

  // Smooth open/close curtain
  const open = p < 0.1 ? p / 0.1 : p > 0.88 ? (1 - p) / 0.12 : 1;
  const stripH = Math.round(92 * open);
  const stripY = Math.round((h - stripH) / 2);

  ctx.save();
  // Dim battlefield behind cut-in
  ctx.fillStyle = `rgba(8, 10, 14, ${0.52 * open})`;
  ctx.fillRect(0, 0, w, h);

  // Clip to letterbox strip
  ctx.beginPath();
  ctx.rect(0, stripY, w, stripH);
  ctx.clip();

  // Strip background gradient (dark themed by side/axis)
  const bg = ev.side === 'player'
    ? (ev.axis === 'phalanx' ? '#10223b' : ev.axis === 'assault' ? '#331519' : ev.axis === 'skirmish' ? '#112c1f' : '#2e2410')
    : '#351216';
  ctx.fillStyle = bg;
  ctx.fillRect(0, stripY, w, stripH);

  // Retro diagonal/horizontal speedlines
  const lineCol = isBreak ? 'rgba(255, 224, 102, 0.25)' : 'rgba(255, 255, 255, 0.14)';
  ctx.fillStyle = lineCol;
  for (let i = 0; i < 16; i++) {
    const ly = stripY + 6 + ((i * 19) % Math.max(10, stripH - 12));
    const speed = 180 + (i % 4) * 70;
    const lx = ((now * 0.25 * (speed / 180) * dir + i * 53) % (w + 80) + (w + 80)) % (w + 80) - 40;
    ctx.fillRect(Math.round(lx), ly, 36 + (i % 3) * 18, i % 3 === 0 ? 2 : 1);
  }

  // Pixel ground floor inside the strip
  const floorY = stripY + stripH - 18;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(0, floorY, w, 18);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fillRect(0, floorY, w, 1);

  const scale = 3; // chunky 3x sprites inside the cut-in!
  const drawScaled = (img: HTMLCanvasElement, cx: number, footY: number) => {
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(Math.round(cx - dw * 0.35), Math.round(footY - 2), Math.round(dw * 0.7), 4);
    ctx.drawImage(img, Math.round(cx - dw / 2), Math.round(footY - dh + 3), dw, dh);
  };

  const baseStart = fromRight ? w - 65 : 65;
  const frame = Math.floor(elapsed / 110);

  // Commander banner bearer giving the order
  const banner = getBannerSprite(ev.side, frame, fromRight, true);
  drawScaled(banner, baseStart, floorY + 2);

  // ---- Bespoke soldier choreography per card ----
  if (ev.cardId === 'iron_phalanx') {
    // Stage 1-2 (0.12..0.64): Heavy infantry march in ("쿵! 쿵!"), Stage 3 (0.64..1.0): Slam shields ("척!")
    const marchP = Math.min(1, Math.max(0, (p - 0.1) / 0.52));
    const slammed = p >= 0.62;
    const thump = !slammed && (Math.abs(marchP - 0.38) < 0.08 || Math.abs(marchP - 0.78) < 0.08) ? -2 : 0;
    const pose = slammed ? 'attack0' : (frame & 1) === 0 ? 'march0' : 'march1';

    for (let i = 0; i < 5; i++) {
      const targetX = fromRight ? w - 155 - i * 26 : 155 + i * 26;
      const startX = fromRight ? w + 25 + i * 22 : -25 - i * 22;
      const x = startX + (targetX - startX) * marchP;
      const y = floorY + (i % 2 === 0 ? 4 : -4) + thump;
      const sp = getUnitSprite(i % 2 === 0 ? 'infantry' : 'spear', ev.side, pose, fromRight, true);
      drawScaled(sp, x, y);
    }

    // "척!" Shield-wall energy flash & metallic sparks!
    if (slammed) {
      const wallP = Math.min(1, (p - 0.62) / 0.25);
      const wallX = fromRight ? w - 285 : 285;
      ctx.fillStyle = `rgba(120, 210, 255, ${0.85 * (1 - wallP * 0.55)})`;
      ctx.fillRect(wallX - 3, stripY + 8, 6, stripH - 16);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(wallX - 1, stripY + 12, 2, stripH - 24);
      // Metallic sparks radiating from the shield wall
      for (let k = 0; k < 8; k++) {
        const sy = stripY + 16 + k * 9;
        const sx = wallX + dir * Math.round(wallP * (12 + (k % 3) * 8));
        ctx.fillStyle = k % 2 === 0 ? '#ffe066' : '#aef0ff';
        ctx.fillRect(sx, sy, 3, 2);
      }
    }
  } else if (ev.cardId === 'wedge_charge') {
    // Cavalry wedge gallops across the strip kicking up dust + red shockwave!
    const gallopP = Math.min(1, Math.max(0, (p - 0.12) / 0.68));
    for (let i = 0; i < 4; i++) {
      const leadOffset = i === 0 ? 28 : i < 3 ? 0 : -24;
      const startX = fromRight ? w + 30 : -30;
      const endX = fromRight ? 110 : w - 110;
      const x = startX + (endX - startX) * gallopP + dir * leadOffset;
      const y = floorY + (i === 1 ? -10 : i === 2 ? 8 : 0);
      const pose = (frame + i) % 2 === 0 ? 'attack0' : 'attack1';
      const cav = getUnitSprite('cavalry', ev.side, pose, fromRight, true);
      // Hoof dust trail
      ctx.fillStyle = 'rgba(225, 200, 155, 0.55)';
      ctx.fillRect(Math.round(x - dir * 18), Math.round(y - 3), 8, 4);
      ctx.fillRect(Math.round(x - dir * 28), Math.round(y - 2), 5, 3);
      drawScaled(cav, x, y);
    }
    if (p > 0.6) {
      const boomP = Math.min(1, (p - 0.6) / 0.3);
      const bx = fromRight ? 95 : w - 95;
      const rad = Math.round(10 + boomP * 44);
      ctx.strokeStyle = `rgba(255, 110, 90, ${1 - boomP * 0.7})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(bx, floorY - 16, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (ev.cardId === 'feint_volley') {
    // Archers draw bows in unison & unleash a dense diagonal pixel arrow volley!
    const firing = p >= 0.42;
    const pose = firing ? 'attack1' : 'attack0';
    for (let i = 0; i < 5; i++) {
      const x = fromRight ? w - 125 - i * 24 : 125 + i * 24;
      const y = floorY + (i % 2 === 0 ? 4 : -6);
      const arch = getUnitSprite('archer', ev.side, pose, fromRight, true);
      drawScaled(arch, x, y);
    }
    if (firing) {
      const vp = (p - 0.42) / 0.58;
      for (let i = 0; i < 18; i++) {
        const ax = (fromRight ? w - 160 : 160) + dir * (vp * 280 + (i * 23) % 70);
        const ay = stripY + 14 + ((i * 17) % (stripH - 28)) - Math.sin(vp * Math.PI) * 14;
        ctx.fillStyle = i % 3 === 0 ? '#7ef0a6' : '#f2fff5';
        ctx.fillRect(Math.round(ax), Math.round(ay), 10, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(Math.round(ax + (dir > 0 ? 9 : 0)), Math.round(ay), 2, 2);
      }
    }
  } else {
    // Rally Cry: golden light pillars & cheering troops
    for (let i = 0; i < 5; i++) {
      const x = fromRight ? w - 140 - i * 32 : 140 + i * 32;
      const y = floorY + (i % 2 === 0 ? 4 : -4);
      const kind = i % 2 === 0 ? 'infantry' : 'spear';
      const pose = (frame + i) % 2 === 0 ? 'attack1' : 'march0';
      drawScaled(getUnitSprite(kind, ev.side, pose, fromRight, true), x, y);
      // Rising golden pillar
      ctx.fillStyle = `rgba(255, 224, 110, ${0.28 + 0.15 * Math.sin(p * 12 + i)})`;
      ctx.fillRect(Math.round(x - 5), stripY + 4, 10, stripH - 8);
    }
  }

  // Counter-Break golden shatter flash overlay!
  if (isBreak && p < 0.35) {
    ctx.fillStyle = `rgba(255, 240, 150, ${(0.35 - p) * 1.4})`;
    ctx.fillRect(0, stripY, w, stripH);
  }

  ctx.restore();

  // Crisp top & bottom gold/axis letterbox borders
  const borderCol = isBreak ? '#ffe066' : card.color;
  ctx.fillStyle = borderCol;
  ctx.fillRect(0, stripY, w, 2);
  ctx.fillRect(0, stripY + stripH - 2, w, 2);

  return {
    title: isBreak ? `⚡ 상성 역전! — ${card.name}` : `${card.name}!`,
    speaker: ev.commanderName,
    line: ev.line,
    isBreak,
    accent: borderCol,
    alpha: open,
  };
};

/** Draws hi-res crisp cut-in typography & floating battlefield callouts on the main canvas. */
export const drawCutinOverlayAndCallouts = (
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  dw: number,
  dh: number,
  scale: number,
  cutinText: { title: string; speaker: string; line: string; isBreak: boolean; accent: string; alpha: number } | null,
  now: number,
): void => {
  // 1. Cut-in crisp Korean banner text
  if (cutinText) {
    ctx.save();
    ctx.globalAlpha = cutinText.alpha;
    const cy = oy + dh / 2;
    const topY = cy - dh * 0.17;
    const botY = cy + dh * 0.17;

    // Top-left title tag
    const titleSize = Math.max(15, Math.round(dh * 0.052));
    ctx.font = `800 ${titleSize}px "Pretendard", "Malgun Gothic", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0d0f14';
    ctx.strokeText(cutinText.title, ox + dw / 2, topY + titleSize * 0.7);
    ctx.fillStyle = cutinText.isBreak ? '#ffe066' : '#ffffff';
    ctx.fillText(cutinText.title, ox + dw / 2, topY + titleSize * 0.7);

    // Bottom speech quote bar
    const lineSize = Math.max(12, Math.round(dh * 0.036));
    ctx.font = `600 ${lineSize}px "Pretendard", "Malgun Gothic", sans-serif`;
    const quote = `${cutinText.speaker}: "${cutinText.line}"`;
    const qw = ctx.measureText(quote).width + 24;
    const qx = ox + dw / 2 - qw / 2;
    const qy = botY - lineSize - 10;
    ctx.fillStyle = 'rgba(12, 15, 20, 0.88)';
    ctx.fillRect(Math.round(qx), Math.round(qy), Math.round(qw), lineSize + 10);
    ctx.strokeStyle = cutinText.accent;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(Math.round(qx) + 0.5, Math.round(qy) + 0.5, Math.round(qw) - 1, lineSize + 9);
    ctx.fillStyle = '#f2ecd8';
    ctx.fillText(quote, ox + dw / 2, qy + (lineSize + 10) / 2);
    ctx.restore();
  }

  // 2. Floating battlefield callouts ("⚡ 상성 역전!", "철벽 방진!")
  callouts = callouts.filter(c => now - c.startedAt < c.durationMs);
  for (const c of callouts) {
    const p = (now - c.startedAt) / c.durationMs;
    const alpha = p < 0.7 ? 1 : (1 - p) / 0.3;
    const rise = p * 26;
    const x = ox + c.x * scale;
    const y = oy + c.y * scale - rise;

    ctx.save();
    ctx.globalAlpha = alpha;
    const sz = Math.max(13, Math.round(3.1 * scale));
    ctx.font = `800 ${sz}px "Pretendard", "Malgun Gothic", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0e1116';
    ctx.strokeText(c.text, x, y);
    ctx.fillStyle = c.color;
    ctx.fillText(c.text, x, y);
    if (c.sub) {
      ctx.font = `700 ${Math.max(9, sz - 4)}px "Pretendard", "Malgun Gothic", sans-serif`;
      ctx.strokeText(c.sub, x, y + sz * 0.85);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(c.sub, x, y + sz * 0.85);
    }
    ctx.restore();
  }
};
