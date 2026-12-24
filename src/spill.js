// The rider comes off: a hard knock throws her over the bars, she tumbles as the physics has it (src/ragdoll/), gets up, and is on foot until she has run back to the bike and got on. docs/RAGDOLL.md tells the rest.
import * as THREE from 'three';
import { U, angleTo, clamp, damp, lerp } from './data.js';
import { ACTS, READY, OUT, SAT } from './hero/acts.js';
import { bodyOf, bonesFrom, ease, follow, keep } from './hero/limp.js';
import { solve, stride } from './people/pose.js';

/** m/s straight into something: harder than this and nobody stays on. */
export const THROW = 6;
const RUN = 4.3, SPRINT = 6.4, REACH = 2, HURRY = 1.5; // on foot, m/s; how near the bike she must be to get on, m; how much quicker than in the film she does it
const UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), Q = new THREE.Quaternion(), LIE = new THREE.Quaternion();
/** The bike as the physics sees it: two wheels, a frame, the bars and the tray, in the bike's own place. */
const wheel = z => ({ type: 'cylinder', h: .02, r: .33, pos: [0, .33, z], q: [0, 0, Math.SQRT1_2, Math.SQRT1_2] });
const SHAPE = { type: 'compound', parts: [wheel(-.56), wheel(.55), { type: 'box', half: [.05, .26, .32], pos: [0, .62, .02] }, { type: 'box', half: [.33, .03, .06], pos: [0, 1.09, -.27] }, { type: 'box', half: [.17, .12, .12], pos: [0, 1, -.57] }, { type: 'box', half: [.09, .04, .13], pos: [0, 1.02, .27] }] };
const face = (t, k) => ({ blink: k ? .85 : 0, squint: k, brow: .5 * k, frown: k, open: .5 * k, smile: 0, look: [0, 0] });

export class Spill {
  /** o: { bike, camera, streets, people, sound, ui, keepIn } */
  constructor({ camera, ...o }) { Object.assign(this, o); this.camera0 = camera; this.on = null; this.out = new Float32Array(30 * 12); this.mark = document.createElement('div'); this.mark.className = 'riders'; this.mark.innerHTML = '<span style="display:none">Your bike</span>'; this.ui.root.prepend(this.mark); }
  get ready() { return !this.on && !!this.people.falls && !!this.bike.hero?.ready; }
  /** Throws her off, or over if she is on foot. n: [x, z], away from what was hit; by: how fast that was moving, [x, z]; low: something she can fly over, such as a car or a bollard; was: her speed just before. */
  start({ n = [0, 0], by = [0, 0], low = false, was = this.bike.v } = {}) {
    const afoot = this.on === 'foot'; if (!this.ready && !afoot) return false; const B = this.bike, H = B.hero, S = this.streets, falls = this.people.falls, [fx, fz] = B.fwd(), v = was, side = Math.random() - .5; if (!falls) return false;
    if (!afoot) { // the front wheel is drawn inside what it hit: take both back to where it only touches
      B.pos.x += n[0] * .56; B.pos.z += n[1] * .56; S.resolve(B.pos, .42); H.film = null; H.own = false; B.pose(0); H.lap(false); H.film = 'spill'; H.show(true); B.hands.visible = B.arms.visible = false; B.shade.visible = false; H.solid ??= bodyOf(H); this.p = { body: H.solid, n: 1, scale: 1, wide: 1, x: B.pos.x, y: B.y, z: B.pos.z, yaw: B.yaw, v: 0 };
    }
    const p = this.p, [ux, uz] = afoot ? this.vel : [fx * v, fz * v], at = by[0] * n[0] + by[1] * n[1], ram = at > 1.5 /* it drove at her, and flings her ahead of it */, vx = ram ? by[0] * 1.15 + n[0] * 2 + ux * .1 : ux * .9 + by[0] * .8, vz = ram ? by[1] * 1.15 + n[1] * 2 + uz * .1 : uz * .9 + by[1] * .8, go = Math.hypot(vx, vz), up = low ? clamp(go * .44, 2.2, 4.2) : clamp(.9 + go * .06, 1, 1.8), spin = clamp(go * .32, .6, 3.2), dx = go > .1 ? vx / go : fx, dz = go > .1 ? vz / go : fz;
    this.F = falls.start(p, bonesFrom(H, p), { v: [vx, up, vz], spin: [dz * spin, side * 2, -dx * spin] }); this.launch = { v: go, up, yaw: Math.atan2(vx, -vz) }; this.hurt = this.sway = 0; this.t = 0; this.on = 'fall'; this.sound.one('crash', clamp(.25 + go * .03, .3, .7)); if (afoot) { this.ui.hint(''); return true; }
    // the bike bounces off and goes over to one side
    const w = -(fx * n[0] + fz * n[1]) * v, r = B.root, q = r.quaternion, tip = (side < 0 ? -1 : 1) * 2.4; this.T = falls.loose(SHAPE, { x: r.position.x, y: r.position.y + .02, z: r.position.z, q: [q.x, q.y, q.z, q.w] }, [fx * v * .7 + n[0] * w * 1.3 + by[0], .9, fz * v * .7 + n[1] * w * 1.3 + by[1]], [fx * tip + fz * 1.2, side * 5, fz * tip - fx * 1.2], 21);
    this.lie = { x: r.position.x, y: r.position.y, z: r.position.z, q: q.clone() }; this.head = B.yaw; this.a = B.camYaw + B.look; B.look = 0; this.eye = { x: p.x, y: p.y + 1, z: p.z }; this.d = undefined; this.cam = { p: this.camera0.position.clone(), q: this.camera0.quaternion.clone(), t: 0 }; this.vel = [0, 0]; this.ph = this.go = this.roll = this.hush = 0; this.fast = false;
    for (const k of ['v', 'steer', 'lean', 'pitch', 'effort', 'stand', 'skid', 'slip', 'cadence', 'air', 'vy', 'jolt', 'brake']) B[k] = 0; this.people.afoot = true; return true;
  }
  /** Back to an ordinary ride at once, wherever the bike is then put. */
  stop() {
    if (!this.on && !this.F) return; const B = this.bike, H = B.hero; if (this.F) this.people.falls?.end(this.F); this.F = this.T = null; this.on = null; this.people.afoot = false; this.mark.firstChild.style.display = 'none'; if (/bike/.test(this.ui.h0 || '')) this.ui.hint(''); B.shade.visible = true; B.root.rotation.set(0, -B.yaw, 0); H.release(); H.out = undefined; H.who(B);
  }
  /** One step, in place of bike.update(). I: the controls. */
  update(dt, I) {
    const B = this.bike, H = B.hero, p = this.p; this.t += dt; if (this.T && this.people.falls?.things.includes(this.T)) { const T = this.T; Object.assign(this.lie, { x: T.x, y: T.y, z: T.z }); this.lie.q.fromArray(T.q); if (T.knock > 1.2 && !(this.hush > this.t)) { this.hush = this.t + .12; this.sound.one('crash', clamp(T.knock * .035, .05, .3), { rate: 1.15 }); } T.knock = 0; this.roll = (this.roll || 0) + dt * 9 * Math.exp(-this.t * .7); } else this.T = null;
    if (this.on === 'fall') this.fall(dt); else if (this.on === 'foot') this.foot(dt, I); else if (this.on === 'mount') this.mount(dt);
    if (!this.on) return; if (this.on !== 'mount') { B.root.position.set(this.lie.x, this.lie.y, this.lie.z); B.root.quaternion.copy(this.lie.q); B.m?.tick(U.uTime.value, { steer: .25, roll: this.roll, crank: B.crank }); }
    B.pos.x = p.x; B.pos.z = p.z; B.y = this.streets.height(p.x, p.z); B.yaw = p.yaw; B.mph = Math.round(Math.hypot(...this.vel) * 2.23694); H.stir(dt, Math.hypot(...this.vel), 0); H.far();
  }
  /** She is a doll in the hands of the physics until she stands. */
  fall(dt) {
    const H = this.bike.hero, F = this.F, p = this.p, falls = this.people.falls; if (!falls?.L.includes(F) || F.lost || this.t > 8) { if (falls?.L.includes(F)) falls.end(F); if (F.lost || !Number.isFinite(p.x)) { p.x = this.lie.x; p.z = this.lie.z; } this.F = null; return this.stand(p.yaw); }
    if (this.T && !this.T.solid && this.t > .3 && Math.hypot(p.x - this.lie.x, p.z - this.lie.z) > 1.3) { this.T.solid = true; this.T.b.layer(4); } if (this.T?.solid && F.d.mode === 'getup') { this.T.solid = false; this.T.b.layer(3); } // the bike can hit people once she is clear of it, but does not get under her feet
    H.root.position.set(p.x, 0, p.z); H.root.quaternion.identity(); falls.draw(F, p.x, 0, p.z, this.out); const hurt = F.d.mode === 'getup' || F.up ? 0 : clamp(this.t * 4, 0, 1); this.hurt = damp(this.hurt ?? 0, hurt, 7, dt); follow(H, this.out, face(this.t, this.hurt)); const v = F.d.vel; this.vel = [v[0], v[2]]; if (F.up > .05 || F.d.mode === 'balance' && (this.sway = (this.sway || 0) + dt) > .2) { falls.end(F); this.F = null; this.stand(F.yaw); }
  }
  stand(yaw) { const p = this.p; p.yaw = yaw; p.y = this.streets.height(p.x, p.z); this.vel = [0, 0]; this.was = keep(this.bike.hero); this.k = 0; this.over = .35; this.on = 'foot'; this.near = null; this.hintAt = 0; }
  /** Up again: she runs where the keys say, as the camera sees it. */
  foot(dt, I) {
    const p = this.p, fwd = (I.go ? 1 : 0) - (I.brake ? 1 : 0), side = I.steer, on = Math.min(1, Math.hypot(fwd, side)), top = I.sprint ? SPRINT : RUN;
    let tx = 0, tz = 0; if (on > .1) { const a = this.a + Math.atan2(side, fwd); tx = Math.sin(a) * top * on; tz = -Math.cos(a) * top * on; p.yaw += clamp(angleTo(p.yaw, a), -1, 1) * Math.min(1, dt * 11); if (!I.looking) this.a += angleTo(this.a, a) * (1 - Math.exp(-dt * .9)) * (fwd < 0 ? .15 : 1); }
    this.step(dt, tx, tz); const d = Math.hypot(this.lie.x - p.x, this.lie.z - p.z); this.near = d < REACH; if ((this.hintAt -= dt) <= 0) { this.hintAt = .25; this.ui.hint(this.near ? '<kbd class="tap">E</kbd> Get back on your bike' : `Run back to your bike, ${Math.round(d)} m`); }
  }
  /** Moves her on foot with that speed in mind, and moves her legs to match. */
  step(dt, tx, tz, free = false) {
    const p = this.p, S = this.streets, H = this.bike.hero, v = this.vel, k = 1 - Math.exp(-dt * 8); v[0] += (tx - v[0]) * k; v[1] += (tz - v[1]) * k; const x = p.x, z = p.z; p.x += v[0] * dt; p.z += v[1] * dt; if (!free) { S.resolve(p, .3); S.bumpPosts(p, .24); this.keepIn(p); }
    const m = Math.hypot(p.x - x, p.z - z), real = dt > 0 ? Math.min(m / dt, SPRINT) : 0, fast = real > 2.1; if (dt > 0 && m < 1) { v[0] = lerp(v[0], (p.x - x) / dt, .5); v[1] = lerp(v[1], (p.z - z) / dt, .5); } p.y = damp(p.y, S.height(p.x, p.z), 16, dt);
    if (fast !== this.fast && this.k >= 1) { this.was = keep(H); this.k = 0; this.over = .16; } this.fast = fast; this.go = damp(this.go, real > .12 ? 1 : 0, real > .12 ? 11 : 7, dt); const gait = fast ? (1.05 + real * .37) / stride(real) : 1; if (real > .02) this.ph = (this.ph + m / stride(real, 1.75, gait) + 1) % 1;
    solve(p.body, { ph: this.ph, v: real, go: this.go, t: this.t, seed: 3.7, scale: 1, gait, stance: clamp(.36 - real * .02, .24, .32), run: fast, lean: clamp((real - RUN) * .06, 0, .15), look: 0, nod: 0, twist: 0, sip: 0, L: null, R: null }, this.out); H.root.position.set(p.x, p.y, p.z); H.root.quaternion.setFromAxisAngle(UP, -p.yaw); follow(H, this.out, face(this.t, 0), { ph: this.ph, go: this.go, run: fast }); if (this.k < 1) { this.k += dt / this.over; ease(H, this.was, this.k); }
  }
  /** E: if the bike is within reach she picks it up and gets on. */
  use() {
    if (this.on !== 'foot' || !this.near) return false; const S = this.streets, q = { x: this.lie.x, z: this.lie.z }; S.resolve(q, .45); S.bumpPosts(q, .4); const free = (y, far = 6) => { for (let d = .9; d <= far; d += .9) { const o = { x: q.x + Math.sin(y) * d, z: q.z - Math.cos(y) * d }; if (S.resolve(o, .4)) return false; } return true; };
    // the way it points: as it lies, or else along the street, or else wherever there is room
    V.set(0, 0, -1).applyQuaternion(this.lie.q); let yaw = Math.hypot(V.x, V.z) > .4 ? Math.atan2(V.x, -V.z) : this.head; if (!free(yaw)) { const g = S.nearest(q.x, q.z, 40, 6), L = [0, .6, -.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6, Math.PI].map(a => yaw + a); if (g) { const s = Math.atan2(g.dx, -g.dz); L.unshift(...[s, s + Math.PI].sort((a, b) => Math.abs(angleTo(yaw, a)) - Math.abs(angleTo(yaw, b)))); } yaw = L.find(a => free(a)) ?? L.find(a => free(a, 1.8)) ?? yaw; }
    const e = ACTS.hire(OUT).bike, f = yaw + e.yaw, w = V.set(e.x, 0, e.z).applyAxisAngle(UP, -f); this.at = { x: q.x, z: q.z, yaw, y: S.height(q.x, q.z), f: { x: q.x - w.x, y: S.height(q.x, q.z), z: q.z - w.z, yaw: f } }; const c = Math.cos(yaw), s = Math.sin(yaw); this.spot = { x: q.x - c * .55 - s * .24, z: q.z - s * .55 + c * .24 }; this.on = 'mount'; this.m = -1; this.walk = 0; this.ui.hint(''); this.from = { p: new THREE.Vector3(this.lie.x, this.lie.y, this.lie.z), q: this.lie.q.clone() }; return true;
  }
  /** Round to its left side, up with it, and a leg over, as in the film (hero/acts.js). */
  mount(dt) {
    const B = this.bike, H = B.hero, p = this.p, A = this.at; if (this.m < 0) { const dx = this.spot.x - p.x, dz = this.spot.z - p.z, d = Math.hypot(dx, dz); this.walk += dt; if (d > .12 && this.walk < 1.6) { const s = Math.min(2, .5 + d * 3); p.yaw += angleTo(p.yaw, d > .4 ? Math.atan2(dx, -dz) : A.yaw) * Math.min(1, dt * 9); this.step(dt, dx / d * s, dz / d * s, true); B.root.position.copy(this.from.p); B.root.quaternion.copy(this.from.q); return; } this.m = 0; this.was = keep(H); this.vel = [0, 0]; }
    this.m += dt; const lift = clamp(this.m / .6, 0, 1), t = OUT + .001 + Math.max(0, this.m - .55) * HURRY; H.play('hire', Math.min(t, SAT), { frame: A.f }); ease(H, this.was, clamp(this.m / .5, 0, 1)); H.film = 'spill';
    if (lift < 1) { const k = lift * lift * (3 - 2 * lift); LIE.copy(B.root.quaternion); V.copy(B.root.position); B.root.position.lerpVectors(this.from.p, V, k); B.root.quaternion.slerpQuaternions(this.from.q, LIE, k); } p.x = A.x; p.z = A.z; p.yaw = A.yaw; this.a += angleTo(this.a, A.yaw) * (1 - Math.exp(-dt * 2.2)); if (t < SAT) return;
    this.stop(); B.place(A.x, A.z, A.yaw); B.crank = READY; B.feel.foot = 1; B.feel.still = 1; H.s.foot = 1; this.done?.();
  }
  /** Follows her from behind; dragging looks round. */
  camera(cam, dt, I) {
    const B = this.bike, p = this.p, e = this.eye; this.a += B.look; B.look = 0; B.camYaw = this.a; if (!I.looking) B.camPitch = damp(B.camPitch, 0, 1.2, dt); const hip = this.on === 'fall' ? Math.max(.35, B.hero.body.p[0].y) : p.y + 1; const k = this.on === 'fall' ? 7 : 11; e.x = damp(e.x, p.x, k, dt); e.z = damp(e.z, p.z, k, dt); e.y = damp(e.y, lerp(.75, 1.35, clamp(hip, 0, 1)), 5, dt); if (Math.hypot(e.x - p.x, e.z - p.z) > 6) { e.x = p.x; e.z = p.z; }
    const s = Math.sin(this.a), c = -Math.cos(this.a), far = 3.9, tight = B.feel.room(e.x, 1.3, e.z, -s, -c, far) < far - .1, room = tight ? B.feel.room(e.x, 1.3, e.z, -s, -c, far, 0, true) : far; this.high = damp(this.high || 0, tight ? 1 : 0, 6, dt); this.d = room < (this.d ?? far) ? room : damp(this.d ?? far, room, 2.5, dt); const w = { x: e.x - s * this.d, z: e.z - c * this.d }; this.streets.resolve(w, .28); const y = B.y + Math.max(clamp(e.y + .75 - B.camPitch * 2.6, .35, 4.2), 3.1 * this.high) + (1 - this.d / far) * .5;
    cam.position.set(w.x, y, w.z); cam.rotation.order = 'YXZ'; cam.up.set(0, 1, 0); cam.lookAt(e.x + s * .4, B.y + e.y, e.z + c * .4); cam.fov = damp(cam.fov, cam.aspect < .8 ? 70 : 60, 5, dt); cam.updateProjectionMatrix();
    // out of her own eyes, if that is where the picture came from
    const C = this.cam; if (C.t < 1) { C.t = Math.min(1, C.t + dt / .55); const u = C.t * C.t * (3 - 2 * C.t); cam.position.lerpVectors(C.p, cam.position, u); cam.quaternion.slerpQuaternions(C.q, Q.copy(cam.quaternion), u); } this.sign(cam);
  }
  /** A label over the bike while she is some way off. */
  sign(cam) { const s = this.mark.firstChild.style, d = Math.hypot(this.lie.x - this.p.x, this.lie.z - this.p.z); if (this.on !== 'foot' || d < 3) { s.display = 'none'; return; } V.set(this.lie.x, this.lie.y + 1.1, this.lie.z).project(cam); if (V.z > 1) { s.display = 'none'; return; } s.display = ''; s.transform = `translate(${((V.x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - V.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%,-100%)`; }
  /** What the other riders are told (world/wire.mjs). */
  get news() { const p = this.p, L = this.launch, down = this.on === 'fall'; return { x: p.x, z: p.z, down, foot: !down, v: down ? L.v : Math.hypot(...this.vel), yaw: down ? L.yaw : p.yaw, hop: down ? L.up / 4 : 0, bx: this.lie.x - p.x, bz: this.lie.z - p.z }; }
}
