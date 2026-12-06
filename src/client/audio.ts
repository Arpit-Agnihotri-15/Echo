/** Tiny Web Audio synth: no asset files, off by default (PRD 7.4). */
let ctx: AudioContext | null = null;
let enabled = false;
export const setSound = (on: boolean) => {
  enabled = on;
};
export const soundOn = () => enabled;

function tone(
  freq: number,
  dur = 0.12,
  type: OscillatorType = 'sine',
  gain = 0.05,
  delay = 0
) {
  if (!enabled) return;
  try {
    ctx ??= new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(gain, ctx.currentTime + delay);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + dur);
    o.connect(g).connect(ctx.destination);
    o.start(ctx.currentTime + delay);
    o.stop(ctx.currentTime + delay + dur);
  } catch {
    /* audio is optional */
  }
}
const buzz = (ms: number) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* optional */
  }
};

export const sfx = {
  step: () => tone(520, 0.05, 'triangle'),
  plate: () => tone(220, 0.18),
  assist: () => {
    tone(523, 0.12, 'sine', 0.06);
    tone(784, 0.18, 'sine', 0.06, 0.12);
    buzz(30);
  },
  betray: () => {
    tone(120, 0.3, 'sawtooth', 0.05);
    buzz(120);
  },
  escape: () => {
    tone(392, 0.4, 'sine', 0.05);
    tone(523, 0.4, 'sine', 0.05, 0.05);
    tone(659, 0.5, 'sine', 0.05, 0.1);
  },
};
