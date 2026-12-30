// Runs a build: turns placed parts into rigid bodies, steps them, and tells the page what happened.
import { make, rot, R, GRAV, returnPipe } from './parts.js';
import { MARBLES } from './marbles.js';

export const DT = 1 / 120;
/* How much faster than the clock the table runs. Everything speeds up together, so machines still work the same. */
export const PACE = 1.4;
export const TABLE = { w: 60, d: 38, h: 1.2, floor: -16 };
/* The table can be pulled out for very long tracks. */
export const setTable = ([w, d] = [60, 38]) => { TABLE.w = w; TABLE.d = d; };

const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qeul = ([x, y, z]) => { const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2), s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2); return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3]; };
const xyz = a => ({ x: a[0], y: a[1], z: a[2] }), xyzw = q => ({ x: q[0], y: q[1], z: q[2], w: q[3] });

export class Sim {
  /* pieces: placed parts. marbles: ids to use for the start, in order. on(event, data): what the page hears. */
  constructor(RAPIER, pieces, marbles, on = () => {}, seed = Math.random(), race = false) {
    this.race = race; this.rate = race && race.rate || 1; this.secs = (race && race.secs || 0) * this.rate; this.home = this.secs ? returnPipe(pieces) : null; this.laps = 0; this.pipeAt = 0; this.long = !!(race && race.long);
    this.RAPIER = RAPIER; this.on = on; this.time = 0; this.balls = []; this.signals = {}; this.later = []; this.goals = 0; this.seed = seed;
    const w = this.world = new RAPIER.World({ x: 0, y: -GRAV, z: 0 }); w.timestep = DT; w.numSolverIterations = 6;
    this.fixed = w.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.collide({ t: 'box', h: [TABLE.w / 2, TABLE.h / 2, TABLE.d / 2], p: [0, -TABLE.h / 2, 0], e: [0, 0, 0] }, this.fixed);
    this.collide({ t: 'box', h: [90, 1, 90], p: [0, TABLE.floor - 1, 0], e: [0, 0, 0] }, this.fixed);
    this.pieces = pieces.map(q => this.addPiece(q));
    let n = 0; const starts = [];
    for (const P of this.pieces) {
      if (P.kit.grid) { const c = Math.min(P.q.n || 1, P.kit.grid.length); for (let i = 0; i < c; i++) { const b = this.spawn(marbles[n++ % marbles.length], this.toW(P, [P.kit.grid[i][0], P.kit.grid[i][1], P.kit.grid[i][2] * P.m])); b.start = P; b.lane = i; this.hold(b); starts.push([b, P]); } }
      for (const s of P.kit.waiting || []) { const b = this.spawn(marbles[n++ % marbles.length], this.toW(P, [s.p[0], s.p[1], s.p[2] * P.m])); b.waiting = true; this.hold(b); P.wait.push(b); }
    }
    if (this.long) { this.track = []; for (const P of this.pieces) for (const l of P.kit.lines) for (const p of l) this.track.push(this.toW(P, p)); }
    this.oneShot = this.pieces.some(P => P.wait.length); this.starts = starts; this.after(.35, () => { for (const [b, P] of starts) { this.freeW(b, this.dirW(P, [.3 + (race ? this.rnd() * .5 : 0), 0, race ? (this.rnd() - .5) * .5 : 0])); b.t0 = this.time; } this.on('go'); this.on('sound', { name: 'click', vol: .7, pitch: .8 }); });
    for (const P of this.pieces) { if (P.kit.rest) P.kit.rest(P.api); if (P.kit.start) P.tick = P.kit.start(P.api); }
  }
  rnd() { this.seed = (this.seed * 9301.13 + .49297) % 1; return this.seed; }
  collide(c, body, m = 1) {
    const C = this.RAPIER.ColliderDesc; let d;
    if (c.t === 'mesh') d = C.trimesh(c.v, c.i, 656); else if (c.t === 'box') d = C.cuboid(...c.h); else d = C.cylinder(c.h, c.r);
    if (c.t !== 'mesh') d.setTranslation(c.p[0], c.p[1], c.p[2] * m).setRotation(xyzw(qeul([c.e[0] * m, c.e[1] * m, c.e[2]])));
    d.setFriction(c.fr ?? .55).setRestitution(c.re ?? .12); if (c.dens) d.setDensity(c.dens); if (c.fr < .05) d.setFrictionCombineRule(this.RAPIER.CoefficientCombineRule.Min); // wheels roll
    return this.world.createCollider(d, body);
  }
  addPiece(q) {
    const { RAPIER, world } = this, B = make(q), m = q.m || 1, yaw = q.r || 0, Q = qeul([0, yaw, 0]);
    const P = { q, kit: B, m, yaw, Q, pos: [q.x, q.y, q.z], wait: [], nodes: {}, state: {} };
    if (B.body.cols.length) { const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(q.x, q.y, q.z).setRotation(xyzw(Q))); for (const c of B.body.cols) this.collide(c, body, m); }
    for (const n of Object.values(B.nodes)) {
      const N = P.nodes[n.id] = { def: n, p: [n.p[0], n.p[1], n.p[2] * m], q: qeul([n.e[0] * m, n.e[1] * m, n.e[2]]), s: null };
      if (n.kind !== 'vis') {
        const d = n.kind === 'dyn' ? RAPIER.RigidBodyDesc.dynamic().setAngularDamping(.25).setLinearDamping(.05) : RAPIER.RigidBodyDesc.kinematicPositionBased();
        N.body = world.createRigidBody(d.setTranslation(...this.toW(P, N.p)).setRotation(xyzw(qmul(Q, N.q)))); for (const c of n.cols) this.collide({ ...c, dens: n.dens || 1 }, N.body, m);
        if (n.kind === 'dyn') N.body.sleep();
      }
    }
    const S = this; P.api = {
      id: this.pieces ? this.pieces.length : (this._n = (this._n || 0) + 1), state: P.state, get time() { return S.time; }, waiting: i => P.wait[i], goals: () => S.goals,
      pose(id, p, e, s) { const N = P.nodes[id]; N.p = [p[0], p[1], p[2] * m]; if (e) N.q = qeul([e[0] * m, e[1] * m, e[2]]); if (s) N.s = s; if (N.body) { N.body.setNextKinematicTranslation(xyz(S.toW(P, N.p))); N.body.setNextKinematicRotation(xyzw(qmul(Q, N.q))); } },
      tilt(id) { const r = P.nodes[id].body.rotation(); return Math.acos(Math.min(1, Math.max(-1, 1 - 2 * (r.x * r.x + r.z * r.z)))); },
      busy: s => S.after(s, () => {}), hold: b => S.hold(b), free: (b, v, fly) => S.freeW(b, S.dirW(P, [v[0], v[1], v[2] * m]), fly || 0),
      setV: (b, v, fly) => S.freeW(b, S.dirW(P, [v[0], v[1], v[2] * m]), fly || 0),
      nudgeV(b, v, f) { const w = S.dirW(P, [v[0], v[1], v[2] * m]), c = b.body.linvel(); b.body.setLinvel({ x: c.x + (w[0] - c.x) * f, y: c.y + (w[1] - c.y) * f, z: c.z + (w[2] - c.z) * f }, true); },
      carry(b, path, dur, done, move, pre = .3) { S.hold(b, true); b.waiting = false; const from = S.toL(P, S.posOf(b)), p0 = [from[0], from[1], from[2] * m]; b.carry = { P, path, dur, done, move, pre, p0, t: -pre }; },
      sound: (name, vol = .5, pitch = 1) => S.on('sound', { name, vol, pitch, at: P.pos }), puff: p => S.on('puff', { p: S.toW(P, [p[0], p[1], p[2] * m]) }),
      signal: ch => { S.on('signal', { ch, P }); S.after(.25, () => (S.signals[ch] || []).forEach(f => f())); }, onSignal: (ch, f) => (S.signals[ch] ||= []).push(f),
      goal: b => S.arrive(b),
    };
    return P;
  }
  /* Over the line. With laps to go, the marble is sent back to the start through the clear pipe. */
  arrive(b) {
    if (this.home && !this.oneShot) {
      b.lap = (b.lap || 0) + 1; const back = this.home.len / 15 + .5, t = this.time - .35;
      if (!this.laps) { const one = t + back; this.laps = Math.max(1, Math.ceil((63 * this.rate + back) / one), Math.round((this.secs + back) / one)); } // the first marble round sets the number of laps
      if (b.lap > (this.lead || 0)) { this.lead = b.lap; const one = (t + back) / b.lap; while (this.laps > b.lap && one * this.laps - back > 160 * this.rate) this.laps--; } // a slow race loses a lap, so that it ends within three minutes
      if (b.lap === this.laps && !this.goals && t < 60 * this.rate) this.laps++; // never shorter than a minute
      if (b.lap < this.laps) { this.on('lap', b); this.whisk(b, true); return; }
    }
    b.goal = this.time; this.goals++; this.on('goal', b);
  }
  whisk(b, pipe) {
    const { curve, len, start, wide } = this.home, W = { yaw: 0, pos: [0, 0, 0], m: 1 }, wait = Math.max(0, this.pipeAt - this.time); if (pipe) this.pipeAt = this.time + wait + .3; const from = b.p, end = curve.getPointAt(1).toArray();
    const path = pipe ? k => curve.getPointAt(k).toArray() : k => from.map((x, i) => x + (end[i] - x) * k + (i === 1 ? 24 * k * (1 - k) : 0));
    this.hold(b, true); b.hold = true; b.lost = false; b.still = 0; b.carry = { P: W, path, roll: pipe, dur: pipe ? len / 15 : 2.5, pre: pipe ? .3 + wait : .1, p0: from, t: -(pipe ? .3 + wait : .1), move: null, done: () => { this.freeW(b, rot([2, -2, wide ? (this.rnd() - .5) * 5 : 0], start.r || 0)); b.markT = this.time; b.mark = b.p; } };
    this.on('sound', { name: 'whoosh', vol: .35, pitch: 1 });
  }
  /* On a one-way course a stray marble is set down where it left the track, not sent back to the start. */
  watch(b, t) {
    if (b.held) { b.offT = b.markT = t; b.mark = b.p; if (!b.carry) return; }
    if ((b.seen || 0) > t) return; b.seen = t + .08; const L = this.track, p = b.p; let i = b.idx || 0, d0 = 1e9, at = i;
    for (let k = Math.max(0, i - 4); k < Math.min(L.length, i + 40); k++) { const d = Math.hypot(L[k][0] - p[0], (L[k][1] - p[1]) * .9, L[k][2] - p[2]); if (d < d0) { d0 = d; at = k; } }
    if (d0 < 2.2) { b.idx = at; b.offT = t; } if (b.held) return;
    if (!b.mark || Math.hypot(p[0] - b.mark[0], p[1] - b.mark[1], p[2] - b.mark[2]) > 2.5) { b.mark = p; b.markT = t; }
    if (t - (b.offT ?? t) > 1 || t - b.markT > 7) {
      const stuck = t - b.markT > 7; b.again = Math.abs(b.idx - (b.where ?? -99)) < 12 ? (b.again || 0) + 1 : 0; b.where = b.idx; const k = Math.max(0, Math.min(L.length - 2, b.idx + (stuck ? 5 : -2) + (b.again || 0) * 6)), to = [L[k][0], L[k][1] + .5, L[k][2]], from = b.p, n = L[k + 1], h = Math.hypot(n[0] - to[0], n[2] - to[2]) || 1; this.on('rescue', b); b.lost = false; b.still = 0; b.offT = b.markT = t + 2; this.hold(b, true);
      b.carry = { P: { yaw: 0, pos: [0, 0, 0], m: 1 }, path: k => from.map((x, i) => x + (to[i] - x) * k + (i === 1 ? 10 * k * (1 - k) : 0)), dur: 1.6, pre: .1, p0: from, t: -.1, move: null, done: () => { this.freeW(b, [(n[0] - to[0]) / h * 2, 0, (n[2] - to[2]) / h * 2]); b.mark = b.p; b.markT = b.offT = this.time; } };
    }
  }
  toW(P, p) { const r = rot(p, P.yaw); return [r[0] + P.pos[0], r[1] + P.pos[1], r[2] + P.pos[2]]; }
  toL(P, p) { return rot([p[0] - P.pos[0], p[1] - P.pos[1], p[2] - P.pos[2]], -P.yaw); }
  dirW(P, v) { return rot(v, P.yaw); }
  posOf(b) { const t = b.body.translation(); return [t.x, t.y, t.z]; }
  spawn(type, p, v) {
    const { RAPIER, world } = this, M = MARBLES[type] || MARBLES.ramune;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...p).setCcdEnabled(true).setLinearDamping(M.drag).setAngularDamping(M.drag));
    world.createCollider(RAPIER.ColliderDesc.ball(R).setDensity(M.mass).setFriction(M.grip).setRestitution(M.bounce), body);
    const b = { id: this.balls.length, type, M, body, p, v: [0, 0, 0], l: [0, 0, 0], w: [0, 0, 0], still: 0, fly: 0, max: 0 };
    if (v) body.setLinvel(xyz(v), true); this.balls.push(b); this.on('spawn', b); return b;
  }
  hold(b, soft) { b.held = true; b.body.setBodyType(2, true); b.body.collider(0).setEnabled(!soft); }
  freeW(b, v, fly = 0) {
    b.held = false; b.hold = false; b.carry = null; b.waiting = false; b.body.setBodyType(0, true); b.body.collider(0).setEnabled(true); b.body.setLinvel(xyz(v), true); b.body.setAngvel({ x: v[2] / R * .8, y: 0, z: -v[0] / R * .8 }, true); b.w = v; b.quiet = this.time;
    if (fly) { b.fly = this.time + fly - .03; b.body.setLinearDamping(0); }
  }
  after(s, fn) { this.later.push([this.time + s, fn]); }
  shake() { for (const b of this.balls) if (!b.held && !b.goal) { const a = this.rnd() * 6.28; b.body.applyImpulse({ x: Math.cos(a) * 1.4 * b.body.mass(), y: 1.6 * b.body.mass(), z: Math.sin(a) * 1.4 * b.body.mass() }, true); b.still = 0; } for (const P of this.pieces) for (const N of Object.values(P.nodes)) if (N.def.kind === 'dyn') N.body.applyImpulse({ x: (this.rnd() - .5) * .6 * N.body.mass(), y: 0, z: (this.rnd() - .5) * .6 * N.body.mass() }, true); this.on('sound', { name: 'knock', vol: 1, pitch: 1 }); }
  step() {
    const t = this.time += DT; for (const b of this.balls) { b.p0 = b.p; b.q0 = b.q; }
    for (let i = this.later.length - 1; i >= 0; i--) if (this.later[i][0] <= t) this.later.splice(i, 1)[0][1]();
    for (const b of this.balls) {
      const c = b.carry; if (!c) continue; c.t += DT; let l;
      if (c.t < 0) { const q = c.path(0), k = 1 - (-c.t / c.pre); l = c.p0.map((x, i) => x + (q[i] - x) * k); }
      else { const k = Math.min(1, c.t / c.dur); l = c.path(k); c.move && c.move(k, b); }
      const P = c.P, to = this.toW(P, [l[0], l[1], l[2] * P.m]); if (c.roll) this.turn(b, to); b.body.setTranslation(xyz(to), true);
      if (c.t >= c.dur) { b.carry = null; c.done && c.done(b); }
    }
    for (const P of this.pieces) if (P.tick) P.tick(DT);
    this.world.step();
    for (const b of this.balls) {
      const v = b.body.linvel(), p = this.posOf(b), nv = [v.x, v.y, v.z]; b.p = p; b.q = b.body.rotation();
      if (b.fly && t > b.fly) { b.fly = 0; b.body.setLinearDamping(b.M.drag); }
      if (!b.held) {
        const hit = Math.hypot(nv[0] - b.w[0], nv[1] - b.w[1] + GRAV * DT, nv[2] - b.w[2]); b.speed = Math.hypot(...nv); b.max = Math.max(b.max, b.speed);
        if (hit > 1.1 && t - (b.quiet || 0) > .05) { b.quiet = t; this.on('hit', { b, f: hit }); }
        b.still = b.speed < .12 ? b.still + DT : 0; b.w = nv;
        if (this.race && b.still > .35 && !b.goal) { b.still = 0; const T = this.track, i = b.idx, on = T && T[i + 1], a = on ? Math.atan2(T[i + 1][2] - T[i][2], T[i + 1][0] - T[i][0]) + (this.rnd() - .5) * 2.4 : this.rnd() * 6.28, k = b.body.mass() * 2.6; b.body.applyImpulse({ x: Math.cos(a) * k, y: k * .5, z: Math.sin(a) * k }, true); }
      } else { b.speed = 0; b.still = 0; }
      if (b.goal || b.done) continue;
      for (const P of this.pieces) {
        if (!P.kit.zones.length) continue; const dx = p[0] - P.pos[0], dz = p[2] - P.pos[2]; if (dx * dx + dz * dz > 400) continue;
        const l = this.toL(P, p), lv = rot(nv, -P.yaw); l[2] *= P.m; b.l = l; b.v = [lv[0], lv[1], lv[2] * P.m];
        for (const z of P.kit.zones) if (l[0] > z.min[0] && l[0] < z.max[0] && l[1] > z.min[1] && l[1] < z.max[1] && l[2] > z.min[2] && l[2] < z.max[2] && (!b.held)) z.fn(b, P.api);
      }
      b.lost = p[1] < TABLE.floor + 1;
      if (this.long) this.watch(b, t);
      if (this.home && !b.held && !this.oneShot) { // laps leave time to fall off, so a stray marble is put back at the start of its lap
        if (!b.mark || Math.hypot(p[0] - b.mark[0], p[1] - b.mark[1], p[2] - b.mark[2]) > 2.5) { b.mark = p; b.markT = t; }
        if (b.lost || t - b.markT > 9) { this.on('rescue', b); this.whisk(b); }
      }
    }
  }
  /* A marble that is carried through a pipe still rolls along it. */
  turn(b, to) { const f = b.p, dx = to[0] - f[0], dy = to[1] - f[1], dz = to[2] - f[2], h = Math.hypot(dx, dz), d = Math.hypot(h, dy); if (d < 1e-6) return; if (h > d * .1) b.axle = [dz / h, 0, -dx / h]; const x = b.axle || [0, 0, -1], a = d / R * .4, s = Math.sin(a), r = b.body.rotation(); b.body.setRotation(xyzw(qmul([x[0] * s, 0, x[2] * s, Math.cos(a)], [r.x, r.y, r.z, r.w])), true); }
  /* True once nothing more is going to happen. */
  settled(s = 2.5) { if (this.time < 2 || this.later.length) return false; for (const b of this.balls) { if (b.goal || b.done || b.lost || b.waiting) continue; if (b.held || b.still < s) return false; } for (const P of this.pieces) for (const N of Object.values(P.nodes)) if (N.def.kind === 'dyn' && !N.body.isSleeping()) { const v = N.body.linvel(), w = N.body.angvel(); if (Math.hypot(v.x, v.y, v.z) > .1 || Math.hypot(w.x, w.y, w.z) > .15) return false; } return true; }
  free() { this.world.free(); }
}
