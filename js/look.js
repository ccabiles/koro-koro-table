// Everything about how it looks: painted textures, materials, marble skins, the room and its light.
import * as T from 'three';
import { RoomEnvironment } from 'room-environment';
import { TABLE } from './sim.js';
import { R, make } from './parts.js';
import { MARBLES } from './marbles.js';

let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const hex = c => new T.Color(c);
function paint(w, h, fn, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; seed = o.seed || 7; fn(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = o.data ? T.NoColorSpace : T.SRGBColorSpace; t.wrapS = t.wrapT = o.clamp ? T.ClampToEdgeWrapping : T.RepeatWrapping; t.anisotropy = 8; return t;
}
/* Grain that runs along u and repeats without a seam. */
function grain(g, w, h, base, dark, lines = 90, alpha = .16, knots = 2) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) { g.fillStyle = i % 2 ? '#fff' : dark; g.globalAlpha = .035; g.fillRect(0, rnd() * h, w, 8 + rnd() * 30); }
  g.strokeStyle = dark;
  for (let i = 0; i < lines; i++) { const y = rnd() * h, a = rnd() * 5, p = rnd() * 6.28, k = 1 + Math.floor(rnd() * 2); g.globalAlpha = alpha * (.3 + rnd() * .7); g.lineWidth = .6 + rnd() * 1.6; g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + a * Math.sin(p + x / w * 6.283 * k)); g.stroke(); }
  for (let i = 0; i < knots; i++) { const x = w * (.2 + .6 * rnd()), y = h * (.2 + .6 * rnd()); for (let k = 0; k < 6; k++) { g.globalAlpha = .12; g.lineWidth = 1.2; g.beginPath(); g.ellipse(x, y, 5 + k * 5, 2 + k * 2, 0, 0, 7); g.stroke(); } }
  g.globalAlpha = .1; g.fillStyle = dark; for (let i = 0; i < 900; i++) g.fillRect(rnd() * w, rnd() * h, 3 + rnd() * 9, .8); g.globalAlpha = 1;
}
const fibres = (g, w, h, base, dots, n = 2600, a = .08) => { g.fillStyle = base; g.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { g.strokeStyle = dots[i % dots.length]; g.globalAlpha = a + rnd() * a; g.lineWidth = .7; const x = rnd() * w, y = rnd() * h, q = rnd() * 6.28, l = 3 + rnd() * 9; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(q) * l, y + Math.sin(q) * l); g.stroke(); } g.globalAlpha = 1; };

export const PAINTS = { red: '#d64a3a', blue: '#3b79ad', yellow: '#eeb437', green: '#5a9a63', orange: '#e88a3d', teal: '#3b9f97', violet: '#8868ad', white: '#f3efe6', ink: '#30384a', moss: '#5f8f4c' };
const M = {};
export function materials() {
  if (M.wood) return M;
  const S = (o) => new T.MeshStandardMaterial({ roughness: .6, ...o }), beech = paint(512, 256, (g, w, h) => grain(g, w, h, '#e6bd86', '#9a6330')), soft = paint(512, 256, (g, w, h) => grain(g, w, h, '#ffffff', '#6b6b6b', 70, .13, 0)), bump = paint(256, 256, (g, w, h) => grain(g, w, h, '#999', '#333', 60, .3, 0), { data: true });
  M.wood = S({ map: beech, roughness: .52, bumpMap: bump, bumpScale: .35 });
  M.walnut = S({ map: paint(512, 256, (g, w, h) => grain(g, w, h, '#93633f', '#40220f', 100, .25)), roughness: .55, bumpMap: bump, bumpScale: .4 });
  for (const [k, c] of Object.entries(PAINTS)) { M[k] = S({ color: c, map: soft, roughness: .48, bumpMap: bump, bumpScale: .22 }); if (['blue', 'green', 'yellow', 'ink', 'red', 'white'].includes(k)) { M[k + 'shell'] = M[k].clone(); M[k + 'shell'].side = T.DoubleSide; } }
  M.shellwood = S({ map: beech, roughness: .4, side: T.DoubleSide });
  M.steel = S({ color: '#c3c8ce', metalness: .85, roughness: .28 }); M.brass = S({ color: '#d9a640', metalness: .85, roughness: .3 });
  M.water = new T.MeshPhysicalMaterial({ roughness: .12, clearcoat: 1, map: paint(256, 256, (g, w, h) => { g.fillStyle = '#5fb0c4'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e4f7f8'; for (let i = 0; i < 46; i++) { g.globalAlpha = .25; g.lineWidth = 2; const x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 14, y - 7, x + 28, y); g.stroke(); } g.globalAlpha = 1; }) }); M.lantern = S({ color: '#fff0cf', emissive: '#ffb45e', emissiveIntensity: .55, roughness: .9 });
  M.rope = S({ color: '#e2d2ab', roughness: .95 }); M.glass = new T.MeshPhysicalMaterial({ color: '#dff3f4', transparent: true, opacity: .16, roughness: .06, clearcoat: 1, side: T.DoubleSide, depthWrite: false });
  for (const [k, c] of [['pipe', '#a9def2'], ['pipeg', '#9fe3b4'], ['pipep', '#ffb3c4'], ['pipey', '#ffd98a']]) M[k] = new T.MeshPhysicalMaterial({ color: c, transparent: true, opacity: .27, roughness: .05, clearcoat: 1, clearcoatRoughness: .04, side: T.DoubleSide, depthWrite: false });
  M.felt = S({ map: paint(256, 256, (g, w, h) => fibres(g, w, h, '#5b8f87', ['#fff', '#1d4a45'])), roughness: 1 }); M.cushion = S({ map: paint(256, 256, (g, w, h) => fibres(g, w, h, '#b8433a', ['#ffdfc9', '#5d1713'])), roughness: 1 });
  M.cork = S({ map: paint(256, 256, (g, w, h) => { g.fillStyle = '#cf9c66'; g.fillRect(0, 0, w, h); for (let i = 0; i < 1100; i++) { g.globalAlpha = .3; g.fillStyle = ['#8a5a2f', '#e9c294', '#a87545'][i % 3]; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 1 + rnd() * 4, 1 + rnd() * 3, rnd() * 3, 0, 7); g.fill(); } }), roughness: .95 });
  M.paper = S({ map: paint(256, 256, (g, w, h) => { g.fillStyle = '#f6f0e0'; g.fillRect(0, 0, w, h); g.fillStyle = '#b8ad93'; for (let y = 0; y < h; y += 5) { g.globalAlpha = .25 + rnd() * .3; g.fillRect(0, y, w, 1); } }), roughness: .9 }); M.papershell = S({ color: '#fbfaf5', roughness: .85, side: T.DoubleSide, flatShading: true });
  M.road = S({ map: paint(256, 256, (g, w, h) => { fibres(g, w, h, '#5d646e', ['#fff', '#222'], 2200, .06); }), roughness: .95 });
  const beltT = paint(128, 128, (g, w, h) => { g.fillStyle = '#4a505c'; g.fillRect(0, 0, w, h); g.fillStyle = '#6d7686'; for (let i = 0; i < 4; i++) g.fillRect(i * 32, 0, 9, h); }); M.belt = S({ map: beltT, roughness: .85 }); M.belt.userData.scroll = beltT;
  M.lane = S({ map: paint(512, 256, (g, w, h) => { grain(g, w, h, '#f0d6a8', '#a4733c', 60, .13, 0); }), roughness: .5 });
  M.check = S({ map: paint(128, 128, (g, w, h) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#2b3344' : '#f7f4ec'; g.fillRect(i * 32, j * 32, 32, 32); } }), roughness: .6 }); M.check.map.repeat.set(2, 2);
  M.skin = S({ map: paint(256, 256, (g, w, h) => fibres(g, w, h, '#f0dfbd', ['#fff', '#a8854e'], 1500, .07)), roughness: .8 }); M.china = new T.MeshPhysicalMaterial({ color: '#fbfaf6', roughness: .2, clearcoat: 1, side: T.DoubleSide });
  M.ruler = S({ map: paint(512, 128, (g, w, h) => { grain(g, w, h, '#efcf8e', '#a3752d', 40, .12, 0); g.fillStyle = '#4a3413'; for (let i = 0; i < 40; i++) g.fillRect(i * 12.8, 0, 1.4, i % 5 ? 14 : 26); }), roughness: .5 });
  M.fuji = S({ side: T.DoubleSide, roughness: .85, map: paint(512, 256, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#4d7db0'); q.addColorStop(.6, '#5d93bd'); q.addColorStop(1, '#5f9a72'); g.fillStyle = q; g.fillRect(0, 0, w, h); g.fillStyle = '#fbfaf5'; g.beginPath(); g.moveTo(0, 0); for (let i = 0; i <= 16; i++) g.lineTo(i * 32, i % 2 ? 52 : 100); g.lineTo(w, 0); g.fill(); }) });
  M.flag = S({ map: paint(256, 160, (g, w, h) => { g.fillStyle = '#fffdf6'; g.fillRect(0, 0, w, h); g.fillStyle = '#d64a3a'; g.beginPath(); g.arc(w / 2, h / 2, 56, 0, 7); g.fill(); g.fillStyle = '#2b2320'; for (const x of [-20, 20]) { g.beginPath(); g.ellipse(w / 2 + x, h / 2 - 8, 5, 9, 0, 0, 7); g.fill(); } g.strokeStyle = '#2b2320'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.arc(w / 2, h / 2 + 4, 20, .35, 2.8); g.stroke(); }, { clamp: true }), roughness: .8 });
  return M;
}

/* One geometry per material, so each part costs only a few draw calls. */
function merge(list) {
  let nv = 0, ni = 0; for (const { geo } of list) { nv += geo.attributes.position.count; ni += geo.index ? geo.index.count : geo.attributes.position.count; }
  const p = new Float32Array(nv * 3), n = new Float32Array(nv * 3), u = new Float32Array(nv * 2), ix = new Uint32Array(ni); let a = 0, b = 0;
  for (const { geo } of list) { const c = geo.attributes.position.count; p.set(geo.attributes.position.array, a * 3); n.set(geo.attributes.normal.array, a * 3); if (geo.attributes.uv) u.set(geo.attributes.uv.array, a * 2); if (geo.index) { const s = geo.index.array; for (let i = 0; i < s.length; i++) ix[b++] = s[i] + a; } else for (let i = 0; i < c; i++) ix[b++] = i + a; a += c; }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('normal', new T.BufferAttribute(n, 3)); g.setAttribute('uv', new T.BufferAttribute(u, 2)); g.setIndex(new T.BufferAttribute(ix, 1)); return g;
}
export function meshes(list, only) {
  const by = {}, G = new T.Group(); materials(); for (const m of list) (by[m.mat] ||= []).push(m);
  for (const [k, l] of Object.entries(by)) { const g = merge(l); if (k === 'flag') { g.computeBoundingBox(); const b = g.boundingBox, q = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < q.count; i++) u.setXY(i, (q.getX(i) - b.min.x) / (b.max.x - b.min.x), (q.getY(i) - b.min.y) / (b.max.y - b.min.y)); }
    const me = new T.Mesh(g, only || M[k] || M.wood); const clear = k === 'glass' || /^pipe/.test(k); me.castShadow = !clear && !only; me.receiveShadow = !clear; if (clear) me.renderOrder = 2; G.add(me); }
  return G;
}
/* While a machine runs, its fixed parts are drawn together, a few large pieces instead of hundreds of small ones. */
export function batch(views) {
  const by = new Map(), G = new T.Group(), v = new T.Vector3(), nm = new T.Matrix3();
  for (const V of views) { V.root.updateMatrixWorld(true); V.still = V.root.children[0]; for (const me of V.still.children) { const c = Math.floor(V.root.position.x / 30) + ',' + Math.floor(V.root.position.z / 30), k = me.material.uuid + c; if (!by.has(k)) by.set(k, []); by.get(k).push(me); } V.still.visible = false; }
  for (const l of by.values()) { let nv = 0, ni = 0; for (const { geometry: g } of l) { nv += g.attributes.position.count; ni += g.index.count; } const p = new Float32Array(nv * 3), n = new Float32Array(nv * 3), u = new Float32Array(nv * 2), ix = new Uint32Array(ni); let a = 0, b = 0;
    for (const me of l) { const g = me.geometry, P = g.attributes.position, N = g.attributes.normal, c = P.count; nm.getNormalMatrix(me.matrixWorld); for (let i = 0; i < c; i++) { v.fromBufferAttribute(P, i).applyMatrix4(me.matrixWorld).toArray(p, (a + i) * 3); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(n, (a + i) * 3); } u.set(g.attributes.uv.array, a * 2); const s = g.index.array; for (let i = 0; i < s.length; i++) ix[b++] = s[i] + a; a += c; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('normal', new T.BufferAttribute(n, 3)); g.setAttribute('uv', new T.BufferAttribute(u, 2)); g.setIndex(new T.BufferAttribute(ix, 1)); const m = new T.Mesh(g, l[0].material); m.castShadow = l[0].castShadow; m.receiveShadow = l[0].receiveShadow; m.renderOrder = l[0].renderOrder; G.add(m); }
  return { group: G, end() { for (const V of views) if (V.still) V.still.visible = true; G.removeFromParent(); for (const m of G.children) m.geometry.dispose(); } };
}
/* The clear pipe that brings racers back to the start. */
export function pipeMesh(curve, len) {
  const M = materials(), G = new T.Group(), n = Math.ceil(len * 2), tube = new T.Mesh(new T.TubeGeometry(curve, n, .52, 18), M.pipe); tube.renderOrder = 2; G.add(tube);
  const k = Math.max(4, Math.round(len / 5)); for (let i = 0; i <= k; i++) { const u = i / k, m = new T.Mesh(new T.TorusGeometry(.56, .08, 10, 30), i === 0 || i === k ? M.red : M.white); m.position.copy(curve.getPointAt(u)); m.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), curve.getTangentAt(u)); m.castShadow = true; G.add(m); } return G;
}
/* The visible form of a placed part, with a group for each thing that moves. */
export class PieceView {
  constructor(q, only) {
    this.kit = make(q); this.root = new T.Group(); this.root.add(meshes(this.kit.body.meshes, only)); this.nodes = {};
    for (const n of Object.values(this.kit.nodes)) { const g = this.nodes[n.id] = meshes(n.meshes, only); if (n.flat) for (const c of g.children) c.castShadow = false; this.root.add(g); } this.key = PieceView.key(q); this.q = q; this.root.traverse(o => { o.userData.view = this; }); this.place(q); this.reset();
  }
  static key(q) { return JSON.stringify([q.t, q.m || 1, q.p, q.c, q.e]); }
  place(q) { this.q = q; this.root.position.set(q.x, q.y, q.z); this.root.rotation.set(0, q.r || 0, 0); }
  reset() { const m = this.q.m || 1; for (const n of Object.values(this.kit.nodes)) { const g = this.nodes[n.id]; g.position.set(n.p[0], n.p[1], n.p[2] * m); g.rotation.set(n.e[0] * m, n.e[1] * m, n.e[2]); g.scale.set(1, 1, 1); }
    if (this.kit.rest) this.kit.rest({ pose: (id, p, e, s) => { const g = this.nodes[id]; g.position.set(p[0], p[1], p[2] * m); if (e) g.rotation.set(e[0] * m, e[1] * m, e[2]); if (s) g.scale.set(...s); }, state: {}, time: 0 }); }
  follow(P) { const inv = new T.Quaternion(0, Math.sin(-P.yaw / 2), 0, Math.cos(P.yaw / 2)), v = new T.Vector3(); for (const [id, N] of Object.entries(P.nodes)) { const g = this.nodes[id]; if (N.def.kind === 'dyn') { const t = N.body.translation(), r = N.body.rotation(); v.set(t.x - P.pos[0], t.y - P.pos[1], t.z - P.pos[2]).applyQuaternion(inv); g.position.copy(v); g.quaternion.set(r.x, r.y, r.z, r.w).premultiply(inv); } else { g.position.set(...N.p); g.quaternion.set(...N.q); if (N.s) g.scale.set(...N.s); } } }
  dispose() { this.root.removeFromParent(); this.root.traverse(o => o.geometry && o.geometry.dispose()); }
}

/* ---------- marbles ---------- */
const blob = (g, x, y, r, w) => { for (const d of [-w, 0, w]) { g.beginPath(); for (let i = 0; i <= 16; i++) { const a = i / 16 * 6.283, q = r * (.75 + .25 * Math.sin(a * 3 + x)); g.lineTo(x + d + Math.cos(a) * q * 1.3, y + Math.sin(a) * q); } g.fill(); } };
const ART = {
  wood: (g, w, h, a) => grain(g, w, h, a.a, '#7a4a1e', 60, .3, 2),
  swirl: (g, w, h, a) => { g.fillStyle = a.a; g.fillRect(0, 0, w, h); g.fillStyle = a.b; for (let k = 0; k < 4; k++) { g.beginPath(); for (let y = 0; y <= h; y += 4) g.lineTo(k * w / 4 + 40 * Math.sin(y / h * 5) + y * .5, y); for (let y = h; y >= 0; y -= 4) g.lineTo(k * w / 4 + 46 + 40 * Math.sin(y / h * 5) + y * .5, y); g.fill(); } g.save(); g.translate(-w, 0); g.restore(); },
  melon: (g, w, h, a) => { g.fillStyle = a.a; g.fillRect(0, 0, w, h); g.fillStyle = a.b; for (let k = 0; k < 9; k++) { const x0 = (k + .5) * w / 9; g.beginPath(); for (let y = 0; y <= h; y += 6) g.lineTo(x0 - 9 + (rnd() - .5) * 12, y); for (let y = h; y >= 0; y -= 6) g.lineTo(x0 + 9 + (rnd() - .5) * 12, y); g.fill(); } },
  temari: (g, w, h, a) => { g.fillStyle = a.a; g.fillRect(0, 0, w, h); const c = [a.b, '#fff5e2', '#2f7f79']; for (let k = 0; k < 8; k++) { const x0 = k * w / 8; for (let j = 0; j < 9; j++) { g.strokeStyle = c[Math.floor(j / 3)]; g.lineWidth = 2; const q = 6 + j * 3; g.beginPath(); g.moveTo(x0 + w / 16, h / 2 - q * 3); g.lineTo(x0 + w / 16 + q * .9, h / 2); g.lineTo(x0 + w / 16, h / 2 + q * 3); g.lineTo(x0 + w / 16 - q * .9, h / 2); g.closePath(); g.stroke(); } } g.fillStyle = a.b; g.fillRect(0, h / 2 - 4, w, 8); },
  koi: (g, w, h, a) => { g.fillStyle = a.a; g.fillRect(0, 0, w, h); g.fillStyle = a.b; for (let i = 0; i < 9; i++) blob(g, rnd() * w, h * (.15 + .7 * rnd()), 18 + rnd() * 26, w); g.fillStyle = '#22242a'; for (let i = 0; i < 6; i++) blob(g, rnd() * w, h * (.2 + .6 * rnd()), 6 + rnd() * 9, w); },
  daruma: (g, w, h, a) => { g.fillStyle = a.a; g.fillRect(0, 0, w, h); for (const x of [w * .25, w * .75]) { g.fillStyle = a.b; g.beginPath(); g.ellipse(x, h * .48, 50, 44, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.strokeStyle = '#1b1513'; g.lineWidth = 3; for (const s of [-20, 20]) { g.beginPath(); g.arc(x + s, h * .46, 12, 0, 7); g.fill(); g.stroke(); } g.fillStyle = '#1b1513'; for (const s of [-20, 20]) { g.beginPath(); g.arc(x + s, h * .46, 5, 0, 7); g.fill(); } g.lineWidth = 8; g.lineCap = 'round'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x + s * 8, h * .36); g.lineTo(x + s * 34, h * .32); g.stroke(); } g.lineWidth = 3; g.beginPath(); g.arc(x, h * .55, 9, .2, 2.9); g.stroke(); } g.strokeStyle = '#f2c14a'; g.lineWidth = 5; for (const y of [h * .8, h * .87]) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } },
  spots: (g, w, h, a) => { g.fillStyle = a.a; g.fillRect(0, 0, w, h); g.fillStyle = a.b; const N = 14, gold = 2.39996; for (let i = 0; i < N; i++) { const y = 1 - (i + .5) * 2 / N, lat = Math.acos(y), sx = Math.min(4, 1 / Math.sin(lat)), x = (i * gold % 6.283) / 6.283 * w; for (const d of [-w, 0, w]) { g.beginPath(); g.ellipse(x + d, lat / Math.PI * h, 21 * sx, 21, 0, 0, 7); g.fill(); } } },
  galaxy: (g, w, h, a) => { g.fillStyle = a.a; g.fillRect(0, 0, w, h); for (let i = 0; i < 46; i++) { const x = rnd() * w, y = h * (.5 + .22 * Math.sin(x / w * 6.283)) + (rnd() - .5) * 50, r = 14 + rnd() * 34, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, [a.b, '#4a7be0', '#f08fb5'][i % 3] + '66'); q.addColorStop(1, '#0000'); g.fillStyle = q; g.fillRect(0, 0, w, h); } g.fillStyle = '#fff'; for (let i = 0; i < 320; i++) { g.globalAlpha = .4 + rnd() * .6; const s = rnd() < .06 ? 2.6 : 1.1; g.fillRect(rnd() * w, rnd() * h, s, s); } g.globalAlpha = 1; },
  onigiri: (g, w, h, a) => { fibres(g, w, h, a.a, ['#d9d4c2', '#fff'], 1400, .3); g.fillStyle = a.b; g.fillRect(w * .32, h * .42, w * .36, h); g.fillRect(0, h * .72, w, h); },
  petals: (g, w, h, a) => { g.fillStyle = a.a; g.fillRect(0, 0, w, h); for (let i = 0; i < 13; i++) { const x = (i * 97 % w), y = h * (.18 + .64 * ((i * 37 % 100) / 100)), r = 13 + rnd() * 9; for (const d of [-w, 0, w]) for (let k = 0; k < 5; k++) { const q = k * 1.257 + i; g.fillStyle = k % 2 ? a.b : '#fff'; g.beginPath(); g.ellipse(x + d + Math.cos(q) * r * .75, y + Math.sin(q) * r * .75, r * .62, r * .42, q, 0, 7); g.fill(); } g.fillStyle = '#e9b83f'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); } },
  stone: (g, w, h, a) => { g.fillStyle = a.a; g.fillRect(0, 0, w, h); for (let i = 0; i < 34; i++) { const y0 = rnd() * h, p = rnd() * 6; g.strokeStyle = i % 3 ? a.b : '#fff'; g.globalAlpha = .12 + rnd() * .3; g.lineWidth = 2 + rnd() * 9; g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y0 + 13 * Math.sin(p + x / w * 12.566) + 6 * Math.sin(x / w * 31.4 + p)); g.stroke(); } g.globalAlpha = 1; },
  cracks: (g, w, h, a) => { g.fillStyle = a.a; g.fillRect(0, 0, w, h); if (a.glow) for (let i = 0; i < 200; i++) { g.fillStyle = i % 2 ? '#000' : '#5a3a34'; g.globalAlpha = .2; g.fillRect(rnd() * w, rnd() * h, 12, 9); } g.globalAlpha = 1; g.strokeStyle = a.b; g.lineCap = g.lineJoin = 'round'; for (let i = 0; i < 15; i++) { let x = rnd() * w, y = h * (.15 + .7 * rnd()), q = rnd() * 6.28; const pts = [[x, y]]; for (let k = 0; k < 8; k++) { q += (rnd() - .5) * 1.5; x += Math.cos(q) * 24; y += Math.sin(q) * 16; pts.push([x, y]); } g.lineWidth = 2.5 + rnd() * 3.5; for (const d of [-w, 0, w]) { g.beginPath(); pts.forEach(p => g.lineTo(p[0] + d, p[1])); g.stroke(); } } },
  tiles: (g, w, h, a) => { g.fillStyle = a.b; g.fillRect(0, 0, w, h); for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) { g.fillStyle = ['#ffffff', a.a, '#aebccb', '#f5c9e2', '#bfe6ee'][Math.floor(rnd() * 5)]; g.fillRect(x * w / 32 + 1, y * h / 16 + 1, w / 32 - 2, h / 16 - 2); } },
  moon: (g, w, h, a) => { g.fillStyle = a.a; g.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) { g.globalAlpha = .28; g.fillStyle = a.b; const x = rnd() * w, y = h * (.1 + .8 * rnd()), r = 3 + rnd() * rnd() * 34; for (const d of [-w, 0, w]) { g.beginPath(); g.arc(x + d, y, r, 0, 7); g.fill(); } g.globalAlpha = .35; g.strokeStyle = '#fffbe6'; g.lineWidth = 1.4; g.beginPath(); g.arc(x + 1, y + 1, r, 0, 3); g.stroke(); } g.globalAlpha = 1; },
};
const skins = {}, ballGeo = new T.SphereGeometry(R, 36, 24); let twistGeo;
function twist() { if (twistGeo) return twistGeo; const pos = [], nor = [], idx = [], n = 24, m = 8; for (let k = 0; k < 3; k++) { const b = pos.length / 3; for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1, a = t * 1.6 + k * 2.094, w = .2 * Math.sqrt(1 - t * t * .98); for (let j = 0; j <= m; j++) { const s = (j / m) * w; pos.push(Math.cos(a) * s, t * .27, Math.sin(a) * s); nor.push(-Math.sin(a), 0, Math.cos(a)); } } for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const p = b + i * (m + 1) + j; idx.push(p, p + m + 1, p + 1, p + 1, p + m + 1, p + m + 2); } } twistGeo = new T.BufferGeometry(); twistGeo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); twistGeo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); twistGeo.setIndex(idx); return twistGeo; }
export function marbleMesh(id) {
  const a = (MARBLES[id] || MARBLES.ramune).art, G = new T.Group(); let s = skins[id];
  if (!s) { s = skins[id] = {}; if (a.kind === 'metal') s.m = new T.MeshStandardMaterial({ color: a.a, metalness: 1, roughness: .16 }); else if (['glass', 'cateye', 'bubble'].includes(a.kind)) { s.m = new T.MeshPhysicalMaterial({ color: a.kind === 'glass' ? a.a : '#e6f4f2', transparent: true, opacity: a.kind === 'glass' ? .62 : a.kind === 'bubble' ? .5 : .38, ...(a.kind === 'bubble' ? { color: a.a, iridescence: 1, iridescenceIOR: 1.6 } : {}), roughness: .04, clearcoat: 1, clearcoatRoughness: .03, depthWrite: false }); s.core = new T.MeshStandardMaterial({ color: a.kind === 'glass' ? '#f4fdff' : a.a, emissive: a.kind === 'glass' ? '#7fc7d0' : a.a, emissiveIntensity: .25, side: T.DoubleSide, roughness: .4 }); if (a.kind === 'bubble') s.core = null; }
    else s.m = new T.MeshPhysicalMaterial({ map: paint(512, 256, (g, w, h) => ART[a.kind](g, w, h, a), { seed: 11 }), roughness: a.rough ?? .3, clearcoat: a.rough > .5 ? .2 : .9, clearcoatRoughness: .1, ...(a.metal ? { metalness: a.metal } : {}), ...(a.kind === 'galaxy' ? { emissive: '#8a7bff', emissiveIntensity: .12 } : {}) }); }
  const b = new T.Mesh(ballGeo, s.m); b.castShadow = true; b.receiveShadow = !s.core && a.kind !== 'bubble'; G.add(b); if (s.core) { b.renderOrder = 1; const c = new T.Mesh(twist(), s.core); c.castShadow = true; G.add(c); }
  return G;
}

/* ---------- the room ---------- */
export function room(scene, renderer) {
  const m = materials(), box = (w, h, d, x, y, z, mat, cast = true) => { const b = new T.Mesh(new T.BoxGeometry(w, h, d), mat); b.position.set(x, y, z); b.castShadow = cast; b.receiveShadow = true; scene.add(b); return b; };
  const pm = new T.PMREMGenerator(renderer), env = new RoomEnvironment(); scene.environment = pm.fromScene(env, .04).texture;
  const top = paint(1024, 1024, (g, w, h) => { for (let i = 0; i < 6; i++) { g.save(); g.beginPath(); g.rect(0, i * h / 6, w, h / 6); g.clip(); g.translate(0, i * h / 6); grain(g, w, h / 6, ['#c99e6c', '#d2a874', '#c49662', '#cfa470', '#c79a68', '#d4ab79'][i], '#6d4420', 46, .22, i % 3 === 0 ? 1 : 0); g.fillStyle = '#5a3516'; g.globalAlpha = .4; g.fillRect(0, 0, w, 2); g.restore(); } }); top.repeat.set(2.2, 1);
  const tm = new T.MeshStandardMaterial({ map: top, roughness: .5 });
  const tableG = new T.Group(); scene.add(tableG);
  const drawTable = () => {
    tableG.traverse(o => o.geometry?.dispose()); tableG.clear(); const { w, d, h, floor } = TABLE, put = (a, b, c, x, y, z, mat) => { const q = new T.Mesh(new T.BoxGeometry(a, b, c), mat); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; tableG.add(q); }, big = w > 60;
    top.repeat.set(2.2 * w / 60, d / 38); put(w, h, d, 0, -h / 2, 0, [m.walnut, m.walnut, tm, m.walnut, m.walnut, m.walnut]);
    for (const x of big ? [-1, 0, 1] : [-1, 1]) for (const z of [-1, 1]) put(2.2, -floor - h, 2.2, x * (w / 2 - 2.4), (floor - h) / 2, z * (d / 2 - 2.4), m.walnut);
    for (const z of [-1, 1]) put(w - 5, 2, .8, 0, -h - 1, z * (d / 2 - 2.4), m.walnut);
    if (big) for (const x of [-1, 1]) put(.12, .03, d, x * w / 6, .005, 0, m.walnut); // the seams where the leaves join
  };
  const tatami = paint(512, 512, (g, w, h) => { g.fillStyle = '#d3caa2'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 3) { g.globalAlpha = .12 + rnd() * .16; g.fillStyle = y % 2 ? '#a79b68' : '#efe8cc'; g.fillRect(0, y, w, 1.6); } g.globalAlpha = 1; g.fillStyle = '#4a5a45'; g.fillRect(0, 0, w, 16); g.fillRect(0, h - 16, w, 16); }); tatami.repeat.set(3, 6);
  const floor = new T.Mesh(new T.PlaneGeometry(200, 200), new T.MeshStandardMaterial({ map: tatami, roughness: .95 })); floor.rotation.x = -Math.PI / 2; floor.position.y = TABLE.floor; floor.receiveShadow = true; scene.add(floor);
  const wallM = new T.MeshStandardMaterial({ roughness: 1, map: paint(512, 512, (g, w, h) => fibres(g, w, h, '#e7d9bd', ['#fff', '#b79e72'], 3000, .06)) }); wallM.map.repeat.set(4, 2);
  const shoji = paint(512, 512, (g, w, h) => { const q = g.createLinearGradient(0, 0, w, h); q.addColorStop(0, '#fffaf0'); q.addColorStop(1, '#ffeccb'); g.fillStyle = q; g.fillRect(0, 0, w, h); g.fillStyle = '#7a5231'; for (let i = 0; i <= 4; i++) g.fillRect(i * (w - 10) / 4, 0, 10, h); for (let i = 0; i <= 6; i++) g.fillRect(0, i * (h - 10) / 6, w, 10); g.fillRect(0, 0, 22, h); g.fillRect(w - 22, 0, 22, h); }); shoji.repeat.set(4, 1);
  const glow = new T.MeshBasicMaterial({ map: shoji, toneMapped: false }), H = 78, y0 = TABLE.floor + H / 2;
  const walls = [[0, -100, 0], [0, 100, Math.PI], [-100, 0, Math.PI / 2], [100, 0, -Math.PI / 2]].map(([x, z, r]) => { const w = new T.Mesh(new T.PlaneGeometry(200, H), wallM); w.position.set(x, y0, z); w.rotation.y = r; scene.add(w); return w; });
  for (const [x, z, r] of [[0, -99.5, 0], [-99.5, 0, Math.PI / 2]]) { const s = new T.Mesh(new T.PlaneGeometry(130, 46), glow); s.position.set(x, TABLE.floor + 27, z); s.rotation.y = r; scene.add(s); }
  // a low shelf with a few things on it, for depth
  const sh = new T.Group(); const add = (w, h, d, x, y, z, mat) => { const b = new T.Mesh(new T.BoxGeometry(w, h, d), mat); b.position.set(x, y, z); sh.add(b); };
  add(60, 1.4, 12, 0, 13, 0, m.walnut); add(60, 1.4, 12, 0, 1, 0, m.walnut); for (const x of [-29, 0, 29]) add(1.4, 13, 12, x, 7, 0, m.walnut); ['red', 'blue', 'yellow', 'green', 'white', 'teal', 'red', 'ink', 'orange'].forEach((c, i) => add(1.6 + (i % 3) * .5, 7 + (i * 7 % 4), 8, -26 + i * 2.7, 5.5, 0, m[c])); ['yellow', 'red', 'blue'].forEach((c, i) => add(4, 4, 4, 12 + i * 5, 15.7, 0, m[c])); add(4, 4, 4, 14.5, 19.7, 0, m.green);
  const pot = new T.Mesh(new T.CylinderGeometry(3, 2.2, 5, 24), m.white); pot.position.set(-20, 16.2, 0); sh.add(pot); for (let i = 0; i < 14; i++) { const l = new T.Mesh(new T.SphereGeometry(1, 10, 8), m.moss); l.scale.set(1.1, 4.4, .5); l.position.set(-20 + Math.cos(i * 2.4) * 2.6, 21 + (i % 4), Math.sin(i * 2.4) * 2.6); l.rotation.set(Math.sin(i * 2.4) * .6, i, -Math.cos(i * 2.4) * .6); sh.add(l); } sh.position.set(66, TABLE.floor, -88); scene.add(sh);
  const sh2 = sh.clone(); sh2.position.set(-88, TABLE.floor, 74); sh2.rotation.y = Math.PI / 2; scene.add(sh2);
  const rug = new T.Mesh(new T.CircleGeometry(52, 64), new T.MeshStandardMaterial({ map: paint(512, 512, (g, w, h) => { fibres(g, w, h, '#3f6f92', ['#fff', '#17324a'], 5000, .1); g.strokeStyle = '#f0e6cf'; g.lineWidth = 10; for (const r of [240, 215]) { g.beginPath(); g.arc(w / 2, h / 2, r, 0, 7); g.stroke(); } }), roughness: 1 })); rug.rotation.x = -Math.PI / 2; rug.position.y = TABLE.floor + .05; rug.receiveShadow = true; scene.add(rug);


  const hemi = new T.HemisphereLight('#fff6e6', '#b98f63', 1.1), sun = new T.DirectionalLight('#ffe8c4', 2.6), fill = new T.DirectionalLight('#cfe2ff', .5); sun.position.set(-34, 52, -26); fill.position.set(30, 30, 40);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const c = sun.shadow.camera; c.left = -40; c.right = 40; c.top = 34; c.bottom = -34; c.near = 5; c.far = 130; sun.shadow.bias = -.0006; sun.shadow.normalBias = .05; sun.shadow.radius = 7; scene.add(hemi, sun, fill);
  const lamp = new T.PointLight('#ffbf78', 0, 140, 1.2); lamp.position.set(8, 34, 6); scene.add(lamp);
  const setMood = night => { scene.background = hex(night ? '#1c1a26' : '#e9dcc2'); scene.environmentIntensity = night ? .22 : .32; hemi.intensity = night ? .5 : 1.0; hemi.color.set(night ? '#8c9ad0' : '#fff6e6'); sun.color.set(night ? '#ffc98c' : '#ffe8c4'); sun.intensity = night ? 1.5 : 2.25; fill.intensity = night ? .2 : .4; lamp.intensity = night ? 160 : 0; glow.color.set(night ? '#39456e' : '#ffffff'); };
  const setSize = () => { drawTable(); const k = TABLE.w / 60, q = Math.max(1, k * .95); c.left = -40 * q; c.right = 40 * q; c.top = 34 * q; c.bottom = -34 * q; c.far = 130 * q; c.updateProjectionMatrix(); sun.shadow.mapSize.setScalar(k > 1 && renderer.capabilities.maxTextureSize >= 8192 ? 4096 : 2048); sun.shadow.map?.dispose(); sun.shadow.map = null; sun.position.set(-34, 52, -26).multiplyScalar(q); rug.scale.setScalar(k > 1 ? 1.7 : 1); }; setSize();
  return { table: tableG, floor, setMood, walls, setSize };
}
