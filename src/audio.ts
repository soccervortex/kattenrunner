let ctx: AudioContext | null = null;
let muted = false;

export function setMuted(m: boolean): void { muted = m; }

function tone(freq: number, dur: number, type: OscillatorType = "square", vol = 0.06, slideTo?: number, delay = 0): void {
  if (muted) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur);
  } catch {
    /* geen audio beschikbaar */
  }
}

export const sfx = {
  unlock: () => { try { ctx ??= new AudioContext(); if (ctx.state === "suspended") void ctx.resume(); } catch { /* geen audio */ } },
  jump: () => tone(300, 0.16, "triangle", 0.1, 620),
  duck: () => tone(220, 0.1, "triangle", 0.08, 140),
  coin: () => { tone(880, 0.07, "square", 0.04); tone(1320, 0.12, "square", 0.04, undefined, 0.06); },
  hit: () => tone(200, 0.4, "sawtooth", 0.1, 50),
  buy: () => { tone(520, 0.1, "triangle", 0.1); tone(780, 0.16, "triangle", 0.1, undefined, 0.1); },
  click: () => tone(500, 0.05, "triangle", 0.06),
};
