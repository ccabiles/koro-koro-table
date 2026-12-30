import RAPIER from '@dimforge/rapier3d-compat';
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export function resolve(s,c,n){ if(s==='rounded-box') return n('${new URL('../vendor/RoundedBoxGeometry.js', import.meta.url)}',c); return n(s,c);}`));
await RAPIER.init();
const { PARTS, attach, worldPorts, portsOf } = await import('../js/parts.js');
const { Sim, DT } = await import('../js/sim.js');
const only = process.argv.slice(2);
const chain = types => { const L = []; let port; for (const t of types) { const [id, o = {}, out = 0] = [].concat(t); const q = { t: id, m: 1, x: 0, y: 20, z: 0, r: 0, ...o }; if (port) attach(q, portsOf(q).ports.findIndex(p => p.dir === 'in'), port); L.push(q); port = worldPorts(q).filter(p => p.dir === 'out')[out]; } return L; };
export { chain };
const feeds = { slow: ['start', 'straight'], fast: ['start', 'slide'] };
for (const id of Object.keys(PARTS)) {
  const d = PARTS[id]; if (only.length && !only.includes(id)) continue; if (d.cat === 'prop' || d.loose || ['start', 'goal', 'wstart', 'finish', 'catch', 'dispenser', 'gate'].includes(id)) continue;
  const wide = d.cat === 'wide' && id !== 'flare', kit = portsOf({ t: id }).ports, outs = kit.filter(p => p.dir === 'out');
  for (const [nm, feed] of wide ? [['w', [['wstart', { n: 8 }]]], ['wfast', [['wstart', { n: 8 }], 'wramp', 'wramp']]] : Object.entries(feeds)) for (const m of nm === 'slow' ? [1, -1] : [1]) {
    const k = outs[0].k, tail = k === 'w' ? ['finish'] : k === 'a' ? ['catch', 'goal'] : ['goal'];
    const L = chain([...feed, [id, { m }], ...tail]); const minY = Math.min(...L.map(q => q.y + portsOf(q).minY)); L.forEach(q => q.y -= minY - .05);
    let hits = [], maxv = 0; const s = new Sim(RAPIER, L, ['ramune', 'steel', 'beech', 'rubber'], (e, d) => { if (e === 'goal') hits.push(+s.time.toFixed(1)); }, .3, wide);
    const n = s.balls.filter(b => b.start).length; while (s.time < 40 && !(s.goals >= n) && !s.settled(3)) s.step();
    const b = s.balls.filter(b => !b.goal && !b.waiting && !b.done).slice(0, 3).map(b => [b.type, s.toL(s.pieces[feed.length], b.p).map(x => +x.toFixed(2)).join(',')].join('@'));
    console.log((hits.length ? 'ok  ' : 'FAIL'), id, nm, 'm' + m, 'goals', hits.length + '/' + n, hits.join(' '), 'in v' , s.balls[0].max.toFixed(1), hits.length < n || !hits.length ? 'left: ' + b.join(' ') : '');
    s.free();
  }
}
if (only.includes('books')) { const L = chain(['start', 'straight', 'books', 'goal']); L.forEach(q => q.y = q.y - 10); const s = new Sim(RAPIER, L, ['ramune']); for (let i = 0; i < 1500; i++) { s.step(); if (i % 120 === 0) console.log(s.time.toFixed(1), s.toL(s.pieces[2], s.balls[0].p).map(x => x.toFixed(2)).join(), [0, 1, 2, 3, 4, 5, 6].map(k => s.pieces[2].api.tilt('d' + k).toFixed(2)).join(' ')); } }
