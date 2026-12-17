/** Kleine, selbst erzeugte Klänge (WebAudio) – keine fremden Sounddateien. */
let ctx: AudioContext | null = null;
let enabled = localStorage.getItem('sb:sound') !== 'aus';

export function soundOn(): boolean {
  return enabled;
}
export function setSound(on: boolean): void {
  enabled = on;
  localStorage.setItem('sb:sound', on ? 'an' : 'aus');
  if (on) unlock();
}

/** iOS: Audio erst nach einer Berührung erlaubt. */
export function unlock(): void {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', vol = 0.15, slideTo?: number): void {
  if (!ctx) return;
  const t = ctx.currentTime + start;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export type Sfx = 'richtig' | 'falsch' | 'angriff' | 'treffer' | 'heilen' | 'schild' | 'runde' | 'sieg' | 'niederlage' | 'tipp' | 'faehigkeit';

export function play(s: Sfx): void {
  if (!enabled || !ctx) return;
  switch (s) {
    case 'tipp': tone(660, 0, 0.05, 'triangle', 0.05); break;
    case 'richtig': tone(880, 0, 0.12, 'triangle'); tone(1320, 0.06, 0.14, 'triangle', 0.1); break;
    case 'falsch': tone(220, 0, 0.22, 'square', 0.06, 140); break;
    case 'angriff': tone(500, 0, 0.18, 'sawtooth', 0.05, 1200); break;
    case 'treffer': tone(180, 0, 0.16, 'square', 0.08, 90); break;
    case 'heilen': [660, 880, 1100].forEach((f, i) => tone(f, i * 0.07, 0.18, 'sine', 0.1)); break;
    case 'schild': tone(400, 0, 0.3, 'sine', 0.1, 800); break;
    case 'runde': [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.08, 0.2, 'triangle', 0.12)); break;
    case 'sieg': [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, i * 0.12, 0.25, 'triangle', 0.14)); break;
    case 'faehigkeit': tone(300, 0, 0.35, 'sawtooth', 0.05, 1400); [1046, 1318, 1568].forEach((f, i) => tone(f, 0.12 + i * 0.06, 0.16, 'triangle', 0.08)); break;
    case 'niederlage': [392, 330, 262].forEach((f, i) => tone(f, i * 0.18, 0.3, 'sine', 0.1)); break;
  }
}
