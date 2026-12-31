// The game: screens, building, running, racing and saving.
import * as T from 'three';
import { OrbitControls } from 'orbit';
import { RoomEnvironment } from 'room-environment';
import RAPIER from 'rapier';
import { PARTS, CATS, CHANNELS, R, attach, worldPorts, openPorts, portsOf, rot, meets, make, clamp, smooth, returnPipe } from './parts.js';
import { Sim, DT, PACE, TABLE, setTable } from './sim.js';
import { STAGES, GROUPS, COURSES, DEMOS, lay } from './levels.js';
import { MARBLES, MARBLE_IDS } from './marbles.js';
import { materials, PieceView, marbleMesh, room, meshes, PAINTS, pipeMesh, batch } from './look.js';
import * as snd from './sound.js';

const $ = id => document.getElementById(id), body = document.body;
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'text') e.textContent = v; else if (k.startsWith('aria') || k === 'role' || k === 'style') e.setAttribute(k, v); else if (v !== undefined) e[k] = v; } e.append(...kids.filter(k => k != null)); return e; };
const svg = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); for (const [p, c] of [].concat(d).map(x => Array.isArray(x) ? x : [x])) { const e = document.createElementNS(s.namespaceURI, 'path'); e.setAttribute('d', p); if (c) e.setAttribute('class', c); s.append(e); } return s; };
const ICON = { left: 'M5 5v5h5M5.5 10a7.5 7.5 0 1 1-.6 5', right: 'M19 5v5h-5M18.5 10a7.5 7.5 0 1 0 .6 5', near: 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13M15.5 15.5 21 21M10.5 7.7v5.6M7.7 10.5h5.6', far: 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13M15.5 15.5 21 21M7.7 10.5h5.6', undo: 'M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-4', redo: 'M16 5l4 4-4 4M20 9H10a5 5 0 0 0 0 10h4', frame: 'M2 10h20M5 10v9M19 10v9M9 10V6h6v4', follow: [['M12 12m-7 0a7 7 0 1 0 14 0a7 7 0 1 0-14 0M12 2v4M12 18v4M2 12h4M18 12h4'], ['M12 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0', 'on']], sound: [['M4 10v4h4l5 4V6L8 10z'], ['M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11', 'on'], ['M17 10l4 4M21 10l-4 4', 'off']] };
const CORNER = { full: ['Full screen', [['M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', 'off'], ['M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5', 'on']]], music: ['Music', [['M9 18V6l10-2v12'], ['M9 18a2.7 2.7 0 1 1-5.4 0a2.7 2.7 0 1 1 5.4 0M19 16a2.7 2.7 0 1 1-5.4 0a2.7 2.7 0 1 1 5.4 0'], ['M3 3l18 18', 'off']]], sound: ['Sound effects', ICON.sound] };
const STAR = 'M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2 6.3 20.3l1.2-6.4L2.8 9.5l6.4-.8z';
const starRow = n => { const d = el('div', { class: 'stars', role: 'img', 'aria-label': n + ' of 3 stars' }); for (let i = 0; i < 3; i++) { const s = svg(STAR); if (i < n) s.classList.add('got'); d.append(s); } return d; };

/* ---------- saved progress ---------- */
const KEY = 'korokoro-1', save = { stars: {}, owned: ['ramune', 'beech'], bag: ['ramune', 'beech'], racer: 'ramune', wins: 0, courses: [], free: [], wide: false, slots: [], sound: true, music: true };
let cloud = null, cloudTimer = 0;
const mergeSave = d => { if (!d || typeof d !== 'object') return; for (const [k, v] of Object.entries(d.stars || {})) save.stars[k] = clamp(Math.max(save.stars[k] || 0, +v || 0), 0, 3); save.owned = MARBLE_IDS.filter(i => save.owned.includes(i) || (d.owned || []).includes(i)); save.courses = [...new Set([...save.courses, ...(d.courses || [])])]; save.wins = Math.max(save.wins, +d.wins || 0);
  const names = new Set(save.slots.map(s => s.name)); for (const s of d.slots || []) if (s && typeof s.name === 'string' && !names.has(s.name)) { const p = clean(s.p); if (p) save.slots.push({ name: s.name.slice(0, 40), p, ...(s.big ? { big: 1 } : {}) }); } };
function loadLocal() { try { const d = JSON.parse(localStorage.getItem(KEY) || '{}'); mergeSave(d); if (Array.isArray(d.bag)) save.bag = d.bag.filter(i => save.owned.includes(i)); if (!save.bag.length) save.bag = ['ramune']; if (save.owned.includes(d.racer)) save.racer = d.racer; if (d.sound === false) save.sound = false; if (d.music === false) save.music = false; save.free = clean(d.free) || []; save.wide = !!d.wide; } catch { /* nothing saved yet */ } }
function keep() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* private window */ } clearTimeout(cloudTimer); if (cloud) cloudTimer = setTimeout(push, 1500); }
let pushing = false; async function push() { if (pushing) { cloudTimer = setTimeout(push, 1500); return; } pushing = true; try { await cloud.set(JSON.parse(JSON.stringify({ stars: save.stars, owned: save.owned, wins: save.wins, courses: save.courses, slots: save.slots }))); } catch { /* the local copy still stands */ } pushing = false; }
/* Signed-in players keep their progress on every device. */
async function joinCloud() { try { const [db, user] = await Promise.all([window.claude?.use('db'), window.claude?.use('user')]); if (!db || !user) return; const id = await user.id(); if (!id) return; const doc = db.doc('data/users/' + id + '/progress'), s = await doc.get(); if (s.metadata?.fromCache && !s.exists) return; if (s.exists) mergeSave(s.data()); cloud = doc; keep(); if (screen === 'home') showHome(); } catch { /* offline: local only */ } }

/* Accept only parts we know, with sensible numbers. */
function clean(list) {
  if (!Array.isArray(list) || list.length > 600) return null; const out = [];
  for (const q of list) { if (!q || !Object.hasOwn(PARTS, q.t) || ![q.x, q.y, q.z, q.r].every(n => Number.isFinite(n) && Math.abs(n) < 200)) return null; const o = { t: q.t, x: q.x, y: q.y, z: q.z, r: q.r, m: q.m === -1 ? -1 : 1 }; for (const k of ['p', 'c', 'n']) if (Number.isInteger(q[k]) && q[k] >= 0 && q[k] <= 8) o[k] = q[k]; if (q.t === 'flex') { if (!Array.isArray(q.e) || q.e.length !== 4 || !q.e.every(n => Number.isFinite(n) && Math.abs(n) < 80)) return null; o.e = q.e.map(Number); } out.push(o); }
  return out;
}

/* ---------- scene ---------- */
let renderer, scene, camera, controls, rm, screen = 'home', stage = 0, course = null, build = [], hist = [], ahead = [], uid = 1, views = new Map(), hand = null, ghost = null, sel = null, active = null;
let sim = null, ballViews = [], running = false, slow = false, follow = true, runs = 0, hints = 0, won = false, acc = 0, last = 0, cat = 'track', racing = null, shift = 0, demo = 0;
const ray = new T.Raycaster(), P2 = new T.Vector2(), tmp = new T.Vector3(), world = new T.Group(), rings = new T.Group(), strings = new T.Group(), ballG = new T.Group(), fx = new T.Group(); let poles, pads, ghostMat, ringMats;
const calm = matchMedia('(prefers-reduced-motion:reduce)');

function setup() {
  renderer = new T.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.toneMapping = T.NeutralToneMapping; renderer.toneMappingExposure = 1;
  scene = new T.Scene(); camera = new T.PerspectiveCamera(36, 1, .5, 420); camera.position.set(-18, 26, 44);
  controls = new OrbitControls(camera, renderer.domElement); Object.assign(controls, { enableDamping: true, dampingFactor: .09, minDistance: 7, maxDistance: 100, minPolarAngle: .1, maxPolarAngle: 1.4, screenSpacePanning: false, zoomToCursor: true, rotateSpeed: .7, touches: { ONE: T.TOUCH.PAN, TWO: T.TOUCH.DOLLY_ROTATE } });
  controls.addEventListener('start', () => { glide = null; }); renderer.domElement.addEventListener('wheel', () => { glide = null; ownZoom = true; }, { passive: true });
  rm = room(scene, renderer); scene.add(world, rings, strings, ballG, fx); const m = materials();
  poles = new T.InstancedMesh(new T.CylinderGeometry(.13, .16, 1, 12), m.walnut, 700); pads = new T.InstancedMesh(new T.CylinderGeometry(.42, .48, .16, 18), m.wood, 700); for (const p of [poles, pads]) { p.castShadow = p.receiveShadow = true; p.count = 0; p.frustumCulled = false; scene.add(p); }
  ghostMat = new T.MeshStandardMaterial({ color: '#7fb9e8', emissive: '#3f86c0', emissiveIntensity: .35, transparent: true, opacity: .62, depthWrite: false, side: T.DoubleSide });
  const rmat = c => new T.MeshBasicMaterial({ color: c, transparent: true, opacity: .95, depthTest: false }); ringMats = { out: rmat('#e2452f'), in: rmat('#2f7fc0'), on: rmat('#f7c02d') };
  const mood = () => { const t = document.documentElement.dataset.theme; rm.setMood(t ? t === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches); }; mood(); const moodWatch = new MutationObserver(mood); moodWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', mood);
  addEventListener('resize', size); size();
}
function size() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, quality)); renderer.setSize(w, h, false); camera.aspect = w / h; lens(); }
let quality = 2;
function lens() { const w = innerWidth, h = innerHeight; let dx = 0, dy = 0; if (screen === 'home') { if (w > 760) dx = -Math.min(440, w * .46) * .5 - 10; else dy = h * .27; } else if (screen !== 'menu') dy = running ? 0 : 40; camera.setViewOffset(w, h, dx, dy, w, h); camera.updateProjectionMatrix(); }

/* ---------- pictures of parts, for the tray ---------- */
let tr, ts, tc; const pics = new Map(), queue = [];
function shoot(obj, zoom = 1) {
  if (!tr) { tr = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); tr.setSize(208, 140, false); tr.toneMapping = T.NeutralToneMapping; tr.toneMappingExposure = 1.05; ts = new T.Scene(); ts.add(new T.HemisphereLight('#ffffff', '#c9a883', 1.7)); const d = new T.DirectionalLight('#fff1da', 2.6); d.position.set(-3, 6, 5); ts.add(d); ts.environment = new T.PMREMGenerator(tr).fromScene(new RoomEnvironment(), .04).texture; ts.environmentIntensity = .45; tc = new T.PerspectiveCamera(26, 208 / 140, .1, 300); }
  ts.add(obj); const b = new T.Box3().setFromObject(obj), c = b.getCenter(new T.Vector3()), s = b.getBoundingSphere(new T.Sphere()).radius; tc.position.copy(c).add(new T.Vector3(.35, .55, 1).normalize().multiplyScalar(s * 4.1 / zoom)); tc.lookAt(c); tr.render(ts, tc); ts.remove(obj); return tr.domElement.toDataURL();
}
const picOf = k => { if (!pics.has(k)) { let o; if (k[0] === '@') { o = marbleMesh(k.slice(1)); o.rotation.set(.35, -1.75, .25); } else { const v = new PieceView({ t: k, x: 0, y: 0, z: 0, r: 0, m: 1, n: 1 }); o = v.root; if (v.kit.waiting) for (const w of v.kit.waiting) { const b = marbleMesh('ramune'); b.position.set(...w.p); o.add(b); } } pics.set(k, shoot(o, k[0] === '@' ? 1.25 : 1.12)); } return pics.get(k); };
const img = k => { const i = el('img', { alt: '' }); if (pics.has(k)) i.src = pics.get(k); else queue.push([i, k]); return i; };
function drawPics() { const t = performance.now(); while (queue.length && performance.now() - t < 9) { const [i, k] = queue.shift(); if (i.isConnected || queue.length < 90) i.src = picOf(k); } }

/* ---------- build on the table ---------- */
const BIG = [120, 84], snapshot = (b = build) => JSON.stringify({ b, wide: save.wide });
const plain = () => build.map(({ id, locked, ...q }) => q);
const load = (list, locked) => { stopRun(); drop(); select(null); build = list.map(q => ({ ...q, id: uid++, locked: !!locked })); hist = []; ahead = []; active = null; sync(); };
const remember = () => { hist.push(snapshot()); if (hist.length > 120) hist.shift(); ahead = []; };
const changed = () => { if (screen === 'free') { save.free = plain(); keep(); } sync(); hot(); };
function timeTravel(from, to) { if (!from.length || running) return; drop(); to.push(snapshot()); const then = JSON.parse(from.pop()); select(null); if (screen === 'free' && then.wide !== save.wide) { setWide(then.wide); build = then.b; frameTable(); } build = then.b; changed(); snd.play('pick'); }
function sync() {
  const live = new Set(); for (const q of build) { live.add(q.id); let v = views.get(q.id); if (v && v.key !== PieceView.key(q)) { v.dispose(); v = null; } if (!v) { v = new PieceView(q); views.set(q.id, v); world.add(v.root); } v.place(q); }
  for (const [id, v] of views) if (!live.has(id)) { v.dispose(); views.delete(id); }
  world.updateMatrixWorld(true); area = build.length ? bounds() : null; legs(); marks(); threads(); starters(); drawTray(); tools(); if (screen === 'free') $('sub').textContent = build.length + (build.length === 1 ? ' part' : ' parts'); $('undo').disabled = !hist.length; $('redo').disabled = !ahead.length;
}
const onTable = (x, z) => Math.abs(x) < TABLE.w / 2 && Math.abs(z) < TABLE.d / 2;
/* Wooden legs from every track down to whatever is underneath, stepping aside for tracks below. */
function legs() {
  const props = [], tracks = []; for (const q of build) (PARTS[q.t].prop ? props : tracks).push(views.get(q.id).root); let n = 0; const M4 = new T.Matrix4(), down = new T.Vector3(0, -1, 0), O = new T.Vector3();
  for (const q of build) for (const group of views.get(q.id).kit.feet) {
    let best = null; for (const f of group) { const r = rot(f, q.r || 0), x = q.x + r[0], y = q.y + r[1], z = q.z + r[2]; let g = onTable(x, z) && y > -.3 ? 0 : TABLE.floor; ray.set(O.set(x, y - .02, z), down); ray.far = y - g + .1; const h = ray.intersectObjects(props, true)[0]; if (h) g = h.point.y; if (y - g < .08) { best = { x, z, y, g: y }; break; } ray.far = y - g; const t = ray.intersectObjects(tracks, true).find(i => i.distance > .12); const c = { x, z, y, g: t ? t.point.y : g }; if (!best || (best.blocked && !t)) best = { ...c, blocked: !!t }; if (!t) break; }
    if (!best || best.y - best.g < .08 || n >= 700) continue; const H = best.y - best.g; poles.setMatrixAt(n, M4.makeScale(1, H, 1).setPosition(best.x, best.g + H / 2, best.z)); pads.setMatrixAt(n, M4.makeScale(1, 1, 1).setPosition(best.x, best.g + .08, best.z)); n++;
  }
  ray.far = Infinity; for (const p of [poles, pads]) { p.count = n; p.instanceMatrix.needsUpdate = true; }
}
let open = [];
const ringGeo = new T.TorusGeometry(.72, .09, 10, 36), coneGeo = new T.ConeGeometry(.24, .5, 14);
function marks() {
  open = running || !['stage', 'free'].includes(screen) ? [] : openPorts(build); rings.clear();
  for (const p of open) { if (hand && !hand.flex && !fits(p).length) continue; const g = new T.Group(), out = p.dir === 'out', on = active && active.piece === p.piece.id && active.i === p.i, mt = on ? ringMats.on : ringMats[p.dir], a = new T.Mesh(ringGeo, mt), c = new T.Mesh(coneGeo, mt); a.rotation.y = Math.PI / 2; a.position.y = .35; if (p.k !== 'n') a.scale.set(2.1, 1, 1); c.rotation.z = -Math.PI / 2; c.position.set(out ? .75 : -.75, .35, 0); g.add(a, c); g.position.set(...p.p); g.rotation.y = p.yaw; g.renderOrder = a.renderOrder = c.renderOrder = 9; g.userData.port = p; rings.add(g); }
}
/* Coloured strings from each button to what it wakes. */
function threads() { strings.clear(); const at = q => { const v = views.get(q.id); return v.root.localToWorld(new T.Vector3(...v.kit.anchor)); }, m = materials(); for (const b of build) if (b.t === 'button') for (const g of build) if ((g.t === 'gate' || g.t === 'dispenser') && (g.c || 0) === (b.c || 0)) { const A = at(b), B = at(g), C = A.clone().lerp(B, .5); C.y += Math.min(2, A.distanceTo(B) * .1); strings.add(new T.Mesh(new T.TubeGeometry(new T.QuadraticBezierCurve3(A, C, B), 28, .035, 6), m[CHANNELS[b.c || 0]])); } }
/* Marbles sitting ready while you build. */
function starters() { ballG.clear(); ballViews = []; let n = 0; for (const q of build) { const v = views.get(q.id), put = p => { const b = marbleMesh(bagAt(n++)); b.position.copy(v.root.localToWorld(tmp.set(p[0], p[1], p[2] * (q.m || 1)))); ballG.add(b); }; (v.kit.grid || []).slice(0, q.n || 1).forEach(put); (v.kit.waiting || []).forEach(w => put(w.p)); } }
const bag = () => racing ? racing.field : screen === 'stage' && STAGES[stage].marbles || save.bag, bagAt = i => bag()[i % bag().length];

/* ---------- the part in your hand ---------- */
const fits = port => hand ? portsOf(hand.q).ports.map((p, i) => ({ ...p, i })).filter(p => p.dir !== port.dir && p.k === port.k).map(p => p.i) : [];
const left = t => STAGES[stage].tray.filter(x => x === t).length - build.filter(q => !q.locked && q.t === t).length - (hand && hand.q && hand.q.t === t ? 1 : 0);
function pick(t) {
  if (running) return; if (hand && hand.q?.t === t && hand.at) return put(); drop(); if (screen === 'stage' && left(t) < 1) return; select(null); snd.play('pick');
  if (PARTS[t].flex) { hand = { flex: true, from: null }; say('Tap the open end where the bendy track should begin.'); drawTray(); marks(); tools(); return; }
  hand = { q: { t, x: 0, y: 0, z: 0, r: 0, m: 1, ...(PARTS[t].count ? { n: PARTS[t].count === 8 ? 8 : 1 } : {}) }, alt: 0, lift: 0, at: null };
  const ports = openPorts(build).filter(p => fits(p).length), a = ports.find(p => active && p.piece.id === active.piece && p.i === active.i) || ports.findLast(p => p.dir === 'out') || ports.at(-1);
  if (a) { snap(a); peek({ x: a.p[0], y: a.p[1], z: a.p[2] }); } else if (screen === 'free') { free({ x: controls.target.x, y: 0, z: controls.target.z }); } else say('This part does not fit any open end right now.');
  drawTray(); marks(); tools();
}
function snap(port) { const f = fits(port); if (!f.length) return false; hand.at = { piece: port.piece.id, i: port.i }; hand.port = port; attach(hand.q, f[hand.alt % f.length], port); show(); return true; }
function free(pt) { hand.port = null; hand.at = 'free'; const g = PARTS[hand.q.t].loose ? .25 : .5; Object.assign(hand.q, { x: Math.round(pt.x / g) * g, z: Math.round(pt.z / g) * g, y: pt.y - portsOf(hand.q).minY + hand.lift + (PARTS[hand.q.t].prop || PARTS[hand.q.t].loose ? -.01 : .05) }); hand.pt = pt; show(); }
function show() { if (ghost && ghost.key !== PieceView.key(hand.q)) { ghost.dispose(); ghost = null; } if (!ghost) { ghost = new PieceView(hand.q, ghostMat); scene.add(ghost.root); } ghost.place(hand.q); }
function drop() { if (ghost) { ghost.dispose(); ghost = null; } if (hand?.was) { build = hand.was; hand = null; sync(); } hand = null; }
function put() {
  if (!hand || hand.flex || !hand.at) return; const q = { ...hand.q, id: uid++, locked: false }, was = hand.was; hand.was = null; const base = was || build.slice(); if (was) { hist.push(snapshot(was)); ahead = []; } else { build = base; remember(); }
  build = build.filter(o => o.id !== hand.moving); build.push(q); ghost?.dispose(); ghost = null; hand = null; const nx = openPorts(build).find(p => p.piece === q && p.dir === 'out'); active = nx ? { piece: q.id, i: nx.i } : null; snd.play('put', .7); hush(); changed(); if (nx) peek({ x: nx.p[0], y: nx.p[1], z: nx.p[2] }); if (screen === 'free' || PARTS[q.t].power || PARTS[q.t].colour) select(q.id);
}
function select(id) { if (sel && views.get(sel)) tint(views.get(sel), false); sel = id; if (id && views.get(id)) tint(views.get(id), true); tools(); }
function tint(v, on) { v.root.traverse(o => { if (!o.isMesh) return; if (on && !o.userData.m) { o.userData.m = o.material; o.material = o.material.clone(); if (o.material.emissive) { o.material.emissive.set('#f0a020'); o.material.emissiveIntensity = .28; } } else if (!on && o.userData.m) { o.material.dispose(); o.material = o.userData.m; o.userData.m = null; } }); }
function edit(fn) { const q = hand?.q || build.find(b => b.id === sel); if (!q || q.locked) return; if (hand) { fn(q); hand.port ? snap(hand.port) : hand.pt && free(hand.pt); tools(); } else { remember(); fn(q); const id = sel; tint(views.get(id), false); sel = null; changed(); select(id); } snd.play('pick', .4); }
/* Where a placed part is held on to: the neighbour it is joined to, so flipping keeps the joint. */
function joint(q) { const others = build.filter(b => b !== q).flatMap(worldPorts); for (const p of worldPorts(q)) { const o = others.find(o => meets(p, o)); if (o) return [p.i, o]; } return null; }
const flip = () => edit(q => { const j = hand ? null : joint(q); q.m = -(q.m || 1); if (j) attach(q, j[0], j[1]); });
const turn = () => { if (hand?.port) { hand.alt++; snap(hand.port); return; } edit(q => { const f = portsOf(q).ports.length, j = !hand && f && joint(q); if (j) { const next = (j[0] + 1) % f; if (portsOf(q).ports[next].dir !== j[1].dir && portsOf(q).ports[next].k === j[1].k) { attach(q, next, j[1]); return; } } q.r = (q.r || 0) - Math.PI / 4; }); };
const raise = d => { if (hand) { hand.lift += d; if (!hand.port && hand.pt) free(hand.pt); } else edit(q => { q.y += d; }); };
function pickUp(id) { const q = build.find(b => b.id === id); if (!q || q.locked) return; select(null); hand = { q: { ...q }, alt: 0, lift: 0, at: 'free', moving: id, was: build.slice() }; delete hand.q.id; delete hand.q.locked; if (q.t === 'flex') { hand.was = null; hand = null; return; } build = build.filter(b => b !== q); sync(); show(); hand.pt = { x: q.x, y: 0, z: q.z }; marks(); tools(); }
function remove(id = sel) { const q = build.find(b => b.id === id); if (hand) { const m = hand.moving; if (m) { hist.push(snapshot(hand.was)); ahead = []; hand.was = null; } drop(); changed(); return; } if (!q || q.locked) return; remember(); const j = joint(q); build = build.filter(b => b !== q); active = j ? { piece: j[1].piece.id, i: j[1].i } : null; sel = null; snd.play('pick'); changed(); }
function copy() { const q = build.find(b => b.id === sel); if (!q || q.t === 'flex') return; const { id, locked, ...o } = q; select(null); pick(o.t); hand.q = { ...hand.q, p: o.p, c: o.c, n: o.n, m: o.m }; if (hand.port) snap(hand.port); else show(); tools(); }
function flexTap(p) { if (!p) return say('Tap one of the glowing rings.'); if (p.k !== 'n') return say('Bendy track only joins single tracks. Use a Squeeze or Fan out part here.'); if (!hand.from) { hand.from = p; active = { piece: p.piece.id, i: p.i }; marks(); return say('Now tap the end it should reach.'); }
  let a = hand.from, b = p; if (a.dir === b.dir) return say('Pick one way out (red) and one way in (blue).'); if (a.dir === 'in') [a, b] = [b, a]; const d = rot([b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]], -a.yaw), far = Math.hypot(d[0], d[2]); if (far < 1.5) return say('Those two ends are too close together.'); if (far > 34) return say('That is too far for one bendy track.');
  remember(); build.push({ t: 'flex', id: uid++, x: a.p[0], y: a.p[1], z: a.p[2], r: a.yaw, m: 1, e: [...d, b.yaw - a.yaw] }); hand = null; active = null; snd.play('put'); changed(); say(d[1] > -.3 ? 'Joined, but it hardly slopes. The marble may stop.' : 'Joined.', 3); }

/* ---------- pointer and keys ---------- */
const ndc = e => P2.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
function nearPort(e, reach = 64) { let best = null, d0 = reach; for (const g of rings.children) { const p = g.userData.port; tmp.set(p.p[0], p.p[1] + .35, p.p[2]).project(camera); if (tmp.z > 1) continue; const d = Math.hypot((tmp.x + 1) / 2 * innerWidth - e.clientX, (1 - tmp.y) / 2 * innerHeight - e.clientY); if (d < d0) { d0 = d; best = p; } } return best; }
function ground(e) { ray.setFromCamera(ndc(e), camera); const s = [rm.table, rm.floor]; for (const q of build) if (PARTS[q.t].prop) s.push(views.get(q.id).root); const h = ray.intersectObjects(s, true)[0]; return h && (h.face.normal.y > .5 || h.object === rm.floor) ? h.point : h ? h.point : null; }
function hitPart(e) { ray.setFromCamera(ndc(e), camera); const h = ray.intersectObjects([...views.values()].map(v => v.root), true)[0]; return h ? h.object.userData.view.q : null; }
function aim(e) { if (!hand || hand.flex) return; const p = nearPort(e); if (p && fits(p).length) { snap(p); return true; } if (screen === 'free') { const g = ground(e); if (g) { free(g); return true; } } return false; }
let press = null;
function pointers() {
  const c = renderer.domElement; c.addEventListener('pointerdown', e => { snd.wake(); if (e.button) return; press = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false }; if (screen === 'free' && !running && !hand && sel) { const q = hitPart(e); if (q && q.id === sel && !q.locked && q.t !== 'flex') { press.grab = q.id; controls.enabled = false; } } }, true);
  addEventListener('pointermove', e => { if (press && press.id === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 11) { press.moved = true; if (press.grab) { pickUp(press.grab); press.grab = 0; press.drag = true; } if (press.card && !press.drag && press.y - e.clientY > 16) { if (!hand || hand.q?.t !== press.card) pick(press.card); press.drag = !!hand && !hand.flex; } }
    if (hand && !running && (press?.drag || (e.pointerType === 'mouse' && e.target === c && !press))) aim(e); });
  const up = e => { if (!press || press.id !== e.pointerId) return; const p = press; press = null; controls.enabled = true; if (p.drag) { const over = document.elementFromPoint(e.clientX, e.clientY) === c; if (e.type === 'pointerup' && over && aim(e)) put(); return; } if (!p.moved && !p.card && e.type === 'pointerup') tap(e); }; addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
/* A tap that is not for building goes there. While marbles roll, a tap on one follows it. */
const spot = e => { ray.setFromCamera(ndc(e), camera); const h = ray.intersectObjects([...views.values()].map(v => v.root), true)[0]; return h ? h.point : ground(e); };
function hitBall(e) { let best = null, d0 = 48; for (const b of sim.balls) { if (b.goal || b.done || b.lost) continue; tmp.copy(ballViews[b.id].position).project(camera); if (tmp.z > 1) continue; const d = Math.hypot((tmp.x + 1) / 2 * innerWidth - e.clientX, (1 - tmp.y) / 2 * innerHeight - e.clientY); if (d < d0) { d0 = d; best = b.id; } } return best; }
function tap(e) {
  if (running && screen !== 'home') { const b = hitBall(e); if (b !== null) return setFollow(true, b); const p = spot(e); if (p) { setFollow(false); focus(p); } return; }
  if (screen === 'race') { const p = spot(e); if (p) focus(p); return; }
  if (running || !['stage', 'free'].includes(screen)) return; const port = nearPort(e, e.pointerType === 'mouse' ? 40 : 56);
  if (hand?.flex) return flexTap(port); if (hand) { if (aim(e)) put(); else say('Tap a glowing ring to put the part there.', 3); return; }
  const q = hitPart(e); if (port && (!q || q.locked)) { active = { piece: port.piece.id, i: port.i }; select(null); marks(); focus({ x: port.p[0], y: port.p[1], z: port.p[2] }); return; } const at = spot(e); if (at) focus(at); if (q && !q.locked) select(q.id); else { select(null); if (q && screen === 'stage') say('That part is glued down. Only the ones you add can move.', 3); }
}
function keys(e) {
  if (/INPUT|TEXTAREA/.test(e.target.tagName) || !['stage', 'free', 'race'].includes(screen)) return; const k = e.key.toLowerCase(), ctl = e.ctrlKey || e.metaKey; let used = true;
  if (ctl && k === 'z') e.shiftKey ? timeTravel(ahead, hist) : timeTravel(hist, ahead); else if (ctl && k === 'y') timeTravel(ahead, hist); else if (ctl && k === 'd') copy(); else if (ctl) return;
  else if (k === ' ' && !/BUTTON/.test(e.target.tagName)) $('play').click(); else if (k === 'escape') { if (hand) { drop(); marks(); drawTray(); tools(); hush(); } else select(null); } else if (k === 'c') $('follow').click(); else if (MOVES[k]) held.set(k, 1); else if (k === 'home' || k === '0') $('frame').click(); else if (running) return;
  else if (k === 'r') turn(); else if (k === 'f') flip(); else if (k === 'e' && screen === 'free') raise(.5); else if (k === 'q' && screen === 'free') raise(-.5); else if (k === 'enter' && hand) put(); else if (k === 'delete' || k === 'backspace') remove(); else used = false; if (used) e.preventDefault();
}

/* ---------- tray and toolbar ---------- */
function drawTray() {
  const t = $('tray'); if (!['stage', 'free'].includes(screen) || running) { if (screen === 'race') t.replaceChildren(el('p', { text: 'Press Roll to start the race.' })); return; } const at = t.scrollLeft; let ids;
  if (screen === 'free') { $('cats').replaceChildren(...CATS.map(([id, n]) => el('button', { text: n, 'aria-pressed': cat === id, onclick: () => { cat = id; $('tray').scrollLeft = 0; drawTray(); } }))); ids = Object.values(PARTS).filter(p => p.cat === cat).map(p => p.id); } else ids = [...new Set(STAGES[stage].tray)];
  t.replaceChildren(...ids.map(id => { const P = PARTS[id], n = screen === 'stage' ? left(id) : 0, on = !!hand && (hand.flex ? P.flex : hand.q.t === id) || false; const b = el('button', { title: P.about, 'aria-pressed': !!on, disabled: screen === 'stage' && n < 1 && !on }, img(id), el('span', { text: P.name }), screen === 'stage' && n > 1 ? el('i', { text: '×' + n }) : null); b.addEventListener('click', () => pick(id)); b.addEventListener('pointerdown', e => { press = { x: e.clientX, y: e.clientY, id: e.pointerId, card: id }; b.releasePointerCapture?.(e.pointerId); }); return b; })); t.scrollLeft = at;
}
function tools() {
  const box = $('tools'), q = hand?.q || build.find(b => b.id === sel); if (running || !['stage', 'free'].includes(screen) || (!q && !hand?.flex)) { box.hidden = true; return; } box.hidden = false; const B = (text, fn, o = {}) => el('button', { text, onclick: fn, ...o }), out = [];
  if (hand?.flex) { box.replaceChildren(el('b', { text: 'Bendy track' }), B('Cancel', () => { hand = null; hush(); marks(); drawTray(); tools(); })); return; }
  const P = PARTS[q.t], prt = portsOf(q).ports, freeM = screen === 'free'; out.push(el('b', { text: P.name }));
  if (P.power) out.push(el('div', { class: 'set', role: 'group', 'aria-label': 'Power' }, ...P.power.map((n, i) => B(n, () => edit(x => { x.p = i; }), { 'aria-pressed': (q.p ?? 1) === i }))));
  if (P.colour) out.push(el('div', { class: 'set', role: 'group', 'aria-label': 'Colour' }, ...CHANNELS.map((n, i) => B('', () => edit(x => { x.c = i; }), { class: 'dot', style: '--c:' + PAINTS[n], 'aria-label': n, 'aria-pressed': (q.c || 0) === i }))));
  if (P.count) out.push(el('div', { class: 'set', role: 'group', 'aria-label': 'Marbles' }, B('−', () => edit(x => { x.n = Math.max(1, (x.n || 1) - 1); }), { 'aria-label': 'Fewer marbles' }), B((q.n || 1) + ((q.n || 1) > 1 ? ' marbles' : ' marble'), () => {}, { tabIndex: -1 }), B('+', () => edit(x => { x.n = Math.min(P.count, (x.n || 1) + 1); }), { 'aria-label': 'More marbles' })));
  if (!P.flex) { if (freeM || prt.length > 1 && hand) out.push(B('Turn', turn, { title: 'Turn (R)' })); if (!P.prop && !P.loose) out.push(B('Flip', flip, { title: 'Mirror left and right (F)' })); }
  if (freeM && !hand?.port) out.push(B('Up', () => raise(.5), { title: 'Raise (E)' }), B('Down', () => raise(-.5), { title: 'Lower (Q)' })); if (freeM && !hand && !P.flex) out.push(B('Copy', copy, { title: 'Duplicate (Ctrl+D)' }));
  if (hand) out.push(B(hand.moving ? 'Remove' : 'Cancel', () => { if (hand.moving) remove(); else { drop(); marks(); drawTray(); tools(); hush(); } }), B('Place', put, { class: 'go', disabled: !hand.at, title: 'Place (Enter)' })); else out.push(B(freeM ? 'Remove' : 'Put back', () => remove(), { title: 'Delete' })); box.replaceChildren(...out);
}
let tipT; const say = (text, secs = 0) => { const t = $('tip'); t.textContent = text; t.hidden = false; clearTimeout(tipT); if (secs) tipT = setTimeout(hush, secs * 1000); }, hush = () => { $('tip').hidden = true; };

/* ---------- camera ---------- */
let glide = null;
function bounds() { const b = new T.Box3(); for (const v of views.values()) b.expandByObject(v.root); return b.isEmpty() ? new T.Box3(new T.Vector3(-9, 0, -6), new T.Vector3(9, 6, 6)) : b; }
function frame(dir = [-.42, .62, 1], quick, b = bounds()) { const c = b.getCenter(new T.Vector3()), s = b.getSize(new T.Vector3()), f = Math.tan(camera.fov * Math.PI / 360), w = innerWidth, h = innerHeight, useW = screen === 'home' && w > 760 ? .5 : screen === 'home' ? .74 : .94, useH = screen === 'home' && w <= 760 ? .42 : screen === 'home' ? .85 : .7; const n = new T.Vector3(...dir).normalize(), X = new T.Vector3(0, 1, 0).cross(n).normalize(), Y = n.clone().cross(X); let need = build.length < 3 ? 26 : 14;
  for (let i = 0; i < 8; i++) { const q = new T.Vector3((i & 1 ? .5 : -.5) * s.x, (i & 2 ? .5 : -.5) * s.y, (i & 4 ? .5 : -.5) * s.z), z = q.dot(n); need = Math.max(need, z + Math.abs(q.dot(X)) / (f * camera.aspect * useW), z + Math.abs(q.dot(Y)) / (f * useH)); } const d = clamp(need + .5, 14, controls.maxDistance), to = c.clone().add(new T.Vector3(...dir).normalize().multiplyScalar(d)); if (quick || calm.matches) { glide = null; controls.target.copy(c); camera.position.copy(to); } else glide = { t: 0, a: camera.position.clone(), b: to, c: controls.target.clone(), d: c }; }
/* Slide the view so that a spot is in the middle, coming closer if it is far away. */
function focus(p, near = true) {
  const a = glide ? glide.d : controls.target, o = (glide ? glide.b : camera.position).clone().sub(a), c = keepIn(new T.Vector3(p.x, p.y, p.z)); if (near && o.length() > 40) o.setLength(30);
  const b = c.clone().add(o); if (calm.matches) { controls.target.copy(c); camera.position.copy(b); } else glide = { t: 0, a: camera.position.clone(), b, c: controls.target.clone(), d: c };
}
/* Follow the work: when the next open end or the part in hand is near the edge of the picture, bring it in. */
function peek(p) { if (!p) return; tmp.set(p.x, p.y, p.z).project(camera); if (tmp.z > 1 || Math.abs(tmp.x) > .55 || tmp.y > .6 || tmp.y < -.3) focus(p, false); }
/* The view can never leave the table, so nobody gets lost. */
let area = null; const keepIn = v => { const w = TABLE.w / 2, d = TABLE.d / 2, a = area; v.x = clamp(v.x, Math.min(-w, a ? a.min.x : 0), Math.max(w, a ? a.max.x : 0)); v.z = clamp(v.z, Math.min(-d, a ? a.min.z : 0), Math.max(d, a ? a.max.z : 0)); v.y = clamp(v.y, a && a.min.y < -3 || running && follow ? TABLE.floor : 0, 45); return v; };
/* The round buttons and the keyboard. Each works while held down. */
const held = new Map(); let ownZoom = false, pet = null;
const MOVES = { left: [-1, 0, 0, 0], right: [1, 0, 0, 0], near: [0, -1, 0, 0], far: [0, 1, 0, 0], arrowleft: [0, 0, -1, 0], arrowright: [0, 0, 1, 0], arrowup: [0, 0, 0, 1], arrowdown: [0, 0, 0, -1], ',': 'left', '.': 'right', '+': 'near', '=': 'near', '-': 'far' };
function steer(name, dt) {
  let m = MOVES[name]; if (typeof m === 'string') m = MOVES[m]; const [turn, zoom, sx, sz] = m, o = camera.position.clone().sub(controls.target); glide = null; if (sx || sz) setFollow(false);
  if (turn) o.applyAxisAngle(UP, turn * dt * 1.5); if (zoom) { ownZoom = true; o.setLength(clamp(o.length() * Math.exp(zoom * dt * 1.25), controls.minDistance, controls.maxDistance)); }
  if (sx || sz) { const f = tmp.set(-o.x, 0, -o.z).normalize(), k = o.length() * dt * .75; controls.target.x += (f.x * sz - f.z * sx) * k; controls.target.z += (f.z * sz + f.x * sx) * k; } camera.position.copy(controls.target).add(o);
}
const UP = new T.Vector3(0, 1, 0);
function setFollow(on, id = null) { if (follow !== on || on) { follow = on; $('follow').setAttribute('aria-pressed', on); } pet = on ? id : null; if (on) ownZoom = false; }
function lead() { if (!sim) return null; const mine = pet !== null && sim.balls[pet]; if (mine && !mine.goal && !mine.done && !mine.lost && !mine.out) return mine; if (racing) { const r = racing.order.map(i => sim.balls[i]).find(b => b && !b.goal && !b.out); return r || null; } const ok = b => !b.goal && !b.done && !b.lost && !b.waiting && !(b.held && !b.carry && b.lane !== undefined && sim.time < .3); if (sim.lead && ok(sim.lead) && sim.lead.still < 1.2) return sim.lead; const c = sim.balls.filter(b => ok(b) && b.still < 1.2).sort((a, b) => (b.t1 || 0) - (a.t1 || 0)); return sim.lead = c[0] || null; }

/* ---------- running ---------- */
function startRun() {
  if (running) return; drop(); select(null); hush(); if (screen !== 'home') snd.wake(); if (screen !== 'home') setFollow(true); if (!build.some(q => views.get(q.id).kit.grid)) return say('Add a Start chute first. You will find it under Start and goal.', 5);
  if (screen === 'stage') runs++; running = true; snd.mood(true); won = false; body.dataset.run = '1'; $('play').textContent = 'Stop'; ballG.clear(); ballViews = [];
  sim = new Sim(RAPIER, build, bag(), hear, screen === 'stage' ? .37 : Math.random(), racing ? racing.long ? { long: true } : { secs: racing.secs, rate: PACE } : false); joined?.end(); joined = build.length > 12 ? batch([...views.values()]) : null; if (joined) scene.add(joined.group); sim.pieces.forEach((P, i) => { P.view = views.get(build[i].id); }); acc = 0; last = 0; marks(); tools(); lens(); if (racing) prepRace();
}
let joined = null;
function stopRun() { if (!running && !sim) return; joined?.end(); joined = null; running = false; snd.mood(false); sim?.free(); sim = null; delete body.dataset.run; $('play').textContent = 'Roll'; $('board').hidden = true; for (const v of views.values()) v.reset(); snd.rolling(0); fx.clear(); confetti = null; ballG.clear(); ballViews = []; if (screen !== 'home') { lens(); sync(); } }
function hear(e, d) {
  if (e === 'spawn') { const g = marbleMesh(d.type); g.position.set(...d.p); ballG.add(g); ballViews[d.id] = g; d.t1 = 0; if (sim) d.t1 = sim.time; }
  else if (screen === 'home' && e !== 'puff') { /* the table behind the menu runs silently */ }
  else if (e === 'sound') snd.play(d.name, d.vol, d.pitch); else if (e === 'hit') snd.play('hit', Math.min(1, d.f / 9), .85 + .3 / Math.sqrt(d.b.M.mass)); else if (e === 'lap' || e === 'rescue') { if (!sim.long) d.at = 0; if (e === 'lap' && racing && d.lap === sim.laps - 1 && !racing.last) { racing.last = true; say('Last lap!', 3); } } else if (e === 'goal') { d.time = sim.time - (d.t0 || 0); atGoal(); }
  if (e === 'puff') for (let i = 0; i < 9; i++) { const s = new T.Mesh(new T.SphereGeometry(.3, 10, 8), new T.MeshStandardMaterial({ color: '#fff', transparent: true, opacity: .8, roughness: 1 })); s.position.set(...d.p); s.userData = { v: new T.Vector3((Math.random() - .3) * 2.4, Math.random() * 1.6, (Math.random() - .5) * 2.4), t: 0 }; fx.add(s); }
}
let confetti = null; function party() { if (calm.matches) return; const n = 220, g = new T.InstancedMesh(new T.PlaneGeometry(.34, .5), new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .8 }), n), c = bounds().getCenter(new T.Vector3()), P = []; for (let i = 0; i < n; i++) { g.setColorAt(i, new T.Color(Object.values(PAINTS)[i % 7])); P.push({ p: new T.Vector3(c.x + (Math.random() - .5) * 26, c.y + 12 + Math.random() * 14, c.z + (Math.random() - .5) * 18), s: 2 + Math.random() * 2, a: Math.random() * 6, w: 1 + Math.random() * 3 }); } g.frustumCulled = false; fx.add(g); confetti = { g, P }; }
function atGoal() {
  if (racing) return; const n = sim.goals;
  if (screen === 'stage') { const s = STAGES[stage]; if (n < s.need) return say(n + ' of ' + s.need + ' marbles home.', 3); if (won) return; won = true; const got = 1 + (runs <= 2 ? 1 : 0) + (hints ? 0 : 1); save.stars[stage] = Math.max(save.stars[stage] || 0, got); const prize = award(); keep(); party(); snd.play('win', .8); setTimeout(() => won && sim && stageDone(got, prize), 1300); }
  else if (screen === 'free' && (!won || n === 5)) { won = true; party(); snd.play('win', .7); const pr = []; if (build.length >= 10 && gain('onigiri')) pr.push('onigiri'); if (n >= 5 && gain('moon')) pr.push('moon'); if (new Set(build.map(q => q.t)).size >= 20 && gain('disco')) pr.push('disco'); keep(); say(pr.length ? 'Dekita! It works. New marble: ' + pr.map(i => MARBLES[i].name).join(' and ') + '.' : 'Dekita! It works.', 6); }
}
const gain = id => save.owned.includes(id) ? false : (save.owned = MARBLE_IDS.filter(i => i === id || save.owned.includes(i)), true);
function award() { const got = [], done = i => save.stars[i - 1] > 0, sum = Object.values(save.stars).reduce((a, b) => a + b, 0); for (const [i, id] of [[2, 'cateye'], [4, 'steel'], [6, 'rubber'], [8, 'melon'], [10, 'temari'], [12, 'koi'], [14, 'daruma'], [18, 'sakura'], [20, 'bubble'], [22, 'jade'], [24, 'kintsugi']]) if (done(i) && gain(id)) got.push(id); if (STAGES.slice(0, 16).every((_, i) => save.stars[i]) && gain('gold')) got.push('gold'); if (sum >= 40 && gain('candy')) got.push('candy'); if (sum >= 60 && gain('lava')) got.push('lava'); return got; }

/* ---------- racing ---------- */
const pipeG = new T.Group(); let mins = 2; const TARGET = { 1: 75, 2: 115, 3: 150 }, clock = (t, s = t / PACE) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
function drawPipe() { pipeG.clear(); if (!pipeG.parent) scene.add(pipeG); const h = racing && !racing.long && !build.some(q => views.get(q.id).kit.waiting?.length) && returnPipe(build); if (h) pipeG.add(pipeMesh(h.curve, h.len)); }
function prepRace() {
  // one long line through the course, to tell who is ahead
  const order = [], seen = new Set(), next = build.filter(q => views.get(q.id).kit.grid); while (next.length) { const q = next.shift(); if (seen.has(q)) continue; seen.add(q); order.push(q); for (const p of worldPorts(q)) if (p.dir === 'out') for (const o of build) if (o !== q && worldPorts(o).some(w => meets(p, w))) next.push(o); }
  const L = []; for (const q of order) for (const l of portsOf(q).lines) for (const p of l) { const r = rot(p, q.r || 0); L.push([q.x + r[0], q.y + r[1], q.z + r[2]]); } Object.assign(racing, { line: L, order: sim.balls.map((_, i) => i), t: 0, over: false }); for (const b of sim.balls) b.at = 0; $('board').hidden = false;
}
function raceTick() {
  const L = racing.line, S = sim.balls.filter(b => !b.waiting || b.start); for (const b of S) { if (b.goal || b.out) continue; if (b.lost) { b.out = true; continue; } if (sim.long) { b.at = b.idx || 0; continue; } if (b.held && b.carry && !b.at) continue; let best = b.at, d0 = 1e9; for (let i = b.at; i < Math.min(L.length, b.at + 90); i++) { const d = (L[i][0] - b.p[0]) ** 2 + ((L[i][1] - b.p[1]) ** 2) * .7 + (L[i][2] - b.p[2]) ** 2; if (d < d0 - 1e-6) { d0 = d; best = i; } } if (d0 < 9) b.at = best; }
  S.sort((a, b) => (a.goal ? a.goal : 1e6) - (b.goal ? b.goal : 1e6) || (a.out ? 1 : 0) - (b.out ? 1 : 0) || (b.lap || 0) - (a.lap || 0) || b.at - a.at); racing.order = S.map(b => b.id); racing.S = S; const home = S.filter(b => b.goal).length;
  $('board').replaceChildren(...S.map((b, i) => el('li', { class: b.id === racing.me ? 'me' : '' }, el('b', { text: i + 1 }), img('@' + b.type), el('span', { text: b.M.name }), el('i', { text: b.goal ? clock(b.goal) : b.out ? 'out' : '' }))));
  $('sub').textContent = clock(sim.time) + (sim.long ? ', leader ' + (S[0].goal ? 'home' : Math.floor(S[0].at / sim.track.length * 100) + '% of the way') : sim.laps > 1 ? ', lap ' + Math.min(sim.laps, (S[0].lap || 0) + 1) + ' of ' + sim.laps : sim.laps ? '' : ', lap 1');
  if (home && !racing.first) racing.first = sim.time; if (!racing.over && (home === S.length || S.every(b => b.goal || b.out) || (home >= Math.min(3, S.length) && sim.time > racing.first + (racing.long ? 40 : 20) * PACE) || sim.time > (racing.long ? 420 : 180) * PACE || sim.settled(5))) { racing.over = true; raceDone(S); }
}
function raceDone(S) {
  const me = S.findIndex(b => b.id === racing.me), win = me === 0 && S[0].goal, got = []; if (win) { save.wins++; if (gain('ladybird')) got.push('ladybird'); if (save.wins >= 3 && gain('soccer')) got.push('soccer'); if (save.wins >= 10 && gain('tigereye')) got.push('tigereye'); if (S.length >= 8 && gain('wagashi')) got.push('wagashi'); if (course && !save.courses.includes(course)) save.courses.push(course); if (COURSES.every(c => c.long || save.courses.includes(c.id)) && gain('galaxy')) got.push('galaxy'); keep(); party(); } snd.play(win ? 'win' : 'bell', .8);
  dialog(S[0].goal ? S[0].M.name + ' wins' : 'Nobody made it', el('p', { class: 'note', text: win ? 'That is your marble. ' + save.wins + (save.wins === 1 ? ' win' : ' wins') + ' so far.' : 'Your marble, ' + MARBLES[racing.field[racing.me]].name + ', came ' + ordinal(me + 1) + ' of ' + S.length + '.' }), el('ol', {}, ...S.map((b, i) => el('li', { class: b.id === racing.me ? 'me' : '' }, el('b', { text: i + 1 }), img('@' + b.type), el('span', { text: b.M.name }), el('i', { text: b.goal ? clock(b.goal) + '.' + String(Math.floor(b.goal / PACE * 10 % 10)) : b.out ? 'fell off' : 'still rolling' })))), ...got.map(prize), el('div', { class: 'row' }, el('button', { class: 'go', text: 'Race again', onclick: () => { close(); stopRun(); shuffle(); starters(); startRun(); } }), el('button', { class: 'soft', text: 'Change race', onclick: () => { close(); showRace(); } })));
}
const ordinal = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
let field = 6; const capacity = list => list.reduce((s, q) => s + (PARTS[q.t].count || 0), 0);
function shuffle() { const n = racing.size, rest = MARBLE_IDS.filter(i => i !== save.racer).sort(() => Math.random() - .5).slice(0, n - 1); racing.field = [save.racer, ...rest].sort(() => Math.random() - .5); racing.me = racing.field.indexOf(save.racer); racing.first = 0; racing.last = false; }
function tableSize(z) { const w = z ? z[0] : 60; if (TABLE.w === w) return; for (const q of build.slice()) { const v = views.get(q.id); if (v) { v.dispose(); views.delete(q.id); } } build = []; setTable(z); rm.setSize(); controls.maxDistance = TABLE.w > 60 ? 175 : 95; }
/* The free table has two sizes. The build stays where it is; only the table changes. */
function setWide(on) { save.wide = !!on; tableSize(on ? BIG : undefined); const b = $('size'), t = on ? 'Small table' : 'Big table'; b.querySelector('span').textContent = t; b.title = on ? 'Go back to the normal table' : 'Pull the table out to a much bigger one'; b.setAttribute('aria-label', t); }
function frameTable() { frame(undefined, false, new T.Box3(new T.Vector3(-TABLE.w / 2, 0, -TABLE.d / 2), new T.Vector3(TABLE.w / 2, 6, TABLE.d / 2)).union(bounds())); }
/* Parts the other size has no room for: under the bigger top, or left standing on nothing by the smaller one. */
function inTheWay(on) {
  const [w, d] = on ? BIG : [60, 38], b = new T.Box3(); return build.filter(q => { const v = views.get(q.id), P = PARTS[q.t]; b.setFromObject(v.root);
    if (on) return b.min.y < -.3 && b.max.x > -w / 2 && b.min.x < w / 2 && b.max.z > -d / 2 && b.min.z < d / 2;
    return b.min.y > -.3 && (P.prop || P.loose || !v.kit.feet.length && b.min.y < .3) && (Math.abs(q.x) > w / 2 - .5 || Math.abs(q.z) > d / 2 - .5); });
}
function resize() {
  if (screen !== 'free' || running) return; drop(); const on = !save.wide, bad = inTheWay(on), n = bad.length;
  if (n) { select(bad[0].id); marks(); drawTray(); return say((n === 1 ? 'One part is' : n + ' parts are') + (on ? ' lower than the table top, where the big table needs to go. Move ' : ' standing where the small table does not reach. Move ') + (n === 1 ? 'it' : 'them') + ' first. ' + (n === 1 ? 'It is' : 'One is') + ' glowing now.', 8); }
  select(null); remember(); const keepB = build; setWide(on); build = keepB; changed(); frameTable(); snd.play('put'); say(on ? 'The table pulled out to twice as long and more than twice as deep.' : 'Back to the normal table.', 5);
}
function openRace(id) {
  let list; if (id === 'own') { list = clean(save.free) || []; } else list = lay([COURSES.find(c => c.id === id)]).all; const cap = capacity(list); let n = Math.min(field, cap); course = id === 'own' ? null : id; for (const q of list) if (PARTS[q.t].count) { q.n = Math.min(PARTS[q.t].count, n); n -= q.n; } list = list.filter(q => !(PARTS[q.t].count && q.n < 1));
  racing = { long: !!COURSES.find(c => c.id === id)?.long, secs: TARGET[mins], size: Math.min(field, cap), field: [], order: [] }; shuffle(); go('race'); tableSize(id === 'own' ? save.wide && BIG : COURSES.find(c => c.id === id).table); load(list, true); $('title').textContent = id === 'own' ? 'Your table' : COURSES.find(c => c.id === id).name; $('sub').textContent = 'You are cheering for ' + MARBLES[save.racer].name; drawPipe(); frame(undefined, true);
}

/* ---------- screens ---------- */
function go(s) { glide = null; held.clear(); close(); hush(); if (running) stopRun(); if (s !== 'race') { racing = null; pipeG.clear(); } if (s === 'free') setWide(save.wide); else if (s !== 'race' && s !== 'menu') tableSize(); if (hand) drop(); select(null); screen = s; body.dataset.mode = s; if (s !== 'home' && s !== 'menu') $('sheet').replaceChildren(); lens(); hot(); }
const sheet = (...k) => $('sheet').replaceChildren(...k);
const total = () => Object.values(save.stars).reduce((a, b) => a + b, 0);
function page(title, note, ...kids) { go('menu'); const p = el('section', { class: 'page' }, el('header', {}, el('button', { class: 'soft', text: 'Back', onclick: showHome }), el('h2', { text: title }), el('p', { text: note })), ...kids); sheet(p); p.querySelector('button').focus({ preventScroll: true }); return p; }
function showHome() {
  const was = screen; go('home'); const next = STAGES.findIndex((_, i) => !save.stars[i]), row = (pic, name, text, fn) => el('button', { onclick: () => { snd.wake(); fn(); } }, img(pic), el('b', { text: name }), el('span', { text }));
  sheet(el('section', { id: 'home' }, el('h1', { text: 'Koro Koro Table' }), el('p', { text: 'Build a marble run from tracks, dominoes, lifts and odd little machines. Then let one marble set it all off.' }), el('div', { id: 'modes' }, row('loop', 'Stages', next < 0 ? 'All ' + STAGES.length + ' finished, ' + total() + ' of ' + STAGES.length * 3 + ' stars' : next ? 'Next: ' + (next + 1) + '. ' + STAGES[next].name : STAGES.length + ' puzzles that teach the parts', showStages), row('pulley', 'Free table', 'Every part, no rules, your own machines', openFree), row('wpegs', 'Marble race', 'Pick a marble and cheer it home', showRace), row('@' + save.racer, 'Marble shelf', save.owned.length + ' of ' + MARBLE_IDS.length + ' collected', showShelf))));
  if (was !== 'home' || !build.length) { load(lay(DEMOS[demo % DEMOS.length].chains).all, true); demo++; } frame([-.5, .5, 1], true); if (!running) startRun();
}
function showStages() {
  let k = 0; page('Stages', total() + ' of ' + STAGES.length * 3 + ' stars', el('p', { text: 'One star for getting home, one for doing it in two runs or fewer, one for not asking for a hint.' }), ...GROUPS.flatMap(([g, sub]) => [el('h3', {}, g, el('span', { text: sub })), el('div', { class: 'grid' }, ...STAGES.slice(k, k += 4).map((s, j) => { const i = k - 4 + j, ok = i === 0 || save.stars[i - 1] || save.stars[i]; return el('button', { class: 'card', disabled: !ok, onclick: () => openStage(i) }, img(s.teach.at(-1)), el('b', { text: (i + 1) + '. ' + s.name }), el('span', { text: ok ? 'New: ' + s.teach.map(t => PARTS[t].name.toLowerCase()).join(', ') : 'Finish stage ' + i + ' first' }), starRow(save.stars[i] || 0)); }))]));
}
function openStage(i) { go('stage'); stage = i; runs = hints = 0; const s = STAGES[i]; load([], true); const l = lay(s.chains); load(l.fixed, true); const g = l.gaps[0], p = openPorts(build).find(p => p.dir === 'out' && worldPorts(g).some(w => meets(p, w))); active = p ? { piece: p.piece.id, i: p.i } : null; marks(); $('title').textContent = (i + 1) + '. ' + s.name; $('sub').textContent = s.need > 1 ? 'Get ' + s.need + ' marbles home' : 'Get a marble home'; frame(undefined, true); say(s.text, 9); }
function hint() { const g = lay(STAGES[stage].chains).gaps, same = (a, b) => a.t === b.t && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < .3 && (a.m || 1) === (b.m || 1) && (PARTS[a.t].power ? (a.p ?? 1) === (b.p ?? 1) : true) && (a.c || 0) === (b.c || 0); if (hand) drop(); const wrong = build.find(q => !q.locked && !g.some(x => same(x, q))); hints++; if (wrong) { select(wrong.id); return say('This ' + PARTS[wrong.t].name.toLowerCase() + ' is not right where it is. Put it back or change it.'); } const n = g.find(x => !build.some(q => same(x, q))); if (!n) return say('Every part is in place. Press Roll.', 4); select(null); hand = { q: { ...n }, alt: 0, lift: 0, at: 'free', pt: null }; show(); marks(); tools(); drawTray(); say('The ' + PARTS[n.t].name.toLowerCase() + ' goes here. Press Place.'); }
function stageDone(n, prizes) { dialog('Dekita!', starRow(n), el('p', { class: 'note', text: ['', 'Home. Fewer runs and no hints earn more stars.', runs > 2 ? 'Home without a hint. Do it in two runs for the last star.' : 'Home in ' + runs + (runs > 1 ? ' runs' : ' run') + '. Skip the hints for the last star.', 'A perfect run.'][n] }), ...prizes.map(prize), el('div', { class: 'row' }, stage < STAGES.length - 1 ? el('button', { class: 'go', text: 'Next stage', onclick: () => openStage(stage + 1) }) : el('button', { class: 'go', text: 'Free table', onclick: openFree }), el('button', { class: 'soft', text: 'Play again', onclick: () => openStage(stage) }), el('button', { class: 'soft', text: 'All stages', onclick: showStages }))); }
const prize = id => el('div', { class: 'prize' }, img('@' + id), el('div', {}, el('b', { text: 'New marble: ' + MARBLES[id].name }), el('div', { class: 'note', text: MARBLES[id].about })));
function dialog(title, ...k) { const e = $('end'); e.replaceChildren(el('div', {}, el('h2', { text: title }), ...k)); e.hidden = false; e.querySelector('button')?.focus({ preventScroll: true }); } function close() { $('end').hidden = true; }
function openFree() { go('free'); load(save.free); $('title').textContent = 'Free table'; if (!build.length) { cat = 'end'; build = [{ t: 'start', id: uid++, x: -12, y: 8, z: 0, r: 0, m: 1, n: 1 }]; active = { piece: build[0].id, i: 0 }; sync(); cat = 'track'; drawTray(); say('Tap a part, then tap it again to join it to the yellow ring. Or tap anywhere on the table, the furniture or the floor.', 10); } frame(undefined, true); }
function showFiles() {
  if (running) stopRun(); drop(); const name = el('input', { id: 'mname', maxLength: 40, placeholder: 'Name this machine', 'aria-label': 'Machine name' }), code = el('textarea', { id: 'mcode', 'aria-label': 'Machine code', placeholder: 'Paste a machine code here' }), note = el('p', { role: 'status' }), use = (list, big = false) => { openFree(); remember(); const h = hist; setWide(big); load(list); hist = h; active = null; changed(); frame(undefined, true); hush(); };
  const mine = plain(), p = page('Machines', build.length + ' parts on the table', el('h3', { text: 'Save what is on the table' }), el('div', { class: 'row' }, name, el('button', { class: 'go', text: 'Save', onclick: () => { const n = name.value.trim(); if (!n) { note.textContent = 'Give it a name first.'; return name.focus(); } save.slots = [{ name: n, p: mine, ...(save.wide ? { big: 1 } : {}) }, ...save.slots.filter(s => s.name !== n)].slice(0, 24); keep(); showFiles2(); } }), el('button', { class: 'soft', text: 'Clear the table', onclick: () => use([], save.wide) })), note,
    el('h3', { text: 'Your machines' }), ...(save.slots.length ? save.slots.map(s => el('div', { class: 'slot' }, el('b', { text: s.name }), el('button', { class: 'soft', text: 'Open', onclick: () => use(clean(s.p) || [], !!s.big) }), el('button', { class: 'soft', text: 'Delete', 'aria-label': 'Delete ' + s.name, onclick: e => { if (e.target.dataset.sure) { save.slots = save.slots.filter(x => x !== s); keep(); showFiles2(); } else { e.target.dataset.sure = 1; e.target.textContent = 'Really delete?'; } } }))) : [el('p', { text: 'Nothing saved yet.' })]),
    el('h3', { text: 'Ready-made machines' }), el('div', { class: 'row' }, ...DEMOS.map(d => el('button', { class: 'soft', text: d.name, onclick: () => use(lay(d.chains).all) }))),
    el('h3', { text: 'Swap with a friend' }), code, el('div', { class: 'row', style: 'margin-top:8px' }, el('button', { class: 'soft', text: 'Copy my code', onclick: async () => { const p = mine.map(q => ({ ...q, x: +q.x.toFixed(3), y: +q.y.toFixed(3), z: +q.z.toFixed(3), r: +q.r.toFixed(4) })); code.value = JSON.stringify(save.wide ? { big: 1, p } : p); try { await navigator.clipboard.writeText(code.value); note2.textContent = 'Copied.'; } catch { code.select(); note2.textContent = 'Select the code above and copy it.'; } } }), el('button', { class: 'soft', text: 'Build from code', onclick: () => { let l = null, big = false; try { const c = JSON.parse(code.value); big = !!c.big; l = clean(big ? c.p : c); } catch { /* said below */ } if (l) use(l, big); else note2.textContent = 'That code does not describe a machine. Check that all of it was pasted.'; } })));
  const note2 = el('p', { role: 'status' }); p.append(note2); p.querySelector('header button').replaceWith(el('button', { class: 'soft', text: 'Back to the table', onclick: openFree })); function showFiles2() { showFiles(); }
}
const stat = (n, v) => [el('span', { text: n }), el('i', { style: '--w:' + Math.round(clamp(v, .06, 1) * 100) + '%' })];
const card = (id, on, fn, extra) => { const m = MARBLES[id], own = save.owned.includes(id); return el('button', { class: 'card' + (own ? '' : ' off'), 'aria-pressed': on, disabled: !own && !extra, onclick: () => own && fn(id) }, img('@' + id), el('b', { text: m.name }), el('span', { text: own ? m.about : m.how }), own ? el('div', { class: 'bars' }, ...stat('Weight', m.mass / 3.1), ...stat('Bounce', m.bounce / .75), ...stat('Glide', (.21 - m.drag) / .075), ...stat('Grip', m.grip)) : null); };
function showRace() {
  const own = clean(save.free) || [], ready = own.some(q => PARTS[q.t].count) && own.some(q => q.t === 'goal' || q.t === 'finish'); let pickd = course || 'dash'; const out = el('output', { text: field }), cards = el('div', { class: 'grid' }), longs = el('div', { class: 'grid' }), lenBox = el('div'), racers = el('div', { class: 'grid' });
  const draw = () => { const item = ([id, n, t, pic, time]) => el('button', { class: 'card', 'aria-pressed': pickd === id, disabled: id === 'own' && !ready, onclick: () => { pickd = id; draw(); } }, img(pic), el('b', { text: n + (save.courses.includes(id) ? ' (won)' : '') }), el('span', { text: t }), time ? el('span', { text: time }) : null), PIC = { dash: 'wbumps', pins: 'wpegs', tour: 'funnel', tower: 'helix', pinball: 'wbumper', ski: 'wslide' };
    cards.replaceChildren(...[...COURSES.filter(c => !c.long).map(c => [c.id, c.name, c.text, PIC[c.id]]), ['own', 'Your table', ready ? 'Race on the run you built.' : 'Needs a start and a goal on your free table.', 'wstart']].map(item)); longs.replaceChildren(...COURSES.filter(c => c.long).map(c => item([c.id, c.name, c.text, c.pic, c.long]))); const one = COURSES.find(c => c.id === pickd)?.long; lenBox.hidden = !!one; racers.replaceChildren(...save.owned.map(id => card(id, save.racer === id, x => { save.racer = x; keep(); draw(); }))); };
  draw(); const step = d => { field = clamp(field + d, 2, 8); out.textContent = field; }, long = el('div', { class: 'row' }), times = () => long.replaceChildren(...[1, 2, 3].map(n => el('button', { class: 'soft', 'aria-pressed': mins === n, text: n === 1 ? 'About 1 minute' : 'About ' + n + ' minutes', onclick: () => { mins = n; times(); } }))); times(); lenBox.append(el('h3', {}, 'Length', el('span', { text: 'For lap courses' })), long); page('Marble race', save.wins + (save.wins === 1 ? ' win' : ' wins'), el('h3', {}, 'Lap courses', el('span', { text: 'Round and round, 1 to 3 minutes' })), cards, lenBox, el('h3', {}, 'Long courses', el('span', { text: 'One long track, no laps' })), longs, el('h3', { text: 'Your marble' }), racers, el('div', { class: 'row end' }, el('span', { text: 'Marbles in the race' }), el('button', { class: 'soft', text: '−', 'aria-label': 'Fewer', onclick: () => step(-1) }), out, el('button', { class: 'soft', text: '+', 'aria-label': 'More', onclick: () => step(1) }), el('button', { class: 'go', text: 'To the start line', onclick: () => openRace(pickd) })));
}
function showShelf() { const g = el('div', { class: 'grid' }), draw = () => g.replaceChildren(...MARBLE_IDS.map(id => card(id, save.bag.includes(id), x => { save.bag = save.bag.includes(x) ? save.bag.filter(i => i !== x) : [...save.bag, x]; if (!save.bag.length) save.bag = [x]; keep(); draw(); snd.play('pick'); }, true))); draw(); page('Marble shelf', save.owned.length + ' of ' + MARBLE_IDS.length, el('p', { text: 'Tap a marble to put it in your bag or take it out. Stages and the free table use the marbles in your bag, in order.' }), el('div', { style: 'height:12px' }), g); }

/* ---------- every frame ---------- */
const turned = new T.Quaternion(); let fpsT = 0, fpsN = 0, boardT = 0;
function tick(now) {
  requestAnimationFrame(tick); const dt = Math.min(.12, (now - (last || now)) / 1000); last = now; if (document.hidden) return;
  if (sim) {
    acc += dt * PACE * (slow ? .3 : 1); let n = 0; const until = performance.now() + 45; while (acc >= DT && n++ < 24 && performance.now() < until) { sim.step(); acc -= DT; } if (acc >= DT) acc = 0; const mix = acc / DT; let v = 0, belt = false;
    for (const b of sim.balls) { const g = ballViews[b.id], p = b.p, o = b.p0 || p, r = b.q || b.body.rotation(), h = b.q0 || r; g.position.set(o[0] + (p[0] - o[0]) * mix, o[1] + (p[1] - o[1]) * mix, o[2] + (p[2] - o[2]) * mix); g.quaternion.set(h.x, h.y, h.z, h.w).slerp(turned.set(r.x, r.y, r.z, r.w), mix); if (!b.held && !b.goal && b.speed > v) v = b.speed; if (!b.held && !b.t1) b.t1 = sim.time; }
    for (const P of sim.pieces) { P.view.follow(P); if (P.q.t === 'belt') belt = true; } if (belt) materials().belt.userData.scroll.offset.x -= dt * (slow ? .3 : 1) * 2.7 * .22; if (screen !== 'home') snd.rolling(v * (slow ? .5 : 1));
    const L = follow && screen !== 'home' ? lead() : null; if (L) { glide = null; const t = ballViews[L.id].position, k = 1 - Math.exp(-dt * 5.5); tmp.set(t.x, t.y, t.z).sub(controls.target).multiplyScalar(k); controls.target.add(tmp); camera.position.add(tmp); const d = camera.position.distanceTo(controls.target), want = racing ? 25 : 21; if (d > want && !ownZoom) camera.position.lerp(controls.target, (d - want) / d * k * .5); }
    if (racing && !racing.over && now - boardT > 250) { boardT = now; raceTick(); }
    if (sim && screen === 'stage' && !won && !sim.told && sim.settled()) { sim.told = true; const lost = sim.balls.some(b => b.lost || b.p[1] < .5 && !b.done && !b.waiting && !b.goal); say(lost ? 'The marble left the track. Press Stop, change something and try again.' : 'The marble ran out of go. Press Stop, change something and try again.'); }
    if (sim && screen === 'free' && !won && !sim.told && sim.settled()) { sim.told = true; say(build.some(q => q.t === 'goal' || q.t === 'finish') ? 'Everything has stopped. Knock on the table, or press Stop to rebuild.' : 'Everything has stopped. Add a Goal cup to raise the flag.', 7); }
    if (screen === 'home' && (sim.time > 70 || sim.goals && sim.time > (sim.fin ||= sim.time + 5) || sim.settled(4))) { const was = build.length; stopRun(); load(lay(DEMOS[demo++ % DEMOS.length].chains).all, true); void was; frame([-.5, .5, 1], true); startRun(); }
  }
  for (const s of [...fx.children]) { const u = s.userData; if (!u.v) continue; u.t += dt; s.position.addScaledVector(u.v, dt); s.scale.setScalar(1 + u.t * 2.6); s.material.opacity = .8 * (1 - u.t / .9); if (u.t > .9) { fx.remove(s); s.geometry.dispose(); s.material.dispose(); } }
  if (confetti) { const M4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = new T.Vector3(1, 1, 1); confetti.P.forEach((p, i) => { p.a += dt * p.w; if (p.p.y > .1) p.p.y -= p.s * dt; p.p.x += Math.sin(p.a) * dt; confetti.g.setMatrixAt(i, M4.compose(p.p, q.setFromEuler(p.p.y > .1 ? e.set(p.a, p.a * .7, 0) : e.set(Math.PI / 2, 0, p.a * 0 + i)), one)); }); confetti.g.instanceMatrix.needsUpdate = true; }
  if (glide) { glide.t = Math.min(1, glide.t + dt * 1.6); const k = smooth(glide.t); camera.position.lerpVectors(glide.a, glide.b, k); controls.target.lerpVectors(glide.c, glide.d, k); if (glide.t === 1) glide = null; }
  if (screen === 'home' && !calm.matches) { const a = dt * .045, o = camera.position.clone().sub(controls.target).applyAxisAngle(new T.Vector3(0, 1, 0), Math.sin(now * .0001) * a * 2); camera.position.copy(controls.target).add(o); }
  const pulse = calm.matches ? 1 : 1 + .12 * Math.sin(now * .005); for (const g of rings.children) g.scale.setScalar(pulse); for (const k of held.keys()) steer(k, dt); controls.mouseButtons.LEFT = running && follow ? T.MOUSE.ROTATE : T.MOUSE.PAN; controls.touches.ONE = running && follow ? T.TOUCH.ROTATE : T.TOUCH.PAN; controls.update(); if (screen !== 'home') { tmp.copy(controls.target); keepIn(controls.target); camera.position.add(controls.target).sub(tmp); } if (camera.position.y < TABLE.floor + 1) camera.position.y = TABLE.floor + 1; renderer.render(scene, camera); drawPics();
  // step the picture quality down on slow machines
  fpsN++; if (now - fpsT > 2500) { const fps = fpsN * 1000 / (now - fpsT); if (fpsT && fps < 32 && quality > 1 && !queue.length) { quality = quality > 1.4 ? 1.25 : 1; size(); } fpsT = now; fpsN = 0; }
}
const hot = () => { try { window.claude?.hot?.snapshot(() => ({ screen, stage, build: ['stage', 'free'].includes(screen) ? build : [], wide: save.wide, runs, hints })); } catch { /* not in the viewer */ } };

/* Full screen, music and sound: the same three buttons on the start screen and in the game. */
function corners() {
  const canFill = document.fullscreenEnabled || document.webkitFullscreenEnabled, isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const show = () => { for (const b of document.querySelectorAll('[data-do]')) { const k = b.dataset.do; b.setAttribute('aria-pressed', k === 'full' ? isFull() : save[k]); } };
  const act = { sound() { save.sound = !save.sound; snd.mute(!save.sound); keep(); }, music() { save.music = !save.music; snd.music(save.music); keep(); }, async full() { const r = document.documentElement; try { if (isFull()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document); else await (r.requestFullscreen || r.webkitRequestFullscreen).call(r); } catch { say('This browser would not open full screen here.', 5); } } };
  for (const box of document.querySelectorAll('.corner')) box.replaceChildren(...Object.entries(CORNER).filter(([k]) => k !== 'full' || canFill).map(([k, [name, d]]) => { const b = el('button', { class: 'icon', title: name, 'aria-label': name, onclick: async () => { await act[k](); show(); } }, svg(d)); b.dataset.do = k; return b; }));
  for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, show); show();
}

export async function start() {
  const at = window.claude?.hot?.ready ? new Promise(r => { window.claude.hot.ready(r); setTimeout(() => r({}), 1500); }) : Promise.resolve(window.claude?.hot?.data || {});
  await RAPIER.init(); loadLocal(); setup(); pointers(); for (const k of Object.keys(ICON)) if (k !== 'sound') $(k).replaceChildren(svg(ICON[k])); snd.mute(!save.sound); snd.music(save.music);
  $('toMenu').onclick = () => screen === 'stage' ? showStages() : screen === 'race' ? showRace() : showHome(); $('undo').onclick = () => timeTravel(hist, ahead); $('redo').onclick = () => timeTravel(ahead, hist); $('files').onclick = showFiles; $('size').onclick = resize; $('size').prepend(svg('M8 7 3 12l5 5M16 7l5 5-5 5M3 12h18')); $('hint').onclick = hint; $('frame').onclick = () => { if (running) setFollow(false); held.clear(); build.length ? frame() : frameTable(); };
  $('follow').onclick = () => setFollow(!follow || pet !== null);
  for (const n of ['left', 'right', 'near', 'far']) { const b = $(n); let t0 = 0; const off = () => { const at = t0; setTimeout(() => { if (t0 === at) held.delete(n); }, Math.max(0, 260 - performance.now() + at)); }; b.addEventListener('pointerdown', e => { e.preventDefault(); snd.wake(); b.setPointerCapture(e.pointerId); t0 = performance.now(); held.set(n, 1); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, off); b.onclick = e => { if (!e.detail) steer(n, .3); }; b.oncontextmenu = e => e.preventDefault(); }
  corners(); addEventListener('pointerdown', () => snd.wake(), true); addEventListener('keyup', e => { if (e.key.startsWith('Arrow')) held.delete(e.key.toLowerCase()); else held.clear(); }); addEventListener('blur', () => held.clear());
  $('play').onclick = () => { if (running) { stopRun(); hush(); close(); } else startRun(); }; $('slow').onclick = () => { slow = !slow; $('slow').setAttribute('aria-pressed', slow); $('slow').classList.toggle('go', slow); }; $('shake').onclick = () => sim?.shake(); $('more').onclick = () => { if (!sim) return; const P = sim.pieces.find(p => p.kit.grid); if (P && sim.balls.length < 40) { const g = P.kit.grid[0], b = sim.spawn(bagAt(sim.balls.length), sim.toW(P, [g[0], g[1] + .02, g[2] * P.m])); b.t0 = sim.time; } };
  addEventListener('keydown', keys); addEventListener('blur', () => { press = null; controls.enabled = true; });
  const d = await at; const back = clean((d?.build || []).map(({ id, locked, ...q }) => q)); if (d?.screen === 'stage' && STAGES[d.stage] && back) { openStage(d.stage); d.build.forEach((q, i) => { if (!q.locked) build.push({ ...back[i], id: uid++, locked: false }); }); runs = d.runs | 0; hints = d.hints | 0; sync(); } else if (d?.screen === 'free' && back) { save.free = back; if (typeof d.wide === 'boolean') save.wide = d.wide; openFree(); } else showHome();
  requestAnimationFrame(tick); joinCloud();
  if (location.hash === '#test') window.game = { get S() { return { screen, build, sim, open, hand, sel, views, save, racing, camera, controls, follow, pet, glide, active }; }, openStage, openRace, openFree, showShelf, showRace, showFiles, hint, put, pick, startRun, stopRun, setFollow, load, sync, frame, resize, inTheWay, TABLE, lay, DEMOS, PARTS, renderer };
}
