// Cars that are hit stop following their lane: they slide and spin, knock into whatever is there, and then drive back to the road by themselves.
// A car in a crash has v.loose; until that is gone, only this file moves it, and the drivers in traffic.js see it as something that stands in the road.
import { angleTo, clamp, damp, hash } from './data.js';

const HARD = 3.5, // m/s between bike and car: less is a nudge, and the driver keeps going
  FIRM = 2.4, // the same between two cars
  BIKE = 420, // kg. A real bike and rider are a quarter of this and would hardly move a car, which is no fun
  FOOT = 80, // kg, for the rider when she is off it (src/spill.js)
  FLOOR = 4.2, // m/s2 that locked wheels take off the speed
  SPIN = 5; // rad/s at most
const dot = (a, b, c, d) => a * c + b * d;
const mass = (T) => T.L * T.w * 330 * (T.L > 6 ? 2.4 : 1);
const inertia = (T) => (mass(T) * (T.L * T.L + 4 * T.w * T.w)) / 12;
const ahead = (v) => [Math.sin(v.yaw), -Math.cos(v.yaw)];
const box = (v, T, x = v.x, z = v.z, yaw = v.yaw) => [x, z, Math.sin(yaw), -Math.cos(yaw), T.L / 2, T.w];
const corners = (b) => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([l, s]) => [b[0] + b[2] * b[4] * l - b[3] * b[5] * s, b[1] + b[3] * b[4] * l + b[2] * b[5] * s]);
const inside = (b, x, z, m) => Math.abs(dot(x - b[0], z - b[1], b[2], b[3])) < b[4] + m && Math.abs(dot(x - b[0], z - b[1], -b[3], b[2])) < b[5] + m;

/** Where two boxes [x, z, forward x, forward z, half length, half width] touch: the way out for a, how deep, and the middle of the contact. Null when they are apart. */
export function touch(a, b) {
  const dx = a[0] - b[0], dz = a[1] - b[1];
  let deep = 1e9, nx = 0, nz = 0;
  for (const [ux, uz] of [[a[2], a[3]], [-a[3], a[2]], [b[2], b[3]], [-b[3], b[2]]]) {
    const half = (q) => q[4] * Math.abs(dot(q[2], q[3], ux, uz)) + q[5] * Math.abs(dot(-q[3], q[2], ux, uz)), d = dot(dx, dz, ux, uz), m = half(a) + half(b) - Math.abs(d);
    if (m <= 0) return null;
    if (m < deep) { deep = m; nx = d < 0 ? -ux : ux; nz = d < 0 ? -uz : uz; }
  }
  let x = 0, z = 0, n = 0;
  for (const [p, q] of [[a, b], [b, a]]) for (const c of corners(p)) if (inside(q, c[0], c[1], 0.03)) { x += c[0]; z += c[1]; n++; }
  return { nx, nz, deep, x: n ? x / n : (a[0] + b[0]) / 2, z: n ? z / n : (a[1] + b[1]) / 2 };
}

export class Crashes {
  constructor(traffic) { this.t = traffic; this.smash = null; this.bangs = []; }
  /** How fast the point (x, z) of car v moves. */
  speed(v, x, z) { const q = v.loose; if (!q) { const [fx, fz] = ahead(v); return [fx * v.v, fz * v.v]; } return [q.vx - q.w * (z - v.z), q.vz + q.w * (x - v.x)]; }
  /** The driver loses the car. */
  free(v) {
    if (v.loose) { const q = v.loose; if (q.how !== 'slide') { const [fx, fz] = ahead(v); q.vx = fx * q.go; q.vz = fz * q.go; q.w = 0; } q.how = 'slide'; q.t = q.rest = q.lost = 0; return q; }
    const [fx, fz] = ahead(v), T = this.t.types[v.t]; // whichever way a two-wheeler goes over
    v.stay = v.nt = v.to = v.by = v.bo = null; v.shy = v.duck = v.pull = v.wait = v.idle = 0;
    return (v.loose = { how: 'slide', vx: fx * v.v, vz: fz * v.v, w: 0, t: 0, rest: 0, lost: 0, go: 0, gear: 1, tries: 0, tip: T.slow ? (v.hue < 0.5 ? 1 : -1) : 0, f: v.v });
  }
  /** Pushes car v with (jx, jz), in kg m/s, at the point (x, z). */
  shove(v, jx, jz, x, z, more = 1) { const T = this.t.types[v.t], q = this.free(v), m = mass(T); q.vx += jx / m; q.vz += jz / m; q.w = clamp(q.w + (((x - v.x) * jz - (z - v.z) * jx) / inertia(T)) * more, -SPIN, SPIN); }
  /** One over the mass that the point (x, z) of car v seems to have when pushed along (nx, nz). */
  give(v, x, z, nx, nz) { const T = this.t.types[v.t], l = (x - v.x) * nz - (z - v.z) * nx; return 1 / mass(T) + (l * l) / inertia(T); }
  bang(x, z, v) { if (this.bangs.length < 6) this.bangs.push({ x, z, v }); }

  /** The bike at B, moving at (bx, bz), touches car v on the side that (nx, nz) points out of. */
  bike(v, B, bx, bz, nx, nz) {
    const T = this.t.types[v.t], [fx, fz] = ahead(v), dx = B.x - v.x, dz = B.z - v.z, f = clamp(dot(dx, dz, fx, fz), -T.L / 2, T.L / 2), s = clamp(dot(dx, dz, -fz, fx), -T.w, T.w), x = v.x + fx * f - fz * s, z = v.z + fz * f + fx * s;
    const [cx, cz] = this.speed(v, x, z), close = -dot(bx - cx, bz - cz, nx, nz);
    if (close < HARD) return false;
    this.smash = { car: v, v: close, nx, nz, cx, cz }; this.bang(x, z, close);
    const kg = this.t.afoot ? FOOT : BIKE, j = (1.2 * close) / (this.give(v, x, z, nx, nz) + 1 / kg);
    if (j / mass(T) < 0.7 && !v.loose) { v.v *= 0.4; return true; } // a bus only brakes
    const tx = -nz, tz = nx, rub = clamp(dot(bx - cx, bz - cz, tx, tz) * kg * 0.5, -0.4 * j, 0.4 * j);
    this.shove(v, -nx * j + tx * rub, -nz * j + tz * rub, x, z, 2.8);
    return true;
  }
  /** Two cars. A driver who still follows the lane is as good as fixed unless it is a real hit. */
  pair(a, b) {
    const Ta = this.t.types[a.t], Tb = this.t.types[b.t], h = touch(box(a, Ta), box(b, Tb));
    if (!h) return;
    const { nx, nz, x, z } = h, [ax, az] = this.speed(a, x, z), [bx, bz] = this.speed(b, x, z), close = -dot(ax - bx, az - bz, nx, nz), ma = mass(Ta), mb = mass(Tb);
    const held = !b.loose && (close < FIRM || (close * ma) / (ma + mb) < 0.6), kb = held ? 0 : 1 / mb, out = clamp(h.deep - 0.01, 0, 0.25) / (1 / ma + kb);
    a.x += (nx * out) / ma; a.z += (nz * out) / ma;
    if (b.loose) { b.x -= nx * out * kb; b.z -= nz * out * kb; }
    if (close <= 0) return;
    const j = (1.18 * close) / (this.give(a, x, z, nx, nz) + (held ? 0 : this.give(b, x, z, nx, nz))), tx = -nz, tz = nx;
    const rub = clamp(-dot(ax - bx, az - bz, tx, tz) / (this.give(a, x, z, tx, tz) + (held ? 0 : this.give(b, x, z, tx, tz))), -0.4 * j, 0.4 * j), jx = nx * j + tx * rub, jz = nz * j + tz * rub;
    if (a.loose.how === 'slide' || close > FIRM) this.shove(a, jx, jz, x, z);
    if (held) { if (close > FIRM) b.v *= 0.5; } else if (b.loose?.how !== 'slide' && close < FIRM) b.loose.go = 0; else this.shove(b, -jx, -jz, x, z);
    if (close > FIRM) this.bang(x, z, close);
  }
  /** Something that does not move: (nx, nz) is the way out of it. */
  fixed(v, nx, nz, deep, x, z) {
    const out = Math.min(deep, 0.25); v.x += nx * out; v.z += nz * out; // bit by bit, or it would seem to jump
    const [cx, cz] = this.speed(v, x, z), close = -dot(cx, cz, nx, nz);
    if (close <= 0) return;
    const j = (1.2 * close) / this.give(v, x, z, nx, nz), tx = -nz, tz = nx, rub = clamp(-dot(cx, cz, tx, tz) / this.give(v, x, z, tx, tz), -0.35 * j, 0.35 * j);
    this.shove(v, nx * j + tx * rub, nz * j + tz * rub, x, z);
    if (close > FIRM) this.bang(x, z, close);
  }
  /** Walls, posts and trees, through circles along the car; then the rows of parked cars. */
  town(v, T) {
    const S = this.t.s, [fx, fz] = ahead(v), l = Math.max(0, T.L / 2 - T.w), n = Math.max(1, Math.ceil(l / T.w));
    for (let i = -n; i <= n; i++) {
      const x = v.x + (fx * l * i) / n, z = v.z + (fz * l * i) / n, p = { x, z };
      for (const h of [S.resolve(p, T.w), S.bumpPosts(p, T.w)]) if (h) this.fixed(v, h.nx, h.nz, h.hit, p.x - h.nx * T.w, p.z - h.nz * T.w);
    }
    for (const q of S.parking?.boxes.near(v.x, v.z, T.L / 2 + 1) || []) { const h = touch(box(v, T), q); if (h) this.fixed(v, h.nx, h.nz, h.deep, h.x, h.z); }
  }

  step(dt, B) {
    const V = this.t.v;
    for (let i = V.length - 1; i >= 0; i--) {
      const v = V[i], q = v.loose, T = this.t.types[v.t];
      if (!q) continue;
      q.t += dt; if (q.how !== 'slide') q.lost += dt; // seconds since it came to rest
      if (q.how === 'slide') this.slide(v, q, T, dt, V);
      else if (q.how === 'sit') { if (q.t > q.wait) this.start(v, q, T); }
      else this.home(v, q, T, dt, B, V);
      if (!v.loose) continue;
      const [fx, fz] = ahead(v); q.f = q.how === 'slide' ? dot(q.vx, q.vz, fx, fz) : q.go; v.v = q.how === 'slide' ? Math.hypot(q.vx, q.vz) : Math.abs(q.go);
      const side = q.how === 'slide' ? dot(q.vx, q.vz, -fz, fx) : 0, down = q.tip && q.how !== 'home';
      v.roll = damp(v.roll || 0, down ? q.tip * 1.42 : clamp(side * 0.012, -0.07, 0.07), down ? 7 : 5, dt); // the body leans over its wheels; a moped falls on its side
      v.y = damp(v.y, this.t.s.height(v.x, v.z) + (q.tip ? Math.abs(Math.sin(v.roll)) * 0.2 : 0), 12, dt);
      v.brake = q.how === 'home' ? (q.gear < 0 ? 1 : 0) : q.how === 'sit' ? (q.t % 0.8 < 0.4 ? 1 : 0) : 1;
      if (q.t > 40 && q.how !== 'slide' && this.t.unseen(v, B)) this.t.drop(i); // cannot get out
    }
  }
  slide(v, q, T, dt, V) {
    const m = mass(T), I = inertia(T), h = T.L * 0.3, n = 2, d = dt / n;
    for (let k = 0; k < n; k++) {
      // both axles with the wheels locked: each takes speed off in the direction in which it slides
      const [fx, fz] = ahead(v);
      for (const s of [h, -h]) {
        const x = v.x + fx * s, z = v.z + fz * s, [ux, uz] = this.speed(v, x, z), u = Math.hypot(ux, uz); if (u < 1e-3) continue;
        const nx = ux / u, nz = uz / u, j = Math.min((FLOOR * m * d) / 2, (0.5 * u) / this.give(v, x, z, nx, nz));
        q.vx -= (nx * j) / m; q.vz -= (nz * j) / m; q.w -= (((x - v.x) * nz - (z - v.z) * nx) * j) / I;
      }
      v.x += q.vx * d; v.z += q.vz * d; v.yaw += q.w * d;
      for (const o of V) if (o !== v && !o.gone && Math.hypot(o.x - v.x, o.z - v.z) < (T.L + this.t.types[o.t].L) / 2 + 2) this.pair(v, o);
      this.town(v, T);
    }
    q.rest = Math.hypot(q.vx, q.vz) < 0.35 && Math.abs(q.w) < 0.2 ? q.rest + dt : 0;
    if (q.rest > 0.25 || q.t > 12) { q.how = 'sit'; q.t = q.vx = q.vz = q.w = q.go = 0; q.wait = 0.9 + hash(v.phase * 1000 | 0, q.tries) * 1.4; }
  }

  /** Looks for the lane to go back to. */
  start(v, q, T) {
    const S = this.t.s, g = S.nearest(v.x, v.z, 40, 5) || S.nearest(v.x, v.z, 60, 6); q.t = 0; q.wait = 5;
    if (!g) return;
    const [fx, fz] = ahead(v), only = T.slow ? 0 : S.parking?.only(g.e), dir = only || (S.one[g.e] || dot(g.dx, g.dz, fx, fz) >= 0 ? 1 : -1);
    v.e = g.e; v.dir = dir; v.s = dir > 0 ? g.s : S.len[g.e] - g.s; v.from = -1; v.way = []; v.turns = [null]; v.end = v.side = v.pull = 0;
    this.t.plan(v, T); q.how = 'home'; q.go = 0; q.gear = 1; q.stuck = q.flips = 0;
  }
  /** Could the car stand there? What it touches already only counts if it gets worse. ease 1: never mind posts, 2: only mind people. */
  room(v, T, x, z, yaw, B, V, ease = 0) {
    const S = this.t.s, old = box(v, T), now = box(v, T, x, z, yaw), worse = (b) => { const h = touch(now, b); return h && h.deep > (touch(old, b)?.deep || 0) + 1e-3; };
    if (worse([B.x, B.z, 1, 0, 0.9, 0.9])) return false;
    if (ease < 2) for (const o of V) if (o !== v && !o.gone && Math.hypot(o.x - x, o.z - z) < 14 && worse(box(o, this.t.types[o.t]))) return false;
    for (const p of this.t.people.walkingOver) if (worse([p.x, p.z, 1, 0, 0.4, 0.4])) return false;
    if (ease > 1) return true;
    for (const b of S.parking?.boxes.near(x, z, T.L / 2 + 1) || []) if (worse(b)) return false;
    const l = Math.max(0, T.L / 2 - T.w), depth = (b) => { let m = 0; for (const s of [-l, 0, l]) { const p = { x: b[0] + b[2] * s, z: b[1] + b[3] * s }, c = [S.resolve(p, T.w), !ease && S.bumpPosts(p, T.w)]; for (const h of c) if (h) m = Math.max(m, h.hit); } return m; }, d = depth(now);
    return !d || d <= depth(old) + 1e-3;
  }
  /** Drives back into the lane, forwards and backwards by turns if the street is narrow. */
  home(v, q, T, dt, B, V) {
    const t = this.t, S = t.s, a = {}, p = {}, lax = q.lost > 13 ? 1 : 0;
    t.spot(v, 0, a); v.s = Math.max(0, v.s + clamp(dot(v.x - a.x, v.z - a.z, a.dx, a.dz), -1, 1));
    if (v.s >= S.len[v.e]) { if (v.way.length) { v.s -= S.len[v.e]; v.from = v.e * 2 + (v.dir > 0 ? 1 : 0); const n = v.way.shift(); v.turns.shift(); v.e = n >> 1; v.dir = n & 1 ? 1 : -1; } else v.s = S.len[v.e]; }
    t.plan(v, T); t.spot(v, 0, a);
    const side = dot(v.x - a.x, v.z - a.z, -a.dz, a.dx), off = angleTo(v.yaw, Math.atan2(a.dx, -a.dz));
    if (Math.abs(side) < 0.7 + lax && Math.abs(off) < 0.25 + lax * 0.35 && q.gear > 0) {
     
      const [fx, fz] = ahead(v), h = T.L * 0.3; v.side = side; v.fx = v.x + fx * h; v.fz = v.z + fz * h; v.rx = v.x - fx * h; v.rz = v.z - fz * h;
      v.v = Math.max(0, q.go); v.loose = null; v.roll = v.y = v.brake = v.wait = v.idle = 0; return;
    }
    const wb = T.L * 0.6, look = 3 + T.L * 0.7; t.spot(v, look, p);
    const aim = angleTo(v.yaw, Math.atan2(p.x - v.x, -(p.z - v.z))), most = T.slow ? 0.9 : 0.62;
    if (q.gear < 0) { q.keep -= dt; if (q.keep < 0 && Math.abs(aim) < 0.45) q.gear = 1; } // backs away for a moment, or it would meet the same thing again
    const steer = q.gear > 0 ? clamp(Math.atan2(2 * wb * Math.sin(aim), look) * (Math.abs(aim) > 1.57 ? 9 : 1.3), -most, most) : (Math.abs(aim) < 0.45 ? (q.flips & 2 ? 1 : -1) : -Math.sign(aim)) * most; // straight on was blocked: try beside it
    q.go += clamp((q.gear > 0 ? 3.4 : -2.4) - q.go, -4 * dt, 3 * dt);
    const yaw = v.yaw + ((q.go * Math.tan(steer)) / wb) * dt, m = (v.yaw + yaw) / 2, x = v.x + Math.sin(m) * q.go * dt, z = v.z - Math.cos(m) * q.go * dt;
    if (this.room(v, T, x, z, yaw, B, V, q.lost > 13 ? 2 : q.lost > 6 || q.flips > 1 ? 1 : 0 /* shut in behind bollards, or worse: squeezes through in the end, so that no street stays blocked */)) { v.x = x; v.z = z; v.yaw = yaw; q.stuck = 0; return; }
    q.go = 0; q.stuck += dt;
    if (q.stuck > 0.2) { q.gear = -q.gear; q.stuck = 0; q.keep = 0.8 + 0.2 * q.flips; if (++q.flips > 4) { q.how = 'sit'; q.t = 0; q.wait = 1.5; q.tries++; } }
  }
}
