import { startBalance } from './balance.js';
import { add, clamp, cross, dot, flat, len, lerp, limit, mad, mul, norm, qaxis, qconj, qmul, qnlerp, qrot, qvec, reject, sat, smooth, sub, vdamp, vlerp, yawOf } from './math.js';
import { I, SIDE } from './rig.js';
import { dangle } from './react.js';
import { startGround } from './ground.js';
export function regainFeet(i) {
  i.lastPose = i.localPose();
  startBalance(i);
  i.bal.grace = 1.1;
}
export function startFall(i, t = 'lost') {
  i.setMode('fall');
  let n = i.rng;
  i.fallS = {
    why: t,
    t: 0,
    scan: 0,
    catch: [null, null],
    asym: n.range(-1, 1),
    twist: n.range(-0.5, 0.5),
    wind: n.next() * 6,
    start: i.localPose(),
    late: n.range(0.05, 0.13),
    landed: 0,
    dir: null,
  };
  let s = i.bal ? i.bal.u : 0;
  i.fallS.arms0 = s;
}
function foresee(i, t, n, s = 1) {
  let A = i.w.g,
    a = t,
    p = 0,
    c = 6,
    l = s / c;
  for (let _ = 0; _ < c; _++) {
    let u = p + l,
      d = [t[0] + n[0] * u, t[1] + n[1] * u - 0.5 * A * u * u, t[2] + n[2] * u],
      f = sub(d, a),
      j = len(f);
    if (j > 1e-4) {
      let y = i.w.ray(a, mul(f, 1 / j), j, 3);
      if (y)
        return {
          ...y,
          time: p + l * (y.t / j),
        };
    }
    a = d;
    p = u;
  }
  return null;
}
export function catchWith(i, t, n, { w: s = 1, K: A = 0.75, late: a = 0 } = {}) {
  let p = SIDE[t],
    c = i.b[p.arm].p,
    l = i.b[I.chest].v,
    _ = n.catch[t],
    u = i.rig.armLen;
  if ((i.weak[p.arm] > 0.6 && (s *= 0.25), _ && _.hit)) {
    let d = _.hit,
      f = reject(i.left(I.chest), d.n),
      j = len(f) > 0.2 ? mul(norm(f), p.s) : [0, 0, 0],
      y = reject(limit(l, 1.5), d.n),
      b = mad(mad(mad(d.p, j, 0.13), y, 0.1), d.n, 0.035);
    if (n.wB > 0.15 && d.n[1] > 0.6) {
      let k = add(mad(i.b[0].p, n.dir, 0.12 + 0.1 * (t ? 1 : -1) * Math.sign(n.asym || 1)), mul(norm(f, [1, 0, 0]), 0.27 * p.s));
      b = vlerp(b, mad(k, d.n, 0.035 - dot(sub(k, d.p), d.n)), sat(n.wB * 1.15) * 0.9);
      (t === 0) == n.asym > 0 && (s *= 1 - 0.45 * n.wB);
    }
    let E = len(sub(b, c)),
      C = i.touching(p.hand, 0.05) || i.touching(p.fore, 0.03);
    n.contact ??= [0, 0];
    n.contact[t] = C ? n.contact[t] + i.w.dt : Math.max(0, n.contact[t] - i.w.dt * 2);
    let g = s * smooth(a, a + 0.12, n.t) * smooth(0.85, 0.45, d.time),
      v = smooth(0, 0.18, n.contact[t]);
    return (
      i.reach(t, b, {
        w: g,
        K: A * (1 - 0.62 * v),
        D: 1.1 + 1.2 * v,
        F: 0.8 - 0.5 * v,
        ext: 0.93,
        palm: d.n,
        fingers: norm(add(mul(reject(i.fwd(I.chest), d.n), 0.6), mul(j, 0.5)), [0, 0, 1]),
      }),
      g
    );
  }
  return 0;
}
export function scanCatches(i, t) {
  for (let n of t.catch) n && n.hit.vel && (n.hit.p = mad(n.hit.p, n.hit.vel, i.w.dt));
  if ((t.scan--, !(t.scan > 0))) {
    t.scan = 4;
    for (let n = 0; n < 2; n++) {
      let s = SIDE[n],
        A = vlerp(i.b[I.chest].v, i.b[s.arm].v, 0.4),
        a = i.b[s.arm].p,
        p = foresee(i, a, A, 1.1);
      for (let l of i.w.hazards) {
        let _ = sub(A, l.v),
          u = len(_);
        if (u < 1 || len(sub(l.p, a)) > 8) continue;
        let d = i.w.ray(a, mul(_, 1 / u), u * 0.7, 2);
        d &&
          d.body === l &&
          (!p || d.t / u < p.time) &&
          (p = {
            ...d,
            time: d.t / u,
            vel: l.v,
          });
      }
      let c = t.catch[n];
      t.catch[n] = p
        ? {
            hit:
              c && c.hit && !p.vel && len(sub(c.hit.p, p.p)) < 0.6
                ? {
                    ...p,
                    p: vlerp(c.hit.p, p.p, 0.35),
                    n: norm(vlerp(c.hit.n, p.n, 0.4)),
                  }
                : p,
          }
        : null;
    }
  }
}
export function gripWith(i, t, n, s, { hold: A = 1.2, K: a = 0.9 } = {}) {
  let p = SIDE[t],
    c = i.grip[t],
    l = i.b[p.hand],
    _ = () => add(l.p, qrot(l.q, mul(i.handB[t].f, 0.085)));
  if (c && c.con) {
    c.t += s;
    let y = add(c.g.body.p, qrot(c.g.body.q, c.loc)),
      b = len(sub(y, _())),
      E = len(sub(y, i.b[p.arm].p));
    return !n || c.t > c.hold || b > 0.1 || E > i.rig.armLen * 1.28 || i.dead || i.weak[p.arm] > 0.5
      ? (c.con.remove(),
        (i.grip[t] = {
          cool: 0.8,
        }),
        false)
      : (i.reach(t, y, {
          w: 1,
          K: 0.55,
          F: 1,
          D: 1.2,
          ext: 0.96,
        }),
        true);
  }
  if (c) return ((c.cool -= s), c.cool <= 0 && (i.grip[t] = null), false);
  if (!n || !i.w.grabs.length || i.dead || i.weak[p.arm] > 0.5) return false;
  let u = i.b[p.arm].p,
    d = i.b[I.chest].v,
    f = i.w.nearestGrab(mad(u, d, 0.12), i.rig.armLen * 1.22);
  if (!f || dot(sub(f.p, i.b[I.chest].p), i.left(I.chest)) * p.s < -0.22) return false;
  if (
    (i.reach(t, f.p, {
      w: 1,
      K: a,
      F: 1,
      ext: 0.985,
      D: 0.9,
    }),
    len(sub(_(), f.p)) < 0.075)
  ) {
    let y = _(),
      b = qrot(qconj(f.g.body.q), sub(f.p, f.g.body.p));
    i.grip[t] = {
      g: f.g,
      loc: b,
      t: 0,
      hold: A * i.rng.range(0.7, 1.3),
      con: i.w.point(f.g.body, l, f.p, y, {
        freq: 14,
        damp: 1,
      }),
    };
  }
  return true;
}
export function fall(i, t) {
  let n = i.fallS,
    s = i.rig,
    A = s.mass,
    a = i.w.g;
  n.t += t;
  scanCatches(i, n);
  let p = i.b[0],
    c = i.b[I.chest],
    l = i.groundAt(p.p, 0.2, 3),
    _ = l ? l.y : p.p[1] - 3,
    u = p.p[1] - _,
    d = yawOf(qnlerp(i.pq, i.cq, 0.5)),
    f = i.up(I.chest),
    j = flat(i.fwd(I.chest));
  len(j) < 0.35 && (j = mul(flat(f), i.fwd(I.chest)[1] > 0 ? -1 : 1));
  j = norm(j, [Math.sin(d), 0, Math.cos(d)]);
  let y = [j[2], 0, -j[0]],
    b = vlerp(i.b[I.footL].p, i.b[I.footR].p, 0.5),
    E = flat(sub(c.p, b)),
    C = norm(add(mul(flat(i.vel), 0.35), E), n.dir || j);
  n.dir = n.dir ? norm(vdamp(n.dir, C, 12, t), C) : C;
  n.tip && dot(i.vel, n.tip) < -0.3 && (n.tip = n.lost = null);
  n.tip && n.t < 0.8 && (n.dir = n.tip);
  let g = dot(n.dir, j),
    v = dot(n.dir, y),
    k = sat(g * 1.3),
    $ = sat(-g * 1.3),
    x = Math.abs(v);
  n.wB = $;
  let S = Math.min(...n.catch.map((jt) => (jt ? jt.hit.time : 9))),
    M = smooth(0.55, 0.95, S) * smooth(0.9, 1.4, u);
  n.high = M;
  let w = n.start;
  i.base(w, 0.38, 1, 0.7);
  let T = $ * $,
    R = T * 1.25 + k * 0.22 + x * 0.45,
    N = T * 1.25 + k * 0.55 + x * 0.75,
    L = n.asym * 0.28;
  SIDE.forEach((jt, kt) => {
    let ke = kt ? L : -L,
      bn = smooth(0, lerp(0.28, 0.14, T), n.t),
      Me = qmul(qaxis([1, 0, 0], -(R + ke)), qaxis([0, 0, 1], 0.12 * jt.s));
    i.mix(jt.thigh, Me, bn * 0.85);
    i.mix(jt.calf, qaxis([1, 0, 0], N - ke * 1.2), bn * 0.85);
    i.mix(jt.foot, qaxis([1, 0, 0], 0.25), bn * 0.6);
    i.K[jt.thigh] = 0.32 + 0.75 * T;
    i.K[jt.calf] = 0.3 + 0.25 * T;
    i.K[jt.foot] = 0.35;
    i.F[jt.thigh] = 0.6 + 0.4 * T;
    i.F[jt.calf] = 0.6;
    i.K[jt.toe] = 0.5;
  });
  let W = n.why === 'weak' || n.why === 'leg' ? (n.why === 'leg' ? 1 : sat(1.15 - 1.6 * $)) * (1 - smooth(0.75, 1.25, n.t)) : 0;
  if (
    ((i.fric = W > 0.3 ? (jt) => (jt === I.footL || jt === I.footR || jt === I.toeL || jt === I.toeR ? 0.35 : 1) : null),
    W > 0.02 &&
      SIDE.forEach((jt, kt) => {
        let ke = i.legHurt === kt,
          bn = kt ? L : -L,
          Me = smooth(0, 0.3, dot(sub(i.b[jt.foot].p, p.p), j)),
          on = W,
          Qn = n.why === 'leg' && !ke ? on * smooth(0.18, 0.5, n.t) : on;
        i.mix(jt.thigh, qmul(qaxis([1, 0, 0], -(0.22 + (ke ? 0.25 : 0) + bn * 0.6 + 1.15 * Me)), qaxis([0, 0, 1], 0.09 * jt.s)), Qn);
        i.mix(jt.calf, qaxis([1, 0, 0], 1.95 + (ke ? 0.15 : 0)), Qn);
        i.mix(jt.foot, qaxis([1, 0, 0], 0.45), Qn);
        i.K[jt.calf] = lerp(i.K[jt.calf], 0.5, Qn);
      }),
    (n.why === 'weak' || n.why === 'leg') && n.t < 0.5 && n.lost !== null)
  ) {
    n.tip ??= i.legHurt !== undefined ? norm(mad(j, y, SIDE[i.legHurt].s * 0.38)) : norm(mad(mul(j, 0.8), y, n.asym));
    let jt = Math.sin((Math.PI * n.t) / 0.5);
    i.trunkForce(mul(n.tip, A * a * (n.why === 'leg' ? sat(1 - dot(i.vel, n.tip) / 1.6) * 0.55 : 0.16) * jt));
  }
  let tt = n.why === 'leg' ? 1 : 0;
  if (n.tip && n.t < 1 && u > 0.3) {
    let jt = -dot(i.up(I.chest), n.tip),
      kt = mul(cross([0, 1, 0], n.tip), (55 * sat(0.35 + jt * 1.6) - 9 * dot(c.w_, cross([0, 1, 0], n.tip))) * smooth(0, 0.15, n.t) * (1 - smooth(0.7, 1, n.t)) * i.tone);
    c.torque(mul(kt, 0.6));
    p.torque(mul(kt, 0.4));
  }
  let Q = (n.tip ? (0.17 + 0.3 * tt) * smooth(0, 0.2, n.t) * (1 - smooth(0.9, 1.3, n.t)) : 0) + $ * 0.3 - k * 0.06,
    Z = v * 0.16;
  for (let jt of [I.spine, I.spine1, I.chest]) {
    i.mix(jt, qvec([Q, n.twist * 0.1, Z]), 0.75);
    i.K[jt] = 0.5 + 0.35 * T;
    i.F[jt] = 0.8 + 0.2 * T;
  }
  let yt = tt * 0.38 * smooth(0, 0.25, n.t) * (1 - smooth(0.75, 1.1, n.t)),
    ht = qvec([$ * 0.42 - k * 0.3 * (1 - tt * 0.8) + yt, k * 0.3 * Math.sign(n.asym || 1), v * 0.34]);
  i.mix(I.neck, ht, 0.9);
  i.mix(I.head, qvec([$ * 0.3 - k * 0.18, k * 0.2 * Math.sign(n.asym || 1), v * 0.22]), 0.9);
  i.K[I.neck] = 0.95;
  i.K[I.head] = 0.9;
  let wt =
    ((jt) => (jt === 'air' ? 0 : i.dead ? 0.25 : jt === 'weak' ? lerp(0.72, 0.2, $) : jt === 'leg' ? 0.6 : 0.46))(n.why) *
    (1 - smooth(0.3, 0.95, n.t)) *
    smooth(0.3, 0.55, u) *
    i.tone *
    (1 - sat((n.prop || 0) * 5));
  wt > 0.02 &&
    SIDE.forEach((jt, kt) => {
      if (!(i.touching(jt.foot, 0.04) || i.touching(jt.toe, 0.04))) return;
      let bn = (1 - i.weak[jt.thigh]) * wt * (n.why === 'leg' && i.legHurt !== kt ? 1.5 * (1 - smooth(0.2, 0.55, n.t)) : 1);
      i.legTorque(kt, [0, A * a * bn * 0.5, 0], [i.b[jt.foot].p[0], _, i.b[jt.foot].p[2]]);
    });
  let Rt = n.why === 'lost' && n.t > 0.3 && !i.held && u > 0.45 && i.vel[1] > -0.9 && SIDE.some((jt) => i.touching(jt.foot, 0.04));
  if (((n.prop = clamp((n.prop || 0) + (Rt ? t : -t * 0.5), 0, 0.3)), n.prop > 0.02 && !i.dead)) {
    let jt = smooth(0.03, 0.22, n.prop);
    SIDE.forEach((kt, ke) => {
      i.mix(kt.calf, qaxis([1, 0, 0], 1.75 + 0.3 * n.asym * (ke ? 1 : -1)), jt * 0.9);
      i.mix(kt.thigh, qaxis([1, 0, 0], -0.35), jt * 0.7);
      i.K[kt.thigh] *= 1 - 0.45 * jt;
      i.F[kt.thigh] *= 1 - 0.5 * jt;
      i.K[kt.calf] = lerp(i.K[kt.calf], 0.5, jt);
    });
    i.fric = (kt) => (kt === I.footL || kt === I.footR || kt === I.toeL || kt === I.toeR ? lerp(1, 0.4, jt) : 1);
  }
  if (M > 0.05) {
    n.wind += t * 8.5;
    let jt = s.armLen;
    SIDE.forEach((kt, ke) => {
      let bn = n.wind + (ke ? Math.PI * 0.8 : 0),
        Me = add(add(mul(i.left(I.chest), kt.s * 0.62), mul(i.up(I.chest), 0.25 + 0.55 * Math.sin(bn))), mul(i.fwd(I.chest), 0.25 + 0.55 * Math.cos(bn)));
      i.reach(ke, mad(i.b[kt.arm].p, norm(Me), jt * 0.86), {
        w: M * 0.95,
        K: 0.55,
        F: 0.7,
        pole: add(mul(i.fwd(I.chest), -0.7), mul(i.up(I.chest), -0.5)),
      });
      let on = n.wind * 0.8 + (ke ? Math.PI : 0);
      i.mix(kt.thigh, qmul(qaxis([1, 0, 0], -0.45 - 0.5 * Math.sin(on)), qaxis([0, 0, 1], 0.14 * kt.s)), M);
      i.mix(kt.calf, qaxis([1, 0, 0], 0.7 + 0.45 * Math.cos(on)), M);
      i.K[kt.thigh] = 0.42;
      i.K[kt.calf] = 0.42;
    });
  }
  let xe = 0;
  for (let jt = 0; jt < 2; jt++)
    xe +=
      n.why !== 'air' &&
      n.t < 2 &&
      gripWith(i, jt, true, t, {
        hold: n.hung > 0.05 ? 2.6 : 0.75,
      })
        ? 1
        : catchWith(i, jt, n, {
            w: (1 - M) * i.tone,
            K: 0.8,
            late: n.arms0 > 0.4 ? 0.02 : n.late * (1 + 0.5 * (jt === (n.asym > 0 ? 1 : 0))),
          });
  if (
    (i.legHurt !== undefined && !i.dead
      ? i.nurse(
          0.85,
          n.why === 'leg' && n.t < 0.42
            ? {}
            : {
                only: dot(i.left(I.chest), n.dir) > 0 ? 1 : 0,
              },
        )
      : (xe < 0.3 || n.why === 'weak') &&
        i.nurse(0.8, {
          only: n.why === 'weak' ? (n.asym > 0 ? 0 : 1) : undefined,
        }),
    n.why === 'blast' && n.t < 0.55 && !i.dead)
  ) {
    let jt = smooth(0.03, 0.12, n.t) * (1 - smooth(0.35, 0.55, n.t));
    SIDE.forEach((kt, ke) => {
      let bn = i.b[I.head];
      i.reach(ke, add(bn.c, add(mul(i.fwd(I.head), 0.15), mul(i.left(I.head), (0.05 + 0.04 * n.asym) * kt.s))), {
        w: jt * (ke === (n.asym > 0 ? 0 : 1) ? 0.95 : 0.7),
        K: 1.1,
        F: 1.1,
        pole: qrot(i.cq, [0.4 * kt.s, -0.5, 0.7]),
      });
    });
  }
  let rn = len(flat(i.vel));
  if (n.why === 'trip' && k > 0.5 && !i.dead) {
    n.go ??= rn > 2.6 ? 1 : 0;
    let jt = n.go * smooth(0.08, 0.25, n.t) * (1 - smooth(0.9, 1.3, n.t));
    if (jt > 0.02) {
      let kt = cross([0, 1, 0], n.dir),
        ke = dot(c.w_, kt),
        bn = mul(kt, Math.max(0, 6.2 - ke) * 26 * jt);
      c.torque(mul(bn, 0.5));
      p.torque(mul(bn, 0.5));
      i.trunkForce(mul(n.dir, A * Math.max(0, 2.6 - dot(i.vel, n.dir)) * 5 * jt));
      let Me = jt * smooth(0.25, -0.35, i.up(I.chest)[1]);
      for (let on of [I.spine, I.spine1, I.chest]) {
        i.mix(on, qvec([0.34, 0.08 * n.asym, 0]), Me);
        i.K[on] = lerp(i.K[on], 1, Me);
        i.F[on] = 1.1;
      }
      i.mix(I.neck, qvec([0.55, 0.3 * n.asym, 0]), Me);
      i.mix(I.head, qvec([0.4, 0.2 * n.asym, 0]), Me);
      SIDE.forEach((on) => {
        i.mix(on.thigh, qaxis([1, 0, 0], -1.5), Me * 0.9);
        i.mix(on.calf, qaxis([1, 0, 0], 1.7), Me * 0.9);
        i.K[on.thigh] = lerp(i.K[on.thigh], 1, Me);
        i.K[on.calf] = lerp(i.K[on.calf], 0.8, Me);
        for (let Qn of [on.arm, on.fore]) i.K[Qn] *= 1 - 0.45 * Me;
      });
      i.fric = (on) => 0.4;
      i.roll = i.t;
    }
  }
  let Mt = i.held ? dangle(i, t) : 0;
  if (i.held && Mt < 0.5 && n.t > 0.4 && !i.dead && u > 0.72 && i.up(I.chest)[1] > 0.75 && SIDE.some((jt) => i.touching(jt.foot, 0.04)) && len(i.vel) < 1.6) return regainFeet(i);
  if (
    !i.held &&
    n.why === 'lost' &&
    n.t > 0.22 &&
    !i.dead &&
    !i.wounds.length &&
    (i.regain || 0) < 2 &&
    u > 0.66 &&
    i.up(I.chest)[1] > 0.62 &&
    SIDE.every((jt) => i.touching(jt.foot, 0.04)) &&
    len(i.vel) < 0.75
  ) {
    let jt = i.b[SIDE[0].foot].p,
      kt = i.b[SIDE[1].foot].p;
    if (Math.hypot(i.com[0] - (jt[0] + kt[0]) / 2, i.com[2] - (jt[2] + kt[2]) / 2) < 0.24) return ((i.regain = (i.regain || 0) + 1), regainFeet(i));
  }
  let ie = [I.pelvis, I.spine, I.spine1, I.chest, I.head].some((jt) => i.touching(jt, 0.03)) || ([I.thighL, I.thighR].some((jt) => i.touching(jt, 0.03)) && u < 0.45),
    $e = SIDE.some((jt) => i.touching(jt.foot, 0.06)) && u > 0.58;
  if ($e && ie && !i.dead) {
    let jt = sat(1.15 - i.up(I.chest)[1]);
    n.hang ??= 0.35 + 1.35 * smooth(0.15, 0.8, i.wind) * i.rng.range(0.8, 1.25);
    let kt = smooth(0, 0.25, n.hung || 0) * (1 - 0.6 * smooth(n.hang - 0.3, n.hang, n.hung || 0)),
      ke = 0.05 * Math.sin(i.t * 6);
    if (k > 0.2 && n.hang > 0.6) {
      for (let bn of [I.spine, I.spine1, I.chest]) {
        i.mix(bn, qvec([0.32 + ke, 0.04 * n.asym, 0]), kt);
        i.K[bn] = lerp(i.K[bn], 0.22, kt);
      }
      i.mix(I.neck, qvec([0.35, 0.15 * n.asym, 0]), kt);
      i.mix(I.head, qvec([0.25, 0.2 * n.asym, 0]), kt);
      i.K[I.neck] = i.K[I.head] = lerp(0.9, 0.3, kt);
      SIDE.forEach((bn, Me) => {
        i.mix(bn.thigh, qaxis([1, 0, 0], -(1.05 + 0.12 * (Me ? n.asym : -n.asym))), kt * 0.9);
        i.mix(bn.calf, qaxis([1, 0, 0], 0.42 + 0.22 * (Me ? n.asym : -n.asym)), kt * 0.9);
        i.K[bn.thigh] = lerp(i.K[bn.thigh], 0.45, kt);
        i.K[bn.calf] = lerp(i.K[bn.calf], 0.6, kt);
        i.F[bn.calf] = 0.9;
      });
    }
    len(i.vel) > 0.25 && i.trunkForce(mul(flat(i.vel), -A * 3 * kt * jt));
  }
  if (
    $e &&
    ie &&
    ((n.hung = (n.hung || 0) + t), n.hung > (n.hang ?? 0.35) && len(i.vel) < 0.9 && !i.dead && n.why !== 'leg' && n.why !== 'weak' && (i.saves = (i.saves || 0) + 1) < 4)
  )
    return regainFeet(i);
  ie && !$e && (n.landed += t);
  (n.landed > 0.06 || u < 0.26) && startGround(i);
}
