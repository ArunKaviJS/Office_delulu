/**
 * Optional, user-controlled Web Audio sound engine (default muted).
 *
 * - `playChime`  : the original soft sine chimes (kept for existing interactions).
 * - `playChip`   : 8-bit chiptune effects built from square / triangle / noise
 *                  voices, the way 80s sound chips did it — no audio files shipped.
 * - `playTone`   : a single sustained tone, used by the Jingle Memory bells.
 */

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playChime(enabled: boolean, kind: "step" | "reveal" | "fanfare" = "step") {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes =
    kind === "fanfare"
      ? [523.25, 659.25, 783.99, 1046.5]
      : kind === "reveal"
        ? [587.33, 880.0, 1174.66]
        : [659.25, 783.99];

  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now + idx * 0.09);

    gain.gain.setValueAtTime(0.001, now + idx * 0.09);
    gain.gain.exponentialRampToValueAtTime(0.06, now + idx * 0.09 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.45);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + idx * 0.09);
    osc.stop(now + idx * 0.09 + 0.48);
  });
}

/* ------------------------------------------------------------------ */
/* 8-bit chiptune voice                                                */
/* ------------------------------------------------------------------ */

type Wave = "square" | "triangle" | "sawtooth" | "noise";

interface Note {
  f: number; // frequency in Hz (0 = rest)
  d: number; // duration in seconds
  w?: Wave;
  slide?: number; // target frequency for pitch-sweep
  v?: number; // volume 0..1
}

let noiseBuffer: AudioBuffer | null = null;
function getNoise(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer) return noiseBuffer;
  const len = ctx.sampleRate * 0.5;
  noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  // LFSR-style 1-bit noise like the classic NES noise channel
  let lfsr = 1;
  for (let i = 0; i < len; i++) {
    const bit = (lfsr ^ (lfsr >> 1)) & 1;
    lfsr = (lfsr >> 1) | (bit << 14);
    data[i] = (lfsr & 1 ? 1 : -1) * 0.6;
  }
  return noiseBuffer;
}

function sequence(ctx: AudioContext, notes: Note[], baseWave: Wave = "square") {
  let t = ctx.currentTime + 0.01;
  for (const n of notes) {
    if (n.f > 0) {
      const wave = n.w ?? baseWave;
      const gain = ctx.createGain();
      const vol = 0.05 * (n.v ?? 1);
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + n.d * 0.95);
      gain.connect(ctx.destination);

      if (wave === "noise") {
        const src = ctx.createBufferSource();
        src.buffer = getNoise(ctx);
        src.playbackRate.value = n.f / 440;
        src.connect(gain);
        src.start(t);
        src.stop(t + n.d);
      } else {
        const osc = ctx.createOscillator();
        osc.type = wave;
        osc.frequency.setValueAtTime(n.f, t);
        if (n.slide) osc.frequency.exponentialRampToValueAtTime(n.slide, t + n.d);
        osc.connect(gain);
        osc.start(t);
        osc.stop(t + n.d);
      }
    }
    t += n.d;
  }
}

export type ChipSound =
  | "blip"
  | "coin"
  | "eat"
  | "bounce"
  | "break"
  | "hurt"
  | "powerup"
  | "type"
  | "boot"
  | "win";

const CHIP_LIBRARY: Record<ChipSound, Note[]> = {
  blip: [{ f: 880, d: 0.05 }],
  type: [{ f: 1400, d: 0.018, w: "square", v: 0.35 }],
  coin: [
    { f: 988, d: 0.07 },
    { f: 1319, d: 0.22 },
  ],
  eat: [{ f: 520, d: 0.08, slide: 1040 }],
  bounce: [{ f: 330, d: 0.04, w: "triangle", v: 1.4 }],
  break: [{ f: 900, d: 0.06, w: "noise", v: 1.2 }],
  hurt: [{ f: 440, d: 0.25, slide: 90, w: "sawtooth", v: 0.8 }],
  powerup: [
    { f: 392, d: 0.06 },
    { f: 523, d: 0.06 },
    { f: 659, d: 0.06 },
    { f: 784, d: 0.06 },
    { f: 1047, d: 0.14 },
  ],
  boot: [
    { f: 196, d: 0.09, w: "triangle" },
    { f: 0, d: 0.03 },
    { f: 392, d: 0.09, w: "triangle" },
    { f: 0, d: 0.03 },
    { f: 784, d: 0.2, w: "square", v: 0.6 },
  ],
  // A short original victory jingle
  win: [
    { f: 523, d: 0.1 },
    { f: 659, d: 0.1 },
    { f: 784, d: 0.1 },
    { f: 1047, d: 0.18 },
    { f: 0, d: 0.05 },
    { f: 988, d: 0.1 },
    { f: 1047, d: 0.32 },
  ],
};

export function playChip(enabled: boolean, kind: ChipSound) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    sequence(ctx, CHIP_LIBRARY[kind]);
  } catch {
    /* audio is decorative only */
  }
}

export function playTone(enabled: boolean, freq: number, duration = 0.35, wave: Wave = "triangle") {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    sequence(ctx, [{ f: freq, d: duration, w: wave, v: 1.6 }]);
  } catch {
    /* noop */
  }
}
