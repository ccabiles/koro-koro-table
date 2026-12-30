// Every part of the toy box: its shape, its ports, its colliders and what it does while running.
// Lengths: a marble has radius 0.35. A track's port is the bottom of its groove, always sloping down by G.
import * as T from 'three';
import { RoundedBoxGeometry } from 'rounded-box';

export const R = 0.35, G = 0.08, GRAV = 22;
const V = (x, y, z) => new T.Vector3(x, y, z);
const D = Math.PI / 180;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/* Height along a run: falls by `drop` over length L, and joins the port slope at both ends. */
export const fall = (L, drop, g0 = G, g1 = G) => t => {
  const t2 = t * t, t3 = t2 * t;
  return (t3 - 2 * t2 + t) * -g0 * L - (3 * t2 - 2 * t3) * drop + (t3 - t2) * -g1 * L;
};
const run = (L, drop = G * L, x0 = 0, y0 = 0, z0 = 0) => { const h = fall(L, drop); return t => V(x0 + L * t, y0 + h(t), z0); };
const line = (a, b) => t => V(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t));

/* World-size texture coordinates, with the grain along the longest side. */
function grainUV(geo, s = 0.25) {
  geo.computeBoundingBox();
  const size = geo.boundingBox.getSize(V()), ax = ['x', 'y', 'z'].sort((a, b) => size[b] - size[a]);
  const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const N = { x: Math.abs(n.getX(i)), y: Math.abs(n.getY(i)), z: Math.abs(n.getZ(i)) };
    const Q = { x: p.getX(i), y: p.getY(i), z: p.getZ(i) };
    const facing = N.x > N.y ? (N.x > N.z ? 'x' : 'z') : (N.y > N.z ? 'y' : 'z');
    const [u, v] = ax.filter(a => a !== facing);
    uv[2 * i] = Q[u] * s; uv[2 * i + 1] = Q[v] * s;
  }
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
  return geo;
}

export class Kit {
  constructor(m = 1) {
    this.m = m; this.ports = []; this.lines = []; this.feet = []; this.zones = []; this.nodes = {};
    this.body = this.cur = { meshes: [], cols: [] }; this.start = null; this.minY = 0;
  }
  add(geo, mat, opt = {}) {
    if (this.m < 0) {
      for (const k of ['position', 'normal']) { const a = geo.attributes[k]; for (let i = 0; i < a.count; i++) a.setZ(i, -a.getZ(i)); }
      if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]);
      const ix = geo.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
    }
    this.cur.meshes.push({ geo, mat, ...opt });
    if (this.cur === this.body) { geo.computeBoundingBox(); this.minY = Math.min(this.minY, geo.boundingBox.min.y); }
    return geo;
  }
  /* A part of the piece that moves. kind: 'vis' looks only, 'dyn' free body, 'kin' moved by script but solid. */
  node(id, p, fn, o = {}) {
    const n = { id, kind: 'vis', p, e: [0, 0, 0], ...o, meshes: [], cols: [] };
    const was = this.cur; this.cur = this.nodes[id] = n; fn(this); this.cur = was; return n;
  }
  col(c) { this.cur.cols.push(c); }
  box(w, h, d, p, mat, o = {}) {
    if (mat) {
      const r = o.r ?? Math.min(0.07, w * .2, h * .2, d * .2);
      const g = grainUV(new RoundedBoxGeometry(w, h, d, 2, r));
      if (o.e) g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...o.e)));
      this.add(g.translate(...p), mat, o.mesh);
    }
    if (o.solid !== false) this.col({ t: 'box', h: [w / 2, h / 2, d / 2], p, e: o.e || [0, 0, 0], fr: o.fr, re: o.re });
  }
  cyl(r, h, p, mat, o = {}) {
    if (mat) {
      const g = grainUV(new T.CylinderGeometry(o.r2 ?? r, r, h, o.seg || 24));
      if (o.e) g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...o.e)));
      this.add(g.translate(...p), mat, o.mesh);
    }
    if (o.solid !== false) this.col({ t: 'cyl', r, h: h / 2, p, e: o.e || [0, 0, 0], fr: o.fr, re: o.re });
  }
  ball(r, p, mat) { this.add(new T.SphereGeometry(r, 24, 16).translate(...p), mat); }
  ring(r, tube, p, mat, e) {
    const g = new T.TorusGeometry(r, tube, 10, 40); if (e) g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...e)));
    this.add(g.translate(...p), mat);
  }
  /* Surface of revolution round a vertical axis; pts are [radius, height]. */
  lathe(pts, p, mat, o = {}) {
    const g = new T.LatheGeometry(pts.map(q => new T.Vector2(q[0], q[1])), o.seg || 48).translate(...p);
    if (mat) this.add(g, mat);
    if (o.solid !== false) this.trimesh(g.attributes.position.array, g.index.array, !mat);
    return g;
  }
  trimesh(pos, idx, flip = true) {
    const v = new Float32Array(pos);
    if (flip && this.m < 0) for (let i = 2; i < v.length; i += 3) v[i] = -v[i];
    const ix = new Uint32Array(idx); if (flip && this.m < 0) for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
    this.col({ t: 'mesh', v, i: ix });
  }
  /* A wooden channel along a path. w = half the flat floor (0 is a round groove), wall = extra side height. */
  sweep(path, o = {}) {
    const len = o.len ?? path(0).distanceTo(path(.25)) + path(.25).distanceTo(path(.5)) + path(.5).distanceTo(path(.75)) + path(.75).distanceTo(path(1));
    const n = o.n || Math.max(6, Math.ceil(len * 3)), wf = typeof o.w === 'function' ? o.w : () => o.w || 0;
    const wallf = typeof o.wall === 'function' ? o.wall : () => o.wall || 0, r = .5, th = .13, K = 7;
    const frames = [], h = 1e-3; let dist = 0, prev;
    for (let i = 0; i <= n; i++) {
      const t = i / n, P = path(t), tan = path(Math.min(1, t + h)).sub(path(Math.max(0, t - h))).normalize();
      if (prev) dist += P.distanceTo(prev); prev = P;
      const up = o.up ? o.up(t) : V(0, 1, 0), S = tan.clone().cross(up).normalize(), N = S.clone().cross(tan), b = o.bank ? o.bank(t) : 0;
      const N2 = N.clone().multiplyScalar(Math.cos(b)).addScaledVector(S, Math.sin(b)), S2 = S.multiplyScalar(Math.cos(b)).addScaledVector(N, -Math.sin(b));
      frames.push({ P, S: S2, N: N2, w: wf(t), wall: wallf(t), dist });
    }
    const inner = f => {
      const a = [[-f.w - r, r + f.wall, 1, 0]];
      for (let k = 0; k <= K; k++) { const q = Math.PI + k / K * Math.PI / 2; a.push([-f.w + r * Math.cos(q), r + r * Math.sin(q), -Math.cos(q), -Math.sin(q)]); }
      for (let k = 0; k <= K; k++) { const q = Math.PI * 1.5 + k / K * Math.PI / 2; a.push([f.w + r * Math.cos(q), r + r * Math.sin(q), -Math.cos(q), -Math.sin(q)]); }
      a.push([f.w + r, r + f.wall, -1, 0]); return a;
    };
    const flats = f => {
      const W = f.w + r, X = W + th, H = r + f.wall;
      const q = [[W, H], [X, H], [X, .02], [X - .3, -.2], [-X + .3, -.2], [-X, .02], [-X, H], [-W, H]], out = [];
      for (let k = 0; k < q.length - 1; k++) { const a = q[k], b = q[k + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l * -1, ny = (b[0] - a[0]) / l; out.push([[...a, nx * -1, ny * -1], [...b, nx * -1, ny * -1]]); }
      return out;
    };
    const strip = get => {
      const pos = [], nor = [], uv = [], idx = [], c = get(frames[0]).length;
      for (const f of frames) { let d = 0, pr; for (const q of get(f)) {
        if (pr) d += Math.hypot(q[0] - pr[0], q[1] - pr[1]); pr = q;
        const p = f.P.clone().addScaledVector(f.S, q[0]).addScaledVector(f.N, q[1]), nn = V().addScaledVector(f.S, q[2]).addScaledVector(f.N, q[3]);
        pos.push(p.x, p.y, p.z); nor.push(nn.x, nn.y, nn.z); uv.push(f.dist * .22, d * .25);
      } }
      for (let i = 0; i < n; i++) for (let j = 0; j < c - 1; j++) { const a = i * c + j, b = a + 1, d = a + c, e = d + 1; idx.push(a, d, b, b, d, e); }
      // face the way the normals point
      const j0 = c >> 1 > 1 ? 4 : 0, A = V().fromArray(pos, j0 * 3), B = V().fromArray(pos, (c + j0) * 3), C = V().fromArray(pos, (j0 + 1) * 3), k0 = V().fromArray(nor, j0 * 3); // skip the first strip, which is empty when there is no wall
      if (B.sub(A).cross(C.sub(A)).dot(k0) < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
    };
    const gi = strip(inner);
    const cv = [], ci = [];
    { const c = inner(frames[0]).length; cv.push(...gi.attributes.position.array); ci.push(...gi.index.array); void c; }
    const outer = o.mat || 'wood';
    this.add(gi, o.floor || 'wood');
    const nf = flats(frames[0]).length;
    for (let k = 0; k < nf; k++) {
      const g = strip(f => flats(f)[k]);
      if (k === 0 || k === 1 || k === nf - 1 || k === nf - 2) { const base = cv.length / 3; cv.push(...g.attributes.position.array); ci.push(...[...g.index.array].map(i => i + base)); }
      this.add(g, k === 0 || k === nf - 1 ? 'wood' : outer);
    }
    for (const [f, s] of [[frames[0], -1], [frames[n], 1]]) { // end faces
      const a = inner(f), b = flats(f).slice(1, -1).map(q => q[0]).concat([flats(f).at(-2)[1]]);
      const sh = new T.Shape([...a.map(q => new T.Vector2(q[0], q[1])), ...b.map(q => new T.Vector2(q[0], q[1]))]);
      const g = new T.ShapeGeometry(sh), p = g.attributes.position, tan = f.N.clone().cross(f.S), nn = g.attributes.normal;
      for (let i = 0; i < p.count; i++) { const q = f.P.clone().addScaledVector(f.S, p.getX(i)).addScaledVector(f.N, p.getY(i)); p.setXYZ(i, q.x, q.y, q.z); nn.setXYZ(i, tan.x * s, tan.y * s, tan.z * s); }
      const ix = g.index.array, A = V().fromBufferAttribute(p, ix[0]), B = V().fromBufferAttribute(p, ix[1]), C = V().fromBufferAttribute(p, ix[2]);
      if (B.sub(A).cross(C.sub(A)).dot(tan) * s < 0) for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
      this.add(g, outer);
    }
    this.trimesh(cv, ci);
    if (o.line !== false) this.lines.push(frames.filter((_, i) => i % 2 === 0 || i === n).map(f => [f.P.x, f.P.y + R, f.P.z * this.m]));
    if (o.feet !== false) {
      const at = q => { const f = frames[Math.round(q * n)]; return [f.P.x, f.P.y - .2, f.P.z]; };
      if (len > 5.5) { this.foot(at(.18), at(.28), at(.08)); this.foot(at(.82), at(.72), at(.92)); } else this.foot(at(.5), at(.3), at(.7), at(.15), at(.85));
    }
  }
  /* A clear tube along a path. The path is the bottom of the bore, like a track's groove. up(t) or side says which way is up in it. */
  pipe(path, o = {}) {
    const len = o.len, n = o.n || Math.ceil(len * 3.2), r = .5, th = .07, C = 20, h = 1e-3, F = [];
    for (let i = 0; i <= n; i++) { const t = i / n, P = path(t), tan = path(Math.min(1, t + h)).sub(path(Math.max(0, t - h))).normalize(), S = o.side ? V(0, 0, 1) : tan.clone().cross(o.up ? o.up(t) : V(0, 1, 0)).normalize(), N = S.clone().cross(tan); F.push({ P, S, N, tan, c: P.clone().addScaledVector(N, r) }); }
    const skin = (q, out) => { const pos = [], nor = [], uv = [], ix = []; F.forEach((f, i) => { for (let k = 0; k <= C; k++) { const a = k / C * 2 * Math.PI, d = V().addScaledVector(f.S, Math.cos(a)).addScaledVector(f.N, Math.sin(a)), p = f.c.clone().addScaledVector(d, q); pos.push(p.x, p.y, p.z); nor.push(d.x * out, d.y * out, d.z * out); uv.push(i * .1, k / C); } });
      for (let i = 0; i < n; i++) for (let k = 0; k < C; k++) { const a = i * (C + 1) + k, b = a + 1, c = a + C + 1, d = c + 1; out > 0 ? ix.push(a, b, c, b, d, c) : ix.push(a, c, b, b, c, d); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return g; };
    const bore = skin(r, -1); this.trimesh([...bore.attributes.position.array], [...bore.index.array]); const shell = skin(r + th, 1), si = shell.index.array; for (let i = 0; i < si.length; i += 3) { const t = si[i]; si[i] = si[i + 1]; si[i + 1] = t; } this.add(shell, o.glass || 'pipe');
    const bands = o.bands || (len > 5.5 ? [0, .5, 1] : [0, 1]); for (const t of bands) { const i = Math.round(t * n), f = F[i], g = new T.TorusGeometry(r + .1, .085, 10, 36); g.scale(1, 1, 1.5); g.applyMatrix4(new T.Matrix4().makeBasis(f.S, f.N, f.tan.clone().negate()).setPosition(f.c.clone().addScaledVector(f.tan, t === 0 ? .1 : t === 1 ? -.1 : 0))); this.add(g, o.mat || 'blue'); }
    this.lines.push(F.filter((_, i) => i % 2 === 0 || i === n).map(f => { const p = f.P.clone().addScaledVector(f.N, R); return [p.x, p.y, p.z * this.m]; }));
    if (o.feet !== false) { const at = q => { const p = F[Math.round(q * n)].P; return [p.x, p.y - .1, p.z]; }; if (len > 5.5) { this.foot(at(.1), at(.2)); this.foot(at(.9), at(.8)); } else this.foot(at(.5), at(.3), at(.7)); }
  }
  foot(...c) { this.feet.push(c.map(p => [p[0], p[1], p[2] * this.m])); }
  port(dir, k, p, yaw = 0) { this.ports.push({ dir, k, p: [p[0], p[1], p[2] * this.m], yaw: yaw * this.m }); }
  in(p = [0, 0, 0], k = 'n', yaw = 0) { this.port('in', k, p, yaw); }
  out(p, yaw = 0, k = 'n') { this.port('out', k, p, yaw); }
  zone(min, max, fn) { this.zones.push({ min, max, fn }); }
  onRun(fn) { this.start = fn; }
}

/* ---------- things several parts share ---------- */

const PAINT = ['red', 'blue', 'yellow', 'green'];
export const CHANNELS = PAINT;

/* A short channel under a falling marble, with a closed back. Leaves at [x+len, y - G*len]. */
function catcher(B, x, y, len, mat, z = 0, w = 0) {
  B.sweep(run(len + .7, G * (len + .7), x - .7, y + G * .7, z), { mat, w: t => w * (1 - smooth(t * 1.7 - .5)), wall: t => .8 * (1 - smooth(t * 1.6 - .5)) });
  B.box(.14, 1.75, 1.26 + 2 * w, [x - .77, y + .5, z], mat);
}

/* A short hop from wherever the marble is onto the start of a track, then away at speed v. */
const hop = (api, b, to, v, s = .26, done) => { const a = [...b.l]; api.carry(b, t => [lerp(a[0], to[0], t), lerp(a[1], to[1], t) + .5 * t * (1 - t), lerp(a[2], to[2], t)], s, () => { b.freed = api.time; api.free(b, v); done && done(); }, null, 0); b.carry.roll = true; };

/* Takes one marble at a time from `zone`, moves it along path(t), lets it go with speed v, and comes back for the next. */
function carrier(B, o) {
  const q = [];
  B.zone(o.min, o.max, (b, api) => {
    if (b.carry || b.hold || b.lastCarrier === api.id && api.time - b.freed < 1.5) return;
    if (o.steer) o.steer(b, api);
    b.hold = true; api.hold(b); q.push(b);
  });
  B.onRun(api => {
    let busy = false, back = -1; q.length = 0; o.init && o.init(api);
    return dt => {
      if (back >= 0) { back += dt / (o.ret || 1); o.move && o.move(1 - clamp(back, 0, 1), api, null, true); if (back >= 1) { back = -1; busy = false; } }
      if (!busy && q.length) {
        const b = q.shift(); busy = true; b.hold = false; o.grab && o.grab(api, b);
        api.carry(b, t => { const p = o.path(t); return [p[0], p[1], p[2]]; }, o.dur, () => {
          b.lastCarrier = api.id; b.freed = api.time;
          const v = typeof o.v === 'function' ? o.v(api) : o.v; if (o.land) { b.l = o.path(1); hop(api, b, o.land, v); } else api.free(b, v, o.fly && o.fly(api)); o.done && o.done(api, b);
          if (o.once) return; if (o.ret) back = 0; else busy = false;
        }, (t, b) => o.move && o.move(t, api, b, false), o.pre ?? .3); b.carry.roll = !!o.roll;
      }
      o.tick && o.tick(dt, api);
    };
  });
}

/* Speed that throws a marble from a to b in time s. */
const throwV = (a, b, s) => [(b[0] - a[0]) / s, (b[1] - a[1]) / s + GRAV * s / 2, (b[2] - a[2]) / s];

function wheelPair(B, x, y, z, r, mat = 'ink') { for (const s of [-1, 1]) { B.cyl(r, .22, [x, y, s * z], mat, { e: [Math.PI / 2, 0, 0], solid: false }); B.cyl(r * .45, .26, [x, y, s * z], 'yellow', { e: [Math.PI / 2, 0, 0], solid: false }); } }

/* A row of dominoes on a level tray, ending at a marble that waits to be nudged. */
function dominoRun(B, o) {
  const pts = o.pts; // [x, y, z, yaw, scale]
  pts.forEach(([x, y, z, yaw, s = 1], i) => {
    const w = .82 * s, h = 1.45 * s, th = (o.thick || .22) * (o.books ? s * 1.1 : 1);
    B.node('d' + i, [x, y + h / 2 + .012, z], K => {
      const mat = o.books ? ['red', 'blue', 'green', 'yellow', 'ink'][i % 5] : ['white', 'red', 'white', 'blue', 'white', 'yellow', 'white', 'green'][i % 8];
      if (o.books) { K.box(th * .72, h * .94, w * .95, [0, 0, .02 * s], 'paper', { solid: false, r: .01 }); for (const k of [-1, 1]) K.box(th * .15, h, w, [k * th * .42, 0, 0], mat, { solid: false, r: .02 }); K.box(th, h, .06 * s, [0, 0, -w / 2], mat, { solid: false, r: .02 }); K.col({ t: 'box', h: [th / 2, h / 2, w / 2], p: [0, 0, 0], e: [0, 0, 0], fr: .12 }); }
      else K.box(th, h, w, [0, 0, 0], mat, { fr: .4 });
    }, { kind: 'dyn', e: [0, yaw, 0], dens: o.dens || .2 });
  });
  const w = o.wait;
  B.zone([1, -.6, -.6], [1.75, .9, .6], (b, api) => { if (b.v[0] > .3 && b.v[0] < 3.5 && api.tilt('d0') < .1) api.nudgeV(b, [3.6, 0, 0], .25); else if (b.v[0] > 4.8) api.nudgeV(b, [4.5, 0, b.v[2] * .5], .35); }); // enough of a push for the first one
  B.waiting = [{ p: [w[0], w[1] + R, w[2]] }];
  B.onRun(api => {
    const b = api.waiting(0); let gone = false, last = 'd' + (pts.length - 1), clacks = pts.map(() => false);
    return () => {
      pts.forEach((_, i) => { if (!clacks[i] && api.tilt('d' + i) > .18) { clacks[i] = true; api.sound('clack', .5, 1 + (i % 5) * .06); } });
      if (!gone && api.tilt(last) > (o.need || .55)) { gone = true; api.free(b, [Math.cos(w[3] || 0) * 1.6, 0, -Math.sin(w[3] || 0) * 1.6 ]); api.sound('click', .6); }
    };
  });
}

const flagNode = (B, p, big = 1) => {
  B.node('flag', p, K => {
    K.cyl(.05, 2.4 * big, [0, 1.2 * big, 0], 'white', { solid: false });
    K.box(1.5 * big, .95 * big, .05, [.78 * big, 1.9 * big, 0], 'flag', { solid: false, r: .02, mesh: { flat: true } });
    K.ball(.1, [0, 2.45 * big, 0], 'red');
  }, { e: [0, 0, -Math.PI / 2 * 1.02] });
};

function signalPost(B, x, y, z, ch, id = 'lamp') { B.cyl(.05, 1, [x, y + .5, z], 'steel', { solid: false }); B.node(id, [x, y + 1.05, z], K => K.ball(.17, [0, 0, 0], ch)); B.anchor = [x, y + 1.05, z * B.m]; }

/* ---------- the catalogue ---------- */

export const CATS = [
  ['track', 'Tracks'], ['pipe', 'Clear pipes'], ['trick', 'Tricks'], ['lift', 'Lifts'], ['launch', 'Launchers'], ['ride', 'Vehicles'], ['switch', 'Switches'], ['domino', 'Dominoes'], ['wide', 'Race lanes'], ['prop', 'Furniture'], ['end', 'Start and goal'],
];
export const PARTS = {};
const def = (id, cat, name, about, build, o = {}) => { PARTS[id] = { id, cat, name, about, build, ...o }; };

/* Start and goal */
def('start', 'end', 'Start chute', 'Holds up to five marbles and lets them go.', (B, o) => {
  const L = 5; B.sweep(run(L), { mat: 'red' }); B.out([L, -G * L, 0]);
  B.box(.14, .8, 1.26, [-.07, .3, 0], 'red');
  B.box(.3, 1.5, .22, [L - .6, .35, .78], 'red', { solid: false }); B.box(.3, 1.5, .22, [L - .6, .35, -.78], 'red', { solid: false });
  B.node('gate', [L - .6, .5, 0], K => { K.box(.12, .7, .9, [0, 0, 0], 'yellow', { solid: false }); K.box(.3, .16, 1.78, [0, .6, 0], 'yellow', { solid: false }); });
  B.grid = [0, 1, 2, 3, 4].map(i => { const x = L - 1.05 - i * .76; return [x, -G * x + R + .01, 0]; });
  B.onRun(api => dt => api.pose('gate', [L - .6, .5 + .75 * smooth(api.time / .35), 0]));
}, { count: 5 });
def('goal', 'end', 'Goal cup', 'Reach it to raise the flag. Holds every marble that arrives.', (B) => {
  B.in(); B.sweep(run(1.6), { mat: 'yellow' });
  const x = 3.2, y = -1.5; B.box(3.2, .2, 3.2, [x, y, 0], 'yellow'); B.box(2.9, .06, 2.9, [x, y + .12, 0], 'felt', { solid: false });
  for (const s of [-1, 1]) { B.box(3.2, 1.2, .16, [x, y + .55, s * 1.52], 'yellow'); }
  B.box(.16, 2.2, 3.2, [x + 1.52, y + 1.05, 0], 'yellow'); B.box(.16, .8, 3.2, [x - 1.52, y + .35, 0], 'yellow');
  flagNode(B, [x + 1.3, y + .4, 1.75]); B.foot([x, y - .1, 0], [x - 1, y - .1, 1], [x + 1, y - .1, -1]);
  B.zone([1.7, -1.5, -1.6], [4.8, -.55, 1.6], (b, api) => { if (!b.goal) { api.goal(b); api.sound('bell', .8); } });
  B.onRun(api => { let t = 0; return dt => { if (api.goals()) t = Math.min(1, t + dt * 1.6); api.pose('flag', [x + 1.3, y + .4, 1.75], [0, 0, -Math.PI / 2 * 1.02 * (1 - smooth(t) * 1 + Math.sin(t * Math.PI * 2) * .06 * (1 - t))]); }; });
});

/* Tracks */
def('short', 'track', 'Short track', 'Two marbles long. Good for closing a small gap.', B => { const L = 2; B.sweep(run(L), { mat: 'blue' }); B.in(); B.out([L, -G * L, 0]); });
def('straight', 'track', 'Straight track', 'A gentle downhill run.', B => { const L = 4; B.sweep(run(L), { mat: 'blue' }); B.in(); B.out([L, -G * L, 0]); });
def('long', 'track', 'Long track', 'Twice the length of a straight.', B => { const L = 8; B.sweep(run(L), { mat: 'blue' }); B.in(); B.out([L, -G * L, 0]); });
def('curve', 'track', 'Quarter turn', 'Turns the marble 90 degrees. Flip it to turn the other way.', B => {
  const r = 2.6, L = r * Math.PI / 2, y = L * G; B.sweep(t => V(r * Math.sin(t * Math.PI / 2), -y * t, r * (1 - Math.cos(t * Math.PI / 2))), { mat: 'green', bank: t => .42 * Math.sin(t * Math.PI), wall: t => .15 * Math.sin(t * Math.PI), n: 16 });
  B.in(); B.out([r, -y, r], -Math.PI / 2);
});
def('bend', 'track', 'Eighth turn', 'Turns the marble 45 degrees.', B => {
  const r = 3.6, a = Math.PI / 4, L = r * a, y = L * G; B.sweep(t => V(r * Math.sin(t * a), -y * t, r * (1 - Math.cos(t * a))), { mat: 'green', bank: t => .25 * Math.sin(t * Math.PI), n: 10 });
  B.in(); B.out([r * Math.sin(a), -y, r * (1 - Math.cos(a))], -a);
});
def('ess', 'track', 'S-bend', 'Slides the track sideways without changing direction.', B => { const L = 6, z = 2.6; B.sweep(t => V(L * t, -G * L * t, z * smooth(t)), { mat: 'green', wall: .1, bank: t => .3 * Math.sin(t * 2 * Math.PI), n: 22 }); B.in(); B.out([L, -G * L, z]); });
def('ramp', 'track', 'Ramp', 'Drops a little and picks up speed.', B => { const L = 5; B.sweep(run(L, 1.6), { mat: 'red' }); B.in(); B.out([L, -1.6, 0]); });
def('slide', 'track', 'Big slide', 'A long drop, fast enough for loops and jumps. Two in a row will throw the marble off.', B => { const L = 7; B.sweep(run(L, 5.6), { mat: 'red', wall: t => .25 * Math.sin(t * Math.PI), n: 26 }); B.in(); B.out([L, -5.6, 0]); });
def('flex', 'track', 'Bendy track', 'Tap an open end, then another open end, and it grows to fit between them.', (B, o) => {
  const e = o.e || [6, -.6, 1.5, 0], k = Math.hypot(e[0], e[2]) * .5, d = [Math.cos(e[3]), -Math.sin(e[3])];
  const h = fall(1, -e[1], k * 2 * G, k * 2 * G); // height follows the same easing
  B.sweep(t => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, f = t * t * t, q = k * .8; return V(b * q + c * (e[0] - d[0] * q) + f * e[0], h(t), c * (e[2] - d[1] * q) + f * e[2]); }, { mat: 'cork', wall: .12, n: clamp(Math.round(k * 5), 10, 60) });
  B.in(); B.out([e[0], e[1], e[2]], e[3]);
}, { flex: true });
def('helix', 'track', 'Spiral tower', 'Two turns round a post on the way down.', B => {
  const r = 2, turns = 2, a = turns * 2 * Math.PI, drop = 3.4;
  B.sweep(t => V(r * Math.sin(a * t), -drop * t, r * (1 - Math.cos(a * t))), { mat: 'yellow', bank: t => .35 * smooth(t * 8) * smooth((1 - t) * 8), wall: .12, n: 76, len: a * r, feet: false });
  B.cyl(.3, drop + 1.4, [0, -drop / 2 - .1, r], 'walnut'); B.ball(.42, [0, .8, r], 'red'); B.foot([0, -drop - .8, r]);
  B.in(); B.out([0, -drop, 0]);
});

/* Tricks */
def('loop', 'trick', 'Loop-the-loop', 'Needs a fast marble. Put a big slide in front of it.', B => {
  const r = 1.32, a = Math.atan(G), e1 = [Math.cos(a), -Math.sin(a)], e2 = [Math.sin(a), Math.cos(a)], L1 = 1.7, L2 = 1.9, zs = 1.42, C = 2 * Math.PI * r, all = L1 + C + L2, ax = L1, ay = -G * L1;
  const at = t => { const s = t * all; if (s <= L1) return { p: V(s, -G * s, 0), u: V(e2[0], e2[1], 0) };
    if (s >= L1 + C) { const d = s - L1 - C; return { p: V(ax + e1[0] * d, ay + e1[1] * d, zs), u: V(e2[0], e2[1], 0) }; }
    const q = (s - L1) / r, i = r * Math.sin(q), j = r * (1 - Math.cos(q)); return { p: V(ax + i * e1[0] + j * e2[0], ay + i * e1[1] + j * e2[1], zs * smooth(q / 2 / Math.PI)), u: V(-Math.sin(q) * e1[0] + Math.cos(q) * e2[0], -Math.sin(q) * e1[1] + Math.cos(q) * e2[1], 0) }; };
  B.sweep(t => at(t).p, { up: t => at(t).u, n: 90, len: all, mat: 'red', wall: .1, feet: false });
  const end = [ax + e1[0] * L2, ay + e1[1] * L2, zs]; B.zone([0, -.5, -.6], [1.5, 2, .6], (b, api) => { if (b.v[0] > 6.8 && b.v[0] < 13) api.nudgeV(b, [Math.max(11.5, b.v[0]), -G * 11 - (b.l[1] > .45 ? 3 : 0), 0], .3); }); // keeps a good run-up good
  B.foot([.7, -.25, 0]); B.foot([end[0] - .7, end[1] - .15, zs]);
  B.in(); B.out(end);
});
def('jump', 'trick', 'Jump', 'Flies across the gap if the marble is quick, falls if it is slow.', B => {
  const L = 3.2, hy = t => -.25 * Math.sin(Math.min(1, t * 1.6) * Math.PI / 2) - .0 + .72 * Math.pow(clamp((t - .36) / .64, 0, 1), 2);
  B.sweep(t => V(L * t, hy(t), 0), { mat: 'red', wall: .1, n: 18 });
  B.zone([0, -.6, -.6], [1.1, 2, .6], (b, api) => { if (b.v[0] > 6.8 && b.v[0] < 13) api.nudgeV(b, [clamp(b.v[0], 10, 12), -.6 - (b.l[1] > .45 ? 3 : 0), 0], .3); });
  const x0 = 5.2, L2 = 6.3, h = fall(L2, 1.3, .3, G);
  B.sweep(t => V(x0 + L2 * t, -.75 + h(t), 0), { mat: 'yellow', w: t => .75 * (1 - smooth(t * 1.25 - .15)), wall: t => .75 * (1 - smooth(t * 1.2 - .1)), n: 22 });
  B.in(); B.out([x0 + L2, -2.05, 0]);
});
def('funnel', 'trick', 'Vortex funnel', 'The marble circles the bowl, faster and faster, and drops through the middle.', B => {
  const cx = 2.7, cz = 2.2, r0 = 3, r1 = .68, pts = [[r0, -.36], [r0, -1.15]];
  for (let i = 1; i <= 18; i++) { const r = lerp(r0, r1, i / 18), k = (1 / r - 1 / r0) / (1 / r1 - 1 / r0); pts.push([r, -1.15 - 1.1 * k - 1.0 * i / 18]); }
  pts.push([r1, -3.7]);
  B.sweep(run(1.35), { mat: 'blue', feet: false }); B.lathe(pts, [cx, 0, cz], 'shellwood');
  B.ring(r0, .09, [cx, -.36, cz], 'red', [Math.PI / 2, 0, 0]); B.ring(r1, .06, [cx, -3.7, cz], 'red', [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + .5; B.cyl(.11, 4.2, [cx + (r0 + .1) * Math.cos(a), -2.4, cz + (r0 + .1) * Math.sin(a)], 'walnut', { solid: false }); B.foot([cx + (r0 + .1) * Math.cos(a), -4.4, cz + (r0 + .1) * Math.sin(a)]); }
  catcher(B, cx, -4.6, 3.8, 'blue', cz, .24); B.in(); B.out([cx + 3.8, -4.6 - G * 3.8, cz]);
});
def('chimney', 'trick', 'Glass chimney', 'Straight down through a glass tube. Turns height into a fresh start.', B => {
  B.sweep(run(1.15), { mat: 'yellow', feet: false }); const x = 1.75, h = 4;
  B.lathe([[.62, .75], [.56, .3], [.52, -.2], [.52, -h + .55]].map(q => q), [x, 0, 0], 'glass', { solid: false, seg: 32 });
  // the tube is solid except where the track enters
  for (let i = 0; i < 10; i++) { const a = i / 10 * 2 * Math.PI, c = Math.cos(a); const top = c < -.6 ? -.35 : .75, bot = -h + .55; B.box(.08, top - bot, .4, [x + .58 * c, (top + bot) / 2, .58 * Math.sin(a)], null, { e: [0, -a, 0], fr: .1 }); }
  B.ring(.62, .07, [x, .75, 0], 'red', [Math.PI / 2, 0, 0]); B.ring(.54, .07, [x, -h + .55, 0], 'red', [Math.PI / 2, 0, 0]);
  B.cyl(.09, h + 1, [x, -h / 2, .72], 'walnut', { solid: false }); B.cyl(.09, h + 1, [x, -h / 2, -.72], 'walnut', { solid: false });
  catcher(B, x, -h - .6, 2.6, 'yellow'); B.in(); B.out([x + 2.6, -h - .6 - G * 2.6, 0]);
});
def('pegs', 'trick', 'Peg board', 'Rattles between brass pins. No two runs are the same.', B => {
  const L = 8, d = 2.6, h = fall(L, d), w = t => 1.6 * smooth(t * 5) * smooth((1 - t) * 3.4);
  B.sweep(t => V(L * t, h(t), 0), { mat: 'green', w, wall: .25, n: 40 });
  for (let i = 0; i < 5; i++) { const x = 2 + i * .86, n = i % 2 ? 4 : 3, a = Math.atan((h((x + .01) / L) - h((x - .01) / L)) / .02); for (let k = 0; k < n; k++) B.cyl(.09, .8, [x, h(x / L) + .38, (k - (n - 1) / 2) * 1.12], 'brass', { e: [0, 0, a], seg: 12, re: .4 }); }
  B.in(); B.out([L, -d, 0]);
});
def('xylo', 'trick', 'Xylophone stairs', 'Hops down eight bars and plays a scale.', B => {
  const n = 8, sx = .95, sy = .42, y0 = -.35; B.sweep(run(.8), { mat: 'blue', feet: false });
  const cols = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'violet', 'red'];
  for (let i = 0; i < n; i++) B.box(sx + .12, .16, 1.75 - i * .06, [1.3 + i * sx, y0 - i * sy - .1, 0], cols[i], { e: [0, 0, -G], fr: .5, re: .35, r: .05 });
  const mid = 1.3 + (n - 1) / 2 * sx, my = y0 - (n - 1) / 2 * sy, len = Math.hypot(n * sx, n * sy) + .6, a = -Math.atan(sy / sx);
  for (const s of [-1, 1]) { B.box(len, 1.5, .1, [mid, my + .55, s * .8], 'glass', { e: [0, 0, a], fr: .1 }); B.box(len, .14, .16, [mid, my - .24, s * .55], 'walnut', { e: [0, 0, a], solid: false }); }
  const x = .8 + n * sx, y = y0 - n * sy; B.sweep(run(3, G * 3 + .2, x - .1, y, 0), { mat: 'blue', w: t => .32 * (1 - smooth(t * 1.4)), wall: t => .7 * (1 - smooth(t * 1.2)) });
  B.foot([2, y0 - .75, 0], [2.6, y0 - 1, 0]); B.in(); B.out([x + 2.9, y - G * 3 - .2, 0]);
  B.zone([.8, y - .3, -1], [x, .6, 1], (b, api) => { const i = clamp(Math.floor((b.l[0] - .8) / sx), 0, n - 1); if (b.note !== api.id + ':' + i) { b.note = api.id + ':' + i; api.sound('note', .55, i); } });
});
def('fuji', 'trick', 'Mountain tunnel', 'Through the mountain and out the other side.', B => {
  const L = 6; B.sweep(run(L), { mat: 'green' });
  B.lathe([[2.55, -1.4], [2.1, -.5], [1.55, .7], [1.05, 2], [.8, 2.75], [.62, 3.3]], [L / 2, 0, 0], 'fuji', { solid: false });
  B.lathe([[.83, 2.72], [.62, 3.32], [.45, 3.42], [0, 3.3]], [L / 2, 0, 0], 'white', { solid: false });
  B.in(); B.out([L, -G * L, 0]);
});
def('taiko', 'trick', 'Taiko drums', 'Bounces across two drums and into the tray.', B => {
  B.sweep(run(1.2), { mat: 'red', feet: false });
  const d = [[2.4, -2.2], [5.6, -2.6]], tgt = [8.6, -2.9 + R, 0];
  for (const [x, y] of d) { B.lathe([[.95, -1.3], [1.18, -.65], [1.02, 0]], [x, y, 0], 'red'); B.cyl(1.02, .06, [x, y, 0], 'skin', { re: .6 }); B.ring(1.04, .06, [x, y, 0], 'ink', [Math.PI / 2, 0, 0]); B.foot([x, y - 1.3, 0]); }
  B.foot([.5, -.25, 0]);
  B.sweep(run(4.4, .7, 7.6, -3, 0), { mat: 'red', w: t => .7 * (1 - smooth(t * 1.3)), wall: t => .9 * (1 - smooth(t * 1.1)) });
  B.in(); B.out([12, -3.7, 0]);
  d.forEach(([x, y], i) => B.zone([x - 1.15, y - .1, -1.1], [x + 1.15, y + R + .16, 1.1], (b, api) => {
    if (b.v[1] > 1) return; const to = i ? tgt : [d[1][0], d[1][1] + R + .1, 0], s = i ? .95 : 1; api.setV(b, throwV(b.l, to, s), s); api.sound('drum', .9, i ? 1.25 : 1); }));
});

/* Lifts */
def('elevator', 'lift', 'Elevator', 'Carries one marble at a time up the shaft.', (B, o) => {
  const H = [4, 6, 9][o.p ?? 1], x = 2.1, y = -G * 1.3; B.sweep(run(1.35), { mat: 'blue' });
  for (const a of [-1, 1]) for (const c of [-1, 1]) B.box(.14, H + 2.4, .14, [x + a * .72, H / 2 + .5, c * .78], 'walnut', { solid: false });
  B.box(1.7, .2, 1.8, [x, H + 1.75, 0], 'red', { solid: false }); B.box(1.6, .16, 1.7, [x, -.75, 0], 'walnut', { solid: false }); B.cyl(.34, .2, [x, H + 2, 0], 'brass', { e: [Math.PI / 2, 0, 0], solid: false });
  B.node('car', [x, y, 0], K => { K.box(1.25, .14, 1.3, [0, -.12, 0], 'yellow', { solid: false }); for (const s of [-1, 1]) K.box(1.25, .5, .08, [0, .15, s * .6], 'yellow', { solid: false }); K.cyl(.03, 1.5, [0, .75, .66], 'rope', { solid: false }); K.cyl(.03, 1.5, [0, .75, -.66], 'rope', { solid: false }); K.box(.12, .1, 1.4, [0, 1.5, 0], 'steel', { solid: false }); });
  const ox = x + .7, oy = H - .1; B.sweep(run(2.2, G * 2.2, ox, oy, 0), { mat: 'blue', feet: false }); B.foot([x, -.8, 0]);
  B.in(); B.out([ox + 2.2, oy - G * 2.2, 0]);
  carrier(B, { min: [1.15, -.4, -.6], max: [1.9, .9, .6], dur: H / 2.6, ret: H / 5, path: t => [x, y + (H + .1) * smooth(t) + R - .03, 0], v: [1.9, 0, 0], land: [ox + .4, oy + R, 0],
    move: (t, api) => api.pose('car', [x, y + (H + .1) * smooth(t), 0], [0, 0, t > .93 ? -(t - .93) * 3 : 0]), grab: api => api.sound('ratchet', .4) });
}, { power: ['4 high', '6 high', '9 high'] });
def('wheel', 'lift', 'Big wheel', 'Scoops up marbles and tips them out at the top, to the side.', B => {
  const r = 3.1, cx = 2.6, cy = r - .2, w = -.75, N = 8, zc = 0; B.sweep(run(1.7), { mat: 'yellow' });
  B.node('wheel', [cx, cy, -1.05], K => { for (const s of [r - .1, 1.1]) K.ring(s, .1, [0, 0, 0], s > 2 ? 'red' : 'white'); for (let i = 0; i < 4; i++) K.box(2 * r - .2, .12, .12, [0, 0, 0], 'white', { e: [0, 0, i * Math.PI / 4], solid: false }); K.cyl(.3, .5, [0, 0, 0], 'brass', { e: [Math.PI / 2, 0, 0], solid: false }); });
  const cup = i => { const a = -Math.PI / 2 + i * 2 * Math.PI / N; return a; };
  for (let i = 0; i < N; i++) B.node('c' + i, [cx + r * Math.cos(cup(i)), cy + r * Math.sin(cup(i)), zc], K => { K.lathe([[0, -.42], [.3, -.38], [.44, -.1], [.46, .12]], [0, 0, 0], ['blue', 'green'][i % 2] + 'shell', { solid: false, seg: 20 }); K.cyl(.04, 1.1, [0, .06, -.55], 'steel', { e: [Math.PI / 2, 0, 0], solid: false }); });
  for (const s of [-1, 1]) B.box(.2, 2 * r + 1.1, .2, [cx + s * .9, cy - .55, -1.6], 'walnut', { e: [0, 0, s * .27], solid: false }); B.foot([cx - 1.7, -.95, -1.6]); B.foot([cx + 1.7, -.95, -1.6]);
  const top = 2 * r - .2, q = [], L = 2.4; B.sweep(t => V(cx, top - .45 - G * L * t, .75 + L * t), { mat: 'yellow' }); B.in(); B.out([cx, top - .45 - G * L, .75 + L], -Math.PI / 2);
  B.zone([1.2, -.5, -.7], [2, 1, .7], (b, api) => { if (!b.carry && !b.hold) { b.hold = true; api.hold(b); q.push(b); } });
  B.onRun(api => { let th = 0, full = Array(N).fill(false); q.length = 0; return dt => {
    const was = th; th += -w * dt; api.pose('wheel', [cx, cy, -1.05], [0, 0, th]);
    for (let i = 0; i < N; i++) { const a = cup(i) + th; api.pose('c' + i, [cx + r * Math.cos(a), cy + r * Math.sin(a), zc]);
      const f = x => Math.floor((x + i * 2 * Math.PI / N + .25) / (2 * Math.PI)); if (f(th) !== f(was) && !full[i] && q.length) { const b = q.shift(), a0 = a; b.hold = false; full[i] = true; api.sound('click', .4);
        const span = Math.PI - .04 + .25, dur = span / -w; api.carry(b, t => { const c = a0 + t * span; return [cx + r * Math.cos(c), cy + r * Math.sin(c) - .06, zc]; }, dur, () => { full[i] = false; b.l = [cx, top + R - .7, 0]; hop(api, b, [cx, top - .45 + R, 1.15], [0, 0, 1.9]); }, null, .18); } } }; });
});
def('pulley', 'lift', 'Pulley buckets', 'One marble goes down, and its weight pulls a waiting marble up.', B => {
  const xa = 1.75, xb = 4.4, dy = 2.6, top = 4.1, ya = -.62, yb = ya - dy + 2.2 + dy; void yb; const b0 = -.4, rise = 2.9;
  B.sweep(run(1), { mat: 'green', feet: false }); B.foot([.5, -.25, 0]);
  for (const s of [-1, 1]) B.box(.18, top + 3.6, .18, [(xa + xb) / 2, (top - 3.4) / 2, s * .85], 'walnut', { solid: false }); B.box(3.9, .2, .2, [(xa + xb) / 2, top, 0], 'walnut', { solid: false }); B.box(.2, .2, 1.9, [(xa + xb) / 2, top, 0], 'walnut', { solid: false }); B.box(2, .16, 2.2, [(xa + xb) / 2, -3.4, 0], 'walnut', { solid: false }); B.foot([(xa + xb) / 2, -3.5, 0]);
  for (const [id, x] of [['wa', xa], ['wb', xb]]) B.node(id, [x, top - .1, .0], K => { K.cyl(.42, .2, [0, 0, 0], 'red', { e: [Math.PI / 2, 0, 0], solid: false }); K.box(.6, .1, .24, [0, 0, 0], 'yellow', { solid: false }); });
  const bucket = (id, x, y, mat) => { B.node(id, [x, y, 0], K => { K.lathe([[0, -.05], [.38, -.05], [.5, .55]], [0, 0, 0], mat + 'shell', { solid: false, seg: 24 }); K.ring(.5, .04, [0, .55, 0], 'steel', [Math.PI / 2, 0, 0]); K.ring(.48, .03, [0, .55, 0], 'steel'); }); B.node(id + 'r', [x, 0, 0], K => K.cyl(.035, 1, [0, .5, 0], 'rope', { solid: false })); };
  bucket('a', xa, ya, 'blue'); bucket('b', xb, b0, 'green');
  const oy = b0 + rise - .35; B.sweep(run(2.3, G * 2.3, xb + .62, oy, 0), { mat: 'green', feet: false }); B.foot([xb + 1.8, oy - .3, 0]);
  B.in(); B.out([xb + .62 + 2.3, oy - G * 2.3, 0]); B.waiting = [{ p: [xb, b0 + R - .02, 0] }];
  const set = (api, t) => { const s = smooth(t), a = ya - dy * s, b = b0 + rise * s; api.pose('a', [xa, a, 0]); api.pose('b', [xb, b, 0], [0, 0, t > .94 ? -(t - .94) * 14 : 0]); api.pose('ar', [xa, a + 1.03, 0], null, [1, top - a - 1.1, 1]); api.pose('br', [xb, b + 1.03, 0], null, [1, top - b - 1.1, 1]); api.pose('wa', [xa, top - .1, 0], [0, 0, s * 6]); api.pose('wb', [xb, top - .1, 0], [0, 0, s * 6]); };
  B.rest = api => set(api, 0);
  B.zone([1.15, -1.2, -.6], [2.3, .6, .6], (b, api) => { const st = api.state; if (st.on || b === api.waiting(0)) return; st.on = true; const w = api.waiting(0); api.sound('ratchet', .5);
    api.carry(b, t => [xa, ya - dy * smooth(t) + R - .02, 0], 1.7, () => { api.hold(b); b.done = true; }, t => set(api, t), .25);
    api.carry(w, t => [xb, b0 + rise * smooth(t) + R - .02, 0], 1.7, () => { w.l = [xb, b0 + rise + R - .02, 0]; hop(api, w, [xb + 1.05, oy + R, 0], [1.8, 0, 0]); }, null, .25); });
  B.onRun(api => { set(api, 0); });
});
def('belt', 'lift', 'Conveyor', 'A moving belt that carries marbles uphill.', B => {
  const L = 7, up = 1.8, h = fall(L, -up); B.sweep(t => V(L * t, h(t), 0), { mat: 'ink', floor: 'belt', n: 26 });
  for (const x of [.5, L - .5]) B.cyl(.3, 1.5, [x, h(x / L) - .1, 0], 'steel', { e: [Math.PI / 2, 0, 0], solid: false });
  B.in(); B.out([L, up, 0]);
  B.zone([0, -.6, -.7], [L - .25, up + 1.4, .7], (b, api) => { const x = clamp(b.l[0] / L, 0, 1), s = (h(x + .01) - h(x - .01)) / (.02 * L), n = Math.hypot(1, s), v = 2.7, f = b.v[0] < v * .9 || b.v[0] > 6 ? .12 : .02; api.nudgeV(b, [v / n, v * s / n, b.v[2] * .9], f); });
});

/* Launchers */
def('spring', 'launch', 'Spring plunger', 'Stops the marble, then kicks it down the track.', (B, o) => {
  const L = 4, v = [8, 11, 14][o.p ?? 1]; B.sweep(run(L), { mat: 'red' }); B.in(); B.out([L, -G * L, 0]);
  B.box(1, .5, 1.5, [1, -.45, 0], 'ink', { solid: false }); for (const s of [-1, 1]) B.box(.9, .3, .16, [1, .62, s * .72], 'ink', { solid: false });
  B.node('coil', [.85, .35, 0], K => { for (let i = 0; i < 5; i++) K.ring(.34, .035, [-.3 + i * .13, 0, 0], 'steel', [0, Math.PI / 2, 0]); K.cyl(.36, .08, [.3, 0, 0], 'red', { e: [0, 0, Math.PI / 2], solid: false }); });
  carrier(B, { min: [1.15, -.3, -.6], max: [1.8, .9, .6], dur: .55, pre: .12, ret: .25, path: t => [1.5 - .3 * smooth(t), R - G * 1.5, 0], v: [v, -G * v, 0], done: api => api.sound('boing', .8),
    move: (t, api, b, back) => api.pose('coil', [.85 + (back ? .3 : -.25 * t), .25, 0], null, [back ? 1.3 : 1 - .4 * t, 1, 1]) });
}, { power: ['Soft', 'Medium', 'Hard'] });
const cannonRange = p => [6, 9, 12][p ?? 1];
def('cannon', 'launch', 'Cork cannon', 'Fires the marble through the air. Put a catch tray where the arc ends.', (B, o) => {
  const D0 = cannonRange(o.p), s = [.95, 1.15, 1.3][o.p ?? 1]; B.sweep(run(1.3), { mat: 'ink' });
  const mz = [2.6, .75, 0], to = [2.6 + D0, .1 + R, 0], v = throwV(mz, to, s), a = Math.atan2(v[1], v[0]);
  B.node('gun', [1.9, .1, 0], K => { K.add(new T.LatheGeometry([[0, -.65], [.4, -.6], [.56, -.2], [.5, .7], [.52, 1], [.62, 1.05], [.62, 1.2], [.46, 1.2], [.42, .2]].map(q => new T.Vector2(...q)), 28).rotateZ(-Math.PI / 2), 'inkshell'); K.ring(.55, .05, [.1, 0, 0], 'brass', [0, Math.PI / 2, 0]); K.ring(.53, .05, [.75, 0, 0], 'brass', [0, Math.PI / 2, 0]); }, { e: [0, 0, a] });
  wheelPair(B, 1.7, -.35, .85, .75, 'walnut'); B.box(2, .24, 1.3, [1.7, -.55, 0], 'walnut', { solid: false }); B.foot([1.7, -1.1, 0]);
  B.in(); B.out([to[0], .1, 0], 0, 'a'); B.arc = { from: mz, v, s };
  carrier(B, { min: [.95, -.4, -.7], max: [2, 1.1, .7], dur: .8, pre: .2, ret: .4, path: t => [lerp(1.9, 2.6, t > .9 ? (t - .9) * 10 : 0), lerp(.1, .75, t > .9 ? (t - .9) * 10 : 0), 0], v: () => v, fly: () => s,
    grab: api => api.sound('fuse', .4), done: api => { api.sound('boom', 1); api.puff(mz); }, move: (t, api, b, back) => api.pose('gun', [1.9 - (back ? .3 * t : 0), .1, 0], [0, 0, a]) });
}, { power: ['6 far', '9 far', '12 far'] });
def('seesaw', 'launch', 'Catapult seesaw', 'A marble lands on one end and flings the waiting marble up from the other.', B => {
  const px = 3.6, py = -1.5, a0 = .3, arm = 2.1; B.sweep(run(1.05), { mat: 'yellow', feet: false }); B.foot([.4, -.25, 0]);
  B.add(new T.CylinderGeometry(.05, .75, 1.35, 4).rotateY(Math.PI / 4).translate(px, py - .75, 0), 'red'); B.foot([px, py - 1.4, 0]);
  B.node('plank', [px, py, 0], K => { K.box(2 * arm + .9, .14, .95, [0, 0, 0], 'wood', { solid: false }); for (const s of [-1, 1]) K.ring(.4, .06, [s * arm, .1, 0], s < 0 ? 'blue' : 'green', [Math.PI / 2, 0, 0]); K.cyl(.12, 1.1, [0, -.05, 0], 'brass', { e: [Math.PI / 2, 0, 0], solid: false }); }, { e: [0, 0, -a0] });
  const tip = (s, a) => [px + s * arm * Math.cos(a) - Math.sin(a) * (R + .07), py + s * arm * Math.sin(a) + Math.cos(a) * (R + .07), 0];
  B.waiting = [{ p: tip(1, -a0) }]; const to = [10.2, 1.2, 0]; B.in(); B.out(to, 0, 'a'); const v = throwV(tip(1, a0), [to[0], to[1] + R, 0], 1.15); B.arc = { from: tip(1, a0), v, s: 1.15 };
  B.zone([.95, -1.5, -.7], [2.6, .8, .7], (b, api) => { const st = api.state; if (st.on || b === api.waiting(0)) return; st.on = true; const w = api.waiting(0), p0 = [...b.l], land = tip(-1, -a0);
    api.carry(b, t => [lerp(p0[0], land[0], t), lerp(p0[1], land[1], t * t), 0], .3, () => { api.sound('clack', 1); const ang = t => lerp(-a0, a0, t * t);
      api.carry(b, t => tip(-1, ang(t)), .16, () => { api.hold(b); b.done = true; }, t => api.pose('plank', [px, py, 0], [0, 0, ang(t)]), 0);
      api.carry(w, t => tip(1, ang(t)), .16, () => { api.free(w, v, 1.15); api.sound('boing', .7); }, null, 0); }, null, 0); });
});
def('catch', 'launch', 'Catch tray', 'A wide padded tray for flying marbles.', B => {
  const L = 6, h = fall(L, 1, .22, G); B.sweep(t => V(-1.7 + L * t, .32 + h(t), 0), { mat: 'yellow', floor: 'felt', w: t => .8 * (1 - smooth(t * 1.35 - .25)), wall: t => .75 * (1 - smooth(t * 1.3 - .25)), n: 22 });
  B.in([0, 0, 0], 'a'); B.out([-1.7 + L, -.68, 0]);
});

/* Vehicles */
const dumper = (B, id, p) => { B.node(id, p, K => { K.box(2, .2, .95, [-.15, .1, 0], 'yellow', { solid: false }); K.box(.8, .7, .9, [-.75, .5, 0], 'yellow', { solid: false }); K.box(.4, .5, .5, [-.55, 1, 0], 'ink', { solid: false }); K.cyl(.05, .5, [-.95, 1.1, .3], 'steel', { solid: false }); K.ring(.17, .035, [-.12, 1.1, 0], 'ink', [0, Math.PI / 2, .3]); wheelPair(K, -.75, -.1, .55, .34); wheelPair(K, .5, -.1, .55, .38); });
  B.node(id + 'bed', p, K => skip(K, 'red')); };
const skip = (K, mat) => { K.box(1.05, .1, .95, [.0, -.05, 0], mat, { solid: false }); for (const s of [-1, 1]) K.box(1.05, .5, .08, [0, .2, s * .45], mat, { solid: false }); K.box(.08, .5, .95, [-.5, .2, 0], mat, { solid: false }); K.box(.08, .25, .95, [.52, .07, 0], mat, { solid: false }); };
function ride(B, o) {
  const pose = (t, api) => { const p = o.at(smooth(t)); api.pose('car', [p[0], p[1], p[2]], [0, 0, p[3] || 0]); const tip = t > .93 ? (t - .93) / .07 : 0, c = Math.cos(p[3] || 0), s = Math.sin(p[3] || 0), bx = .62, by = .62; api.pose('carbed', [p[0] + bx * c - by * s, p[1] + bx * s + by * c, p[2]], [0, 0, (p[3] || 0) - tip * .6]); };
  B.rest = api => pose(0, api);
  carrier(B, { min: o.min, max: o.max, dur: o.dur, ret: o.dur * .6, pre: .3, path: t => { const p = o.at(smooth(t)), c = Math.cos(p[3] || 0), s = Math.sin(p[3] || 0), bx = .62, by = .62 + R; return [p[0] + bx * c - by * s, p[1] + bx * s + by * c, p[2]]; }, v: [2.2, 0, 0], land: o.land, move: (t, api) => pose(t, api), init: api => pose(0, api), grab: api => api.sound(o.snd, .5) });
}
def('truck', 'ride', 'Dumper truck', 'Drives the marble along the road and tips it out.', B => {
  B.sweep(run(1.4), { mat: 'blue', feet: false }); B.foot([.5, -.25, 0]); const y = -1.35, x0 = 1.5, x1 = 8.2;
  B.box(x1 + 1.6, .16, 2.2, [(x1 + 1.6) / 2 - .1, y - .52, 0], 'road', { solid: false }); B.foot([2, y - .6, 0]); B.foot([7.5, y - .6, 0]);
  dumper(B, 'car', [x0, y, 0]); const ox = x1 + 1.32, oy = y + .32; B.sweep(run(3, G * 3 + .15, ox, oy, 0), { mat: 'blue', w: t => .25 * (1 - smooth(t * 1.6)), wall: t => .3 * (1 - smooth(t * 1.5)), feet: false }); B.foot([ox + 2, oy - .5, 0]);
  B.in(); B.out([ox + 3, oy - G * 3 - .15, 0]); ride(B, { min: [1.3, -1.2, -.6], max: [2.5, 1, .6], dur: 2.6, land: [ox + .5, oy + R, 0], at: t => [lerp(x0, x1, t), y, 0, 0], snd: 'motor' });
});
def('train', 'ride', 'Mountain train', 'A rack railway that climbs with the marble on board.', B => {
  B.sweep(run(1.4), { mat: 'green', feet: false }); B.foot([.5, -.25, 0]); const y0 = -1.35, x0 = 1.5, x1 = 9.5, up = 3.2, yy = x => y0 + up * smooth((x - x0) / (x1 - x0)), sl = x => Math.atan((yy(x + .05) - yy(x - .05)) / .1);
  for (let i = 0; i <= 18; i++) { const x = .6 + i * .56; B.box(.2, .1, 1.5, [x, yy(x) - .5, 0], 'walnut', { e: [0, 0, sl(x)], solid: false }); }
  for (const s of [-.5, .5, 0]) for (let i = 0; i < 16; i++) { const a = .5 + i * .64, b = a + .66, l = Math.hypot(b - a, yy(b) - yy(a)); B.box(l, .1, s ? .1 : .16, [(a + b) / 2, (yy(a) + yy(b)) / 2 - .41, s], s ? 'steel' : 'brass', { e: [0, 0, Math.atan2(yy(b) - yy(a), b - a)], solid: false, r: .01 }); }
  B.foot([1.5, yy(1.5) - .6, 0]); B.foot([5.4, yy(5.4) - .65, 0], [4.6, yy(4.6) - .65, 0]); B.foot([9.6, yy(9.6) - .6, 0], [8.8, yy(8.8) - .6, 0]);
  B.node('car', [x0, y0, 0], K => { K.box(2.1, .2, .9, [-.2, .1, 0], 'ink', { solid: false }); K.cyl(.36, 1, [-.55, .55, 0], 'green', { e: [0, 0, Math.PI / 2], solid: false }); K.box(.6, 1, .9, [-1.05, .65, 0], 'green', { solid: false }); K.box(.75, .1, 1.05, [-1.05, 1.2, 0], 'red', { solid: false }); K.cyl(.12, .5, [-.25, 1.05, 0], 'brass', { solid: false, r2: .18 }); wheelPair(K, -.9, -.08, .42, .3, 'red'); wheelPair(K, -.2, -.08, .42, .3, 'red'); wheelPair(K, .6, -.08, .42, .3, 'red'); });
  B.node('carbed', [x0, y0, 0], K => skip(K, 'yellow'));
  const ox = x1 + 1.32, oy = y0 + up + .3; B.sweep(run(2.6, G * 2.6 + .1, ox, oy, 0), { mat: 'green', w: t => .25 * (1 - smooth(t * 1.6)), wall: t => .3 * (1 - smooth(t * 1.5)), feet: false }); B.foot([ox + 1.6, oy - .4, 0]);
  B.in(); B.out([ox + 2.6, oy - G * 2.6 - .1, 0]); ride(B, { min: [1.3, -1.2, -.6], max: [2.5, 1, .6], dur: 3.6, land: [ox + .5, oy + R, 0], at: t => { const x = lerp(x0, x1, t); return [x, yy(x), 0, sl(x) * smooth((1 - t) * 8) * smooth(t * 8)]; }, snd: 'train' });
});
def('plane', 'ride', 'Paper plane', 'Glides over whatever is below and drops the marble in a tray.', B => {
  B.sweep(run(1.6), { mat: 'red', feet: false }); B.foot([.6, -.25, 0]); const at = t => { const x = 2 + 11 * t, y = .1 + 1.9 * Math.sin(t * Math.PI) * (1 - t * .4) - .5 * t, y2 = .1 + 1.9 * Math.sin((t + .01) * Math.PI) * (1 - (t + .01) * .4) - .5 * (t + .01); return [x, y, 1.1 * Math.sin(t * Math.PI * 2), Math.atan2(y2 - y, .11)]; };
  B.box(.12, 2.4, .12, [2, -.4, 1.1], 'walnut', { solid: false }); B.box(1, .1, 1.4, [2, -.25, .55], 'walnut', { solid: false }); B.foot([2, -1.6, 1.1]);
  B.node('car', [2, .2, 0], K => { const g = new T.BufferGeometry(), a = [1.6, 0, 0], l = [-1.5, .25, 1.3], r = [-1.5, .25, -1.3], k = [-1.4, -.45, 0], c1 = [-1.5, .2, .12], c2 = [-1.5, .2, -.12], f = [a, c1, l, a, r, c2, a, k, c1, a, c2, k].flat(); g.setAttribute('position', new T.Float32BufferAttribute(f, 3)); g.computeVertexNormals(); g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(24), 2)); K.add(g, 'papershell'); });
  const L = 5.2, h = fall(L, 1.2, .2, G); B.sweep(t => V(11.6 + L * t, -1.15 + h(t), 0), { mat: 'red', floor: 'felt', w: t => .7 * (1 - smooth(t * 1.35 - .2)), wall: t => .7 * (1 - smooth(t * 1.3 - .2)) });
  B.in(); B.out([11.6 + L, -2.35, 0]);
  const pose = (t, api) => { const p = at(t); api.pose('car', [p[0], p[1] + .35, p[2]], [Math.cos(t * Math.PI * 2) * -.5 * smooth(t * 6) * smooth((1 - t) * 6), 0, p[3]]); }; B.rest = api => pose(0, api);
  carrier(B, { min: [1.4, -.8, -.7], max: [2.6, 1, .7], dur: 2.4, ret: 1.2, pre: .2, path: t => { const p = at(t); return [p[0], p[1], p[2]]; }, v: [2, 0, 0], move: pose, init: api => pose(0, api), grab: api => api.sound('whoosh', .5) });
});

/* Switches */
def('split', 'switch', 'Flip switch', 'Sends marbles left and right in turn.', B => {
  B.sweep(run(2.6), { mat: 'yellow', w: t => 1.5 * smooth(t * 1.1) }); const w = s => t => .5 * (1 - smooth(t * 1.1));
  for (const s of [-1, 1]) { B.sweep(t => V(2.6 + 3.2 * t, -G * (2.6 + 3.2 * t), s * (1 + .8 * smooth(t))), { mat: s < 0 ? 'red' : 'blue', w: w(s), line: s > 0 }); }
  const bx = 2.65, by = -G * 2.65; B.node('blade', [bx, by + .32, 0], K => { K.box(1.75, .5, .14, [-.85, 0, 0], 'ink'); K.cyl(.14, .75, [0, 0, 0], 'brass'); }, { kind: 'kin', e: [0, .38, -G] });
  B.in(); B.out([5.8, -G * 5.8, -1.8]); B.out([5.8, -G * 5.8, 1.8]);
  B.zone([3.3, -1, -2.5], [4.2, 1, 2.5], (b, api) => { if (b.sw === api.id) return; b.sw = api.id; const st = api.state; st.side = -(st.side || 1); api.sound('click', .6); });
  B.onRun(api => { let a = .38; api.state.side = 1; return dt => { const to = .38 * api.state.side; a += clamp(to - a, -dt * 5, dt * 5); api.pose('blade', [bx, by + .32, 0], [0, a, -G]); }; });
});
def('join', 'switch', 'Merge', 'Brings two tracks back into one.', B => {
  for (const s of [-1, 1]) B.sweep(t => V(3 * t, -G * 3 * t, s * (1.8 - .8 * smooth(t))), { mat: s < 0 ? 'red' : 'blue', w: t => .5 * smooth(t * 1.1 - .1), line: s > 0 });
  B.sweep(run(3.4, G * 3.4, 3, -G * 3, 0), { mat: 'yellow', w: t => 1.5 * (1 - smooth(t * 1.05)), wall: .1 }); B.in([0, 0, -1.8]); B.in([0, 0, 1.8]); B.out([6.4, -G * 6.4, 0]);
});
def('button', 'switch', 'Push button', 'Rolling over it signals every gate and dispenser of the same colour.', (B, o) => {
  const ch = PAINT[o.c ?? 0], L = 4; B.sweep(run(L), { mat: ch }); B.in(); B.out([L, -G * L, 0]); B.box(.9, .5, .3, [L / 2, .1, .8], 'ink', { solid: false });
  B.node('pad', [L / 2, -G * L / 2 + .03, 0], K => K.box(.7, .08, .5, [0, 0, 0], ch, { solid: false })); signalPost(B, L / 2, .3, .8, ch);
  B.zone([L / 2 - .4, -.6, -.6], [L / 2 + .4, .8, .6], (b, api) => { if (!api.state.on) { api.state.on = true; api.signal(o.c ?? 0); api.sound('button', .8); } });
  B.onRun(api => dt => api.pose('pad', [L / 2, -G * L / 2 + (api.state.on ? -.03 : .03), 0]));
}, { colour: true });
def('gate', 'switch', 'Signal gate', 'Holds marbles until a button of its colour is pressed.', (B, o) => {
  const ch = PAINT[o.c ?? 0], L = 4, x = L - 1, q = []; B.sweep(run(L), { mat: ch }); B.in(); B.out([L, -G * L, 0]);
  for (const s of [-1, 1]) B.box(.3, 1.8, .2, [x, .4, s * .78], 'ink', { solid: false }); signalPost(B, x, .9, .78, ch);
  B.node('gate', [x, .3, 0], K => K.box(.12, .9, 1.35, [0, 0, 0], ch, { solid: false }));
  B.zone([x - 1, -.8, -.6], [x - .4, .9, .6], (b, api) => { if (!api.state.open && !b.hold && !b.carry && !q.length) { b.hold = true; api.hold(b); q.push(b); } });
  B.onRun(api => { let t = 0; q.length = 0; api.onSignal(o.c ?? 0, () => { api.state.open = true; api.sound('click', .6); for (const b of q) { b.hold = false; api.free(b, [1, 0, 0]); } q.length = 0; }); return dt => { if (api.state.open) t = Math.min(1, t + dt * 4); api.pose('gate', [x, .3 + 1.1 * smooth(t), 0]); }; });
}, { colour: true });
def('dispenser', 'switch', 'Marble dispenser', 'Lets go of a new marble when a button of its colour is pressed.', (B, o) => {
  const ch = PAINT[o.c ?? 0], L = 3; B.sweep(run(L), { mat: ch }); B.out([L, -G * L, 0]); B.box(.14, .8, 1.26, [-.07, .3, 0], ch);
  B.box(1.4, .3, 1.5, [.9, 1.15, 0], ch, { solid: false }); for (const s of [-1, 1]) B.box(1.2, 1.2, .16, [.9, .5, s * .72], ch, { solid: false }); B.lathe([[.62, 1.3], [.62, 2.2], [.45, 2.55], [0, 2.65]], [.9, 0, 0], 'glass', { solid: false }); for (const [x, y, z, c] of [[.7, 1.6, .1, 'red'], [1.1, 1.6, -.15, 'blue'], [.9, 1.65, .32, 'yellow'], [.9, 2.05, 0, 'green']]) B.ball(.28, [x, y, z], c);
  signalPost(B, 1.75, .4, .72, ch); B.waiting = [{ p: [.9, -G * .9 + R, 0] }];
  B.onRun(api => { let gone = false; api.onSignal(o.c ?? 0, () => { if (!gone) { gone = true; api.free(api.waiting(0), [1.2, 0, 0]); api.sound('click', .8); } }); });
}, { colour: true });

/* Dominoes */
const tray = (B, L, path, o = {}) => B.sweep(path, { mat: o.mat || 'walnut', w: t => .62 * smooth(t * L * .8) * smooth((1 - t) * L * 1.6), n: Math.round(L * 3), ...o });
def('domino', 'domino', 'Domino row', 'The marble knocks the first one. The last one knocks a new marble.', B => {
  const n = 9, L = 11.4, x0 = 1.9, dx = .74, lv = -.16; B.sweep(run(1, .16, 0, 0), { mat: 'walnut', feet: false });
  tray(B, L - 1 - 2.4, t => V(1 + (L - 3.4) * t, lv, 0)); B.sweep(run(2.4, .2, L - 2.4, lv), { mat: 'walnut', feet: false });
  const xe = x0 + (n - 1) * dx; dominoRun(B, { pts: Array.from({ length: n }, (_, i) => [x0 + i * dx, lv, 0, 0]), wait: [xe + 1.25, lv, 0] }); B.in(); B.out([L, lv - .2, 0]);
});
def('dominoturn', 'domino', 'Domino turn', 'A quarter circle of dominoes.', B => {
  const r = 5, n = 10, lv = -.16, a1 = Math.PI / 2; B.sweep(run(1, .16), { mat: 'walnut', feet: false });
  tray(B, r * a1, t => V(1 + r * Math.sin(a1 * t), lv, r * (1 - Math.cos(a1 * t))), { n: 30 }); const oz = r + 2.4; B.sweep(t => V(1 + r, lv - .2 * t * t * .6 - .08 * t, r + 2.4 * t), { mat: 'walnut', feet: false });
  dominoRun(B, { pts: Array.from({ length: n }, (_, i) => { const a = (.9 + i * .7) / r; return [1 + r * Math.sin(a), lv, r * (1 - Math.cos(a)), -a]; }), wait: [1 + r, lv, r + .62, -Math.PI / 2] }); B.in(); B.out([1 + r, lv - .2, oz], -Math.PI / 2);
});
def('dominoclimb', 'domino', 'Domino staircase', 'Dominoes that topple upstairs. The marble at the top gains height.', B => {
  const n = 9, x0 = 1.95, dx = .78, up = .26, lv = -.16; B.sweep(run(1.35, .16), { mat: 'walnut', feet: false });
  for (let i = 0; i < n; i++) { const h = .5 + i * up; B.box(dx, h, 1.5, [x0 + i * dx, lv - .5 + h / 2, 0], ['wood', 'walnut'][i % 2], { r: .03 }); }
  const xe = x0 + (n - .5) * dx, ye = lv + (n - 1) * up; B.sweep(run(3, .24, xe, ye - .02), { mat: 'walnut', feet: false }); B.foot([xe + 1.8, ye - .3, 0]); B.foot([x0 + .4, lv - .5, 0]); B.foot([x0 + 5, lv - .5, 0], [x0 + 4, lv - .5, 0]);
  dominoRun(B, { pts: Array.from({ length: n }, (_, i) => [x0 + i * dx, lv + i * up, 0, 0]), wait: [xe + .85, ye - .02, 0], need: .5 }); B.in(); B.out([xe + 3, ye - .26, 0]);
});
def('books', 'domino', 'Book giants', 'Each book is bigger than the last. A tiny push fells the largest.', B => {
  const n = 7, lv = -.16; let x = 1.9; const pts = []; for (let i = 0; i < n; i++) { const s = Math.pow(1.15, i); pts.push([x, lv, 0, 0, s]); x += .78 * s; } const last = pts[n - 1][0];
  B.sweep(run(1.6, .16), { mat: 'red', feet: false }); B.box(last + .9 - 1.2, .2, 2.7, [(last + .9 + 1.2) / 2, lv - .1, 0], 'walnut'); for (const s of [-1, 1]) B.box(last + .9 - 1.2, .3, .1, [(last + 2.1) / 2, lv + .1, s * 1.36], 'red'); B.foot([2.2, lv - .2, 0]); B.foot([last, lv - .2, 0]);
  const xw = last + 4.2; B.sweep(run(6.2, .45, last + .9, lv), { mat: 'red', feet: false }); dominoRun(B, { books: true, pts, wait: [xw, lv - .22, 0], need: 1.2, dens: .14 }); B.in(); B.out([last + 7.1, lv - .45, 0]);
});
def('loosedomino', 'domino', 'Single domino', 'Stand them anywhere, in any line you like.', B => { B.node('d', [0, .73, 0], K => K.box(.22, 1.45, .82, [0, 0, 0], 'white', { fr: .4 }), { kind: 'dyn', dens: .35 }); }, { loose: true });
def('car', 'domino', 'Toy car', 'Not on rails. Bump it and it rolls into the next thing, bumper first.', B => {
  B.node('d', [0, .44, 0], K => { K.box(1.7, .4, .85, [0, .02, 0], 'red', { fr: .015, solid: false }); K.box(.9, .4, .75, [-.1, .38, 0], 'white', { solid: false }); K.box(.7, .26, .78, [-.1, .38, 0], 'ink', { solid: false }); wheelPair(K, -.52, -.2, .4, .22); wheelPair(K, .52, -.2, .4, .22); K.col({ t: 'box', h: [.85, .42, .42], p: [0, 0, 0], e: [0, 0, 0], fr: .02 }); K.box(.5, .08, .1, [.62, .5, 0], 'steel', { solid: false }); K.box(.1, .22, .6, [.9, .52, 0], 'yellow', { fr: .02 }); }, { kind: 'dyn', dens: .8 }); }, { loose: true });

/* Race lanes, three marbles wide */
const W = 1.02;
def('wstart', 'wide', 'Race grid', 'Lines up eight marbles behind a gate.', B => {
  const L = 5; B.sweep(run(L), { mat: 'red', w: W, floor: 'lane' }); B.out([L, -G * L, 0], 0, 'w'); B.box(.14, .9, 3.3, [-.07, .3, 0], 'red'); for (const s of [-1, 1]) B.box(.3, 2, .24, [4.3, .5, s * 1.78], 'red', { solid: false });
  B.node('gate', [4.3, .5, 0], K => { K.box(.12, .7, 3, [0, 0, 0], 'check', { solid: false }); K.box(.3, .3, 3.8, [0, 1.1, 0], 'yellow', { solid: false }); });
  B.grid = []; for (let i = 0; i < 8; i++) { const row = Math.floor(i / 3), x = 3.75 - row * .95 - (i % 3) * .06, z = (i % 3 - 1) * .86; B.grid.push([x, -G * x + R + .01, z]); }
  B.onRun(api => () => api.pose('gate', [4.3, .5 + 1.1 * smooth(api.time / .35), 0]));
}, { count: 8 });
def('wstraight', 'wide', 'Wide straight', 'Room for three side by side.', B => { const L = 6; B.sweep(run(L), { mat: 'blue', w: W, floor: 'lane' }); B.in([0, 0, 0], 'w'); B.out([L, -G * L, 0], 0, 'w'); });
def('wramp', 'wide', 'Wide ramp', 'Everybody speeds up.', B => { const L = 7; B.sweep(run(L, 2.4), { mat: 'red', w: W, wall: .15, floor: 'lane' }); B.in([0, 0, 0], 'w'); B.out([L, -2.4, 0], 0, 'w'); });
def('wcurve', 'wide', 'Wide turn', 'The inside line is shorter. The outside line is faster.', B => { const r = 5, L = r * Math.PI / 2, y = L * G; B.sweep(t => V(r * Math.sin(t * Math.PI / 2), -y * t, r * (1 - Math.cos(t * Math.PI / 2))), { mat: 'green', w: W, wall: .2, bank: t => .22 * Math.sin(t * Math.PI), n: 24, floor: 'lane' }); B.in([0, 0, 0], 'w'); B.out([r, -y, r], -Math.PI / 2, 'w'); });
def('wpegs', 'wide', 'Pin forest', 'Shuffles the order.', B => { const L = 8, h = fall(L, 1.5); B.sweep(t => V(L * t, h(t), 0), { mat: 'yellow', w: W, wall: .3, floor: 'lane' }); for (let i = 0; i < 5; i++) { const x = 1.5 + i * 1.3; for (const z of i % 2 ? [0] : [-.62, .62]) B.cyl(.085, .8, [x, h(x / L) + .38, z], 'brass', { seg: 12, re: .5, e: [0, 0, -.18] }); } B.in([0, 0, 0], 'w'); B.out([L, -1.5, 0], 0, 'w'); });
def('wspin', 'wide', 'Spinners', 'Two turning paddles that help some and hinder others.', B => { const L = 8, h = fall(L, 2.3), P = [[2.4, .5, 1], [5.4, -.5, -1]]; B.sweep(t => V(L * t, h(t), 0), { mat: 'blue', w: W, wall: .3, floor: 'lane' });
  P.forEach(([x, z], i) => B.node('s' + i, [x, h(x / L) + .33, z], K => { K.box(1.25, .4, .14, [0, 0, 0], i ? 'yellow' : 'red'); K.box(.14, .4, 1.25, [0, 0, 0], i ? 'yellow' : 'red'); K.cyl(.2, .5, [0, .02, 0], 'brass'); }, { kind: 'kin', e: [0, 0, -.1] })); B.in([0, 0, 0], 'w'); B.out([L, -2.3, 0], 0, 'w');
  B.onRun(api => () => P.forEach(([x, z, d], i) => api.pose('s' + i, [x, h(x / L) + .33, z], [0, d * api.time * 1.7, -.0]))); });
def('wisland', 'wide', 'Island', 'Left or right? One side is a touch shorter.', B => { const L = 7, h = fall(L, .9); B.sweep(t => V(L * t, h(t), 0), { mat: 'green', w: t => W + .5 * Math.sin(Math.PI * smooth(t)), wall: .15, floor: 'lane' }); const N = 9; for (let i = 0; i < N; i++) { const q = i / (N - 1), x = 1.9 + 3.2 * q, r = .18 + .55 * Math.sin(Math.PI * q); B.cyl(r, .75, [x, h(x / L) + .25, .12], 'moss', { seg: 18 }); } for (const [x, z, s] of [[3, .1, .8], [3.7, .25, 1.1], [4.2, 0, .7]]) { B.cyl(.06, .6 * s, [x, h(x / L) + .8, z], 'walnut', { solid: false }); B.add(new T.ConeGeometry(.35 * s, 1 * s, 12).translate(x, h(x / L) + 1.2 + .4 * s, z), 'moss'); } B.in([0, 0, 0], 'w'); B.out([L, -.9, 0], 0, 'w'); });
def('wbumps', 'wide', 'Ripples', 'Light marbles hop. Heavy ones shrug.', B => { const L = 8, h = fall(L, 1.5); B.sweep(t => V(L * t, h(t) + .1 * Math.sin(t * Math.PI * 10) * smooth(t * 8) * smooth((1 - t) * 8), 0), { mat: 'red', w: W, wall: .3, floor: 'lane', n: 70 }); B.in([0, 0, 0], 'w'); B.out([L, -1.5, 0], 0, 'w'); });
def('taper', 'wide', 'Squeeze', 'Wide lane into a single track.', B => { const L = 6; B.sweep(run(L, 1), { mat: 'yellow', w: t => W * (1 - smooth(t)), wall: .25, floor: 'lane' }); B.in([0, 0, 0], 'w');
  B.zone([2.2, -2, -1.6], [7, 1.5, 1.6], (b, api) => { const f = api.state.front; if (!f || api.time - f.t > .15 || b.l[0] >= f.x || f.b === b) api.state.front = { b, x: b.l[0], t: api.time }; if (Math.hypot(...b.v) > .5 || api.time - (b.sq || 0) < .3) return; b.sq = api.time; const first = api.state.front.b === b; api.nudgeV(b, first ? [3.2, .2, -b.l[2] * 2] : [-1.6, .2, 0], 1); }); // two abreast cannot wedge in the neck
  B.out([L, -1, 0]); });
def('flare', 'wide', 'Fan out', 'Single track into a wide lane.', B => { const L = 4; B.sweep(run(L), { mat: 'yellow', w: t => W * smooth(t), floor: 'lane' }); B.in(); B.out([L, -G * L, 0], 0, 'w'); });
def('finish', 'wide', 'Finish line', 'First through the arch wins.', B => { const L = 6; B.sweep(run(L), { mat: 'red', w: W, floor: 'lane', wall: .1 }); B.box(.5, .05, 3, [1.5, -.1, 0], 'check', { e: [0, 0, -G], solid: false, r: .01 }); for (const s of [-1, 1]) B.box(.3, 3.4, .3, [1.5, 1.2, s * 1.85], 'white', { solid: false }); B.box(.3, .9, 4.4, [1.5, 3, 0], 'check', { solid: false });
  B.box(.16, 1.4, 3.3, [L + .05, -.1, 0], 'red'); flagNode(B, [1.5, 2.2, 2.05]); B.in([0, 0, 0], 'w');
  B.zone([1.5, -1, -2], [6.2, 1.4, 2], (b, api) => { if (!b.goal) { api.goal(b); api.sound('bell', .6); } });
  B.onRun(api => { let t = 0; return dt => { if (api.goals()) t = Math.min(1, t + dt * 1.6); api.pose('flag', [1.5, 2.2, 2.05], [0, 0, -Math.PI / 2 * 1.02 * (1 - smooth(t))]); }; }); });

/* Furniture: raises things, or gets in the way */
const prop = (id, name, about, f) => def(id, 'prop', name, about, B => { f(B); }, { prop: true });
prop('block', 'Cube block', 'Two units high.', B => B.box(2, 2, 2, [0, 1, 0], 'wood', { r: .1 }));
prop('plankblock', 'Long block', 'One unit high, six long.', B => B.box(6, 1, 2, [0, .5, 0], 'red', { r: .1 }));
prop('arch', 'Arch block', 'Let a track pass underneath.', B => { for (const s of [-1, 1]) B.box(1, 3, 2, [s * 2.2, 1.5, 0], 'blue', { r: .08 }); B.box(5.4, 1, 2, [0, 3.5, 0], 'yellow', { r: .08 }); });
prop('pillar', 'Tall pillar', 'Six units high.', B => { B.cyl(.8, 5.4, [0, 3, 0], 'white'); B.box(2.1, .3, 2.1, [0, .15, 0], 'wood'); B.box(2.1, .3, 2.1, [0, 5.85, 0], 'wood'); });
prop('bookstack', 'Stack of books', 'A soft step of three books.', B => { let y = 0; for (const [w, h, d, c, a] of [[5, .8, 3.6, 'blue', 0], [4.6, .65, 3.3, 'red', .12], [4.2, .5, 3, 'green', -.1]]) { B.box(w - .15, h - .2, d - .15, [0, y + h / 2, 0], 'paper', { e: [0, a, 0], solid: false }); B.box(w, .1, d, [0, y + .05, 0], c, { e: [0, a, 0], solid: false }); B.box(w, .1, d, [0, y + h - .05, 0], c, { e: [0, a, 0], solid: false }); B.box(w, h, d, [0, y + h / 2, 0], null, { e: [0, a, 0] }); y += h; } });
prop('rampprop', 'Ruler ramp', 'A plain slope for cars and loose marbles.', B => { B.box(8.2, .2, 2, [0, 1.35, 0], 'ruler', { e: [0, 0, -.32] }); B.box(.6, 2.4, 1.8, [-3.2, 1.2, 0], 'wood'); });
prop('stool', 'Step stool', 'Four units high.', B => { B.box(8, .5, 5, [0, 3.75, 0], 'wood', { r: .12 }); for (const x of [-3.2, 3.2]) B.box(.5, 3.5, 4, [x, 1.75, 0], 'wood'); B.box(6, .5, .4, [0, 2, 0], 'wood'); });
prop('chair', 'Small chair', 'The seat is five units up, with a backrest to lean things on.', B => { B.box(6, .5, 6, [0, 4.75, 0], 'walnut', { r: .15 }); B.box(5.4, .3, 5.4, [0, 5.1, 0], 'cushion', { r: .14 }); for (const x of [-2.6, 2.6]) for (const z of [-2.6, 2.6]) B.box(.45, x < 0 ? 11 : 4.6, .45, [x, x < 0 ? 5.5 : 2.3, z], 'walnut'); for (const y of [8, 10]) B.box(.3, .9, 5.4, [-2.6, y, 0], 'walnut'); });
prop('sidetable', 'Side table', 'Round, eight units high.', B => { B.cyl(5, .5, [0, 7.75, 0], 'wood', { seg: 48 }); B.cyl(.5, 7.2, [0, 3.9, 0], 'walnut'); B.cyl(2.6, .4, [0, .2, 0], 'walnut', { seg: 36 }); });
prop('cup', 'Teacup', 'Catches strays.', B => { B.lathe([[0, .12], [.9, .12], [1.25, .7], [1.4, 1.9], [1.5, 1.9], [1.35, .6], [.95, 0], [0, 0]], [0, 0, 0], 'china'); B.ring(1.45, .05, [0, 1.9, 0], 'blue', [Math.PI / 2, 0, 0]); });


/* ---------- second box of parts ---------- */

/* Tracks */
def('uturn', 'track', 'Hairpin', 'Sends the marble back the way it came, one lane over.', B => {
  const r = 1.9, L = r * Math.PI, y = L * G; B.sweep(t => V(r * Math.sin(t * Math.PI), -y * t, r * (1 - Math.cos(t * Math.PI))), { mat: 'green', bank: t => .5 * smooth(t * 5) * smooth((1 - t) * 5), wall: t => .25 * Math.sin(t * Math.PI), n: 26 });
  B.in(); B.out([0, -y, 2 * r], -Math.PI);
});
def('wave', 'track', 'Rolling hills', 'Three little humps. Slow marbles dawdle, quick ones hop.', B => { const L = 8, h = fall(L, 1.6); B.sweep(t => V(L * t, h(t) + .15 * Math.sin(t * Math.PI * 6) * smooth(t * 6) * smooth((1 - t) * 6), 0), { mat: 'orange', wall: .15, n: 44 }); B.in(); B.out([L, -1.6, 0]); });
def('slalom', 'track', 'Slalom', 'Swings left and right all the way down.', B => { const L = 10, h = fall(L, 1.4), win = t => smooth(t * 5) * smooth((1 - t) * 5); B.sweep(t => V(L * t, h(t), 1.05 * Math.sin(t * Math.PI * 4) * win(t)), { mat: 'teal', wall: t => .15 + .4 * win(t), bank: t => -.45 * Math.sin(t * Math.PI * 4) * win(t), n: 56 }); B.in(); B.out([L, -1.4, 0]); });

/* Tricks */
def('doubleloop', 'trick', 'Double loop', 'Twice over the top. It needs a big slide in front of it.', B => {
  const r = 1.32, r2 = 1.18, a = Math.atan(G), e1 = [Math.cos(a), -Math.sin(a)], e2 = [Math.sin(a), Math.cos(a)], L1 = 1.7, Lm = 1.9, zs = 1.42, C = 2 * Math.PI * r, C2 = 2 * Math.PI * r2, all = L1 + C + C2 + Lm + 1.9, up = V(e2[0], e2[1], 0);
  const flat = (d, z) => ({ p: V(e1[0] * d, e1[1] * d, z), u: up.clone() }), ring = (d, s, z, r) => { const q = s / r, i = d + r * Math.sin(q), j = r * (1 - Math.cos(q)); return { p: V(i * e1[0] + j * e2[0], i * e1[1] + j * e2[1], z + zs * smooth(q / 2 / Math.PI)), u: V(-Math.sin(q) * e1[0] + Math.cos(q) * e2[0], -Math.sin(q) * e1[1] + Math.cos(q) * e2[1], 0) }; };
  const at = t => { let s = t * all; if (s <= L1) return flat(s, 0); s -= L1; if (s < C) return ring(L1, s, 0, r); s -= C; if (s <= Lm) return flat(L1 + s, zs); s -= Lm; if (s < C2) return ring(L1 + Lm, s, zs, r2); return flat(L1 + Lm + s - C2, 2 * zs); };
  B.sweep(t => at(t).p, { up: t => at(t).u, n: 170, len: all, mat: 'violet', wall: .1, feet: false }); const end = at(1).p;
  const push = (b, api) => { if (b.v[0] > 6.8 && b.v[0] < 13) api.nudgeV(b, [Math.max(11.5, b.v[0]), -G * 11 - (b.l[1] > .45 ? 3 : 0), 0], .3); }; B.zone([0, -.5, -.6], [1.5, 2, .6], push);
  B.zone([L1 - .3, -.7, zs - .55], [L1 + Lm + .3, .7, zs + .55], (b, api) => { if (b.v[0] > 1.5) api.nudgeV(b, [Math.max(12, b.v[0]), -G * 12, (zs - b.l[2]) * 3], .3); });
  B.foot([.7, -.25, 0]); B.foot([end.x - .7, end.y - .15, end.z]); B.in(); B.out([end.x, end.y, end.z]);
});
def('chimes', 'trick', 'Wind chimes', 'Five hanging tubes sing as the marble passes underneath.', B => {
  const L = 6; B.sweep(run(L), { mat: 'teal' }); for (const x of [.5, 5.5]) for (const s of [-1, 1]) B.box(.14, 3, .14, [x, .9, s * .74], 'walnut', { solid: false }); for (const x of [.5, 5.5]) B.box(.16, .16, 1.7, [x, 2.4, 0], 'walnut', { solid: false }); B.box(5.4, .14, .14, [3, 2.5, 0], 'walnut', { solid: false });
  const X = [1.2, 2.1, 3, 3.9, 4.8], len = [1.25, 1.12, 1, .88, .76]; X.forEach((x, i) => B.node('t' + i, [x, 2.42, 0], K => { K.cyl(.015, .3, [0, -.15, 0], 'rope', { solid: false }); K.cyl(.11, len[i], [0, -.25 - len[i] / 2, 0], 'brass', { solid: false }); }));
  B.zone([X[0] - .45, -1, -.7], [X[4] + .45, 1, .7], (b, api) => { const i = clamp(Math.round((b.l[0] - X[0]) / .9), 0, 4), k = api.id + 'c' + i; if (b.note !== k) { b.note = k; (api.state.hit ||= {})[i] = api.time; api.sound('chime', .5, i); } });
  B.onRun(api => () => X.forEach((x, i) => { const t = api.time - (api.state.hit?.[i] ?? -99); api.pose('t' + i, [x, 2.42, 0], [0, 0, t < 6 ? .4 * Math.exp(-t * .9) * Math.sin(t * 7) : 0]); })); B.in(); B.out([L, -G * L, 0]);
});
def('pinwheel', 'trick', 'Pinwheels', 'Paper pinwheels that whirl when something rushes by.', B => {
  const L = 5, P = [[1.2, 'red'], [2.5, 'yellow'], [3.8, 'blue']]; B.sweep(run(L), { mat: 'white' });
  P.forEach(([x, c], i) => { B.cyl(.05, 2.2, [x, .9, -.82], 'white', { solid: false }); B.node('w' + i, [x, 2, -.7], K => { for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; K.box(.72, .38, .04, [Math.cos(a) * .42 - Math.sin(a) * .15, Math.sin(a) * .42 + Math.cos(a) * .15, 0], k % 2 ? 'white' : c, { e: [.25, 0, a], solid: false, r: .01 }); } K.ball(.1, [0, 0, .05], 'brass'); }); });
  B.zone([.7, -1, -.7], [4.3, 1, .7], (b, api) => { const w = api.state.w ||= [0, 0, 0]; P.forEach(([x], i) => { if (Math.abs(b.l[0] - x) < .5) { if (w[i] < 4) api.sound('whoosh', .15, 1); w[i] = Math.max(w[i], 6 + b.v[0] * 1.5); } }); });
  B.onRun(api => { const a = [0, 0, 0]; return dt => { const w = api.state.w ||= [0, 0, 0]; P.forEach(([x], i) => { w[i] *= 1 - dt * .5; a[i] -= w[i] * dt; api.pose('w' + i, [x, 2, -.7], [0, 0, a[i]]); }); }; }); B.in(); B.out([L, -G * L, 0]);
});

/* Lifts */
def('screw', 'lift', 'Screw lift', 'A turning screw that raises marble after marble without stopping.', (B, o) => {
  const H = [4, 6, 8][o.p ?? 1], x = 2.05, p = 1.2, w = 9, zc = -.82, y0 = -.2, turns = Math.ceil((H + .6) / p); B.sweep(run(1.35), { mat: 'violet' });
  const pos = [], nor = [], uv = [], ix = [], n = turns * 26; for (let i = 0; i <= n; i++) { const a = i / 26 * 2 * Math.PI, y = p * i / 26; for (const r of [.14, .82]) { pos.push(r * Math.cos(a), y, r * Math.sin(a)); nor.push(0, 1, 0); uv.push(a * .1, r); } if (i < n) { const k = i * 2; ix.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } }
  B.node('screw', [x, y0, zc], K => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); K.add(g, 'yellowshell'); K.cyl(.15, H + 1.2, [0, H / 2 + .2, 0], 'steel', { solid: false }); });
  for (const s of [-1, 1]) B.cyl(.05, H + 1, [x + s * .42, H / 2 + .1, .3], 'steel', { solid: false }); B.box(1.9, .2, 2, [x, H + 1, -.6], 'violet', { solid: false }); B.box(1.9, .2, 2, [x, -.5, -.6], 'walnut', { solid: false }); for (const s of [-1, 1]) B.box(.14, H + 1.4, .14, [x + s * .85, H / 2 + .25, -1.5], 'walnut', { solid: false }); B.foot([x, -.6, -.6]);
  const ox = x + .65, oy = H - .1; B.sweep(run(2.2, G * 2.2, ox, oy, 0), { mat: 'violet', feet: false }); B.foot([ox + 1.5, oy - .35, 0]); B.in(); B.out([ox + 2.2, oy - G * 2.2, 0]);
  const q = []; B.zone([1.1, -.5, -.6], [1.9, 1, .6], (b, api) => { b.hold = true; api.hold(b); q.push(b); });
  B.onRun(api => { let a = 0; q.length = 0; return dt => { const f = z => Math.floor((Math.PI / 2 + z) / (2 * Math.PI)), was = a; a += w * dt; api.pose('screw', [x, y0, zc], [0, a, 0]); if (f(a) !== f(was) && q.length) { const b = q.shift(), up = H + .15; b.hold = false; api.sound('ratchet', .25); api.carry(b, t => [x, y0 + .12 + R + up * t, 0], up / (p * w / 2 / Math.PI), () => { b.l = [x, y0 + .12 + R + up, 0]; hop(api, b, [ox + .4, oy + R, 0], [1.9, 0, 0]); }, null, .1); } }; });
}, { power: ['4 high', '6 high', '8 high'] });
def('crane', 'lift', 'Harbour crane', 'Picks the marble up, swings it round and sets it down higher.', B => {
  const cx = 4.4, arm = 2.6, top = 5, up = 2.4, y0 = -G * 1.7 + R; B.sweep(run(1.5), { mat: 'yellow' }); B.box(1.3, top + 1.6, 1.3, [cx, top / 2 - .9, 0], 'yellow', { solid: false }); B.box(2.2, .3, 2.2, [cx, -1.5, 0], 'walnut', { solid: false }); B.foot([cx, -1.6, 0]); B.box(.8, .12, .9, [cx - arm, -.32, 0], 'walnut', { solid: false });
  B.node('arm', [cx, top, 0], K => { K.box(arm + 2, .26, .34, [-arm / 2 + .6, .35, 0], 'red', { solid: false }); K.box(1, 1, 1.1, [.1, .3, 0], 'red', { solid: false }); K.box(.05, .5, .8, [-.42, .4, 0], 'glass', { solid: false }); K.box(.9, .7, .8, [1.5, .1, 0], 'ink', { solid: false }); });
  B.node('rope', [cx - arm, 0, 0], K => K.cyl(.035, 1, [0, .5, 0], 'rope', { solid: false })); B.node('mag', [cx - arm, 1, 0], K => { K.cyl(.36, .2, [0, .1, 0], 'steel', { solid: false }); K.cyl(.12, .3, [0, .3, 0], 'red', { solid: false }); });
  const at = t => { const l = smooth(t / .35), f = Math.PI * smooth((t - .25) / .6); return [cx - arm * Math.cos(f), y0 + (up + .5) * l - .45 * smooth((t - .88) / .12), arm * Math.sin(f), f]; };
  const show = (t, api) => { const p = at(t), y = p[1] + R; api.pose('arm', [cx, top, 0], [0, p[3], 0]); api.pose('mag', [p[0], y, p[2]]); api.pose('rope', [p[0], y + .4, p[2]], null, [1, Math.max(.1, top + .25 - y - .4), 1]); }; B.rest = api => show(0, api);
  const ox = cx + arm - .5, oy = y0 + up - .3 - R; B.sweep(run(2.8, G * 2.8, ox, oy, 0), { mat: 'yellow', feet: false }); B.foot([ox + 1.8, oy - .3, 0]); B.in(); B.out([ox + 2.8, oy - G * 2.8, 0]);
  carrier(B, { min: [1.1, -.6, -.6], max: [1.9, 1, .6], dur: 2.8, ret: 1.6, path: t => at(t), v: [1.8, 0, 0], land: [ox + .7, oy + R, 0], move: (t, api) => show(t, api), init: api => show(0, api), grab: api => api.sound('motor', .35), done: api => api.sound('clack', .5) });
});
def('balloon', 'lift', 'Hot-air balloon', 'Floats a marble up and across in a wicker basket.', B => {
  B.sweep(run(1.35), { mat: 'orange' }); const at = t => [2.1 + 6.4 * smooth((t - .15) / .85), -.55 + 4.6 * smooth(t / .85) + .12 * Math.sin(t * 9) * (1 - t), .5 * Math.sin(t * Math.PI)];
  B.cyl(.95, .16, [2.1, -.98, 0], 'walnut', { solid: false }); B.foot([2.1, -1, 0]); B.node('car', [2.1, -.55, 0], K => { K.lathe([[0, -.3], [.42, -.3], [.52, .3]], [0, 0, 0], 'yellowshell', { solid: false, seg: 24 }); K.ring(.52, .05, [0, .3, 0], 'walnut', [Math.PI / 2, 0, 0]); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .78; K.cyl(.02, 1.4, [.5 * Math.cos(a), 1, .5 * Math.sin(a)], 'rope', { solid: false }); }
    const P = [[.45, 1.65], [.9, 2.1], [1.32, 2.75], [1.45, 3.4], [1.28, 4.05], [.8, 4.55], [0, 4.75]]; for (let i = 0; i < 8; i++) K.add(new T.LatheGeometry(P.map(q => new T.Vector2(...q)), 5, i * Math.PI / 4, Math.PI / 4), ['redshell', 'whiteshell'][i % 2]); });
  const ox = 9, oy = 3.45; B.sweep(run(2.8, G * 2.8 + .1, ox, oy, 0), { mat: 'orange', w: t => .25 * (1 - smooth(t * 1.6)), wall: t => .2 * (1 - smooth(t * 1.5)), feet: false }); B.foot([ox + 1.8, oy - .4, 0]); B.in(); B.out([ox + 2.8, oy - G * 2.8 - .1, 0]);
  const pose = (t, api) => api.pose('car', at(t), [0, 0, t > .95 ? -(t - .95) * 8 : .05 * Math.sin(t * 12)]); carrier(B, { min: [1.1, -.9, -.6], max: [2.6, 1, .6], dur: 4, ret: 2.4, path: t => { const p = at(t); return [p[0], p[1] - .3 + R, p[2]]; }, v: [2, 0, 0], land: [ox + .5, oy + R, 0], move: pose, init: api => pose(0, api), grab: api => api.sound('whoosh', .5) });
});

/* Launchers */
def('trampoline', 'launch', 'Trampoline', 'One big bounce, up and over. Put a catch tray where it lands.', B => {
  B.sweep(run(1.1), { mat: 'blue', feet: false }); B.foot([.4, -.25, 0]); const x = 2.6, y = -2.4; B.ring(1.3, .12, [x, y, 0], 'blue', [Math.PI / 2, 0, 0]); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; B.cyl(.06, 1, [x + 1.25 * Math.cos(a), y - .5, 1.25 * Math.sin(a)], 'steel', { solid: false }); } B.cyl(1.3, .1, [x, y - 1, 0], 'walnut', { solid: false }); B.foot([x, y - 1.05, 0]);
  B.node('pad', [x, y, 0], K => K.cyl(1.22, .06, [0, 0, 0], 'ink', { solid: false })); B.cyl(1.22, .06, [x, y, 0], null); const to = [7.8, .7, 0], s = 1.15; B.zone([.3, -.6, -.6], [1.3, 1, .6], (b, api) => { if (b.v[0] > 3.4) api.nudgeV(b, [3.2, -.3, 0], .3); }); B.in(); B.out(to, 0, 'a');
  B.zone([x - 1.4, y - .1, -1.3], [x + 1.4, y + R + .2, 1.3], (b, api) => { if (b.v[1] > 1) return; api.state.t = api.time; api.setV(b, throwV(b.l, [to[0], to[1] + R, 0], s), s); api.sound('boing', .8); });
  B.onRun(api => () => { const t = api.time - (api.state.t ?? -9); api.pose('pad', [x, y - (t < 1.5 ? .3 * Math.exp(-t * 4) * Math.cos(t * 22) : 0), 0]); });
});
def('rocket', 'launch', 'Bottle rocket', 'Three, two, one. Lets go of the marble high above the table.', B => {
  B.sweep(run(1.35), { mat: 'red' }); const x = 2.25, y = -2.6, H = 7.4, to = [9.4, 3.4, 0], s = 1.05; B.cyl(1.1, .3, [x, y - .15, 0], 'ink', { solid: false }); B.foot([x, y - .3, 0]); B.box(.16, 4.4, .16, [x + .95, y + 2, .5], 'steel', { solid: false });
  B.node('car', [x, y, 0], K => { K.lathe([[.3, .1], [.42, .3], [.46, 1.1], [.42, 1.9], [.3, 2.15], [.4, 2.35]], [0, 0, 0], 'whiteshell', { solid: false, seg: 28 }); K.ring(.45, .04, [0, 1.6, 0], 'red', [Math.PI / 2, 0, 0]); K.ring(.46, .04, [0, .9, 0], 'red', [Math.PI / 2, 0, 0]); K.ring(.4, .045, [0, 2.35, 0], 'red', [Math.PI / 2, 0, 0]); for (let i = 0; i < 3; i++) { const a = i * 2.094; K.box(.55, .7, .08, [.62 * Math.cos(a), .4, -.62 * Math.sin(a)], 'red', { e: [0, a, 0], solid: false }); } }); B.node('fire', [x, y, 0], K => K.add(new T.ConeGeometry(.24, 1, 14).rotateX(Math.PI).translate(0, -.45, 0), 'orange'));
  const h = t => H * Math.pow(clamp((t - .4) / .6, 0, 1), 2), ball = t => [x, y + 2.55 + h(t), 0], v = throwV(ball(1), [to[0], to[1] + R, 0], s); B.rest = api => api.pose('fire', [x, y + .1, 0], null, [.01, .01, .01]);
  B.in(); B.out(to, 0, 'a'); B.arc = { from: ball(1), v, s }; carrier(B, { min: [1.1, -.7, -.6], max: [2.6, 1, .6], dur: 2, ret: 1.6, path: ball, v: () => v, fly: () => s, grab: api => { for (let i = 0; i < 1; i++) api.sound('fuse', .5); }, done: api => api.sound('click', .6),
    move: (t, api, b, back) => { const k = !back && t > .38 ? 1 + .25 * Math.sin(t * 160) : .01; if (k > .1 && !api.state.up) { api.state.up = true; api.sound('rocket', .9); api.puff([x, y, 0]); } if (back) api.state.up = false; api.pose('car', [x, y + h(t), 0]); api.pose('fire', [x, y + h(t) + .1, 0], null, [k, k, k]); } });
});
def('mallet', 'launch', 'Croquet mallet', 'Stops the marble, lines it up and whacks it off round the corner.', B => {
  B.sweep(run(1.5), { mat: 'green' }); const x = 2.3, y = -.75, L = 4.2; B.sweep(t => V(x, y - G * L * t, -.6 + L * t), { mat: 'green', wall: .1 }); B.box(1.26, .8, .14, [x, y + .15, -.66], 'green', { solid: false }); for (const s of [-1, 1]) B.box(.16, 4.4, .16, [x + s * .95, 1.1, -.6], 'walnut', { solid: false }); B.box(2.2, .18, .18, [x, 3.3, -.6], 'walnut', { solid: false }); B.foot([x - .95, -1.05, -.6]); B.foot([x + .95, -1.05, -.6]);
  B.node('mal', [x, 3.3, -.6], K => { K.cyl(.07, 3.6, [0, -1.8, 0], 'wood', { solid: false }); K.cyl(.3, 1, [0, -3.6, 0], 'red', { e: [Math.PI / 2, 0, 0], solid: false }); for (const s of [-1, 1]) K.ring(.3, .04, [0, -3.6, s * .42], 'brass'); }, { e: [.9, 0, 0] });
  B.in(); B.out([x, y - G * L, L - .6], -Math.PI / 2); const pos = [x, y - G * .85 + R, .25]; carrier(B, { min: [.95, -.5, -.6], max: [1.7, 1, .6], dur: .75, ret: .9, pre: .3, path: () => pos, v: [0, -.7, 9.5], done: api => api.sound('clack', 1), move: (t, api, b, back) => api.pose('mal', [x, 3.3, -.6], [back ? .9 - .95 * t : t < .6 ? .9 + .15 * smooth(t / .6) : 1.05 - 1.1 * Math.pow((t - .6) / .4, 2), 0, 0]) });
});

/* Vehicles */
def('ferry', 'ride', 'Ferry boat', 'Sails the marble across a pond.', B => {
  B.sweep(run(1.4), { mat: 'blue', feet: false }); B.foot([.4, -.25, 0]); const y = -1.35, x0 = 1.9, x1 = 8.6; B.box(9, .16, 3.4, [5.3, y - .5, 0], 'water', { solid: false }); for (const s of [-1, 1]) B.box(9.3, .4, .2, [5.3, y - .45, s * 1.75], 'wood', { solid: false }); for (const x of [.75, 9.85]) B.box(.2, .4, 3.6, [x, y - .45, 0], 'wood', { solid: false }); B.foot([2, y - .6, 0]); B.foot([8.4, y - .6, 0]); for (const [x, z] of [[2.4, 1.2], [5.2, -1.25], [7.6, 1.15]]) B.cyl(.32, .05, [x, y - .4, z], 'moss', { solid: false });
  B.node('car', [x0, y, 0], K => { K.box(1.9, .34, .95, [-.1, -.2, 0], 'red', { solid: false }); K.box(.75, .34, .67, [.85, -.2, 0], 'red', { e: [0, Math.PI / 4, 0], solid: false }); K.box(1.7, .06, .8, [-.1, 0, 0], 'wood', { solid: false }); K.cyl(.05, 2.4, [-.55, 1.1, 0], 'walnut', { solid: false }); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-.5, .5, 0, -.5, 2.2, 0, .75, 1.25, .12], 3)); g.computeVertexNormals(); g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(6), 2)); K.add(g, 'papershell'); K.ring(.36, .05, [.3, .08, 0], 'yellow', [Math.PI / 2, 0, 0]); });
  const at = t => [lerp(x0, x1, smooth(t)), y + .05 * Math.sin(t * 16), .25 * Math.sin(t * Math.PI * 2)], ox = 10, oy = y - .25; B.sweep(run(2.8, G * 2.8 + .1, ox - .6, oy, 0), { mat: 'blue', w: t => .25 * (1 - smooth(t * 1.6)), wall: t => .2 * (1 - smooth(t * 1.5)), feet: false }); B.foot([ox + 1.4, oy - .4, 0]); B.in(); B.out([ox + 2.2, oy - G * 2.8 - .1, 0]);
  const pose = (t, api) => api.pose('car', at(t), [.07 * Math.sin(t * 20), 0, .04 * Math.sin(t * 14)]); carrier(B, { min: [1.15, -1.1, -.6], max: [2.6, 1, .6], dur: 3, ret: 1.8, path: t => { const p = at(t); return [p[0] + .3, p[1] + .05 + R, p[2]]; }, v: [2, 0, 0], land: [ox, oy + R, 0], move: pose, init: api => pose(0, api), grab: api => api.sound('splash', .5), done: api => api.sound('splash', .3) });
});
def('frog', 'ride', 'Leaping frog', 'Hops over the lily pads with the marble on its back.', B => {
  B.sweep(run(1.4), { mat: 'green', feet: false }); B.foot([.4, -.25, 0]); const y = -1.9, x0 = 1.9, n = 4, dx = 1.9, x1 = x0 + n * dx; B.box(x1 + .8, .14, 2.8, [(x1 + 2.2) / 2, y - .12, 0], 'water', { solid: false }); B.foot([2, y - .2, 0]); B.foot([x1 - .6, y - .2, 0]); for (let i = 0; i <= n; i++) B.cyl(.78, .08, [x0 + i * dx, y, 0], 'moss', { solid: false });
  B.node('car', [x0, y, 0], K => { const S = (r, p, m, s) => K.add(new T.SphereGeometry(r, 24, 16).scale(...s).translate(...p), m); S(.62, [0, .5, 0], 'green', [1.15, .75, 1]); S(.5, [.5, .55, 0], 'green', [1, .62, 1.05]); S(.42, [.52, .42, 0], 'white', [1, .5, 1]); for (const s of [-1, 1]) { S(.17, [.55, .9, s * .3], 'green', [1, 1, 1]); S(.1, [.66, .95, s * .33], 'ink', [1, 1, 1]); S(.34, [-.4, .28, s * .55], 'moss', [1.4, .7, .6]); S(.16, [.5, .12, s * .45], 'moss', [1.6, .5, 1]); } K.ring(.3, .05, [-.1, .97, 0], 'yellow', [Math.PI / 2, 0, 0]); });
  const at = t => { const k = Math.min(t * n, n - 1e-6), f = k % 1, j = clamp((f - .2) / .7, 0, 1); return [x0 + (Math.floor(k) + j) * dx, y + 1.5 * 4 * j * (1 - j) * .9, 0, j > 0 && j < 1 ? .45 * (1 - 2 * j) : 0, f < .2 ? 1 - f : 1]; };
  const ox = x1 + .95, oy = y + .45; B.sweep(run(2.8, G * 2.8 + .1, ox, oy, 0), { mat: 'green', w: t => .25 * (1 - smooth(t * 1.6)), wall: t => .2 * (1 - smooth(t * 1.5)), feet: false }); B.foot([ox + 1.8, oy - .4, 0]); B.in(); B.out([ox + 2.8, oy - G * 2.8 - .1, 0]);
  const pose = (t, api, b, back) => { const p = at(t); api.pose('car', [p[0], p[1], 0], [0, back ? Math.PI : 0, back ? 0 : p[3]], [1, p[4], 1]); const h = Math.floor(t * n); if (!back && h !== api.state.h && t < 1) { api.state.h = h; api.sound('croak', .6, 1 + h * .08); } if (back) api.state.h = -1; };
  B.rest = api => pose(0, { ...api, sound() {}, state: { h: 0 } }); carrier(B, { min: [1.15, -1.1, -.6], max: [2.7, 1, .6], dur: 3.2, ret: 2, path: t => { const p = at(t); return [p[0] - .1, p[1] + .95 * p[4] + R, 0]; }, v: [2, 0, 0], land: [ox + .5, oy + R, 0], move: pose });
});

/* Switches */
def('sorter', 'switch', 'Weighing switch', 'Heavy marbles go one way, light ones the other.', B => {
  B.sweep(run(2.6), { mat: 'white', w: t => 1.5 * smooth(t * 1.1) }); for (const s of [-1, 1]) { B.sweep(t => V(2.6 + 3.2 * t, -G * (2.6 + 3.2 * t), s * (1 + .8 * smooth(t))), { mat: s < 0 ? 'ink' : 'orange', w: t => .5 * (1 - smooth(t * 1.1)), line: s > 0 }); B.cyl(.05, 1.3, [4.4, .5, s * 2.5], 'steel', { solid: false }); B.ball(s < 0 ? .36 : .18, [4.4, 1.35, s * 2.5], s < 0 ? 'ink' : 'orange'); }
  const bx = 2.65, by = -G * 2.65; B.node('blade', [bx, by + .32, 0], K => { K.box(1.75, .5, .14, [-.85, 0, 0], 'ink'); K.cyl(.14, .75, [0, 0, 0], 'brass'); }, { kind: 'kin', e: [0, .38, -G] }); B.in(); B.out([5.8, -G * 5.8, -1.8]); B.out([5.8, -G * 5.8, 1.8]);
  B.zone([0, -.6, -.7], [.7, 1, .7], (b, api) => { if (b.weighed === api.id) return; b.weighed = api.id; const d = b.M.mass >= 1.25 ? -1 : 1; if (d !== api.state.side) api.sound('click', .6); api.state.side = d; });
  B.onRun(api => { let a = .38; api.state.side = 1; return dt => { a += clamp(.38 * api.state.side - a, -dt * 7, dt * 7); api.pose('blade', [bx, by + .32, 0], [0, a, -G]); }; });
});
def('sandglass', 'switch', 'Sandglass', 'Makes each marble wait until the sand has run through.', B => {
  const L = 4, x = 2.6, S = 2.4; let held = null, t0 = 0, turns = 0; B.sweep(run(L), { mat: 'yellow' }); for (const z of [-1, 1]) B.box(.2, 2.7, .2, [x, .9, z * .8], 'walnut', { solid: false });
  B.node('glass', [x, 1.75, 0], K => { K.lathe([[0, -.78], [.42, -.74], [.46, -.45], [.07, 0], [.46, .45], [.42, .74], [0, .78]], [0, 0, 0], 'glass', { solid: false, seg: 24 }); for (const s of [-1, 1]) K.cyl(.52, .1, [0, s * .82, 0], 'red', { solid: false }); K.cyl(.05, 1.6, [0, 0, 0], 'brass', { e: [Math.PI / 2, 0, 0], solid: false }); }); for (const id of ['hi', 'lo']) B.node(id, [x, 1.75, 0], K => K.add(new T.ConeGeometry(.36, .5, 18).translate(0, .25, 0), 'orange'));
  B.node('bar', [x + .5, .3, 0], K => K.box(.1, .8, 1.3, [0, 0, 0], 'red', { solid: false })); const sand = (api, k) => { api.pose('hi', [x, 1.8, 0], [Math.PI, 0, 0], [.01 + 1 - k, .01 + 1 - k, .01 + 1 - k]); const h = N => .01 + k; api.pose('hi', [x, 1.79 + .5 * (1 - k), 0]); api.pose('lo', [x, 1.02, 0], null, [h(), h(), h()]); }; B.rest = api => sand(api, 1);
  B.zone([x - .5, -.8, -.6], [x + .1, 1, .6], (b, api) => { if (held || b.sand === api.id) return; b.sand = api.id; b.hold = true; api.hold(b); held = b; t0 = api.time; turns++; api.sound('ratchet', .3); });
  B.onRun(api => { held = null; turns = 0; let open = 0; return dt => { const t = api.time - t0; if (held) { const r = smooth(t / .5); api.pose('glass', [x, 1.75, 0], [0, 0, Math.PI * (turns - 1 + r)]); sand(api, clamp((t - .4) / (S - .4), 0, 1)); if (t > S) { const b = held; held = null; b.hold = false; open = 1; api.free(b, [1.4, 0, 0]); api.sound('chime', .4, 2); } } open = Math.max(0, open - dt * 1.2); api.pose('bar', [x + .5, .3 + .95 * smooth(open * 3), 0]); }; }); B.in(); B.out([L, -G * L, 0]);
});

/* Dominoes and other chain reactions */
def('cradle', 'domino', 'Swinging cradle', 'A knock goes in one side and out the other. The far ball nudges a new marble.', B => {
  const n = 5, d = .74, x0 = 2.1, top = 3.1, y = R - .15, len = top - y; B.sweep(run(1.75, .16), { mat: 'ink' }); const xe = x0 + (n - 1) * d; for (const x of [x0 - .5, xe + .5]) for (const s of [-1, 1]) B.box(.14, top + 1.3, .14, [x, top / 2 - .6, s * 1], 'red', { solid: false }); for (const s of [-1, 1]) B.box(xe - x0 + 1.2, .14, .14, [(x0 + xe) / 2, top, s], 'red', { solid: false }); B.box(xe - x0 + 1.6, .2, 2.4, [(x0 + xe) / 2, -1.25, 0], 'walnut', { solid: false }); B.foot([(x0 + xe) / 2, -1.3, 0]);
  for (let i = 0; i < n; i++) B.node('b' + i, [x0 + i * d, top, 0], K => { K.ball(.365, [0, -len, 0], 'steel'); for (const s of [-1, 1]) K.cyl(.014, Math.hypot(len, 1), [0, -len / 2, s * .5], 'rope', { e: [s * Math.atan(1 / len) * -1, 0, 0], solid: false }); });
  const xw = xe + 1.85; B.sweep(run(3.6, .3, xe + 1.1, -.15), { mat: 'ink' }); B.waiting = [{ p: [xw, -.15 - .03 + R, 0] }]; B.in(); B.out([xe + 4.7, -.45, 0]);
  B.zone([1.2, -.6, -.6], [2, 1, .6], (b, api) => { if (b.v[0] < 0 || api.state.t || b === api.waiting(0)) return; api.state.t = api.time; api.busy(1.5); b.done = true; api.hold(b); api.sound('clack', .9, 1.5); });
  B.onRun(api => { let gone = false, side = 0; return () => { const t0 = api.state.t; if (!t0) return; const t = api.time - t0, w = 3.4, A = .62 * Math.exp(-t * .28), a = A * Math.sin(w * t), s = a >= 0 ? 1 : -1; for (let i = 0; i < n; i++) api.pose('b' + i, [x0 + i * d, top, 0], [0, 0, i === n - 1 && a > 0 ? a : i === 0 && a < 0 ? a * .8 : 0]); if (s !== side && side && t < 12) api.sound('clack', .5 * Math.exp(-t * .28), 1.5); side = s; if (!gone && t > .32) { gone = true; api.free(api.waiting(0), [2, 0, 0]); api.sound('click', .7); } }; });
});
def('dominofork', 'domino', 'Domino fork', 'One row becomes two, and two new marbles set off.', B => {
  const lv = -.16, dx = .74, x0 = 1.9, z = 1.15, xw = x0 + 4 * dx, xe = xw + 5 * dx, end = xe + .35; B.sweep(run(1.6, .16), { mat: 'walnut', feet: false }); B.box(end - 1.6, .2, 4, [(end + 1.6) / 2, lv - .1, 0], 'walnut'); for (const s of [-1, 1]) B.box(end - 1.6, .3, .1, [(end + 1.6) / 2, lv + .1, s * 2], 'red'); B.foot([2.4, lv - .2, 0]); B.foot([end - .6, lv - .2, 0]);
  const ids = [], one = (x, z, w, dens, mat) => { const id = 'd' + ids.length; ids.push(id); B.node(id, [x, lv + .737, z], K => K.box(.22, 1.45, w, [0, 0, 0], mat, { fr: .4 }), { kind: 'dyn', dens }); return id; }; for (let i = 0; i < 4; i++) one(x0 + i * dx, 0, .82, .2, i % 2 ? 'yellow' : 'white'); one(xw, 0, 3.2, .09, 'red'); const last = [-1, 1].map(s => { let id; for (let i = 1; i <= 5; i++) id = one(xw + i * dx, s * z, .82, .2, i % 2 ? (s < 0 ? 'blue' : 'green') : 'white'); return id; });
  for (const s of [-1, 1]) B.sweep(run(3.2, .3, end, lv, s * z), { mat: s < 0 ? 'blue' : 'green', line: s > 0 }); B.waiting = [-1, 1].map(s => ({ p: [xe + 1.2, lv - .02 + R, s * z] })); B.in(); B.out([end + 3.2, lv - .3, -z]); B.out([end + 3.2, lv - .3, z]);
  B.zone([1, -.6, -.6], [1.75, .9, .6], (b, api) => { if (api.tilt('d0') > .1) return; if (b.v[0] > .3 && b.v[0] < 3.5) api.nudgeV(b, [3.6, 0, 0], .25); else if (b.v[0] > 4.8) api.nudgeV(b, [4.5, 0, b.v[2] * .5], .35); });
  B.onRun(api => { const clack = ids.map(() => false), gone = [false, false]; return () => { ids.forEach((id, i) => { if (!clack[i] && api.tilt(id) > .18) { clack[i] = true; api.sound('clack', .5, 1 + (i % 5) * .06); } }); last.forEach((id, k) => { if (!gone[k] && api.tilt(id) > .55) { gone[k] = true; api.free(api.waiting(k), [1.6, 0, 0]); api.sound('click', .6); } }); }; });
});

/* Race lanes */
def('wslide', 'wide', 'Ski slope', 'A long steep drop. Hold on.', B => { const L = 10; B.sweep(run(L, 3.8), { mat: 'white', w: W, wall: .7, floor: 'lane', n: 34 }); B.in([0, 0, 0], 'w'); B.out([L, -3.8, 0], 0, 'w'); });
def('wess', 'wide', 'Wide S-bend', 'The inside line changes sides halfway.', B => { const L = 11, z = 5, h = fall(L, 1.5); B.sweep(t => V(L * t, h(t), z * smooth(t)), { mat: 'teal', w: W, wall: .5, bank: t => .2 * Math.sin(t * 2 * Math.PI), floor: 'lane', n: 34 }); B.in([0, 0, 0], 'w'); B.out([L, -1.5, z], 0, 'w'); });
def('wbumper', 'wide', 'Pinball bumpers', 'Rubber posts that kick back.', B => {
  const L = 9, h = fall(L, 2), P = [[1.9, 0], [3.5, 1.2], [3.5, -1.2], [5.1, 0], [6.7, 1.2], [6.7, -1.2]]; B.sweep(t => V(L * t, h(t), 0), { mat: 'violet', w: W, wall: .8, floor: 'lane' }); P.forEach(([x, z], i) => { const y = h(x / L); B.cyl(.26, .8, [x, y + .35, z], ['red', 'yellow', 'blue'][i % 3]); B.ring(.27, .07, [x, y + .4, z], 'white', [Math.PI / 2, 0, 0]); });
  B.zone([1, -3, -2], [8, 2, 2], (b, api) => { if (api.time - (b.kick || 0) < .25) return; for (const [x, z] of P) { const dx = b.l[0] - x, dz = b.l[2] - z, d = Math.hypot(dx, dz); if (d < .26 + R + .05) { b.kick = api.time; api.nudgeV(b, [Math.max(-.6, dx / d * 3) + 1.2, .4, z ? -Math.sign(z) * 3 : (dz < 0 ? -1 : 1) * Math.max(1.6, Math.abs(dz / d) * 3.4)], 1); api.sound('button', .25); return; } } }); B.in([0, 0, 0], 'w'); B.out([L, -2, 0], 0, 'w');
});

/* Furniture */
prop('bench', 'Long bench', 'Three units high and twelve long.', B => { B.box(12, .4, 3.4, [0, 2.8, 0], 'wood', { r: .12 }); for (const x of [-5, 5]) B.box(.5, 2.6, 2.8, [x, 1.3, 0], 'walnut'); });
prop('lantern', 'Paper lantern', 'Glows softly. Build around it.', B => { B.lathe([[.7, .3], [1.5, .9], [1.8, 1.9], [1.5, 2.9], [.7, 3.5]], [0, 0, 0], 'lantern'); for (const y of [.25, 3.55]) B.cyl(.75, .2, [0, y, 0], 'ink'); for (const [y, r] of [[.9, 1.5], [1.4, 1.7], [1.9, 1.8], [2.4, 1.7], [2.9, 1.5]]) B.ring(r, .025, [0, y, 0], 'walnut', [Math.PI / 2, 0, 0]); });
prop('pencils', 'Pencil pot', 'A tall thing to dodge.', B => { B.cyl(1.1, 2.6, [0, 1.3, 0], 'blue'); B.ring(1.05, .08, [0, 2.6, 0], 'white', [Math.PI / 2, 0, 0]); for (const [x, z, c, a, b] of [[.4, .3, 'yellow', .12, -.1], [-.4, .2, 'red', -.1, .14], [0, -.45, 'green', -.16, -.02]]) { B.cyl(.17, 3.4, [x - b * 2, 3.4, z + a * 2], c, { e: [a, 0, b], seg: 6 }); B.cyl(.17, .5, [x - b * 4, 5.3, z + a * 4], 'wood', { e: [a, 0, b], seg: 6, r2: .02, solid: false }); } });
prop('darumadoll', 'Daruma doll', 'Wishes you luck.', B => { B.lathe([[0, 0], [1.1, .05], [1.7, .7], [1.85, 1.6], [1.6, 2.6], [1, 3.3], [0, 3.6]], [0, 0, 0], 'red'); const S = (r, p, m, s) => B.add(new T.SphereGeometry(r, 24, 16).scale(...s).translate(...p), m); S(1.05, [1, 2.15, 0], 'white', [.75, .72, 1]); for (const s of [-1, 1]) { S(.2, [1.68, 2.3, s * .38], 'ink', [.5, 1, 1]); B.box(.12, .12, .5, [1.62, 2.72, s * .4], 'ink', { e: [s * .25, 0, 0], solid: false }); } S(.13, [1.8, 1.95, 0], 'red', [.6, .7, 1.4]); });


/* ---------- clear pipes ---------- */

const TILT = Math.atan(G);
/* A path in the upright plane from [length, angle at its end] pieces; the angle changes evenly along each. */
function bent(segs, a0 = -TILT) {
  const len = segs.reduce((s, q) => s + q[0], 0), N = 900, P = [[0, 0]], A = [a0]; let x = 0, y = 0, done = 0, i = 0, a = a0;
  for (let k = 1; k <= N; k++) { const s = (k - .5) / N * len; while (i < segs.length - 1 && s > done + segs[i][0]) { done += segs[i][0]; a = segs[i][1]; i++; } const q = a + (segs[i][1] - a) * (s - done) / segs[i][0]; x += Math.cos(q) * len / N; y += Math.sin(q) * len / N; P.push([x, y]); A.push(q); }
  const at = t => { const k = clamp(t, 0, 1) * N, j = Math.min(N - 1, Math.floor(k)), f = k - j; return V(lerp(P[j][0], P[j + 1][0], f), lerp(P[j][1], P[j + 1][1], f), 0); }; return { at, len, end: [x, y, 0], ang: t => A[Math.round(clamp(t, 0, 1) * N)] };
}
def('pipe', 'pipe', 'Clear pipe', 'You can see the marble all the way through.', B => { const L = 4; B.pipe(run(L), { len: L, mat: 'blue' }); B.in(); B.out([L, -G * L, 0]); });
def('pipelong', 'pipe', 'Long clear pipe', 'Twice the length. Nothing can fall out.', B => { const L = 8; B.pipe(run(L), { len: L, mat: 'blue' }); B.in(); B.out([L, -G * L, 0]); });
def('pipebend', 'pipe', 'Pipe bend', 'Turns 90 degrees at any speed. Flip it to turn the other way.', B => { const r = 2.6, L = r * Math.PI / 2, y = L * G; B.pipe(t => V(r * Math.sin(t * Math.PI / 2), -y * t, r * (1 - Math.cos(t * Math.PI / 2))), { len: L, n: 20, mat: 'green', glass: 'pipeg' }); B.in(); B.out([r, -y, r], -Math.PI / 2); });
def('pipeess', 'pipe', 'Pipe S-bend', 'Steps sideways inside a clear tube.', B => { const L = 6, z = 2.6; B.pipe(t => V(L * t, -G * L * t, z * smooth(t)), { len: 6.7, mat: 'green', glass: 'pipeg' }); B.in(); B.out([L, -G * L, z]); });
def('piperamp', 'pipe', 'Pipe slide', 'Steep and closed in, so a fast marble stays put.', B => { const L = 7; B.pipe(run(L, 5.2), { len: 8.8, side: true, mat: 'red', glass: 'pipep' }); B.in(); B.out([L, -5.2, 0]); });
def('pipedrop', 'pipe', 'Drop pipe', 'Straight down, then smoothly out at the bottom.', B => { const d = -Math.PI / 2, q = bent([[.6, -TILT], [1.9, d], [2, d], [2.9, -TILT], [.6, -TILT]]); B.pipe(q.at, { len: q.len, side: true, mat: 'red', glass: 'pipep', bands: [0, .4, 1], feet: false }); B.foot([.4, -.15, 0]); B.foot([q.end[0] - .4, q.end[1] - .1, 0]); B.in(); B.out(q.end); });
def('pipedip', 'pipe', 'Dip pipe', 'Down into the dip and up again. The marble carries itself over.', B => { const q = bent([[.6, -TILT], [1.5, -.85], [.9, -.85], [3, .62], [.4, .62], [1.5, -TILT], [.6, -TILT]]); B.pipe(q.at, { len: q.len, side: true, mat: 'orange', glass: 'pipey' }); B.in(); B.out(q.end); });
def('pipecoil', 'pipe', 'Pipe coil', 'Three turns of clear tube round a post.', B => { const r = 2, turns = 3, a = turns * 2 * Math.PI, drop = 5.2; const L = Math.hypot(r * a, drop); B.pipe(t => V(r * Math.sin(a * t), -drop * t, r * (1 - Math.cos(a * t))), { len: L, mat: 'violet', glass: 'pipe', bands: [0, 1 / 6, 1 / 3, .5, 2 / 3, 5 / 6, 1], feet: false }); B.cyl(.16, drop + 1.6, [0, -drop / 2 + .2, r], 'walnut'); B.ball(.32, [0, 1.1, r], 'red'); B.foot([0, -drop - .5, r]); B.in(); B.out([0, -drop, 0]); });
def('pipeloop', 'pipe', 'Pipe loop', 'A loop nobody falls out of. It still needs a fast marble.', B => {
  const r = 1.35, ca = Math.cos(TILT), sa = Math.sin(TILT), L1 = 1.7, L2 = 1.7, zs = 1.45, C = 2 * Math.PI * r, all = L1 + C + L2, w = (i, j, z) => V(i * ca + j * sa, -i * sa + j * ca, z);
  const at = t => { const s = t * all; if (s <= L1) return w(s, 0, 0); if (s >= L1 + C) return w(s - C, 0, zs); const q = (s - L1) / r; return w(L1 + r * Math.sin(q), r * (1 - Math.cos(q)), zs * smooth(q / 2 / Math.PI)); }, up = t => { const s = t * all, q = s <= L1 || s >= L1 + C ? 0 : (s - L1) / r; return w(-Math.sin(q), Math.cos(q), 0); };
  B.pipe(at, { up, len: all, n: 80, mat: 'red', glass: 'pipep', bands: [0, .5, 1], feet: false }); const e = at(1); B.zone([0, -.5, -.6], [1.5, 1.2, .6], (b, api) => { if (b.v[0] > 6 && b.v[0] < 13) api.nudgeV(b, [Math.max(11.5, b.v[0]), -G * 11, 0], .3); }); B.foot([.7, -.15, 0]); B.foot([e.x - .7, e.y - .05, zs]); B.in(); B.out([e.x, e.y, e.z]);
});
def('pipeknot', 'pipe', 'Tangled pipe', 'Over, under and round again. Try to follow the marble.', B => {
  const L = 7, drop = 4.4, w = t => smooth(t * 7) * smooth((1 - t) * 7), a = 4 * Math.PI, at = t => V(L * t + 1.5 * Math.sin(a * t) * w(t), -drop * t, 1.7 * (1 - Math.cos(a * t)) * w(t)); let len = 0; for (let i = 0; i < 200; i++) len += at(i / 200).distanceTo(at((i + 1) / 200));
  B.pipe(at, { len, mat: 'teal', glass: 'pipeg', bands: [0, .25, .5, .75, 1] }); B.in(); B.out([L, -drop, 0]);
});
def('pipevac', 'pipe', 'Vacuum pipe', 'Sucks the marble up a clear tube and lets it out at the top.', (B, o) => {
  const H = [4, 7, 10][o.p ?? 1], u = Math.PI / 2, q = bent([[1.5, -TILT], [2.8, u], [H - 1.7, u], [2.2, -TILT], [1.8, -TILT]]), n = q.len; B.pipe(q.at, { len: n, side: true, mat: 'yellow', glass: 'pipe', bands: [0, .22, .5, .8, 1], feet: false }); const e = q.end;
  B.box(1.3, 1.2, 1.3, [3.9, -.75, 0], 'yellow', { solid: false }); B.node('fan', [3.9, -.7, .68], K => { K.cyl(.12, .12, [0, 0, .03], 'brass', { e: [Math.PI / 2, 0, 0], solid: false }); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; K.box(.4, .16, .04, [.25 * Math.cos(a), .25 * Math.sin(a), 0], 'ink', { e: [0, 0, a], solid: false }); } }); B.cyl(.09, H + .6, [3.75, H / 2 - .3, -.75], 'walnut', { solid: false }); B.foot([3.9, -1.3, 0]); B.foot([.5, -.15, 0]); B.foot([e[0] - .6, e[1] - .1, 0]); B.in(); B.out(e);
  const path = t => { const k = .06 + .88 * (.4 * t + .6 * smooth(t)), p = q.at(k), a = q.ang(k); return [p.x - Math.sin(a) * R, p.y + Math.cos(a) * R, 0]; }; let spin = 0, w = 2;
  carrier(B, { min: [.2, -.5, -.6], max: [1.6, 1, .6], roll: true, dur: n / 11, pre: .12, path, v: [4, -G * 4, 0], grab: api => { w = 26; api.sound('whoosh', .7); }, done: api => api.sound('click', .5), init: () => { spin = 0; }, tick: (dt, api) => { w += (3 - w) * dt * 1.2; spin += w * dt; api.pose('fan', [3.9, -.7, .68], [0, 0, spin]); } });
}, { power: ['4 high', '7 high', '10 high'] });
def('pipefork', 'pipe', 'Pipe junction', 'Marbles leave by the left pipe, then the right, in turn.', B => {
  const L = 6, z = 1.9, side = s => t => V(1.5 + (L - 1.5) * t, -G * (1.5 + (L - 1.5) * t), s * (.3 + (z - .3) * smooth(t))); let next = 1; B.pipe(run(1.2), { len: 1.2, n: 5, mat: 'violet', feet: false }); for (const s of [-1, 1]) B.pipe(side(s), { len: 4.9, mat: s < 0 ? 'orange' : 'teal', glass: s < 0 ? 'pipey' : 'pipeg' });
  B.box(1, .2, 1.9, [1.35, -.3, 0], 'violet', { solid: false }); B.add(new T.SphereGeometry(.95, 32, 20).scale(.75, .75, 1).translate(1.4, .4, 0), 'pipe'); B.foot([1.35, -.4, 0]); B.in(); B.out([L, -G * L, -z]); B.out([L, -G * L, z]);
  B.zone([.5, -.6, -.6], [1.15, 1.1, .6], (b, api) => { if (b.forked === api.id && api.time - b.forkT < 1) return; b.forked = api.id; b.forkT = api.time; next = -next; const s = next, a = [...b.l], v = clamp(Math.hypot(...b.v), 2, 12), e = side(s)(.16); api.sound('click', .4); api.carry(b, t => [lerp(a[0], e.x, t), lerp(a[1], e.y + R, t), lerp(a[2], e.z, smooth(t))], 1.6 / v, () => api.free(b, [v * .97, -v * .08, s * v * .2]), null, 0); b.carry.roll = true; });
  B.onRun(() => { next = 1; return () => {}; });
});
def('wlift', 'wide', 'Escalator', 'Three marbles side by side, all the way up. No pushing in.', (B, o) => {
  const H = [5, 8, 11][o.p ?? 1], ang = .78, c = Math.cos(ang), s = Math.sin(ang), x0 = 1.9, y0 = -G * 1.7 - .12, len = H / s, x1 = x0 + len * c, y1 = y0 + H, gap = 1.15, n = Math.floor(len / gap) + 1, speed = 3.8, lanes = [0, -.86, .86];
  B.sweep(run(1.7), { mat: 'violet', w: W, floor: 'lane' }); B.sweep(run(3, G * 3, x1 + .35, y1 - .05), { mat: 'violet', w: W, floor: 'lane' });
  const mid = [(x0 + x1) / 2, (y0 + y1) / 2], e = [0, 0, ang]; for (const z of [-1, 1]) { B.box(len + 1, .5, .16, [mid[0] - .1 * s, mid[1] + .1, z * 1.62], 'violet', { e, solid: false }); B.box(len + 1.2, .13, .3, [mid[0] - .85 * s, mid[1] + .85 * c, z * 1.62], 'ink', { e, solid: false }); for (let i = 0; i <= 4; i++) { const k = i / 4; B.cyl(.05, .9, [lerp(x0, x1, k) - .4 * s, lerp(y0, y1, k) + .4 * c, z * 1.62], 'steel', { e, solid: false }); } }
  B.box(len, .1, 2.9, [mid[0] + .35 * s, mid[1] - .35 * c, 0], 'ink', { e, solid: false }); for (let i = 0; i < n; i++) B.node('s' + i, [x0, y0, 0], K => { K.box(.8, .12, 3, [0, 0, 0], i % 2 ? 'white' : 'yellow', { solid: false }); K.box(.1, .4, 3, [.36, -.2, 0], i % 2 ? 'white' : 'yellow', { solid: false }); }, { flat: true });
  B.lines.push([0, .25, .5, .75, 1].map(k => [lerp(x0, x1, k), lerp(y0, y1, k) + R, 0])); B.foot([mid[0], mid[1] - .5, 0]); B.foot([1.6, -.35, 0]); B.in([0, 0, 0], 'w'); B.out([x1 + 3.35, y1 - .05 - G * 3, 0], 0, 'w');
  const steps = (api, d) => { for (let i = 0; i < n; i++) { const q = ((i * gap + d) % (n * gap)) / (n * gap); api.pose('s' + i, [lerp(x0, x1, q), lerp(y0, y1, q) + .02, 0], null, q < .03 || q > .97 ? [.4, .4, 1] : [1, 1, 1]); } }; B.rest = api => steps(api, 0);
  const q = []; B.zone([.75, -.7, -1.6], [1.85, 1.6, 1.6], (b, api) => { if (b.hold || b.lastCarrier === api.id && api.time - b.freed < 1.5) return; b.hold = true; api.hold(b); q.push(b); });
  B.onRun(api => { q.length = 0; const free = [0, 0, 0]; let d = 0; return dt => { d += speed * dt; steps(api, d); if (!q.length) return; const L = lanes.map((z, i) => i).filter(i => api.time > free[i]).sort((a, b) => Math.abs(lanes[a] - q[0].l[2]) - Math.abs(lanes[b] - q[0].l[2])); if (!L.length) return; const b = q.shift(), i = L[0], z = lanes[i]; free[i] = api.time + .32; b.hold = false;
    api.carry(b, t => [lerp(x0, x1, t), lerp(y0, y1, t) + .08 + R, z], len / speed, () => { b.lastCarrier = api.id; b.freed = api.time; b.l = [x1, y1 + .08 + R, z]; hop(api, b, [x1 + .75, y1 - .05 + R, z], [2.2, 0, 0]); }, null, .25); }; });
}, { power: ['5 high', '8 high', '11 high'] });
def('wlong', 'wide', 'Long wide straight', 'Twice as long, for tables with room to spare.', B => { const L = 12; B.sweep(run(L), { mat: 'blue', w: W, wall: .1, floor: 'lane', n: 30 }); B.in([0, 0, 0], 'w'); B.out([L, -G * L, 0], 0, 'w'); });
def('wbig', 'wide', 'Grand bend', 'A great wide sweep of a turn.', B => { const r = 10, L = r * Math.PI / 2, y = L * G; B.sweep(t => V(r * Math.sin(t * Math.PI / 2), -y * t, r * (1 - Math.cos(t * Math.PI / 2))), { mat: 'orange', w: W, wall: .2, bank: t => .16 * smooth(t * 5) * smooth((1 - t) * 5), n: 40, floor: 'lane' }); B.in([0, 0, 0], 'w'); B.out([r, -y, r], -Math.PI / 2, 'w'); });
def('wtunnel', 'wide', 'Clear tunnel', 'A race lane under a clear arch. Nobody can jump out.', B => {
  const L = 9, h = fall(L, 2), n = 24, C = 16, a = W + .56, H = 1.9, make = (q, out) => { const pos = [], nor = [], ix = []; for (let i = 0; i <= n; i++) for (let k = 0; k <= C; k++) { const g = Math.PI * k / C, c = Math.cos(g), s = Math.sin(g); pos.push(L * i / n, h(i / n) + .45 + (H - .45 + q) * s, (a + q) * c); nor.push(0, s * out, c * out); } for (let i = 0; i < n; i++) for (let k = 0; k < C; k++) { const p = i * (C + 1) + k, r = p + C + 1; ix.push(p, p + 1, r, p + 1, r + 1, r); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(ix); return g; };
  B.sweep(t => V(L * t, h(t), 0), { mat: 'blue', w: W, floor: 'lane' }); const g = make(0, 1); B.trimesh([...g.attributes.position.array], [...g.index.array]); const arch = make(.06, 1), ai = arch.index.array; for (let i = 0; i < ai.length; i += 3) { const t = ai[i]; ai[i] = ai[i + 1]; ai[i + 1] = t; } B.add(arch, 'pipe'); for (const x of [.15, L / 2, L - .15]) { const t = new T.TorusGeometry(1, .06, 8, 30, Math.PI).rotateY(Math.PI / 2).scale(1.6, H - .38, a + .06).translate(x, h(x / L) + .45, 0); B.add(t, 'blue'); } B.in([0, 0, 0], 'w'); B.out([L, -2, 0], 0, 'w');
});

/* ---------- placing ---------- */

export const make = q => { const d = PARTS[q.t], B = new Kit(q.m || 1); d.build(B, q); return B; };
const cache = new Map();
export const portsOf = q => { const k = [q.t, q.m || 1, q.p, JSON.stringify(q.e || 0)].join(); if (!cache.has(k)) { const B = make(q); cache.set(k, { ports: B.ports, minY: B.minY - .01, lines: B.lines }); } return cache.get(k); };
export const rot = (p, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw); return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c]; };
export const worldPorts = q => portsOf(q).ports.map((p, i) => { const r = rot(p.p, q.r || 0); return { i, k: p.k, dir: p.dir, piece: q, p: [q.x + r[0], q.y + r[1], q.z + r[2]], yaw: (q.r || 0) + p.yaw }; });
/* Move a part so that its port i meets the given world port. */
export function attach(q, i, port) { const l = portsOf(q).ports[i]; q.r = Math.atan2(Math.sin(port.yaw - l.yaw), Math.cos(port.yaw - l.yaw)); const r = rot(l.p, q.r); q.x = port.p[0] - r[0]; q.y = port.p[1] - r[1]; q.z = port.p[2] - r[2]; return q; }
export const meets = (a, b) => a.k === b.k && a.dir !== b.dir && Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]) < .3 && Math.cos(a.yaw - b.yaw) > .9;
export function openPorts(list) { const all = list.flatMap(worldPorts); return all.filter(a => !all.some(b => b !== a && meets(a, b))); }

/* In a race with laps, a clear pipe carries marbles from the finish back above the start. Null if there is no start or no finish. */
export function returnPipe(list) {
  const at = (q, p) => { const r = rot(p, q.r || 0); return V(q.x + r[0], q.y + r[1], q.z + r[2]); }, s = list.find(q => PARTS[q.t].count), g = list.find(q => q.t === 'finish' || q.t === 'goal'); if (!s || !g) return null;
  const a = at(g, g.t === 'finish' ? [4, 1.5, 0] : [3.2, 1.4, 0]), b = at(s, [.9, 1.5, 0]), H = Math.max(a.y, b.y, ...list.flatMap(q => portsOf(q).lines.flat().map(p => p[1] + q.y))) + 2.6;
  const d = V(b.x - a.x, 0, b.z - a.z), span = d.length(), c = new T.CurvePath(), r = Math.min(2, span * .45); d.normalize(); const A = V(a.x, H, a.z), Z = V(b.x, H, b.z), off = (p, k, y = 0) => p.clone().addScaledVector(d, k).add(V(0, y, 0));
  c.add(new T.LineCurve3(a, off(A, 0, -r))); c.add(new T.QuadraticBezierCurve3(off(A, 0, -r), A, off(A, r))); c.add(new T.LineCurve3(off(A, r), off(Z, -r))); c.add(new T.QuadraticBezierCurve3(off(Z, -r), Z, off(Z, 0, -r))); c.add(new T.LineCurve3(off(Z, 0, -r), b)); return { curve: c, len: c.getLength(), start: s, wide: s.t === 'wstart' };
}
