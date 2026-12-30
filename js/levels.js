// Stages, race courses and ready-made machines, written as chains: each part joins the one before it.
// '?part' marks a part that is missing, which the player has to find. A trailing '-' flips a part.
import { attach, portsOf, worldPorts } from './parts.js';

const read = s => { const [t, o, ...kids] = Array.isArray(s) ? s : [s], gap = t[0] === '?', flip = t.endsWith('-'); return { q: { t: t.replace(/[?-]/g, ''), m: flip ? -1 : 1, x: 0, y: 0, z: 0, r: 0, ...o }, gap, kids }; };

/* Turns a chain into placed parts. kids[i] continues from the part's i-th way out. */
function follow(chain, port, out) {
  for (const s of chain) {
    const { q, gap, kids } = read(s);
    if (port) attach(q, portsOf(q).ports.findIndex(p => p.dir === 'in'), port);
    out.push({ q, gap });
    const outs = worldPorts(q).filter(p => p.dir === 'out');
    if (kids.length) { kids.forEach((k, i) => follow(k, outs[i], out)); return; }
    port = outs[0];
  }
}
export function lay(chains) {
  const all = [];
  for (const c of chains) { const out = []; follow(c.chain, null, out); const r = c.r || 0; if (r) for (const { q } of out) { const x = q.x, z = q.z; q.x = x * Math.cos(r) + z * Math.sin(r); q.z = -x * Math.sin(r) + z * Math.cos(r); q.r += r; }
    const lo = Math.min(...out.map(({ q }) => q.y + portsOf(q).minY)), base = (c.y || 0) + .06; for (const { q } of out) { q.x += c.x || 0; q.z += c.z || 0; q.y += base - lo; } all.push(...out); }
  // centre on the table
  const pts = all.flatMap(({ q }) => portsOf(q).lines.flat().concat(portsOf(q).ports.map(p => p.p)).map(p => { const c = Math.cos(q.r), s = Math.sin(q.r); return [q.x + p[0] * c + p[2] * s, q.z - p[0] * s + p[2] * c]; }));
  const mid = k => (Math.min(...pts.map(p => p[k])) + Math.max(...pts.map(p => p[k]))) / 2, mx = mid(0), mz = mid(1);
  for (const { q } of all) { q.x -= mx; q.z -= mz; }
  return { all: all.map(a => a.q), fixed: all.filter(a => !a.gap).map(a => a.q), gaps: all.filter(a => a.gap).map(a => a.q), size: [Math.max(...pts.map(p => Math.abs(p[0] - mx))), Math.max(...pts.map(p => Math.abs(p[1] - mz)))] };
}

const st = (name, teach, text, chains, tray, o = {}) => ({ name, teach, text, chains: Array.isArray(chains[0]) || typeof chains[0] === 'string' ? [{ chain: chains }] : chains, tray, need: 1, ...o });
export const GROUPS = [['Easy', 'Closing gaps'], ['Medium', 'Contraptions'], ['Tricky', 'Height, paths and signals'], ['Master', 'Whole machines'], ['Expert', 'Strange machinery'], ['Legend', 'Everything at once'], ['Pipeworks', 'Clear all the way']];
export const STAGES = [
  st('First roll', ['straight'], 'There is a hole in the track. Tap the part below, then tap the glowing ring.', ['start', '?straight', 'goal'], ['straight']),
  st('Round the corner', ['curve'], 'Turns can go either way. Flip the part if it points the wrong way.', ['start', 'straight', '?curve-', 'straight', 'goal'], ['curve', 'straight']),
  st('Downhill', ['ramp', 'ess'], 'Two gaps. A ramp loses height, an S-bend steps sideways.', ['start', '?ramp', 'curve', '?ess', 'goal'], ['ess', 'ramp', 'straight']),
  st('Upside down', ['slide', 'loop'], 'The loop only works at speed. How much of a drop does it need?', ['start', '?slide', 'loop', 'curve', 'straight', 'goal'], ['ramp', 'slide', 'long']),

  st('Falling row', ['domino'], 'The marble that sets off is not always the marble that arrives.', ['start', 'curve', '?domino', 'curve', '?ramp', 'goal'], ['domino', 'ramp', 'long', 'straight']),
  st('Down the drain', ['funnel', 'curve'], 'Let it circle. The way out is a long way below the way in.', ['start', '?curve', '?funnel', 'ess', 'goal'], ['funnel', 'curve', 'chimney', 'bend']),
  st('Mind the gap', ['cannon', 'catch'], 'The tray is already set. Give the cannon the right power.', ['start', '?cannon', 'catch', '?curve-', 'goal'].map(s => s === '?cannon' ? ['?cannon', { p: 1 }] : s), ['cannon', 'curve', 'ramp']),
  st('Heavy goods', ['truck', 'xylo'], 'A lift to the stairs, then a tune on the way down.', ['start', '?truck', 'curve', '?xylo', 'goal'], ['xylo', 'truck', 'long', 'slide']),

  st('Going up', ['elevator', 'loop'], 'Climb first, then spend the height.', ['start', ['?elevator', { p: 1 }], 'curve', '?slide', 'loop', 'curve', 'goal'], ['elevator', 'slide', 'ramp', 'helix']),
  st('Turn and turn about', ['split'], 'Two marbles, two cups. Both flags have to go up.', [['start', { n: 2 }], ['?split', {}, ['curve-', '?straight', 'goal'], ['curve', '?ramp', 'goal']]], ['split', 'ramp', 'straight', 'join'], { need: 2 }),
  st('Pull the string', ['button', 'dispenser'], 'A button wakes everything of its own colour. Blue is waiting.', [{ chain: ['start', ['?button', { c: 1 }], 'straight', 'goal'] }, { chain: [['dispenser', { c: 1 }], '?ramp', 'curve', 'goal'], z: 7 }], ['button', 'ramp', 'gate'], { need: 2 }),
  st('Counterweight', ['pulley', 'taiko'], 'What goes down pulls something up.', ['start', '?pulley', 'curve', '?taiko', '?curve', 'goal'], ['taiko', 'curve', 'pulley', 'elevator', 'chimney']),

  st('Leap of faith', ['jump', 'helix'], 'Build up speed, clear the gap, then take the scenic route down.', ['start', '?slide', '?jump', 'curve', '?helix', 'goal'], ['jump', 'helix', 'ramp', 'slide', 'funnel']),
  st('Up the stairs', ['dominoclimb', 'seesaw', 'train'], 'Three ways to gain height, each stranger than the last.', ['start', '?dominoclimb', 'curve', '?seesaw', 'catch', 'curve', '?train', 'goal'], ['train', 'seesaw', 'dominoclimb', 'belt', 'elevator']),
  st('Sky mail', ['wheel', 'pegs', 'plane'], 'By wheel, by pin and by paper plane.', ['start', '?wheel', '?pegs', 'curve-', '?plane', '?curve-', 'goal'], ['plane', 'pegs', 'curve', 'wheel', 'xylo', 'cannon']),
  st('The grand machine', ['books', 'belt'], 'Seven missing parts. Read the gaps before you fill them.', ['start', ['?elevator', { p: 2 }], 'curve', '?slide', '?loop', '?curve', '?funnel', '?books', 'curve', '?belt', 'goal'], ['funnel', 'loop', 'books', 'slide', 'belt', 'curve', 'elevator', 'chimney', 'jump']),

  st('Balloon post', ['uturn', 'balloon'], 'Turn it round, then send it up.', ['start', '?uturn', '?balloon', 'curve-', 'straight', 'goal'], ['balloon', 'uturn', 'curve', 'plane']),
  st('Garden party', ['mallet', 'slalom', 'chimes'], 'A firm knock round the corner, and music on the way.', ['start', '?mallet', '?chimes', '?slalom', 'goal'], ['slalom', 'chimes', 'mallet', 'wave', 'ess']),
  st('Frog pond', ['frog', 'ferry'], 'Two ways to cross water without getting wet.', ['start', '?frog', 'curve', '?ferry', 'curve', '?wave', 'goal'], ['ferry', 'wave', 'frog', 'truck', 'slalom']),
  st('Heavy or light', ['sorter'], 'One marble is steel and one is wood. Only the right switch gets both home.', [['start', { n: 2 }], ['?sorter', {}, ['curve-', '?wave', 'goal'], ['curve', '?ramp', 'goal']]], ['sorter', 'ramp', 'wave', 'straight'], { need: 2, marbles: ['beech', 'steel'] }),

  st('Harbour works', ['cradle', 'crane', 'doubleloop'], 'Knock, lift, drop, then twice over the top.', ['start', '?cradle', 'curve', '?crane', '?slide', '?doubleloop', 'goal'], ['doubleloop', 'crane', 'slide', 'cradle', 'loop', 'ramp']),
  st('Fork in the row', ['dominofork', 'screw'], 'One marble goes in. Two have to come home.', ['start', ['?dominofork', {}, ['curve-', ['?screw', { p: 0 }], 'goal'], ['curve', '?slalom', 'goal']]], ['screw', 'dominofork', 'slalom', 'domino', 'elevator'], { need: 2 }),
  st('Countdown', ['sandglass', 'rocket', 'trampoline'], 'Wait for it.', ['start', '?sandglass', '?rocket', 'catch', 'curve', '?trampoline', 'catch', 'goal'], ['trampoline', 'rocket', 'sandglass', 'gate', 'cannon']),
  st('The impossible machine', ['pinwheel'], 'Nine missing parts, and nobody to tell you the order.', ['start', ['?screw', { p: 2 }], 'curve', '?slide', '?doubleloop', '?curve', '?ferry', '?cradle', 'curve', '?rocket', 'catch', '?curve', '?frog', '?pinwheel', 'goal'], ['frog', 'ferry', 'pinwheel', 'rocket', 'curve', 'curve', 'screw', 'doubleloop', 'slide', 'cradle', 'wheel', 'balloon']),

  st('See-through', ['pipe', 'pipebend'], 'Pipes join on like any other track.', ['start', '?pipe', '?pipebend', 'pipeess', 'goal'], ['pipebend', 'pipe', 'straight']),
  st('Mind the drop', ['pipedrop', 'pipedip'], 'Down is easy. What gives the marble enough go to come up again?', ['start', '?pipedrop', 'pipebend', '?pipedip', 'goal'], ['pipedip', 'pipedrop', 'pipelong']),
  st('Suction', ['pipevac', 'pipecoil', 'pipeloop'], 'Up with air, down with gravity, round with speed.', ['start', ['?pipevac', { p: 1 }], '?pipecoil', 'pipebend', '?piperamp', '?pipeloop', 'goal'], ['pipeloop', 'piperamp', 'pipecoil', 'pipevac', 'elevator']),
  st('Post office', ['pipefork', 'pipeknot'], 'Two marbles, two pipes, two cups.', [['start', { n: 2 }], ['?pipefork', {}, ['curve-', '?pipeknot', 'goal'], ['curve', ['?pipevac', { p: 0 }], 'pipebend', 'goal']]], ['pipevac', 'pipeknot', 'pipefork', 'split', 'pipedrop'], { need: 2 }),
];

export const COURSES = [
  { id: 'dash', name: 'Kitchen dash', text: 'Short, bumpy and close.', chain: [['wstart', { n: 8 }], 'wstraight', 'wcurve', 'wbumps', 'wcurve', 'wisland', 'finish'] },
  { id: 'pins', name: 'Pin storm', text: 'Anyone can win this one.', chain: [['wstart', { n: 8 }], 'wramp', 'wpegs', 'wcurve', 'wspin', 'wcurve', 'wpegs', 'wbumps', 'finish'] },
  { id: 'tour', name: 'Grand tour', text: 'Through the squeeze, round the vortex, home on the wide lane.', chain: [['wstart', { n: 8 }], 'wisland', 'wcurve', 'taper', 'funnel', 'flare', 'wcurve', 'wspin', 'wbumps', 'finish'] },
  { id: 'tower', name: 'Down the tower', text: 'Single file down the spiral, then a sprint.', chain: [['wstart', { n: 8 }], 'taper', 'helix', 'flare', 'wcurve', 'wramp', 'wcurve', 'wpegs', 'wbumps', 'finish'] },
  { id: 'pinball', name: 'Pinball alley', text: 'Rubber posts, ripples and no mercy.', chain: [['wstart', { n: 8 }], 'wramp', 'wbumper', 'wcurve', 'wtunnel', 'wbumper', 'wcurve', 'wspin', 'finish'] },
  { id: 'ski', name: 'Ski run', text: 'Straight down the mountain, very fast.', chain: [['wstart', { n: 8 }], 'wess', 'wslide', 'wcurve', 'wisland', 'wcurve', 'wslide', 'wbumps', 'finish'] },
  // one-way courses: no laps, just a very long track
  { id: 'marathon', long: 'About 1¼ minutes', pic: 'wess', name: 'Table marathon', text: 'Bumps, pins and tunnels, with three climbs.', chain: [["wstart",{"n":8}],"wbumps","wcurve","wbumps","wcurve","wisland","wstraight","wcurve","wpegs","wcurve-","wcurve-","wess","wcurve-",["wlift",{"p":2}],"wcurve-","wspin","wstraight","wcurve","wtunnel","wcurve","wess","wcurve-","wcurve-","wpegs","wcurve-","wbumper","wess",["wlift",{"p":1}],"wspin","wcurve-",["wlift",{"p":2}],"wcurve-","wcurve-","wpegs","wstraight","wcurve","finish"] },
  { id: 'pipeline', long: 'About 1¼ minutes', table: [90, 62], pic: 'pipecoil', name: 'Clear pipeline', text: 'Single file through pipes, coils and four vacuums.', chain: [["wstart",{"n":8}],"taper","pipeknot","pipebend","pinwheel","helix","pipebend-","long","pipebend-","slalom","pipebend",["pipevac",{"p":2}],"pipeess","pipebend","chimes","pipebend-","pipeknot","pipebend-","pipelong","pipebend-","pipedip","pipebend-","helix","pipebend-",["pipevac",{"p":2}],"pipebend-","pipebend-","pipeess","pipedip","pipebend-","wave","chimes","pipebend","pipebend-","slalom","pipebend","pinwheel","pipeess","pipebend",["pipevac",{"p":2}],"pipeess","pipebend-","chimes","pinwheel","pipebend-","pipecoil","pipebend-","pipedip","pipebend","pipebend","wave","long",["pipevac",{"p":2}],"pipeess","pipebend","xylo","pipebend","flare","finish"] },
  { id: 'cross', long: 'About 1¼ minutes', pic: 'wtunnel', name: 'Cross-country', text: 'Tunnels, islands, bumpers and three climbs.', chain: [["wstart",{"n":8}],"wpegs","wcurve","wisland","wcurve","wbumps","wcurve","wtunnel","wcurve","wstraight","wcurve","wtunnel","wcurve","wtunnel",["wlift",{"p":2}],"wbumper","wcurve","wisland","wcurve","wess-","wcurve","wtunnel","wpegs","wcurve-",["wlift",{"p":1}],"wstraight","wcurve-","wbumper","wtunnel","wcurve-","wbumper",["wlift",{"p":2}],"wcurve-","wspin","wpegs","wcurve","wcurve","wbumper","wramp","finish"] },
  { id: 'climb', long: 'About 1½ minutes', pic: 'wlift', name: 'Four climbs', text: 'Up and down four times. Leads never last.', chain: [["wstart",{"n":8}],"wbumps","wcurve","wspin","wcurve","wspin","wcurve","wisland","wcurve","wpegs","wcurve","wbumps","wcurve","wbumps",["wlift",{"p":2}],"wbumps","wbumper","wcurve","wisland","wcurve","wess","wcurve-","wcurve-","wstraight","wcurve-",["wlift",{"p":2}],"wcurve-","wspin","wbumps","wbumper","wcurve-","wess-","wstraight","wcurve-",["wlift",{"p":2}],"wbumps","wcurve-","wcurve-","wess-","wisland","wcurve","wcurve","wcurve-","wcurve","wbumps","wcurve","wcurve",["wlift",{"p":2}],"wisland","wstraight","wisland","wcurve-","wisland","wcurve-","wisland","finish"] },
  { id: 'endless', long: 'About 1½ minutes', pic: 'wisland', name: 'The endless road', text: 'Four climbs with hardly a straight line in it.', chain: [["wstart",{"n":8}],"wcurve-","wcurve-","wtunnel","wcurve-","wstraight","wcurve","wcurve","wbumps","wcurve","wpegs","wbumper",["wlift",{"p":2}],"wcurve","wstraight","wbumps","wcurve","wisland","wcurve","wbumper","wcurve-","wtunnel","wcurve-","wisland","wcurve-","wisland","wspin",["wlift",{"p":1}],"wcurve-","wisland","wspin","wcurve-","wstraight","wbumps","wcurve-",["wlift",{"p":2}],"wcurve","wbumps","wpegs","wcurve","wbumper","wtunnel","wcurve","wbumper",["wlift",{"p":2}],"wspin","wcurve","wtunnel","wcurve","wpegs","wstraight","wcurve","wcurve-","wcurve-","wbumps","finish"] },
  { id: 'rally', long: 'About 2 minutes', table: [120, 84], pic: 'wbig', name: 'Big table rally', text: 'The table pulls out to twice the size each way. Six climbs.', chain: [["wstart",{"n":8}],"wcurve-","wbumps","wcurve","wlong","wcurve","wbumps","wcurve","wpegs","wbig","wisland","wlong","wbig-",["wlift",{"p":2}],"wlong","wisland","wess","wbig-","wtunnel","wlong","wcurve","wbumps","wcurve-","wbumper","wcurve-",["wlift",{"p":2}],"wbig-","wisland","wbumper","wess-","wisland","wcurve-","wbumps","wisland","wcurve-",["wlift",{"p":2}],"wtunnel","wisland","wcurve-","wtunnel","wcurve-","wcurve","wtunnel",["wlift",{"p":2}],"wpegs","wisland","wcurve","wbig-","wbumps","wspin","wbig-","wisland","wcurve-",["wlift",{"p":1}],"wcurve","wlong","wisland","wbig-","wisland","wbig-",["wlift",{"p":2}],"wcurve-","wtunnel","wcurve-","wtunnel","wcurve-","wcurve-","finish"] },
  { id: 'haul', long: 'About 3 minutes', table: [120, 84], pic: 'wlong', name: 'The long haul', text: 'Over, under and round again on the big table.', chain: [["wstart",{"n":8}],"wbig-","wspin","wcurve-","wbumps","wbig","wcurve-","wisland","wcurve-","wess","wcurve-",["wlift",{"p":2}],"wbig-","wbig","wisland","wbig","wess","wcurve-","wspin","wlong","wess-",["wlift",{"p":2}],"wcurve-","wbumper","wcurve-","wbumper","wbumps","wtunnel","wcurve-",["wlift",{"p":2}],"wcurve-","wtunnel","wlong","wcurve","wlong","wbig","wess-","wisland","wbig","wisland",["wlift",{"p":2}],"wcurve-","wbig-","wlong","wtunnel","wcurve","wspin","wcurve","wisland","wlong","wtunnel","wbig-",["wlift",{"p":2}],"wcurve-","wtunnel","wbumps","wbig-","wbumps",["wlift",{"p":2}],"wcurve","wtunnel","wisland","wcurve-","wbumper","wtunnel","wcurve-","wbig-","wess-","wcurve",["wlift",{"p":2}],"wspin","wcurve-","wess-","wisland","wcurve","wbig","wisland","wcurve-","wbumps","wcurve","wbumper",["wlift",{"p":2}],"wbig","wisland","wbig-","wlong","wbig-","wpegs","wbig-","finish"] },
  { id: 'odyssey', long: 'About 3½ minutes', table: [120, 84], pic: 'wspin', name: 'Marble odyssey', text: 'More than a hundred parts from start to finish.', chain: [["wstart",{"n":8}],"wisland","wbig","wbig","wbumps","wlong","wbumps","wcurve","wlong","wbig","wisland",["wlift",{"p":2}],"wbumps","wcurve-","wlong","wcurve-","wspin","wbumps","wisland","wcurve-","wisland","wcurve",["wlift",{"p":2}],"wisland","wpegs","wess","wlong","wcurve","wspin","wbumps","wbumper","wcurve",["wlift",{"p":2}],"wbig","wtunnel","wbig-","wisland","wcurve-","wtunnel","wbig",["wlift",{"p":2}],"wpegs","wisland","wcurve","wbumps","wspin","wcurve","wisland","wtunnel",["wlift",{"p":2}],"wcurve-","wbumps","wbig-","wtunnel","wpegs","wtunnel","wcurve-","wtunnel","wbig-","wcurve",["wlift",{"p":1}],"wbig","wcurve","wcurve","wisland","wcurve","wbig-",["wlift",{"p":2}],"wbig-","wbig-","wcurve","wisland","wbig-","wbumper","wspin","wcurve","wbumps","wisland","wcurve",["wlift",{"p":2}],"wtunnel","wcurve","wcurve","wbumps","wcurve","wisland","wcurve","wspin","wcurve","wbig-",["wlift",{"p":2}],"wbig-","wcurve","wtunnel","wbumps","wcurve",["wlift",{"p":2}],"wcurve","wbumper","wbumps","wcurve","wcurve","wtunnel","wbig","wisland","wbumper","wbumps","wcurve",["wlift",{"p":2}],"wcurve","wbumps","wcurve-","wisland","finish"] },
];
export const DEMOS = [
  { id: 'breakfast', name: 'Breakfast machine', chains: [{ chain: [['start', { n: 3 }], ['elevator', { p: 2 }], 'curve', 'slide', 'loop', 'curve', 'funnel', 'xylo', 'goal'] }] },
  { id: 'relay', name: 'Domino relay', chains: [{ chain: ['start', 'domino', 'curve', 'books', 'curve', 'pulley', 'straight', 'dominoturn', 'goal'] }] },
  { id: 'flyers', name: 'Flying post', chains: [{ chain: ['start', 'wheel', 'plane', 'curve-', ['cannon', { p: 1 }], 'catch', 'curve-', 'taiko', 'goal'] }] },
  { id: 'harbour', name: 'Harbour day', chains: [{ chain: ['start', 'cradle', 'curve', 'crane', 'balloon', 'curve', 'ferry', 'curve', 'slide', 'doubleloop', 'curve', 'frog', 'chimes', 'goal'] }] },
];
