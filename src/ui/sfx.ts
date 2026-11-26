// Zero-dependency procedural Web Audio SFX engine for medieval storybook strategy & SD battles.
// Lazily initializes AudioContext on first user gesture; safe no-op in headless/Node environments.

const STORAGE_KEY = 'gp2-sfx-muted';

let ctx: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted = (() => {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
})();

export const isSfxMuted = (): boolean => muted;

export const toggleSfxMute = (): boolean => {
  muted = !muted;
  try {
    localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
  } catch {
    /* ignore storage errors */
  }
  if (!muted) playUiClick();
  return muted;
};

const ensureCtx = (): AudioContext | null => {
  if (muted || typeof window === 'undefined') return null;
  const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;
  if (!ctx) {
    try {
      ctx = new AudioCtor();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  return ctx;
};

const getNoise = (ac: AudioContext): AudioBuffer => {
  if (noiseBuf && noiseBuf.sampleRate === ac.sampleRate) return noiseBuf;
  const len = Math.floor(ac.sampleRate * 0.6);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseBuf = buf;
  return buf;
};

const tone = (
  ac: AudioContext,
  type: OscillatorType,
  f0: number,
  f1: number,
  startOffset: number,
  dur: number,
  vol: number,
): void => {
  const t = ac.currentTime + startOffset;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(vol, t + Math.min(0.018, dur * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
};

const burst = (
  ac: AudioContext,
  startOffset: number,
  dur: number,
  freq: number,
  q: number,
  vol: number,
  filterType: BiquadFilterType = 'bandpass',
): void => {
  const t = ac.currentTime + startOffset;
  const src = ac.createBufferSource();
  src.buffer = getNoise(ac);
  const flt = ac.createBiquadFilter();
  flt.type = filterType;
  flt.frequency.setValueAtTime(freq, t);
  flt.Q.setValueAtTime(q, t);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(vol, t + Math.min(0.015, dur * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(flt);
  flt.connect(gain);
  gain.connect(ac.destination);
  src.start(t);
  src.stop(t + dur + 0.02);
};

/** Soft warm wooden tap for UI selections & tabs. */
export const playUiClick = (): void => {
  const ac = ensureCtx();
  if (!ac) return;
  tone(ac, 'triangle', 420, 260, 0, 0.055, 0.07);
};

/** Crisp metallic clink for gold / domestic / diplomacy actions. */
export const playCoin = (): void => {
  const ac = ensureCtx();
  if (!ac) return;
  tone(ac, 'sine', 1320, 1320, 0, 0.09, 0.06);
  tone(ac, 'sine', 1760, 1760, 0.055, 0.14, 0.07);
};

/** Strategic order audio cue by action kind. */
export const playOrder = (kind: 'attack' | 'scout' | 'move' | 'rest'): void => {
  const ac = ensureCtx();
  if (!ac) return;
  if (kind === 'attack') {
    tone(ac, 'sawtooth', 220, 220, 0, 0.16, 0.065);
    tone(ac, 'sawtooth', 330, 330, 0.11, 0.24, 0.075);
    burst(ac, 0, 0.12, 180, 1.2, 0.09, 'lowpass');
  } else if (kind === 'scout') {
    tone(ac, 'triangle', 587, 740, 0, 0.09, 0.06);
    tone(ac, 'triangle', 880, 988, 0.07, 0.12, 0.06);
  } else if (kind === 'move') {
    burst(ac, 0, 0.08, 160, 1.5, 0.11, 'lowpass');
    burst(ac, 0.1, 0.09, 145, 1.5, 0.11, 'lowpass');
  } else {
    tone(ac, 'sine', 440, 440, 0, 0.14, 0.055);
    tone(ac, 'sine', 554, 554, 0.07, 0.18, 0.055);
  }
};

/** Warm brass chime + parchment stamp on end turn. */
export const playEndTurn = (): void => {
  const ac = ensureCtx();
  if (!ac) return;
  burst(ac, 0, 0.06, 220, 1.0, 0.08, 'lowpass');
  tone(ac, 'triangle', 392, 392, 0.03, 0.15, 0.065);
  tone(ac, 'triangle', 523.25, 523.25, 0.12, 0.24, 0.07);
};

/** Heroic battle-start bugle call + marching snare. */
export const playCharge = (): void => {
  const ac = ensureCtx();
  if (!ac) return;
  tone(ac, 'sawtooth', 392, 392, 0, 0.13, 0.06);
  tone(ac, 'sawtooth', 523.25, 523.25, 0.11, 0.14, 0.07);
  tone(ac, 'sawtooth', 659.25, 659.25, 0.23, 0.34, 0.08);
  burst(ac, 0.05, 0.1, 200, 1.2, 0.1, 'lowpass');
  burst(ac, 0.18, 0.12, 180, 1.2, 0.1, 'lowpass');
};

/** Tactile snap when playing a deployment card in Grand Battle. */
export const playCardPlay = (card: 'infantry' | 'archer' | 'cavalry' | 'keep'): void => {
  const ac = ensureCtx();
  if (!ac) return;
  if (card === 'infantry') {
    burst(ac, 0, 0.1, 260, 1.8, 0.12, 'lowpass');
    tone(ac, 'triangle', 196, 130, 0, 0.14, 0.09);
  } else if (card === 'archer') {
    tone(ac, 'triangle', 640, 290, 0, 0.12, 0.08);
    burst(ac, 0.04, 0.14, 2400, 2.2, 0.07, 'bandpass');
  } else if (card === 'cavalry') {
    tone(ac, 'sawtooth', 330, 440, 0, 0.16, 0.065);
    burst(ac, 0.04, 0.07, 200, 1.4, 0.1, 'lowpass');
    burst(ac, 0.12, 0.08, 220, 1.4, 0.1, 'lowpass');
  } else {
    tone(ac, 'triangle', 320, 240, 0, 0.08, 0.065);
  }
};

/** Dramatic cut-in audio signature matching our 3 generic troop cut-ins. */
export const playCutin = (kind: 'phalanx' | 'volley' | 'charge'): void => {
  const ac = ensureCtx();
  if (!ac) return;
  if (kind === 'phalanx') {
    // Heavy iron shield wall slam + brass fifth
    burst(ac, 0, 0.18, 180, 1.0, 0.16, 'lowpass');
    tone(ac, 'triangle', 146.8, 82, 0, 0.24, 0.11);
    tone(ac, 'sawtooth', 293.7, 293.7, 0.06, 0.34, 0.065);
    tone(ac, 'sawtooth', 440, 440, 0.1, 0.34, 0.06);
  } else if (kind === 'volley') {
    // Rapid bowstring chorus + fiery arrow whoosh
    tone(ac, 'triangle', 740, 320, 0, 0.1, 0.07);
    tone(ac, 'triangle', 820, 360, 0.07, 0.1, 0.07);
    tone(ac, 'triangle', 690, 310, 0.14, 0.1, 0.07);
    burst(ac, 0.12, 0.36, 1900, 1.4, 0.1, 'bandpass');
  } else {
    // Cavalry war-horn fanfare + galloping hooves
    tone(ac, 'sawtooth', 293.7, 293.7, 0, 0.14, 0.065);
    tone(ac, 'sawtooth', 440, 440, 0.11, 0.15, 0.075);
    tone(ac, 'sawtooth', 587.3, 587.3, 0.23, 0.36, 0.085);
    burst(ac, 0.04, 0.07, 170, 1.3, 0.11, 'lowpass');
    burst(ac, 0.15, 0.07, 185, 1.3, 0.11, 'lowpass');
    burst(ac, 0.26, 0.08, 175, 1.3, 0.12, 'lowpass');
  }
};

/** Alert chime when battle pauses for a tactical decision. */
export const playDecisionAlert = (): void => {
  const ac = ensureCtx();
  if (!ac) return;
  tone(ac, 'triangle', 523.25, 523.25, 0, 0.11, 0.065);
  tone(ac, 'triangle', 659.25, 659.25, 0.08, 0.16, 0.07);
};

/** Triumphant victory fanfare or solemn defeat horn. */
export const playBattleOutcome = (win: boolean): void => {
  const ac = ensureCtx();
  if (!ac) return;
  if (win) {
    tone(ac, 'triangle', 392, 392, 0, 0.15, 0.075);
    tone(ac, 'triangle', 493.88, 493.88, 0.12, 0.15, 0.075);
    tone(ac, 'triangle', 587.33, 587.33, 0.24, 0.16, 0.08);
    tone(ac, 'sawtooth', 783.99, 783.99, 0.36, 0.48, 0.07);
    tone(ac, 'triangle', 587.33, 587.33, 0.36, 0.48, 0.06);
  } else {
    tone(ac, 'sawtooth', 261.63, 246.94, 0, 0.26, 0.06);
    tone(ac, 'sawtooth', 220, 196, 0.24, 0.42, 0.065);
  }
};
