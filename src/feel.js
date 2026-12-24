// How the ride feels: weight, wobble, the road coming up through the frame, a steady head, and the camera that follows behind.
// None of this changes where the bike goes: src/bike.js decides speed and path, this decides how it looks and sits.
import * as THREE from 'three';
import { LOOK } from './light/finish.js'; import { clamp, damp, lerp, hash, angleTo, U } from './data.js';
export const quiet = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
/** What is under a wheel: how much it shakes the frame (m), how rough it is to the ear (0..1), and how long its bumps are (m). */
export const GROUND = { asphalt: [.0011, .16, .55], trench: [.0024, .34, .4], iron: [.0014, .3, .3], paving: [.0021, .4, .6], setts: [.0062, 1, .13], gravel: [.0036, .7, .2], grass: [.0068, .5, .7] };
const V = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ');
/** A smooth random line, -1..1. */
export const wave = (x, k) => { const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return lerp(hash(i, k), hash(i + 1, k), s) * 2 - 1; };
/** A weight on a spring: [place, speed]. */
const spring = (s, to, w, z, dt) => { for (let n = Math.max(1, Math.ceil(dt * w / .4)), h = dt / n; n > 0; n--) { s[1] += (w * w * (to - s[0]) - 2 * z * w * s[1]) * h; s[0] += s[1] * h; } return s[0]; };
// the patches of newer tarmac where the road was dug up, exactly where ground.js draws them
const texel = (x, y) => hash((y & 255) * 256 + (x & 255), 3), patch = (x, z) => { const u = Math.floor(x / 9) * .137 * 256 - .5, v = Math.floor(z / 5) * .311 * 256 - .5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; return lerp(lerp(texel(i, j), texel(i + 1, j), a), lerp(texel(i, j + 1), texel(i + 1, j + 1), a), b) > .86; };

export class Feel {
  constructor(B) { this.B = B; this.lean = [0, 0]; this.nose = [0, 0]; this.head = null; this.acc = 0; this.dip = [0, 0]; this.gear = 1; this.phase = 0; this.t = 0; this.foot = 0; this.still = 0; this.tilt = 0; this.lift = 0; this.into = 0; this.kicks = []; this.pv = 0; this.name = 0; this.jolt = 0; this.back = null; this.neck = { x: [0, 0], y: [0, 0], z: [0, 0], r: [0, 0, 0] }; this.breath = 0; this.warm = 0; this.f = { y: 0, pitch: 0, roll: 0, fork: 0 }; B.under = { kind: 'asphalt', rough: .16 }; B.cadence = 0; B.brake = 0; B.jolt = 0; }
  reset() { this.lean = [0, 0]; this.nose = [0, 0]; this.dip = [0, 0]; this.head = null; this.back = null; this.kicks.length = 0; this.pv = 0; this.acc = 0; this.tilt = this.lift = this.into = 0; this.patch = undefined; }
  /** The ground at a point. streets.wear(x, z) may name it ({ kind }) if the road is drawn with more than tarmac. */
  ground(x, z, surf) { const S = this.B.s, w = S.wear?.(x, z); if (w?.kind) return w.kind; if (surf === 1) return 'paving'; if (surf === 2) return 'grass'; if (surf === 3) return 'gravel'; if ((this.name -= 1) <= 0) { this.name = 14; const g = S.nearest(x, z, 9, 7), n = g && S.name[g.e] ? S.names[S.name[g.e] - 1] : ''; this.setts = /\b(Mews|Yard)$/.test(n); } return this.setts ? 'setts' : patch(x, z) ? 'trench' : 'asphalt'; }
  /** One wheel meets an edge, then the other a wheelbase later. */
  kick(a) { this.nose[1] += a; this.B.jolt = Math.min(1, this.B.jolt + Math.abs(a) * .8); this.kicks.push([1.11 / Math.max(this.B.v, 1), -a * .75]); }
  update(dt, I, surf, rate, bus) {
    const B = this.B, v = Math.abs(B.v), [fx, fz] = B.fwd(), up = B.air > 0, S = B.s, k = B.under.kind = this.ground(B.pos.x + fx * .56, B.pos.z + fz * .56, surf), G = GROUND[k] || GROUND.asphalt; B.under.rough = G[1]; this.t += dt; this.acc = damp(this.acc, dt > 0 ? clamp((B.v - this.pv) / dt, -9, 6) : 0, 9, dt); this.pv = B.v; B.brake = damp(B.brake, I.brake && B.v > .05 ? 1 : 0, 14, dt); B.jolt = damp(B.jolt, 0, 7, dt);
    // edges of patches, cracks and covers: a small knock at each wheel, in the same places every time
    if (!up && v > 1.5) { const p = k === 'trench'; if (this.patch !== undefined && p !== this.patch) this.kick(.16 + v * .012); this.patch = p; const c = Math.floor(B.dist / 2.3); if (c !== this.cell) { this.cell = c; const h = hash(Math.floor(B.pos.x / 2.3), Math.floor(B.pos.z / 2.3)); if (h < .13 && surf === 0) { this.kick((.07 + h * .8) * clamp(v / 8, .3, 1.2)); if (h < .05) B.splash = 1; } } }
    for (let i = this.kicks.length - 1; i >= 0; i--) if ((this.kicks[i][0] -= dt) <= 0) { this.nose[1] += this.kicks[i][1]; this.kicks.splice(i, 1); } spring(this.nose, 0, 34, .3, dt);
    // front and back wheel can stand on different levels: up a kerb the nose goes first
    const hf = S.height(B.pos.x + fx * .56, B.pos.z + fz * .56), hr = S.height(B.pos.x - fx * .55, B.pos.z - fz * .55); this.tilt = damp(this.tilt, up ? 0 : Math.atan((hf - hr) / 1.11), 26, dt); this.lift = damp(this.lift, up ? 0 : (hf + hr) / 2 - B.y, 26, dt);
    // weight: the bike swings into the lean and settles, rather than being set to an angle
    B.lean = spring(this.lean, up ? this.lean[0] : clamp(Math.atan(B.v * rate / 9.81), -.62, .62), 8.5, .78, dt); this.into = damp(this.into, clamp(rate * .2, -.24, .24) * clamp(v / 3, 0, 1), 4.5, dt);
    // three hub gears: legs slow down at each change up
    const g = this.gear; if (I.go && g < 3 && v > [0, 4.2, 8.2][g]) this.gear++; else if (g > 1 && v < [0, 0, 3.3, 7][g]) this.gear--; if (g !== this.gear) { bus?.('gear', this.gear); this.ease = .22; } this.ease = Math.max(0, (this.ease || 0) - dt); B.cadence = damp(B.cadence, I.go ? Math.max(1.2, v * [0, .95, .68, .57][this.gear]) * (this.ease > 0 ? .55 : 1) : 0, I.go ? 7 : 12, dt); B.crank += B.cadence * dt;
    this.still = v < .25 && !I.go && !up ? this.still + dt : 0; this.foot = damp(this.foot, this.still > .12 ? 1 : 0, this.still ? 6 : 9, dt);
  }
  /** Extra movement of the frame on top of its path. */
  frame(dt) {
    const B = this.B, m = quiet.matches ? 0 : 1, v = Math.abs(B.v), f = this.f, G = GROUND[B.under.kind] || GROUND.asphalt, up = B.air > 0; this.phase += Math.min(v / G[2], 13) * dt; const a = up ? 0 : G[0] * clamp(v / 5, 0, 1.5) ** .8 * m, p = this.phase, slow = clamp(1 - v / 2.6, 0, 1) * clamp(v / .4, 0, 1) * m, w = Math.sin(this.t * 3.1) * .6 + Math.sin(this.t * 4.7 + 1) * .4, push = B.effort * m;
    f.y = this.lift + wave(p, 1) * a; f.pitch = this.tilt + (this.nose[0] + wave(p + .5, 2) * a * 1.3) * m; f.roll = -Math.sin(B.crank) * (.007 + .043 * B.stand) * push + w * .02 * slow + wave(p * .7, 3) * a * 1.1 - this.foot * .048 + (this.still ? Math.sin(this.t * .55) * .004 * m : 0);
    // to turn right a rider first nudges the bars left; the bars also hunt for balance at walking pace
    f.fork = (-clamp(this.lean[1] * .055, -.07, .07) * clamp(v / 5, 0, 1) + w * .085 * slow + wave(p * .8, 4) * a * 2.2 + Math.sin(B.crank) * .012 * B.stand * push) * m - this.foot * .045; return f;
  }
  /** The small life of a head on a neck: it lags behind the bars, nods with each push of the pedals, breathes, and is never quite still. A few thousandths of a turn, each on its own slow line; none of it for people who asked for less movement. -> [nod, turn, tilt] */
  sway(dt, v, push, up) {
    const B = this.B, n = this.neck, r = n.r; if (quiet.matches) { r[0] = r[1] = r[2] = 0; return r; } this.breath += dt * lerp(1.5, 2.9, this.warm = damp(this.warm, B.effort * clamp(v / 6, 0, 1), .12, dt)); const go = clamp(v / 7, 0, 1), t = this.t, c = Math.sin(B.crank), jog = clamp((this.f.y - this.lift) * .8 + this.nose[0] * .12, -.004, .004);
    spring(n.x, up ? 0 : jog - Math.cos(B.crank * 2) * .0011 * push + Math.sin(this.breath) * .0009 + wave(t * .37, 21) * .0024, 13, .55, dt); spring(n.y, c * .0016 * push + B.steer * .02 * go + wave(t * .29, 22) * .0042 * (1 - .5 * go), 7, .8, dt); spring(n.z, -c * (.0021 + .004 * B.stand) * push + this.f.roll * .16 + wave(t * .33, 23) * .0022, 8, .7, dt); r[0] = n.x[0]; r[1] = n.y[0]; r[2] = n.z[0]; return r;
  }
  /** Through the rider's eyes. The neck takes out most of what the frame does. */
  eyes(cam, dt) {
    LOOK.near = 1; const B = this.B, m = quiet.matches ? 0 : 1, v = Math.abs(B.v), st = B.stand, push = B.effort * m, up = B.air > 0; if (this.head === null || Math.abs(this.head - B.y) > 1.5) this.head = B.y; this.head = damp(this.head, B.y, up ? 30 : 11, dt); const d = spring(this.dip, clamp(-this.acc / 7.6, -.45, 1) * m, 10, .8, dt), rest = (this.still ? 1 : 0) * m;
    V.set((Math.sin(B.crank) * (.003 + .017 * st)) * push - this.foot * .024 + Math.sin(this.t * .5) * .006 * rest, 1.58 + st * .07 + B.bump * .4 * m - Math.cos(B.crank * 2) * (.0018 + .0065 * st) * push - d * .02 + (this.f.y - this.lift) * .35 * m + Math.sin(this.t * 1.55) * .003 * rest, .43 - st * .12 - d * .045); V.y -= this.foot * .055 * m; V.z -= this.foot * .06 * m; /* standing astride, off the saddle */ E.set(B.pitch * .7, -B.yaw - B.slip, -(B.lean * (m ? .86 : .4) + this.foot * -.03)); V.applyEuler(E); cam.position.set(B.pos.x + V.x, this.head + V.y, B.pos.z + V.z);
    const N = this.sway(dt, v, push, up); cam.rotation.set(N[0] - .165 + B.camPitch + B.pitch * .4 - d * .022 + clamp(this.f.pitch - this.tilt, -.02, .02) * .24 /* setts blur the view a little; tarmac does not */, -B.camYaw - B.look - (this.into + B.steer * .1) * m + N[1], -B.lean * .2 * m + N[2], 'YXZ'); this.zoom(cam, (cam.aspect < .8 ? 74 : 66) + v * .55 * (m || .3), dt);
  }
  zoom(cam, to, dt) { cam.fov = damp(cam.fov, to, to > cam.fov ? 2.4 : 3.6, dt); }
  /** How far back the camera can go before a wall, bus or van is in the way; `soon` looks that many seconds ahead, at where the traffic will be. */
  room(x, y, z, dx, dz, far, soon = 0, over = false /* high enough to look over a car */) {
    const B = this.B, S = B.s, L = [], [bx, bz] = B.fwd(); if (!soon) for (const i of S.solid.near(x + dx * far / 2, z + dz * far / 2, far / 2 + .6)) L.push(S.side(i)); const big = []; for (const o of B.traffic?.v || []) { const T = B.traffic.types?.[o.t]; if (Math.hypot(o.x - x, o.z - z) < far + 7 && !(over && (T?.L || 4.5) < 5.2)) { const fx = Math.sin(o.yaw), fz = -Math.cos(o.yaw), hl = (T?.L || 4.5) / 2, hw = T?.w || .9, ox = o.x + ((o.v || 0) * fx - B.v * bx) * soon, oz = o.z + ((o.v || 0) * fz - B.v * bz) * soon, rx = x - ox, rz = z - oz, gap = Math.max(Math.abs(rx * fx + rz * fz) - hl, Math.abs(rx * -fz + rz * fx) - hw), k = clamp(gap - .04, .1, .4); big.push([ox, oz, fx, fz, hl + k, hw + k, hl > 2.6 ? 5 : 1.55]); } } // squeezed beside a bus, stand closer to it
    const shut = s => { const px = x + dx * s, pz = z + dz * s, py = y + (2.15 - 1.45) * s / far; for (const g of L) { const ex = g[2] - g[0], ez = g[3] - g[1], q = clamp(((px - g[0]) * ex + (pz - g[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1); if (Math.hypot(px - g[0] - ex * q, pz - g[1] - ez * q) < .34) return true; } for (const [ox, oz, fx, fz, hl, hw, h] of big) { const rx = px - ox, rz = pz - oz; if (py < h + .25 && Math.abs(rx * fx + rz * fz) < hl && Math.abs(rx * -fz + rz * fx) < hw) return true; } return false; };
    for (let s = .35; s <= far; s += .25) if (shut(s)) { let a = s - .25, b = s; for (let i = 0; i < 5; i++) { const c = (a + b) / 2; if (shut(c)) b = c; else a = c; } return Math.max(.3, a); } return far;
  }
  /** From behind: hangs on a soft line, so it drops back as you pull away and swings wide in a turn. */
  chase(cam, dt) {
    const B = this.B, m = quiet.matches ? 0 : 1, v = Math.abs(B.v), p = B.pos; let c = this.back; if (!c || Math.hypot(c.x - p.x, c.z - p.z) > 9) c = this.back = { x: p.x, z: p.z, a: B.yaw, d: 3.9, y: B.y, side: 0, sway: 0 }; c.x = damp(c.x, p.x, 9, dt); c.z = damp(c.z, p.z, 9, dt); c.y = damp(c.y, B.y, 7, dt); c.a += angleTo(c.a, B.yaw) * (1 - Math.exp(-dt * (2.2 + v * .28)));
    const a = c.a + B.look, sx = Math.sin(a), sz = -Math.cos(a); let tx = c.x - sx * 3.9, tz = c.z - sz * 3.9, dx = tx - p.x, dz = tz - p.z, far = Math.hypot(dx, dz) || 1; dx /= far; dz /= far; let free = this.room(p.x, 1.45, p.z, dx, dz, far); const later = () => { let f = far; for (const t of [.18, .4]) f = Math.min(f, this.room(p.x, 1.45, p.z, dx, dz, far, t) + t * 2); return f; }; let next = later(); // something is about to drive in between: start moving up before it does
    // short of room: look for a way round to one side, and swing there gently
    let to = 0; if (Math.min(free, next) < far - .3 || Math.abs(c.sway) > .02) { let best = Math.min(free, next, far) - Math.abs(c.sway) * .5; for (const q of [.35, -.35, .7, -.7]) { const n = Math.cos(q), i = Math.sin(q), f = this.room(p.x, 1.45, p.z, dx * n - dz * i, dx * i + dz * n, far) - Math.abs(q) * 1.4 - Math.abs(q - c.sway) * .5; if (f > best + .25) { best = f; to = q; } } } c.sway = damp(c.sway, to, 3.2, dt); if (Math.abs(c.sway) > .004) { const n = Math.cos(c.sway), i = Math.sin(c.sway);[dx, dz] = [dx * n - dz * i, dx * i + dz * n]; free = this.room(p.x, 1.45, p.z, dx, dz, far); next = later(); } next = Math.min(free, Math.max(next, .8)); c.d = Math.min(free, Math.max(damp(c.d, next, next < c.d ? 7 : 2.4, dt), c.d - 8 * dt)); /* eight metres a second is brisk, not a cut */ let x = p.x + dx * c.d, z = p.z + dz * c.d;
    // lean out round lamp posts and trunks well before reaching them, on whichever side is nearer
    let push = 0; for (const [px, pz, r] of B.s.posts.near(x, z, 3.6)) { const rx = px - x, rz = pz - z, along = rx * dx + rz * dz, side = rx * -dz + rz * dx, need = Math.min(1.3, r + .42) - Math.abs(side); if (need <= 0 || Math.abs(along) > 3) continue; const u = 1 - (Math.abs(along) / 3) ** 2, q = -(Math.sign(side) || 1) * need * Math.min(1, u * 1.6); if (Math.abs(q) > Math.abs(push)) push = q; } c.side = damp(c.side, push, 13, dt); const w = { x: x - dz * c.side, z: z + dx * c.side }; for (let i = 0; i < 2; i++) { B.s.bumpPosts(w, .24); B.s.resolve(w, .3); }
    cam.position.set(w.x, c.y + 2.15 - B.camPitch * 2.4 * clamp(c.d / 3.9, .3, 1) + (1 - clamp(c.d / 3.9, 0, 1)) * .35, w.z); if (cam.position.y < B.y + .4) cam.position.y = B.y + .4; const ax = p.x + sx * 2.6 - w.x, az = p.z + sz * 2.6 - w.z, yaw = Math.atan2(ax, -az); cam.rotation.order = 'YXZ'; cam.rotation.set(-.17 + B.camPitch, -yaw, -B.lean * .1 * m); this.zoom(cam, 58 + v * .5 * (m || .3), dt);
  }
}
