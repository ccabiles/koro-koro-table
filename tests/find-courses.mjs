// Finds one-way courses that fit on the table without running into themselves.
import RAPIER from '@dimforge/rapier3d-compat'; import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export function resolve(s,c,n){ if(s==='rounded-box') return n('${new URL('../vendor/RoundedBoxGeometry.js', import.meta.url)}',c); return n(s,c);}`));
await RAPIER.init(); const { Sim, setTable } = await import('../js/sim.js'); const L = await import('../js/levels.js'); const { portsOf, worldPorts, rot, attach } = await import('../js/parts.js');
const [kind, seed0, want] = process.argv.slice(2); let sd = +seed0 * 7919 + 13; const rnd = () => (sd = (sd * 48271) % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)];
const KIND = {
  run: { n: 35, w: ['wbumps', 'wpegs', 'wspin', 'wisland', 'wtunnel', 'wess', 'wstraight', 'wbumper'], every: 9, t: [90, 112] },
  trek: { n: 38, w: ['wbumps', 'wpegs', 'wspin', 'wisland', 'wtunnel', 'wess', 'wstraight', 'wbumper', 'wramp'], every: 9, t: [90, 120] },
  epic: { n: 54, w: ['wbumps', 'wpegs', 'wspin', 'wisland', 'wtunnel', 'wess', 'wstraight', 'wbumper'], every: 9, t: [125, 155] },
  g3: { n: 66, X: 58, Z: 40, w: ['wbumps', 'wpegs', 'wspin', 'wisland', 'wtunnel', 'wess', 'wlong', 'wbumper', 'wlong', 'wess', 'wisland'], t: [165, 200] },
  g4: { n: 88, X: 58, Z: 40, w: ['wbumps', 'wpegs', 'wspin', 'wisland', 'wtunnel', 'wess', 'wlong', 'wbumper', 'wlong', 'wess'], t: [220, 260] },
  g5: { n: 112, X: 58, Z: 40, w: ['wbumps', 'wpegs', 'wspin', 'wisland', 'wtunnel', 'wess', 'wlong', 'wbumper', 'wisland'], t: [280, 330] },
  pipes: { n: 56, X: 42, Z: 28, narrow: true, w: ['pipelong', 'pipeknot', 'pipecoil', 'slalom', 'wave', 'xylo', 'helix', 'pipedip', 'chimes', 'pipeess', 'pinwheel', 'long'], t: [95, 160] },
};
const K = KIND[kind], X = K.X || 28, Z = K.Z || 17, HMAX = 17;
if (K.X) setTable(K.narrow ? [90, 62] : [120, 84]);
const ptsOf = q => portsOf(q).lines.flat().map(p => { const r = rot(p, q.r); return [q.x + r[0], q.y + r[1], q.z + r[2]]; });
function build() {
  const list = [], P = []; let lo = 0, hi = 0, tries = 0;
  const x0 = (rnd() - .5) * X * 1.4, z0 = (rnd() - .5) * Z * 1.4, r0 = pick([0, 1, 2, 3]) * Math.PI / 2;
  const add = (s, port) => { const f = s[0].endsWith('-'), q = { t: s[0].replace('-', ''), m: f ? -1 : 1, x: x0, y: 0, z: z0, r: r0, ...(s[1] || {}) }; if (port) attach(q, portsOf(q).ports.findIndex(p => p.dir === 'in'), port); const a = ptsOf(q);
    for (const p of a) if (Math.abs(p[0]) > X - 1.8 || Math.abs(p[2]) > Z - 1.8) return null; const l2 = Math.min(lo, ...a.map(p => p[1])), h2 = Math.max(hi, ...a.map(p => p[1])); if (h2 - l2 > HMAX) return null;
    const m0 = a[a.length >> 1]; for (let i = 0; i < P.length - 1; i++) if (Math.hypot(P[i][P[i].length >> 1][0] - m0[0], P[i][P[i].length >> 1][2] - m0[2]) < 24) for (const u of P[i]) for (const v of a) { const h = (u[0] - v[0]) ** 2 + (u[2] - v[2]) ** 2; if (h < (K.narrow ? 7 : 17) && Math.abs(u[1] - v[1]) < 3) return null; } return { q, a, l2, h2, out: worldPorts(q).find(p => p.dir === 'out') }; };
  const go = (port, k, sinceLift, sinceTurn, last) => {
    if (++tries > 6000) return false; const opts = [];
    const TL = K.narrow ? 'pipebend' : K.X && rnd() < .45 ? 'wbig' : 'wcurve', LF = K.narrow ? 'pipevac' : 'wlift'; if (K.narrow && k === 0) opts.push(['taper']); else if (K.narrow && k === K.n) opts.push(['flare']); else if (k >= K.n) opts.push(['finish']); else { const low = hi - port.p[1] > HMAX - 5.5; if (low) opts.push([LF, { p: 2 }], [LF, { p: 1 }]); if (hi - port.p[1] < HMAX - 2) { const t = [[TL], [TL + '-']].sort(() => rnd() - .5), o = [...K.w].filter(x => x !== last).sort(() => rnd() - .5).slice(0, 3).map(x => [x === 'wess' && rnd() < .5 ? 'wess-' : x]); opts.push(...(sinceTurn > 0 && rnd() < .55 ? [...t, ...o] : [...o, ...t])); } }
    for (const s of opts) { const r = add(s, port); if (!r) continue; const was = [lo, hi]; lo = r.l2; hi = r.h2; list.push(s); P.push(r.a); if (s[0] === 'finish' || go(r.out, k + 1, /^wlift|^pipevac/.test(s[0]) ? 0 : sinceLift + 1, /^wcurve|^wbig|^pipebend/.test(s[0]) ? 0 : sinceTurn + 1, s[0].replace('-', ''))) return true; list.pop(); P.pop(); [lo, hi] = was; }
    return false; };
  const s = ['wstart', { n: 8 }], r = add(s, null); if (!r) return null; list.push(s); P.push(r.a); hi = 0; return go(r.out, 0, 0, 1, '') ? list : null;
}
const ids = ['ramune', 'beech', 'steel', 'rubber', 'cateye', 'koi', 'candy', 'moon'], end = Date.now() + 50000; let found = 0, tried = 0;
while (Date.now() < end && found < +want) { const c = build(); tried++; if (!c) continue; const chain = c.map(s => s[1] ? s : s[0]), res = []; let bad = 0; const l = L.lay([{ chain }]);
  const s = new Sim(RAPIER, l.all, ids, (e, b) => { if (e === 'goal') res.push(s.time); if (e === 'rescue') bad++; }, .43, { long: true, secs: 0 }); while (s.time < (K.X ? 400 : 180) && s.goals < 8) s.step(); s.free();
  const ok = res[0] > K.t[0] && res[0] < K.t[1] && res.length === 8; console.log(ok ? 'GOOD' : 'no', kind, 'first', res[0]?.toFixed(0), 'last', res.at(-1)?.toFixed(0), 'home', res.length, 'lifts', c.filter(x => x[0] === 'wlift').length, 'pieces', c.length, 'rescued', bad, 'size', l.size.map(x => x.toFixed(0)).join('x'), ok ? JSON.stringify(chain) : chain.length); if (ok) found++; }
console.log(kind, 'built from', tried, 'tries');
