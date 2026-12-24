import { I, SIDE, solveLimb } from './rig.js';
import { toWorld } from './clips.js';
import { add, clamp, damp, flat, len, lerp, limit, mad, mul, norm, qconj, qlog, qmul, qrot, qslerp, qyaw, smooth, sub } from './math.js';
import { startFall } from './fall.js';
import { startBalance } from './balance.js';
const MIRROR = [0, 1, 2, 3, 4, 5, 10, 11, 12, 13, 6, 7, 8, 9, 18, 19, 20, 21, 14, 15, 16, 17];
const flipQ = (i) => [i[0], -i[1], -i[2], i[3]];
function mirrorPose(i) {
  return {
    root: [-i.root[0], i.root[1], i.root[2]],
    l: i.l.map((t, n) => flipQ(i.l[MIRROR[n]])),
  };
}
const WEIGHT = Array.from(
  {
    length: 22,
  },
  (i, t) => (t === 0 || t === 3 ? 2 : t === 5 ? 1.4 : [I.handL, I.handR, I.toeL, I.toeR, I.clavL, I.clavR].includes(t) ? 0.4 : 1),
);
/** Moments of the recordings that a person on the ground may start from. It takes a while, so it is spread over the first falls' time on the ground: call with a number to do that many more. */
function getupPoses(i, most = 1e9) {
  const g = (i.clips._gt ??= { L: [], todo: Object.values(i.clips).filter((c) => c.kind === 'getup').flatMap((c) => Array.from({ length: Math.ceil((c.n * 0.42) / 4) }, (_, k) => [c, (k * 4) / c.fps])) });
  while (g.todo.length && most-- > 0) {
    const [c, t] = g.todo.pop(),
      p = c.sample(t);
    for (const mir of [false, true]) {
      const q = mir ? mirrorPose(p) : p;
      g.L.push({ c, t, mir, p: i.fk(q.root, toWorld(q.l)) });
    }
  }
  return g.L;
}
export const readyGetup = (i) => getupPoses(i, 2);
function fit(i, t) {
  let n = 0,
    s = 0,
    A = 0,
    a = 0,
    p = 0;
  for (let j = 0; j < 22; j++) {
    let y = WEIGHT[j];
    n += y;
    s += i[j][0] * y;
    A += i[j][2] * y;
    a += t[j][0] * y;
    p += t[j][2] * y;
  }
  s /= n;
  A /= n;
  a /= n;
  p /= n;
  let c = 0,
    l = 0;
  for (let j = 0; j < 22; j++) {
    let y = WEIGHT[j],
      b = i[j][0] - s,
      E = i[j][2] - A,
      C = t[j][0] - a,
      g = t[j][2] - p;
    c += y * (b * C + E * g);
    l += y * (E * C - b * g);
  }
  let _ = Math.atan2(l, c),
    u = Math.cos(_),
    d = Math.sin(_),
    f = 0;
  for (let j = 0; j < 22; j++) {
    let y = WEIGHT[j],
      b = i[j][0] - s,
      E = i[j][2] - A,
      C = u * b + d * E,
      g = -d * b + u * E,
      v = C - (t[j][0] - a),
      k = g - (t[j][2] - p),
      $ = i[j][1] - t[j][1];
    f += y * (v * v + k * k + 1.6 * $ * $);
  }
  return {
    yaw: _,
    e: Math.sqrt(f / n),
    mid: [s, A],
    q: [a, p],
  };
}
export function startGetup(i) {
  i.setMode('getup');
  let t = i.groundAt(i.b[0].p, 0.3, 2),
    n = t ? t.y : 0,
    s = (d) => {
      let f = i.groundAt(d.p, 0.12, 1.2);
      return f && Math.abs(f.y - n) < 0.8 ? f.y : n;
    },
    A = i.b.map((d) => [d.p[0], d.p[1] - s(d), d.p[2]]),
    a = null,
    p = {};
  for (let d in i.clips) if (d !== '_gt') p[d] = i.rng.range(0, 0.07);
  for (let d of getupPoses(i)) {
    let f = fit(d.p, A),
      j = f.e + d.t * 0.008 + (i.lastUp === d.c.name ? 0.05 : 0) + p[d.c.name];
    (!a || j < a.s) &&
      (a = {
        ...d,
        ...f,
        s: j,
      });
  }
  i.lastUp = a.c.name;
  i.gu = {
    ...a,
    gy: n,
    gl: [0, 0],
    t0: a.t,
    clock: 0,
    start: i.localPose(),
    bad: 0,
    speed: 1.2,
    base: i.rng.range(1.12, 1.32),
    prep: clamp(0.35 + a.e * 1.6, 0.4, 1),
  };
  let c = i.gu;
  c.move = [0, 0, 0];
  let l = [0.55, 0.8, 1].flatMap((d) => {
      let f = getupPose(i, c, c.c.dur * d * 0.98),
        j = i.fk(f.root, toWorld(f.l));
      return SIDE.map((y) => j[y.foot]);
    }),
    _ = norm(flat(sub(i.b[I.chest].p, i.b[0].p)), [0, 0, 1]),
    u = (d) => {
      let f = 9,
        j = -9;
      for (let y of l)
        for (let b of [-0.1, 0.16]) {
          let E = i.groundAt([y[0] + d[0] + _[0] * b, n + 0.35, y[2] + d[2] + _[2] * b], 0.6, 1.6);
          if (!E || E.n[1] < 0.8) return false;
          f = Math.min(f, E.y);
          j = Math.max(j, E.y);
        }
      return j - f < 0.06;
    };
  if (!u([0, 0, 0]))
    t: for (let d = 0.2; d < 1.3; d += 0.18)
      for (let f of [0, 0.6, -0.6, 1.4, -1.4, Math.PI]) {
        let j = mul(qrot(qyaw(f), _), d);
        if (u(j)) {
          c.move = j;
          break t;
        }
      }
  i.weak.fill(0);
  i.stam = Math.max(i.stam, 0.75);
  i.wounds.length = 0;
  i.legHurt = undefined;
  i.gut = 0;
}
function getupPose(i, t, n) {
  let s = t.c.sample(n);
  t.mir && (s = mirrorPose(s));
  let A = qyaw(t.yaw),
    a = qrot(A, [s.root[0] - t.mid[0], 0, s.root[2] - t.mid[1]]),
    p = t.move ? mul(t.move, smooth(0.04, 0.62, n / t.c.dur)) : [0, 0, 0];
  return {
    root: [t.q[0] + a[0] + p[0], s.root[1] + t.gy, t.q[1] + a[2] + p[2]],
    l: [qmul(A, s.l[0]), ...s.l.slice(1)],
  };
}
export function getup(i, t) {
  let n = i.gu;
  n.clock += t;
  let s = n.prep,
    A = Math.max(0, n.clock - s * 0.55),
    a = smooth(0, 0.5, A),
    p = ((getupPose(i, n, n.t + 0.05).root[1] - getupPose(i, n, n.t).root[1]) / 0.05) * n.base;
  n.slow = damp(n.slow ?? 1, p > 0.85 ? 0.85 / p : 1, 12, t);
  n.speed = n.base * n.slow * (i.wind > 0.3 ? 0.9 : 1);
  n.t += t * n.speed * (A > 0 ? 0.35 + 0.65 * a : 0);
  let c = getupPose(i, n, n.t),
    l = i.fk(c.root, toWorld(c.l)),
    _ = (L) => {
      let W = i.groundAt([L[0], n.gy + 0.1, L[2]], 0.45, 0.9);
      return W && W.n[1] > 0.5 ? W.y : n.gy;
    },
    u = SIDE.map((L) => _(l[L.foot])),
    d = smooth(0.25, 0.7, n.t / n.c.dur),
    f = lerp(_(i.b[0].p), Math.min(u[0], u[1]) + Math.min(0.12, Math.abs(u[0] - u[1]) * 0.4), d);
  n.gy = damp(n.gy, f, 5, t);
  let j = getupPose(i, n, n.t),
    y = getupPose(i, n, n.t + 0.02),
    b = toWorld(j.l),
    E = i.fk(j.root, b);
  SIDE.forEach((L, W) => {
    if (((n.gl[W] = damp(n.gl[W], clamp(u[W] - n.gy, -0.35, 0.35), 9, t)), Math.abs(n.gl[W]) < 0.015)) return;
    let tt = solveLimb(i.legB[W], E[L.thigh], add(E[L.foot], [0, n.gl[W], 0]), qrot(b[0], [0.12 * L.s, 0, 1]), 0.998),
      Q = tt.qf;
    j.l[L.thigh] = qmul(qconj(b[0]), tt.qu);
    j.l[L.calf] = qmul(qconj(tt.qu), Q);
    j.l[L.foot] = qmul(qconj(Q), b[L.foot]);
    b[L.thigh] = tt.qu;
    b[L.calf] = Q;
  });
  E = i.fk(j.root, b);
  let C = smooth(0, s, n.clock);
  i.base(j.l, 1, 1, 1);
  for (let L = 1; L < 22; L++) {
    i.T[L] = qslerp(n.start[L], j.l[L], C);
    i.K[L] = lerp(0.3, 1.15, C);
    i.F[L] = 1;
  }
  let g = C * i.tone,
    v = n.t / n.c.dur,
    k = i.b[0],
    $ = i.b[I.chest],
    x = mul(sub(y.root, j.root), (n.speed / 0.02) * (A > 0 ? 1 : 0)),
    S = i.rig.mass,
    M = sub(E[0], k.p),
    w = sub(E[I.chest], $.p),
    T = add(mad(mul(M, 95 * S * 0.5), sub(x, k.v), 13 * S * 0.5), [0, S * i.w.g * 0.5, 0]);
  T = limit(T, S * i.w.g * 1.15 * g);
  k.force(mul(T, 0.75));
  i.b[I.spine1].force(mul(T, 0.25));
  let R = add(mad(mul(w, 60 * S * 0.4), sub(x, $.v), 9 * S * 0.4), [0, S * i.w.g * 0.28, 0]);
  $.force(limit(R, S * i.w.g * 0.7 * g));
  for (let [L, W, tt, Q] of [
    [0, 420, 42, 170],
    [I.chest, 300, 30, 120],
    [I.head, 14, 1.2, 8],
  ]) {
    let Z = qlog(qmul(b[L], qconj(i.b[L].q)));
    i.b[L].torque(limit(mad(mul(Z, W), i.b[L].w_, -tt), Q * g));
  }
  for (let L of SIDE) {
    let W = sub(E[L.foot], i.b[L.foot].p);
    E[L.foot][1] - n.gy - n.gl[SIDE.indexOf(L)] < i.rig.ankleH + 0.05 && i.b[L.foot].force(limit(mad(mul(W, 1500), i.b[L.foot].v, -60), 160 * g));
  }
  let N = len(M);
  if (((n.err = N), (n.bad = N > 0.38 ? n.bad + t : 0), n.bad > 0.6 && n.clock > s + 0.3))
    return i.up(I.chest)[1] > 0.7 && k.p[1] - n.gy > 0.65 ? endGetup(i) : startFall(i, 'lost');
  n.t >= n.c.dur - 0.05 && endGetup(i);
}
function endGetup(i) {
  i.lastPose = i.localPose();
  i.pain *= 0.4;
  startBalance(i);
  i.bal.basePose = i.lastPose;
}
