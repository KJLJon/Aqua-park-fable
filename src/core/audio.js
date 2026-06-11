// Tiny WebAudio synth — no audio assets, fully offline.
import { store } from './storage.js';

let ctx = null;
let master = null;
let noiseBuf = null;

function ensure() {
  if (!store.settings.sound) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    const len = ctx.sampleRate * 1.2;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function resumeAudio() {
  ensure();
}

function tone(freq, dur, { type = 'sine', vol = 0.3, slide = 0 } = {}) {
  const c = ensure();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, c.currentTime);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), c.currentTime + dur);
  g.gain.setValueAtTime(vol, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
  o.connect(g).connect(master);
  o.start();
  o.stop(c.currentTime + dur + 0.02);
}

function noise(dur, { vol = 0.3, freq = 1200, q = 0.8 } = {}) {
  const c = ensure();
  if (!c) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
  src.connect(f).connect(g).connect(master);
  src.start(c.currentTime, Math.random() * 0.5, dur + 0.05);
}

export const sfx = {
  count: () => tone(440, 0.18, { type: 'square', vol: 0.18 }),
  go: () => tone(880, 0.4, { type: 'square', vol: 0.22, slide: 220 }),
  jump: () => noise(0.25, { vol: 0.2, freq: 2400, q: 0.5 }),
  land: () => noise(0.3, { vol: 0.35, freq: 700, q: 0.6 }),
  splash: () => {
    noise(0.6, { vol: 0.5, freq: 500, q: 0.4 });
    noise(0.4, { vol: 0.3, freq: 1800, q: 0.7 });
  },
  click: () => tone(660, 0.07, { type: 'triangle', vol: 0.15 }),
  finish: () => {
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.25, { type: 'triangle', vol: 0.25 }), i * 130));
  },
  fail: () => {
    [392, 330, 262].forEach((f, i) => setTimeout(() => tone(f, 0.3, { type: 'sawtooth', vol: 0.12 }), i * 160));
  },
};
