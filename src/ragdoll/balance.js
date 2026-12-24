import {
  QI,
  add,
  clamp,
  cross,
  damp,
  dot,
  flat,
  len,
  lerp,
  limit,
  mad,
  mul,
  noise1,
  norm,
  qaxis,
  qconj,
  qfromto,
  qlog,
  qmul,
  qnlerp,
  qrot,
  qvec,
  qyaw,
  sat,
  smooth,
  sub,
  vlerp,
  wrap,
  yawOf,
} from './math.js';
import { I, SIDE } from './rig.js';
import { nurseReactions, posture, stillReacting } from './react.js';
import { catchWith, gripWith, scanCatches, startFall } from './fall.js';
const HEEL = -0.082;
const TOE = 0.185;
const HALF = 0.042;
export function startBalance(i) {
  i.setMode('balance');
  i.yaw = yawOf(i.pq);
  let t = (i.bal = {
    u: 0,
    uS: 0,
    stable: 0,
    steps: 0,
    t0: i.t,
    wind: i.rng.next() * 6,
    lean: [0, 0],
    cop: null,
    noise: i.rng.range(0, 50),
    baseMix: 0,
    hdes: i.b[0].p[1],
    lastStep: -1,
    outT: 0,
    lead: i.rng.next() < 0.5 ? 0 : 1,
  });
  if (
    ((t.basePose = i.lastPose || i.localPose()),
    (t.feet = SIDE.map((n, s) => {
      let A = i.b[n.foot],
        a = i.groundAt(A.p, 0.3, 0.6),
        p = a && A.p[1] - a.y < i.rig.ankleH + 0.05;
      return {
        st: p ? 'stance' : 'air',
        p: A.p.slice(),
        yaw: yawOf(A.q),
        y: a ? a.y : A.p[1] - i.rig.ankleH,
        n: a ? a.n : [0, 1, 0],
        t: 0,
        load: p ? 0.5 : 0,
      };
    })),
    t.feet.every((n) => n.st === 'air'))
  ) {
    let n = i.b[I.footL].p[1] < i.b[I.footR].p[1] ? 0 : 1,
      s = i.groundAt(i.b[SIDE[n].foot].p, 0.3, 0.6);
    s && i.b[SIDE[n].foot].p[1] - s.y < i.rig.ankleH + 0.16 && (t.feet[n].st = 'stance');
  }
}
const footprint = (i, t, n) => {
  let s = i.b[SIDE[t].foot];
  if (n.st === 'knee' && !n.down) {
    let a = n.p;
    return [
      [a[0] - 0.04, a[2] - 0.04],
      [a[0] - 0.04, a[2] + 0.04],
      [a[0] + 0.04, a[2] + 0.04],
      [a[0] + 0.04, a[2] - 0.04],
    ];
  }
  if (n.st === 'knee') {
    let a = n.p,
      p = i.b[SIDE[t].toe].p,
      c = norm(flat(sub(p, a)), [0, 0, -1]),
      l = [c[2] * 0.045, 0, -c[0] * 0.045],
      _ = i.bal.kn?.pair && !i.bal.kn.tip ? 0.13 : 0.05,
      u = Math.min(0.34, Math.hypot(p[0] - a[0], p[2] - a[2]));
    return [
      [a[0] - c[0] * _ + l[0], a[2] - c[2] * _ + l[2]],
      [a[0] - c[0] * _ - l[0], a[2] - c[2] * _ - l[2]],
      [a[0] + c[0] * u - l[0], a[2] + c[2] * u - l[2]],
      [a[0] + c[0] * u + l[0], a[2] + c[2] * u + l[2]],
    ];
  }
  let A = qyaw(n.yaw);
  return [
    [HEEL, -HALF],
    [HEEL, HALF],
    [TOE, HALF],
    [TOE, -HALF],
  ].map(([a, p]) => {
    let c = qrot(A, [p, 0, a]);
    return [s.p[0] + c[0], s.p[2] + c[2]];
  });
};
function hull2(i) {
  i = i.slice().sort((A, a) => A[0] - a[0] || A[1] - a[1]);
  let t = (A, a, p) => (a[0] - A[0]) * (p[1] - A[1]) - (a[1] - A[1]) * (p[0] - A[0]),
    n = [],
    s = [];
  for (let A of i) {
    for (; n.length > 1 && t(n[n.length - 2], n[n.length - 1], A) <= 0;) n.pop();
    n.push(A);
  }
  for (let A of i.reverse()) {
    for (; s.length > 1 && t(s[s.length - 2], s[s.length - 1], A) <= 0;) s.pop();
    s.push(A);
  }
  return (n.pop(), s.pop(), n.concat(s));
}
function inside2(i, t, n) {
  let s = true,
    A = 1e9,
    a = [t, n],
    p = i.length;
  for (let c = 0; c < p; c++) {
    let l = i[c],
      _ = i[(c + 1) % p],
      u = _[0] - l[0],
      d = _[1] - l[1];
    u * (n - l[1]) - d * (t - l[0]) < 0 && (s = false);
    let f = sat(((t - l[0]) * u + (n - l[1]) * d) / (u * u + d * d || 1)),
      j = [l[0] + u * f, l[1] + d * f],
      y = Math.hypot(j[0] - t, j[1] - n);
    y < A && ((A = y), (a = j));
  }
  return s
    ? {
        p: [t, n],
        d: -A,
      }
    : {
        p: a,
        d: A,
      };
}
export function balance(i, t) {
  let n = i.bal,
    s = i.rig,
    A = i.opt,
    a = i.w.g,
    p = s.mass,
    c = i.b[0];
  if (n.yawT !== undefined) {
    let nt = wrap(n.yawT - i.yaw);
    n.yawV = damp(n.yawV || 0, clamp(nt * 9, ...(i.t - (n.slowTurn ?? -9) < 1.2 ? [-2.3, 2.3] : [-4.2, 4.2])), 16, t);
    i.yaw += n.yawV * t;
  }
  let l = qyaw(i.yaw),
    _ = qrot(l, [0, 0, 1]),
    u = qrot(l, [1, 0, 0]),
    d = i.com,
    f = i.vel;
  for (let nt = 0; nt < 2; nt++) {
    let et = n.feet[nt],
      rt = i.b[SIDE[nt].foot];
    if (et.st === 'stance') {
      Math.hypot(rt.p[0] - et.p[0], rt.p[2] - et.p[2]) > 0.07 && (et.p = rt.p.slice());
      !i.touching(SIDE[nt].foot, 0.12) && !i.touching(SIDE[nt].toe, 0.12)
        ? ((et.airT = (et.airT || 0) + t), et.airT > 0.12 && rt.p[1] - et.y > s.ankleH + 0.09 && (et.st = 'air'))
        : (et.airT = 0);
    } else if (et.st === 'air') {
      let Ot = i.groundAt(rt.p, 0.3, 0.8);
      Ot &&
        (i.touching(SIDE[nt].foot, 0.03) || i.touching(SIDE[nt].toe, 0.03)) &&
        Ot.n[1] > 0.6 &&
        ((et.st = 'stance'), (et.p = rt.p.slice()), (et.y = Ot.y), (et.n = Ot.n), (et.yaw = yawOf(rt.q)));
    }
  }
  (n.kn || n.kneelAsk) && kneel(i, n, t, _, u);
  let j = [0, 1].filter((nt) => n.feet[nt].st === 'stance' || (n.feet[nt].st === 'knee' && n.feet[nt].sup)),
    y = n.feet.some((nt) => nt.st === 'swing' && nt.hop),
    b = j.length ? j.reduce((nt, et) => nt + n.feet[et].y, 0) / j.length : Math.min(n.feet[0].y, n.feet[1].y);
  n.gy = b;
  let E = Math.max(0.45, d[1] - b),
    C = Math.sqrt(a / E),
    g = [d[0] + f[0] / C, d[2] + f[2] / C],
    v = j.length ? hull2(j.flatMap((nt) => footprint(i, nt, n.feet[nt]))) : null,
    k =
      j.length === 2
        ? [(n.feet[0].p[0] + n.feet[1].p[0]) / 2 + _[0] * 0.045, (n.feet[0].p[2] + n.feet[1].p[2]) / 2 + _[2] * 0.045]
        : j.length
          ? [n.feet[j[0]].p[0] + _[0] * 0.045, n.feet[j[0]].p[2] + _[2] * 0.045]
          : [d[0], d[2]],
    $ = v
      ? inside2(v, g[0], g[1])
      : {
          p: [d[0], d[2]],
          d: y ? 0 : 1,
        },
    x = 1;
  if (n.kn?.gather) {
    let nt = n.feet[n.kn.k],
      et = smooth(0, 0.4, n.kn.gather) * (n.kn.ph === 'hold' ? 1 : 0);
    nt.st === 'knee' && ((k[0] = lerp(k[0], nt.p[0] - _[0] * 0.03, et * 0.85)), (k[1] = lerp(k[1], nt.p[2] - _[2] * 0.03, et * 0.85)));
  }
  if (n.shift) {
    let nt = n.feet[1 - n.shift.k],
      et = smooth(0, n.shift.lift ? 0.16 : n.shift.wide ? 0.1 : 0.3, n.shift.t);
    n.shift.wide && (x = 1 - et);
    n.shift.t += t;
    k[0] = lerp(k[0], nt.p[0] + _[0] * 0.05, et);
    k[1] = lerp(k[1], nt.p[2] + _[2] * 0.05, et);
  }
  let S = [g[0] - k[0], g[1] - k[1]],
    M = S[0] * _[0] + S[1] * _[2],
    w = S[0] * u[0] + S[1] * u[2],
    T = sat(Math.max($.d, 0) * 2.2 + Math.hypot(f[0], f[2]) * 0.38 + Math.max(0, Math.hypot(w, M) - 0.14) * 1.2);
  n.u = T > n.u ? damp(n.u, T, 18, t) : damp(n.u, T, 3.2, t);
  let R = n.u,
    N = (n.X = posture(i, n, t, {
      fw: _,
      lf: u,
      u: R,
    }));
  if (((S[0] += N.ex[0] + N.f[0] * 1.9), (S[1] += N.ex[1] + N.f[1] * 1.9), i.threat)) {
    let nt = 0.16 * smooth(0, 0.15, i.t - i.threat0),
      et = [i.threat.dir[2], 0, -i.threat.dir[0]],
      rt = Math.sign(dot(et, sub(d, i.threat.h.p)) || 1);
    S[0] -= (i.threat.dir[0] * 0.6 + et[0] * rt) * nt;
    S[1] -= (i.threat.dir[2] * 0.6 + et[2] * rt) * nt;
  }
  let L = i.wounds.length > 0 && !i.dead,
    W = L ? 1 - sat(i.stam) : 0;
  if (L) {
    let nt = i.wounds.some((rt) => rt.part <= I.chest);
    i.stam -= t * (nt ? 0.075 : 0.02) * Math.min(3, i.wounds.length);
    let et = (0.09 + 0.2 * W) * x;
    S[0] -= noise1(i.t * 0.75, n.noise + 30) * et;
    S[1] -= noise1(i.t * 0.8, n.noise + 40) * et;
  }
  if (i.dead) {
    n.sag ??= {
      d: norm(mad(mul(_, i.rng.range(-0.3, 1)), u, i.rng.sign() * i.rng.range(0.4, 1))),
      t: 0,
    };
    n.sag.t += t;
    let nt = 0.35 * smooth(0, 0.9, n.sag.t);
    S[0] -= n.sag.d[0] * nt;
    S[1] -= n.sag.d[2] * nt;
  }
  i.legHurt !== undefined && ((S[0] -= (u[0] * SIDE[i.legHurt].s + _[0] * 0.7) * 0.13), (S[1] -= (u[2] * SIDE[i.legHurt].s + _[2] * 0.7) * 0.13));
  let tt = [g[0] + 1.1 * S[0], g[1] + 1.1 * S[1]];
  v && (tt = inside2(v, tt[0], tt[1]).p);
  n.cop = n.cop ? [damp(n.cop[0], tt[0], 60, t), damp(n.cop[1], tt[1], 60, t)] : tt;
  tt = n.cop;
  let Q = SIDE.map((nt, et) => (1 - i.weak[nt.thigh]) * (1 - 0.5 * i.shock[nt.thigh]) * (1 - 0.85 * sat(i.numb[et])) * lerp(1, 0.62, W)),
    Z = i.dead ? 0 : smooth(0, 0.5, i.wind) * (1 - 0.8 * smooth(0.35, 0.8, R)),
    yt = 0.885 - 0.075 * R - 0.05 * (i.gut || 0) - 0.05 * W - 0.07 * Z - N.sink;
  yt = Math.max(yt, 0.6);
  n.kn && (yt = Math.min(yt, n.kn.h));
  n.want = yt;
  let ht = i.legB[0].L1 + i.legB[0].L2;
  for (let nt of j) {
    let et = n.feet[nt];
    if (et.st === 'knee') continue;
    let rt = i.b[SIDE[nt].thigh].p,
      Ot = Math.hypot(rt[0] - et.p[0], rt[2] - et.p[2]);
    yt = Math.min(yt, Math.sqrt(Math.max(0.05, ht * ht * 0.985 - Ot * Ot)) + s.ankleH + 0 + (et.y - b));
  }
  n.hdes = damp(n.hdes - b > 1.3 || n.hdes - b < 0.3 ? yt : n.hdes, yt + b, 14, t);
  n.hop && ((n.hop.t += t), n.hop.t < 0.07 && i.trunkForce([0, (p * n.hop.v) / 0.07, 0]));
  let wt = c.p[1],
    Rt = c.v[1],
    xe = a + 75 * (n.hdes - wt) - 13 * Rt;
  xe = clamp(xe, (n.kn?.ph === 'down' ? 0.1 : 0.15) * a, 2.1 * a);
  let rn = C * C * (d[0] - tt[0]),
    Mt = C * C * (d[2] - tt[1]),
    ie = limit([rn, 0, Mt], a * (n.commit > 0 ? 0.08 : 0.75)),
    $e = [p * ie[0], p * xe, p * ie[2]];
  n.la = ie;
  let jt = [0, 0];
  if (j.length === 2) {
    let nt = n.feet[0].p,
      et = n.feet[1].p,
      rt = et[0] - nt[0],
      Ot = et[2] - nt[2],
      _e = sat(((tt[0] - nt[0] - _[0] * 0.045) * rt + (tt[1] - nt[2] - _[2] * 0.045) * Ot) / (rt * rt + Ot * Ot || 1));
    jt = [1 - _e, _e];
  } else j.length && (jt[j[0]] = 1);
  for (let nt = 0; nt < 2; nt++) n.feet[nt].load = damp(n.feet[nt].load, jt[nt], 25, t);
  let kt = Math.min(
    1,
    j.reduce((nt, et) => nt + jt[et] * Q[et], 0),
  );
  n.wd = Z;
  let ke = clamp(M / 0.3, -1, 1),
    bn = clamp(w / 0.25, -1, 1),
    Me =
      clamp(-ke * 0.42 * R, -0.3, 0.5) +
      (i.gut || 0) * 0.3 +
      (i.legHurt !== undefined ? 0.35 : 0) +
      0.12 * W +
      0.04 * R +
      Math.max(0, Z * (0.62 + 0.05 * Math.sin(i.t * 5.2)) - Math.max(0, N.pitch)) +
      (n.shift ? 0.3 * clamp(M / 0.18, -0.4, 1) * smooth(0, 0.2, n.shift.t) : 0),
    on = bn * 0.3 * R,
    Qn = i.rx.length ? 15 : 9;
  n.lean[2] ??= 0;
  n.lean[0] = damp(n.lean[0], Me + N.pitch, Qn, t);
  n.lean[1] = damp(n.lean[1], on + N.roll, Qn, t);
  n.lean[2] = damp(n.lean[2], N.twist, Qn, t);
  let It = n.feet.findIndex((nt) => nt.st === 'swing'),
    se = noise1(i.t * 0.35, n.noise) * 0.02,
    ae = noise1(i.t * 0.27, n.noise + 9) * 0.015,
    Fe = qmul(l, qvec([n.lean[0] * 0.45 + se * 0.5, n.lean[2] * 0.3, n.lean[1] * 0.4 + ae])),
    je = qlog(qmul(Fe, qconj(c.q))),
    ot = qlog(qmul(qmul(l, qvec([n.lean[0], n.lean[2], n.lean[1]])), qconj(i.cq))),
    ut = add(mad(mul(je, 700), c.w_, -75), mad(mul(ot, 320), i.b[I.chest].w_, -38));
  ut = limit(ut, 330 * kt * i.tone);
  let mt = A.assistT * kt * i.tone,
    dt = i.tone;
  i.b[I.pelvis].torque(mul(ut, mt * 0.5));
  i.b[I.chest].torque(mul(ut, mt * 0.5));
  n.commit > 0 && (n.commit -= t);
  let Lt = n.commit > 0 ? 0 : 1,
    O = A.assist * kt * dt * Lt,
    An = A.assistV * kt * dt,
    de = n.pv ? [(f[0] - n.pv[0]) / t, (f[2] - n.pv[2]) / t] : [ie[0], ie[2]];
  n.pv = f.slice();
  let un = Math.exp(-t * 45);
  n.act = n.act ? [de[0] + (n.act[0] - de[0]) * un, de[1] + (n.act[1] - de[1]) * un] : de;
  let Et = i.t - i.flinch.t0 < 0.05;
  n.fi ??= [0, 0];
  let en = A.cheat * a * (1 - 0.8 * i.rattle) * (1 - 0.5 * W) * (i.legHurt !== undefined ? 0.15 : 1) * Lt;
  for (let nt = 0; nt < 2; nt++) {
    let et = (nt ? ie[2] : ie[0]) - n.act[nt];
    n.fi[nt] = clamp(n.fi[nt] * Math.exp(-t * 1.2) + (Et ? 0 : clamp(et, -4, 4) * t * 14), -en, en);
  }
  i.trunkForce([$e[0] * O + p * n.fi[0] * kt * dt, $e[1] * An, $e[2] * O + p * n.fi[1] * kt * dt]);
  n.baseMix = Math.min(1, n.baseMix + t / 0.45);
  let Ee = i.idleClip.sample(i.idleT).l,
    tn = n.baseMix < 1 ? Ee.map((nt, et) => qnlerp(n.basePose[et], nt, smooth(0, 1, n.baseMix))) : Ee;
  i.base(tn, 0.5, 1, 0.8);
  for (let nt = 0; nt < 2; nt++) {
    let et = SIDE[nt],
      rt = n.feet[nt],
      Ot = i.b[et.thigh].p;
    if (rt.st === 'stance') {
      let _e = mul($e, jt[nt] * dt * (0.35 + 0.65 * Q[nt])),
        V = inside2(footprint(i, nt, rt), tt[0], tt[1]).p;
      i.legTorque(nt, [_e[0] * (1 - O), _e[1] * (1 - An), _e[2] * (1 - O)], [V[0], rt.y, V[1]]);
      let gt = mul(ut, -jt[nt] * (1 - mt));
      i.b[et.thigh].torque(gt);
      i.b[I.pelvis].torque(mul(gt, -1));
      let zt = [Ot[0], Ot[1] + clamp(n.hdes - wt, -0.12, 0.12), Ot[2]],
        pe = [rt.p[0], i.b[et.foot].p[1], rt.p[2]],
        be = qrot(qyaw(rt.yaw), [0.16 * et.s, 0, 1]),
        qe = i.legTo(nt, zt, pe, Fe, {
          pole: be,
          K: 0.95 * (0.4 + 0.6 * jt[nt]),
          D: 1,
          F: 1,
          ext: 0.992,
        }),
        Nn = qmul(qfromto([0, 1, 0], rt.n), qyaw(rt.yaw));
      i.footTo(nt, Nn, 1.1, 1.2, 1, null);
      i.set(et.toe, QI, 1, 1, 1);
      let Kt = sub(rt.p, i.b[et.foot].p),
        lr = limit([Kt[0] * 5200 - i.b[et.foot].v[0] * 120, 0, Kt[2] * 5200 - i.b[et.foot].v[2] * 120], (i.slip[nt] > 0 ? 0 : 320) * Math.min(1, jt[nt] * 1.5) * dt);
      i.b[et.foot].force(lr);
    } else if (rt.st === 'knee')
      kneeLeg(i, n, nt, rt, {
        qPel: Fe,
        yawq: l,
        G: mul($e, jt[nt] * dt),
        ah: O,
        av: An,
        fw: _,
        gy: b,
      });
    else if (rt.st === 'up') raisedLeg(i, n, nt, rt, Fe);
    else if (rt.st === 'swing')
      swingFoot(i, n, nt, rt, t, Fe, {
        xi: g,
        c: d,
        v: f,
        w: C,
        fw: _,
        lf: u,
        gy: b,
        h: E,
        u: R,
      });
    else {
      let _e = i.groundAt(i.b[et.foot].p, 0.4, 1.2);
      i.legTo(nt, Ot, [Ot[0] + f[0] * 0.12 + u[0] * 0.06 * et.s, Ot[1] - 0.74, Ot[2] + f[2] * 0.12 + u[2] * 0.06 * et.s], Fe, {
        K: 0.6,
        D: 1,
        F: 0.7,
      });
      i.footTo(nt, qyaw(i.yaw), 0.7);
      _e && (rt.y = _e.y);
    }
  }
  if (i.held && /calf|foot|toe/.test(PART[i.held.i])) heldLeg(i, n);
  else
    for (let nt of n.feet)
      nt.held &&
        ((nt.held = false),
        nt.st === 'up' &&
          (nt.x = {
            D: {
              up: [0.6, 0.9],
            },
            pain: 1,
            e: 0,
            t: 0,
            lag: 0,
            hops: 9,
            hopN: 0,
          }));
  if (!j.length && It < 0) {
    if (((n.airT = (n.airT || 0) + t), n.airT > 0.16)) return startFall(i, 'air');
  } else n.airT = 0;
  chooseStep(
    i,
    n,
    {
      st: j,
      swing: It,
      xi: g,
      off: $,
      P: v,
      c: d,
      v: f,
      w: C,
      fw: _,
      lf: u,
      gy: b,
      u: R,
      dx: w,
      dz: M,
      legStr: Q,
      h: E,
    },
    t,
  );
  upperBody(
    i,
    n,
    {
      u: R,
      nx: bn,
      nz: ke,
      dx: w,
      dz: M,
      fw: _,
      lf: u,
      v: f,
      swing: It,
      out: $.d,
    },
    t,
  );
  n.grace > 0 && (n.grace -= t);
  let _I = n.grace > 0 || n.commit > 0,
    P = Math.acos(clamp(i.up(I.chest)[1], -1, 1)),
    At = wt - b < Math.min(0.6, n.want - 0.1),
    Vt = $.d > (n.steps < 4 ? 0.98 : 0.66) * A.skill,
    Bt = Math.acos(clamp(dot(i.up(I.chest), qrot(qmul(l, qvec([n.lean[0], n.lean[2], n.lean[1]])), [0, 1, 0])), -1, 1)),
    Yt =
      n.stub !== undefined && i.modeT > 0.05
        ? 'trip'
        : At && i.modeT > 0.1 && !_I && !n.kn
          ? 'low'
          : P > (_I || n.kn ? 1.75 : 1.05) && ((Bt > 0.8 && R > 0.45) || P > 2.1)
            ? 'tilt'
            : Vt && !_I && i.modeT > 0.08
              ? 'reach'
              : i.dead && (i.tone < 0.45 || i.how === 'instant')
                ? 'dead'
                : n.steps > 9 && R > 0.35
                  ? 'steps'
                  : i.legHurt !== undefined && i.t - i.wounds.at(-1)?.t > 0.1
                    ? 'leg'
                    : L && i.stam < 0.12 && i.t - i.wounds.at(-1).t > 0.5
                      ? 'weak'
                      : null;
  if (Yt) return ((i.why = Yt), startFall(i, Yt === 'leg' || Yt === 'weak' || Yt === 'trip' ? Yt : i.dead && i.how !== 'instant' ? 'weak' : 'lost'));
  R < 0.09 && It < 0 && j.length === 2 && Math.hypot(f[0], f[2]) < 0.09 && !i.wounds.length && i.wind < 0.12 && !n.kn && !stillReacting(i) && i.daze < 0.2
    ? (n.stable += t)
    : (n.stable = 0);
  n.stable > 0.45 && !i.dead && !i.held && ((i.saves = 0), i.toAnim());
}
function stepGoal(i, t, n, s, A) {
  let { xi: a, c: p, v: c, w: l } = s,
    _ = SIDE[n].s,
    u = t.feet[1 - n],
    d = qyaw(t.yawT ?? i.yaw),
    f = qrot(d, [0, 0, 1]),
    j = qrot(d, [1, 0, 0]),
    y = u.st === 'stance',
    b = y ? inside2(footprint(i, 1 - n, u), a[0], a[1]).p : [p[0], p[2]],
    E = Math.exp(l * A),
    C = [b[0] + (a[0] - b[0]) * E, b[1] + (a[1] - b[1]) * E],
    g = [C[0] - b[0], C[1] - b[1]],
    v = Math.hypot(g[0], g[1]),
    k = (C[0] - u.p[0]) * j[0] + (C[1] - u.p[2]) * j[2],
    $ = (C[0] - u.p[0]) * f[0] + (C[1] - u.p[2]) * f[2],
    x = v > 0.01 ? [(g[0] * j[0] + g[1] * j[2]) / v, (g[0] * f[0] + g[1] * f[2]) / v] : [0, 0],
    S = sat(v * 8),
    M = 0.05 + 0.22 * Math.min(v, 0.4);
  $ += S * (x[1] < 0 ? x[1] * (M + 0.03) : x[1] * (M - 0.02)) - 0.03;
  k += _ * 0.05 + S * x[0] * M;
  let w = Math.max(0, 0.12 - k * _);
  k = _ * Math.max(k * _, 0.12);
  let T = i.b[SIDE[n].thigh].p,
    R = 0.62,
    N = u.p[0] + j[0] * k + f[0] * $,
    L = u.p[2] + j[2] * k + f[2] * $,
    W = T[0] + c[0] * A * 0.95,
    tt = T[2] + c[2] * A * 0.95,
    Q = N - W,
    Z = L - tt,
    yt = Math.hypot(Q, Z),
    ht = 0;
  return (
    yt > R && ((ht = yt - R), (N = W + (Q / yt) * R), (L = tt + (Z / yt) * R)),
    {
      px: N,
      pz: L,
      dl: v,
      cross: w,
      short: ht,
      ground: y,
    }
  );
}
function tidyStep(i, t, n, s) {
  let A = i.feet[t].p,
    a = i.feet[1 - t].p,
    p = SIDE[t].s,
    c = clamp((A[0] - a[0]) * n[0] + (A[2] - a[2]) * n[2], -0.07, 0.07);
  return {
    k: t,
    t: 0,
    px: a[0] + s[0] * 0.21 * p + n[0] * c,
    pz: a[2] + s[2] * 0.21 * p + n[2] * c,
    T: 0.42,
    tidy: true,
    wide: Math.hypot(A[0] - a[0], A[2] - a[2]) > 0.55,
  };
}
function chooseStep(i, t, n, s) {
  let { st: A, swing: a, off: p, c, v: l, xi: _, fw: u, lf: d, u: f } = n;
  if (a >= 0 || !A.length) return;
  let j = i.opt;
  if (t.kn) return;
  let y = t.feet.findIndex((x) => x.st === 'up');
  if (y < 0 && !t.shift && A.length === 2 && f < 0.6 && !i.held) {
    let x = i.rx.findLast((S) => S.D.leg === 'lift' && !S.lifted && S.pain > 0.42 && S.e > 0.1);
    x &&
      ((x.lifted = true),
      (x.hops = 0),
      (t.shift = {
        k: x.k,
        t: 0,
        lift: x,
      }));
  }
  if (y >= 0) {
    let x = t.feet[y],
      S = x.x,
      M = Math.hypot(l[0], l[2]);
    if (t.hop) {
      if (t.hop.t >= 0.05) {
        let R = t.feet[1 - y],
          N = stepGoal(i, t, 1 - y, n, 0.24);
        Object.assign(R, {
          st: 'swing',
          hop: true,
          t: 0,
          T: 0.24,
          p0: i.b[SIDE[1 - y].foot].p.slice(),
          yaw0: R.yaw,
          goal: [N.px, 0, N.pz],
          h: 0.035,
          tidy: false,
          err: [0, 0],
        });
        t.hop = null;
        S.hops++;
        t.steps += 0.4;
      }
      return;
    }
    let w = p.d > 0.02 || (p.d > -0.012 && M > 0.35),
      T = i.t - (t.landT || -9);
    if (x.held) {
      (p.d > 0 || M > 0.3) &&
        T > 0.05 &&
        (t.hop = {
          t: 0,
          v: i.rng.range(0.85, 1.1),
        });
      return;
    }
    if (S.e < 0.12 || p.d > 0.17 || M > 1.15 || (S.hops > 3 && w) || f > 0.75) {
      x.st = 'air';
      x.x = null;
      let R = stepGoal(i, t, y, n, 0.3),
        N = !w && M < 0.4,
        L = N ? tidyStep(t, y, u, d) : R;
      Object.assign(x, {
        st: 'swing',
        hop: false,
        t: 0,
        T: N ? 0.4 : 0.27,
        p0: i.b[SIDE[y].foot].p.slice(),
        yaw0: x.yaw,
        goal: [L.px, 0, L.pz],
        h: 0.02,
        tidy: N,
        err: [0, 0],
      });
      t.lastStep = y;
      return;
    }
    ((w && T > 0.06) || (S.t > S.lag + 0.45 && S.hops < S.hopN && T > 0.3)) &&
      (t.hop = {
        t: 0,
        v: i.rng.range(0.8, 1.05),
      });
    return;
  }
  t.outT = p.d > 0.015 ? t.outT + s : 0;
  let b = Math.hypot(l[0], l[2]),
    E = null,
    C = i.t - (t.landT || -9);
  if ((t.outT > 0.03 || (p.d > -0.01 && b > 0.5 && !t.shift?.wide)) && C > 0.045) {
    t.shift = null;
    let x = Math.atan2(l[0] * d[0] + l[2] * d[2], l[0] * u[0] + l[2] * u[2]),
      S = Math.abs(x),
      M = 0;
    b > 0.3 && (S > 0.5 && S < 1.95 ? (M = Math.sign(x) * Math.min(S - 0.25, 1.15)) : S >= 1.95 && (M = -Math.sign(x) * (Math.PI - S) * 0.7));
    t.yawT = i.yaw + M * smooth(0.25, 0.7, b);
    let w = clamp(0.34 - 0.06 * b - 0.18 * Math.max(0, p.d), 0.21, 0.34) * i.rng.range(0.94, 1.06);
    E = [0, 1]
      .map((R) => {
        let N = stepGoal(i, t, R, n, w),
          L = t.feet[R].p,
          W = Math.hypot(N.px - L[0], N.pz - L[2]);
        return {
          k: R,
          T: w,
          ...N,
          cost: N.dl * 1.1 + N.cross * 1.4 + W * 0.4 + N.short * 1.2 + (N.ground ? 0 : 0.4) + (i.weak[SIDE[R].thigh] > 0.5 ? -0.35 : 0) + (t.lastStep === R ? 0.1 : 0),
        };
      })
      .sort((R, N) => R.cost - N.cost)[0];
  } else if (t.shift && t.shift.lift) {
    let x = t.shift.lift,
      S = t.feet[1 - t.shift.k];
    if (inside2(footprint(i, 1 - t.shift.k, S), _[0], _[1]).d < 0.045) {
      let w = t.feet[t.shift.k];
      w.st = 'up';
      w.x = x;
      x.hopN = i.rng.next() < 0.6 ? Math.floor(i.rng.range(0, 3)) : 0;
      t.shift = null;
    } else (t.shift.t > 0.7 || x.e < 0.05) && (t.shift = null);
  } else if (t.shift) {
    let x = t.feet[1 - t.shift.k],
      S = inside2(footprint(i, 1 - t.shift.k, x), _[0], _[1]).d,
      M = t.shift.wide;
    (M ? S < 0.09 : S < 0.03 && b < 0.42) ? ((E = t.shift), M && (E.T = 0.32), (t.shift = null)) : t.shift.t > 1.2 && (t.shift = null);
  } else if (
    f < 0.95 &&
    b < 1.1 &&
    C < 0.12 &&
    C > 0.03 &&
    t.lastStep !== undefined &&
    i.legHurt === undefined &&
    (() => {
      let x = t.feet[t.lastStep].p,
        S = t.feet[1 - t.lastStep].p,
        M = x[0] - S[0],
        w = x[2] - S[2],
        T = Math.hypot(M, w);
      return T > 0.55 && (l[0] * M + l[2] * w) / T > 0.05;
    })()
  )
    t.shift = tidyStep(t, 1 - t.lastStep, u, d);
  else if (f < 0.6 && b < 0.4 && C > 0.12) {
    let x = t.feet[0].p,
      S = t.feet[1].p,
      M = (x[0] - S[0]) * d[0] + (x[2] - S[2]) * d[2],
      w = (x[0] - S[0]) * u[0] + (x[2] - S[2]) * u[2],
      T = Math.max(...[0, 1].map((R) => Math.abs(wrap(t.feet[R].yaw - i.yaw - 0.12 * SIDE[R].s))));
    if ((Math.abs(M - 0.22) > 0.12 || Math.abs(w) > 0.2 || T > 0.5) && i.legHurt === undefined) {
      let R = (N) => {
        let L = t.feet[N].p;
        return (
          Math.abs((L[0] - c[0]) * d[0] + (L[2] - c[2]) * d[2] - 0.11 * SIDE[N].s) +
          Math.abs((L[0] - c[0]) * u[0] + (L[2] - c[2]) * u[2]) +
          Math.abs(wrap(t.feet[N].yaw - i.yaw - 0.12 * SIDE[N].s)) * 0.25 +
          (t.tidied === N ? -0.3 : 0)
        );
      };
      t.shift = tidyStep(t, R(0) > R(1) ? 0 : 1, u, d);
    }
  }
  if (!E) return;
  t.tidied = E.tidy ? E.k : undefined;
  let g = t.feet[E.k],
    v = i.b[SIDE[E.k].foot],
    k = Math.hypot(E.px - v.p[0], E.pz - v.p[2]);
  Object.assign(g, {
    st: 'swing',
    hop: false,
    t: 0,
    T: E.T,
    p0: v.p.slice(),
    yaw0: g.yaw,
    goal: [E.px, 0, E.pz],
    h: E.tidy ? 0.05 : clamp(0.055 + 0.12 * k, 0.06, 0.14),
    tidy: E.tidy,
  });
  t.steps += E.tidy ? 0 : 1;
  t.lastStep = E.k;
  let $ = (1 - Math.min(1, j.skill)) * 0.05 + 0.018 * f;
  g.err = [i.rng.range(-$, $), i.rng.range(-$, $)];
}
function swingFoot(i, t, n, s, A, a, p) {
  let c = SIDE[n],
    l = i.b[c.foot];
  s.t += A;
  let _ = sat(s.t / s.T);
  if (!s.tidy && _ < 0.8) {
    let $ = stepGoal(i, t, n, p, Math.max(0.03, s.T - s.t));
    s.goal = [damp(s.goal[0], $.px + s.err[0], 20, A), 0, damp(s.goal[2], $.pz + s.err[1], 20, A)];
  }
  let u = i.groundAt([s.goal[0], i.b[0].p[1] - 0.5, s.goal[2]], 0.55, 1.4),
    d = u && u.n[1] > 0.5 ? u.y : p.gy - 0.25;
  s.y = d;
  s.n = u && u.n[1] > 0.6 ? u.n : [0, 1, 0];
  let f = ($) => {
      let x = sat($ / s.T / 0.94),
        S = x * x * x * (10 - 15 * x + 6 * x * x),
        M = s.p0[1],
        w = d + i.rig.ankleH - 0.004,
        T = Math.max(0, w - M),
        R = (s.h + T * 0.35) * Math.pow(Math.sin(Math.PI * Math.pow(x, 0.72)), 1);
      return [lerp(s.p0[0], s.goal[0], S), lerp(M, w, smooth(0.1, 0.9, x)) + R, lerp(s.p0[2], s.goal[2], S)];
    },
    j = f(s.t),
    y = f(s.t + 0.01),
    b = mul(sub(y, j), 100);
  i.legTo(n, i.b[c.thigh].p, mad(j, b, 0.02), i.pq, {
    pole: qrot(qyaw(i.yaw), [0.14 * c.s, 0, 1]),
    K: 1.1,
    D: 0.8,
    F: 1.1,
    ext: 0.985,
  });
  let E = limit(mad(mul(sub(j, l.p), 2600), sub(b, l.v), 95), 460 * i.tone * (1 - 0.7 * i.weak[c.thigh]));
  l.force(E);
  i.b[I.pelvis].force(mul(E, -0.55));
  let C = (s.goal[0] - s.p0[0]) * p.fw[0] + (s.goal[2] - s.p0[2]) * p.fw[2],
    g = 0.55 * Math.sin(Math.PI * sat(_ * 1.7)) * sat(Math.abs(C) * 3),
    v = -0.3 * clamp(C * 2.2, -0.8, 1) * smooth(0.5, 0.85, _) * (1 - smooth(0.94, 1, _));
  s.yaw = s.yaw0 + wrap((t.yawT ?? i.yaw) + 0.12 * c.s - s.yaw0) * smooth(0, 1, _);
  i.footTo(n, qmul(qyaw(s.yaw), qaxis([1, 0, 0], g + v)), 1.2, 1, 1);
  i.set(c.toe, qaxis([1, 0, 0], -0.25 * Math.sin(Math.PI * _)), 1, 1, 1);
  i.b[c.thigh].force([0, i.rig.parts[c.thigh].mass * i.w.g * 0.5, 0]);
  let k = (i.touching(c.foot, 0.02) && i.touch[c.foot].n[1] > 0.5) || (i.touching(c.toe, 0.02) && i.touch[c.toe].n[1] > 0.5);
  if ((_ > 0.8 && k) || (_ > 0.45 && k && l.p[1] > d + i.rig.ankleH + 0.06) || (_ >= 1 && s.t > s.T * 1.3)) {
    s.p = l.p.slice();
    s.airT = 0;
    t.landT = i.t;
    let $ = i.groundAt(s.p, 0.3, 0.6);
    $ && s.p[1] - $.y < i.rig.ankleH + 0.07 ? ((s.st = 'stance'), (s.y = $.y), (s.n = $.n[1] > 0.6 ? $.n : [0, 1, 0])) : (s.st = 'air');
  }
}
function upperBody(i, t, n, s) {
  let { u: A, nx: a, nz: p, fw: c, lf: l, swing: _ } = n,
    u = i.cq,
    d = t.lean[0] * 0.2,
    f = t.lean[1] * 0.2,
    j = _ < 0 ? 0 : SIDE[_].s * Math.sin(Math.PI * sat(t.feet[_].t / t.feet[_].T)) * 0.07 * (0.4 + A);
  for (let $ of [I.spine, I.spine1, I.chest]) {
    turnBone(i, $, [d, j * 0.6, f]);
    i.K[$] = 0.55 + 0.25 * A;
    i.D[$] = 1;
    i.F[$] = 0.9;
  }
  let y = null;
  i.look && A < 0.55 && (y = sub(i.look, i.b[I.head].p));
  i.headUp(0.75, 0.75, qvec([0.06 + 0.1 * A * (p > 0 ? 1 : -0.3), 0, 0]));
  y && i.headTo(y, 0.6 * (1 - A), 0.7);
  let b = Math.max(A, t.X?.arms || 0),
    E = smooth(0.08, 0.42, b);
  t.arm ??= [
    [0.2, -0.9, 0.05],
    [0.2, -0.9, 0.05],
  ];
  let C = sat(-p),
    g = sat(p),
    v = Math.max(smooth(0.72, 1, A) * smooth(0.16, 0.4, n.out), t.X?.arms > 0.5 ? 0.55 : 0);
  t.wind += s * (6 + 5 * v);
  SIDE.forEach(($, x) => {
    let S = sat(-a * $.s),
      M = sat(a * $.s),
      w = x === t.lead ? 1 : -1,
      T = _ >= 0 && !t.feet[_].tidy ? (_ !== x ? 1 : -1) * Math.sin(Math.PI * sat(t.feet[_].t / t.feet[_].T)) : 0,
      R = t.wind + (x ? 2.4 : 0),
      N = [
        0.4 + 0.06 * C + 0.12 * g + 0.34 * S + 0.1 * M + 0.1 * v * Math.cos(R * 0.7),
        -0.52 + 0.24 * C + 0.02 * g + 0.4 * S - 0.1 * M + 0.1 * w * C + 0.3 * v * Math.sin(R),
        0.36 + 0.22 * C - 0.44 * g - 0.12 * S + 0.05 * w + 0.2 * T + 0.26 * v * Math.cos(R),
      ],
      L = t.arm[x];
    for (let Q = 0; Q < 3; Q++) L[Q] = damp(L[Q], lerp([0.2, -0.9, 0.05][Q], N[Q], 0.35 + 0.65 * b), x === t.lead ? 11 : 8, s);
    if (E < 0.01) return;
    let W = i.rig.armLen,
      tt = add(add(mul(l, L[0] * $.s * W), [0, L[1] * W, 0]), mul(c, L[2] * W));
    i.reach(x, add(i.b[$.arm].p, tt), {
      w: E * (i.weak[$.arm] > 0.5 ? 0.3 : 1),
      K: 0.26 + 0.24 * A,
      D: 0.95,
      F: 0.55,
      ext: 0.95,
      pole: add(mul(c, -0.75), [l[0] * $.s * 0.35, -0.6, l[2] * $.s * 0.35]),
    });
  });
  i.nurse(1 - 0.7 * smooth(0.5, 0.9, A));
  let k = i.rx.some(($) => $.kind !== 'push' && $.kind !== 'shot' && $.e > 0.02);
  if (t.wd > 0.05 && !i.wounds.length && !i.threat && !k && !i.held) {
    let $ = t.lead;
    SIDE.forEach((x, S) => {
      if (i.weak[x.arm] > 0.5 || (i.grip[S] && i.grip[S].con)) return;
      let M = t.wd * (1 - E * 0.7);
      if (S === $) {
        let w = i.b[I.spine1];
        i.reach(S, add(w.c, add(mul(i.fwd(I.spine1), 0.135), mul(i.left(I.spine1), 0.06 * x.s))), {
          w: M,
          K: 0.5,
          F: 0.6,
          palm: i.fwd(I.spine1),
          fingers: mul(i.left(I.spine1), -x.s),
          pole: qrot(i.cq, [0.85 * x.s, -0.4, 0.1]),
        });
      } else {
        let w = i.b[x.thigh],
          T = add(vlerp(w.p, i.b[x.calf].p, 0.72), add(mul(i.fwd(x.thigh), 0.085), mul(l, 0.01 * x.s)));
        i.reach(S, T, {
          w: M,
          K: 0.55,
          F: 0.6,
          palm: i.fwd(x.thigh),
          fingers: norm(sub(i.b[x.calf].p, w.p)),
          pole: add(mul(l, x.s), mul(c, -0.3)),
        });
      }
    });
  }
  if (i.threat && !i.dead) {
    let $ = i.threat,
      x = smooth(0, 0.14, i.t - i.threat0),
      S = mul($.dir, -1);
    i.headTo([S[0], -0.15, S[2]], 0.85 * x, 0.9);
    for (let M of [I.spine, I.spine1, I.chest]) turnBone(i, M, mul(qrot(qconj(i.cq), cross([0, 1, 0], $.dir)), 0.12 * x));
    SIDE.forEach((M, w) => {
      let T = [S[2], 0, -S[0]],
        R = dot(T, l) >= 0 ? M.s : -M.s;
      i.reach(w, add(i.b[M.arm].p, mul(add(add(mul(S, 0.78), mul(T, 0.12 * R)), [0, w === t.lead ? 0.12 : -0.22, 0]), i.rig.armLen)), {
        w: x * 0.95,
        K: 0.75,
        F: 0.9,
        palm: mul(S, -1),
        fingers: [0, 1, 0],
      });
    });
  } else if (!i.dead) {
    t.scan ??= 0;
    t.catch ??= [null, null];
    t.t = (t.t || 0) + s;
    scanCatches(i, t);
    for (let $ = 0; $ < 2; $++) {
      if (
        gripWith(i, $, A > 0.3 || !!(i.grip[$] && i.grip[$].con && A > 0.16), s, {
          hold: 2.4,
        })
      )
        continue;
      let x = t.catch[$];
      x &&
        Math.abs(x.hit.n[1]) < 0.55 &&
        x.hit.time < 0.6 &&
        A > 0.25 &&
        catchWith(i, $, t, {
          w: 1,
          K: 0.8,
        });
    }
  }
  nurseReactions(i, t, s, n);
}
const turnBone = (i, t, n) => {
  i.T[t] = qmul(i.T[t], qvec(n));
};
const PART = [
  'pelvis',
  'spine',
  'spine1',
  'chest',
  'neck',
  'head',
  'clavL',
  'armL',
  'foreL',
  'handL',
  'clavR',
  'armR',
  'foreR',
  'handR',
  'thighL',
  'calfL',
  'footL',
  'toeL',
  'thighR',
  'calfR',
  'footR',
  'toeR',
];
function kneel(i, t, n, s, A) {
  let a = t.kn;
  if (!a) {
    let c = t.kneelAsk;
    if (!c) return;
    if ((c.age = (c.age || 0) + n) > 0.5 || i.held) {
      t.kneelAsk = null;
      return;
    }
    if (t.feet.some((l) => l.st === 'swing') || t.u > 0.8) return;
    t.kneelAsk = null;
    a = t.kn = {
      k: c.k,
      hold: c.hold,
      both: c.both,
      pair: c.both,
      tip: c.both && i.rng.next() < 0.4,
      t: 0,
      ph: 'down',
      pt: 0,
      h: 0.885,
    };
    t.shift = null;
    t.hop = null;
    for (let l = 0; l < 2; l++) {
      let _ = t.feet[l];
      l === a.k || a.both
        ? Object.assign(_, {
            st: 'knee',
            down: false,
            x: null,
            k0: null,
          })
        : _.st !== 'stance' && (_.st = 'air');
    }
  }
  a.t += n;
  a.pt += n;
  let p = (c) => {
    a.ph = c;
    a.pt = 0;
  };
  for (let c = 0; c < 2; c++) {
    let l = t.feet[c],
      _ = SIDE[c];
    if (l.st !== 'knee') continue;
    let u = i.b[_.calf],
      d = i.groundAt(u.p, 0.3, 0.8);
    d && ((l.y = d.y), (l.n = d.n));
    l.down = !!d && u.p[1] - d.y < (l.down ? 0.13 : 0.095) && a.t > 0.15;
    l.yaw = i.yaw;
    l.sup = true;
    let f = i.b[_.thigh].p,
      j = a.pair ? 0.05 : -0.06;
    l.p = l.down
      ? [u.p[0] - s[0] * 0.03, u.p[1], u.p[2] - s[2] * 0.03]
      : [f[0] + A[0] * j * _.s + s[0] * (a.pair ? 0.13 : -0.03), l.y, f[2] + A[2] * j * _.s + s[2] * (a.pair ? 0.13 : -0.03)];
  }
  if (!a.pair && a.ph !== 'up') {
    let c = t.feet[1 - a.k],
      l = i.b[SIDE[1 - a.k].calf].p;
    c.st === 'stance' &&
      l[1] - c.y < 0.1 &&
      (c.p[0] - l[0]) * s[0] + (c.p[2] - l[2]) * s[2] < -0.1 &&
      (Object.assign(c, {
        st: 'knee',
        down: true,
        sup: true,
        x: null,
        k0: null,
      }),
      (a.both = a.pair = true));
  }
  if (a.ph === 'down') {
    a.h = lerp(0.885, a.pair ? 0.41 : 0.44, smooth(0, 0.36, a.pt));
    ((t.feet[a.k].down && a.pt > 0.25) || a.pt > 1.1) && p('hold');
  } else if (a.ph === 'hold') {
    if (((a.h = damp(a.h, a.pair ? 0.42 : 0.455, 7, n)), a.pt > a.hold && t.u < 0.35 && !i.dead && (!a.pair || t.lean[0] < 0.72)))
      if (a.both && (a.gather = (a.gather || 0) + n) < 0.45) a.h = damp(a.h, 0.46, 6, n);
      else if (a.both) {
        let c = 1 - a.k,
          l = t.feet[c],
          _ = SIDE[c].s,
          u = i.b[0].p;
        a.both = a.pair = false;
        Object.assign(l, {
          st: 'swing',
          hop: false,
          t: 0,
          T: 0.42,
          p0: i.b[SIDE[c].foot].p.slice(),
          yaw0: l.yaw,
          goal: [u[0] + s[0] * 0.34 + A[0] * 0.12 * _, 0, u[2] + s[2] * 0.34 + A[2] * 0.12 * _],
          h: 0.07,
          tidy: true,
          err: [0, 0],
        });
        a.pt = a.hold - 0.1;
      } else t.feet[1 - a.k].st === 'stance' && p('up');
  } else {
    a.h = Math.min(0.9, a.h + n * (0.28 + 0.35 * sat(a.pt * 2)));
    let c = t.feet[a.k];
    if (i.b[0].p[1] - t.gy > 0.68 || a.pt > 1.5) {
      let l = tidyStep(t, a.k, s, A);
      Object.assign(c, {
        st: 'swing',
        hop: false,
        t: 0,
        T: 0.46,
        p0: i.b[SIDE[a.k].foot].p.slice(),
        yaw0: i.yaw,
        goal: [l.px, 0, l.pz],
        h: 0.05,
        tidy: true,
        err: [0, 0],
      });
      t.lastStep = a.k;
      t.kn = t.shift = null;
      t.grace = 0.5;
      return;
    }
    t.shift = {
      k: a.k,
      t: Math.max(0.05, a.pt),
      rise: true,
    };
  }
  (a.t > 7 || t.feet.every((c) => c.st === 'air')) && (t.kn = t.shift = null);
}
function kneeLeg(i, t, n, s, { qPel: A, G: a, ah: p, av: c, fw: l }) {
  let _ = SIDE[n],
    u = i.b[_.foot],
    d = t.kn,
    f = i.b[_.thigh].p,
    j = [l[2], 0, -l[0]];
  if (s.down) {
    s.k0 = null;
    let y = qmul(qyaw(i.yaw), qmul(qaxis([1, 0, 0], d?.pair ? -0.42 : 0.05), qaxis([0, 0, 1], 0.05 * _.s)));
    i.T[_.thigh] = qmul(qconj(A), y);
    i.T[_.calf] = qaxis([1, 0, 0], d?.pair ? 1.98 : 1.55);
    i.T[_.foot] = qaxis([1, 0, 0], 0.1);
    i.T[_.toe] = qaxis([1, 0, 0], -0.5);
    i.K[_.thigh] = 1;
    i.K[_.calf] = 0.5;
    i.F[_.thigh] = i.F[_.calf] = 1;
    let b = i.b[_.calf].p,
      E = limit(cross(sub([b[0], s.y, b[2]], f), [a[0] * (1 - p), a[1] * (1 - c), a[2] * (1 - p)]), 260);
    i.b[I.pelvis].torque(E);
    i.b[_.thigh].torque(mul(E, -1));
  } else {
    s.k0 ??= u.p.slice();
    let y = 0.36,
      b = sat((d?.t ?? 1) / y),
      E = smooth(0, 1, b),
      C = smooth(0, 1, Math.min(1, b + 0.03)),
      g = d?.pair ? 0.24 : 0.37,
      v = [f[0] - l[0] * g + j[0] * 0.05 * _.s, s.y + Math.max(0.075, Math.min(0.24, f[1] - s.y - 0.385)), f[2] - l[2] * g + j[2] * 0.05 * _.s],
      k = (M) => {
        let w = vlerp(s.k0, v, M);
        return ((w[1] += 0.05 * Math.sin(Math.PI * M)), w);
      },
      $ = k(E),
      x = mul(sub(k(C), $), 1 / (0.03 * y));
    i.legTo(n, f, $, i.pq, {
      pole: add(l, [0, -0.6, 0]),
      K: 1,
      D: 0.9,
      F: 1,
    });
    let S = limit(mad(mul(sub($, u.p), 2200), sub(x, u.v), 80), 420 * i.tone);
    u.force(S);
    i.b[I.pelvis].force(mul(S, -0.6));
    i.T[_.foot] = qaxis([1, 0, 0], -0.15);
    i.T[_.toe] = qaxis([1, 0, 0], -0.4);
  }
  i.K[_.foot] = 0.4;
  i.K[_.toe] = 0.4;
}
function raisedLeg(i, t, n, s, A) {
  let a = SIDE[n],
    p = s.x;
  if (s.held && i.held) {
    let u = i.held.hv || 0,
      d = i.b[a.foot].p,
      f = i.b[a.thigh].p;
    i.legTo(n, f, vlerp(d, add(f, [0, -0.45, 0]), 0.75 * u), A, {
      pole: qrot(qyaw(i.yaw), [0.15 * a.s, 0.3, 1]),
      K: 0.25 + 0.8 * u,
      D: 0.8,
      F: 0.6 + 0.5 * u,
    });
    i.K[a.foot] = 0.4;
    s.yaw = i.yaw;
    s.p = d.slice();
    return;
  }
  let c = p?.D.up || [1.2, 1.5],
    l = 0.06 * Math.sin(i.t * 11),
    _ = qmul(qyaw(i.yaw), qmul(qaxis([1, 0, 0], -c[0] * (p ? Math.min(1, 0.55 + 0.5 * p.pain) : 1)), qaxis([0, 0, 1], 0.12 * a.s)));
  i.T[a.thigh] = qmul(qconj(A), _);
  i.T[a.calf] = qaxis([1, 0, 0], c[1] + l);
  i.T[a.foot] = qaxis([1, 0, 0], 0.25);
  for (let u of [a.thigh, a.calf]) {
    i.K[u] = 0.95;
    i.D[u] = 1;
    i.F[u] = 1;
  }
  i.K[a.foot] = 0.6;
  s.yaw = i.yaw;
  s.p = i.b[a.foot].p.slice();
}
function heldLeg(i, t) {
  let n = PART[i.held.i].endsWith('L') ? 0 : 1,
    s = t.feet[n];
  (len(i.held.f || [0, 0, 0]) > 90 || (s.st === 'up' && s.held)) &&
    (s.st !== 'up' &&
      (s.held || (i.pain = Math.min(1, i.pain + 0.1)),
      (s.st = 'up'),
      (s.held = true),
      (s.x = {
        D: {
          up: [0.6, 0.9],
        },
        pain: 1,
        e: 1,
        t: 0,
        lag: 0,
        hops: -3,
        hopN: 0,
      }),
      (t.shift = null)),
    (s.x.e = 1),
    (i.slip[n] = 0.05));
}
