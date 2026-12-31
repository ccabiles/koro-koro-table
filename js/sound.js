// All sound is made here, from soft sine tones and dark noise. Nothing is loaded.
let C, out, wet, noise, rollG, rollF, on = true;
export function wake() {
  if (C) { if (C.state === 'suspended' && !document.hidden) C.resume().catch(() => {}); return; } try { C = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  const end = C.createDynamicsCompressor(); set(end, { threshold: -8, knee: 12, ratio: 12, attack: .004, release: .25 }); const vol = C.createGain(); vol.gain.value = .75; end.connect(vol).connect(C.destination);
  // effects: everything passes a gentle filter that takes off the hard, metallic top
  out = C.createGain(); const f = C.createBiquadFilter(), c = C.createDynamicsCompressor(); f.type = 'lowpass'; f.frequency.value = 3400; f.Q.value = .4; set(c, { threshold: -20, knee: 24, ratio: 3, attack: .012, release: .22 }); out.connect(f).connect(c).connect(end);
  // a small wooden room, shared by the effects and the music
  const n = C.sampleRate * 2.4 | 0, ir = C.createBuffer(2, n, C.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let l = 0; for (let i = 0; i < n; i++) { const t = i / n; l += (Math.random() * 2 - 1 - l) * (.32 - .26 * t); d[i] = l * (1 - t) ** 3.2; } }
  wet = C.createConvolver(); wet.buffer = ir; const w = C.createGain(); w.gain.value = .5; wet.connect(w).connect(end); const send = C.createGain(); send.gain.value = .16; f.connect(send).connect(wet);
  noise = C.createBuffer(1, C.sampleRate * 3, C.sampleRate); const d = noise.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l += (Math.random() * 2 - 1 - l) * .16; d[i] = l * 2.2; }
  const roll = C.createBufferSource(); roll.buffer = noise; roll.loop = true; rollF = C.createBiquadFilter(); rollF.type = 'lowpass'; rollF.frequency.value = 160; rollF.Q.value = .3; rollG = C.createGain(); rollG.gain.value = 0; roll.connect(rollF).connect(rollG).connect(out); roll.start();
  tune(end); document.addEventListener('visibilitychange', () => { if (document.hidden) C.suspend().catch(() => {}); else C.resume().catch(() => {}); });
}
const set = (c, o) => { for (const k in o) c[k].value = o[k]; };
export const mute = m => { on = !m; if (m && rollG) rollG.gain.value = 0; };
/* One soft tone. f2: slide to this pitch. at: start later. up: how gently it begins. */
const tone = (f, v, d, f2, at = 0, up = .005, type = 'sine') => { const t = C.currentTime + at, o = C.createOscillator(), g = C.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + up); g.gain.exponentialRampToValueAtTime(.0001, t + up + d); o.connect(g).connect(out); o.start(t); o.stop(t + up + d + .03); };
/* A breath of air. */
const puff = (f, v, d, f2, at = 0, up = .006) => { const t = C.currentTime + at, s = C.createBufferSource(), b = C.createBiquadFilter(), g = C.createGain(); s.buffer = noise; b.type = 'lowpass'; b.Q.value = .4; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + up); g.gain.exponentialRampToValueAtTime(.0001, t + up + d); s.connect(b).connect(g).connect(out); s.start(t, Math.random() * 1.5, up + d + .03); };
/* Wood, struck with a felt mallet. */
const wood = (f, v, d = .12, at = 0) => { tone(f, v, d, f * .96, at, .003); tone(f * 2.4, v * .16, d * .35, 0, at, .003); };
const LEVEL = { hit: 1, click: 1, clack: 1, note: 1, bell: 1, boing: 1, boom: 1.1, drum: 1, ratchet: .9, motor: 1, train: 1, whoosh: 1, fuse: .8, button: .9, knock: 1, pick: .9, put: 1, chime: .9, croak: 1, splash: 1, rocket: 1, win: 1 };
const PENTA = [784, 659, 587, 523, 440, 392, 330, 294]; let last = 0;
const S = {
  hit: (v, p) => { const n = performance.now(); if (v < .1 || n - last < 75) return; last = n; wood((250 + Math.random() * 70) * p, v * .34, .09); },
  click: (v, p) => wood(430 * p, v * .4, .06), clack: (v, p) => wood((340 + Math.random() * 50) * p, v * .6, .08),
  note: (v, i) => { const f = PENTA[i % 8]; tone(f, v * .55, .8); tone(f * 4, v * .05, .12); }, bell: v => { tone(784, v * .5, 1.4); tone(1175, v * .16, 1); tone(1568, v * .06, .5); },
  boing: v => { tone(150, v * .7, .4, 330); }, boom: v => { tone(110, v * .9, .45, 42); puff(420, v * .8, .35, 90); }, drum: (v, p) => { tone(140 * p, v * .9, .4, 72 * p); puff(500, v * .2, .06); },
  ratchet: v => { for (let i = 0; i < 5; i++) wood(300 + i * 24, v * .34, .05, i * .11); }, motor: v => { tone(82, v * .4, 1.5, 104, 0, .2); tone(164, v * .12, 1.4, 208, 0, .25); }, train: v => { for (let i = 0; i < 8; i++) puff(620, v * (i % 2 ? .45 : .7), .13, 240, i * .23, .02); tone(523, v * .22, .6, 0, 0, .05); tone(659, v * .18, .6, 0, 0, .05); }, whoosh: v => puff(300, v * .9, 1, 1100, 0, .35), fuse: v => puff(1500, v * .45, .5, 2200, 0, .15),
  button: v => { tone(523, v * .45, .18); tone(784, v * .4, .3, 0, .1); }, knock: v => { tone(120, v * .9, .18, 66); tone(240, v * .25, .08); }, pick: v => tone(440, v * .4, .09, 560), put: v => { wood(294, v * .6, .11); tone(147, v * .35, .12); },
  chime: (v, i) => { const f = [587, 659, 784, 880, 1047][i % 5]; tone(f, v * .45, 1.6); tone(f * 2, v * .08, .8); }, croak: (v, p) => { for (let i = 0; i < 4; i++) tone(170 * p + i * 14, v * .55, .05, 130, i * .05, .008, 'triangle'); }, splash: v => { puff(1300, v * .7, .4, 350, 0, .02); tone(330, v * .3, .16, 620, .06); }, rocket: v => { puff(260, v * 1.1, 1.2, 900, 0, .15); tone(80, v * .35, 1.1, 150, 0, .1); },
  win: v => [[523, 0], [659, .14], [784, .28], [659, .42], [1047, .56]].forEach(([f, t]) => { tone(f, v * .5, .6, 0, t); tone(f / 2, v * .2, .6, 0, t); }),
};
export const play = (name, vol = .5, p = 1) => { if (!C || !on || C.state !== 'running') return; try { S[name] && S[name](Math.min(1, vol) * (LEVEL[name] || 1), p); } catch { /* a missed sound is no loss */ } };
export const rolling = v => { if (!rollG || !on) return; const t = C.currentTime; rollG.gain.setTargetAtTime(Math.min(.42, v * .045), t, .12); rollF.frequency.setTargetAtTime(110 + Math.min(12, v) * 26, t, .15); };

/* ---------- music ----------
   Made up as it goes: slow warm chords, a low note, and a kalimba wandering over five notes that always agree.
   A short phrase comes back a few times before it changes, so it feels like a tune. */
let mus, musOn = true, lively = false, next = 0, step = 0, phrase = [], place = 5;
const CHORDS = [[50, 57, 61, 64], [47, 54, 57, 62], [43, 50, 57, 59], [45, 52, 57, 59], [42, 50, 57, 61], [43, 50, 54, 59], [40, 47, 55, 59], [45, 52, 55, 62]], NOTES = [62, 64, 66, 69, 71, 74, 76, 78, 81], hz = n => 440 * 2 ** ((n - 69) / 12), BEAT = .46;
const voice = (f, v, t, up, hold, down, type, bus) => { const o = C.createOscillator(), g = C.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + up); g.gain.setValueAtTime(v, t + up + hold); if (hold) g.gain.linearRampToValueAtTime(0, t + up + hold + down); else g.gain.exponentialRampToValueAtTime(.0001, t + up + down); o.connect(g).connect(bus); o.start(t); o.stop(t + up + hold + down + .05); };
let bus;
function tune(end) {
  mus = C.createGain(); mus.gain.value = musOn ? 1 : 0; bus = C.createGain(); const f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1900; f.Q.value = .3; bus.connect(f).connect(mus); mus.connect(end); const s = C.createGain(); s.gain.value = .75; mus.connect(s).connect(wet);
  next = C.currentTime + .3; setInterval(score, 250);
}
export function score(until = C.currentTime + 1.3) {
  if (!musOn && next < C.currentTime) { next = C.currentTime + .2; return; } if (next < C.currentTime) next = C.currentTime + .1;
  while (musOn && next < until) {
    const bar = step >> 3, s = step & 7, ch = CHORDS[(bar >> 1) % 8], t = next + Math.random() * .012;
    if (step % 16 === 0) { ch.forEach((n, i) => { for (const d of [-.07, .07]) voice(hz(n + d + (i ? 0 : 12)), .017, next, 2.2, BEAT * 16 - 2.4, 2.6, 'triangle', bus); }); }
    if (s === 0 || lively && s === 4) voice(hz(ch[0]), s ? .05 : .075, t, .03, 0, 1.9, 'sine', bus);
    if (step % 64 === 0) { phrase = []; for (let i = 0; i < 16; i++) { if (Math.random() < (i % 4 === 0 ? .62 : i % 2 ? .16 : .42)) { place = Math.max(0, Math.min(8, place + [-2, -1, -1, 0, 1, 1, 2][Math.random() * 7 | 0])); phrase[i] = place; } } }
    const p = phrase[step & 15], rest = (bar & 7) === 7; if (p !== undefined && !rest) { const f = hz(NOTES[p]), v = .055 + Math.random() * .02; voice(f, v, t, .006, 0, 1.5, 'sine', bus); voice(f * 2, v * .14, t, .006, 0, .5, 'sine', bus); }
    if (lively && s % 2 === 0 && !rest) voice(hz(ch[1 + (s >> 1) % 3] + 12), .02, t, .006, 0, .5, 'sine', bus);
    step++; next += BEAT;
  }
}
export const music = v => { musOn = v; if (mus) mus.gain.setTargetAtTime(v ? 1 : 0, C.currentTime, v ? .6 : .15); };
export const mood = v => { lively = v; };
