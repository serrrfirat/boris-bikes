import { I, NAMES, PARENT, SIDE } from './rig.js';
import { QI, add, clamp, cross, damp, dot, flat, len, lerp, mul, noise1, norm, qaxis, qconj, qmul, qnlerp, qrot, qvec, sat, smooth, sub, vlerp, wrap } from './math.js';
import { catchWith, gripWith, regainFeet, scanCatches, startFall } from './fall.js';
import { groundReact } from './react.js';
import { startGetup } from './getup.js';
const torsoDown = (i) => [I.pelvis, I.spine, I.spine1, I.chest].some((t) => i.touching(t, 0.12));
export function startGround(i) {
  i.setMode('ground');
  let t = i.rng,
    n = i.impact;
  i.gs = {
    t: 0,
    scan: 0,
    catch: [null, null],
    hold: i.localPose(),
    still: 0,
    asym: t.sign(),
    ph: t.next() * 9,
    contact: i.fallS?.contact || [0, 0],
    down: t.range(0.45, 1.7) + clamp(n * 0.05, 0, 1.1) + (i.wounds.length ? t.range(1.5, 3) : 0),
    writhe: 0,
    late: 0,
  };
}
export function ground(i, t) {
  let n = i.gs;
  n.t += t;
  scanCatches(i, n);
  for (let b = 0; b < 2; b++) i.grip[b] && gripWith(i, b, n.t < 0.5, t);
  let s = i.b[I.chest],
    A = i.b[0],
    a = len(i.vel),
    p = 0.5 * (len(s.w_) + len(A.w_)),
    c = smooth(1.1, 3.2, a + 0.28 * p);
  n.wild = c > (n.wild || 0) ? damp(n.wild || 0, c, 20, t) : damp(n.wild || 0, c, 3.5, t);
  let l = n.wild,
    _ = i.localPose(),
    u = 1 - Math.exp(-t * (3 + 5 * (1 - i.tone)));
  for (let b = 1; b < 22; b++) n.hold[b] = qnlerp(n.hold[b], _[b], u);
  let d = i.dead ? 0 : 1;
  n.quiet = l < 0.35 ? (n.quiet || 0) + t : 0;
  let f = n.quiet > 0 ? 1 - smooth(0.25, 0.6, n.quiet) : 0;
  i.base(n.hold, (0.17 + 0.2 * l) * (d ? 1 : 0.6) * (1 - 0.75 * f), 1.25 - 0.75 * f, 0.55);
  for (let b of SIDE) {
    i.K[b.hand] = 0.5;
    i.K[b.foot] = 0.35;
    i.K[b.toe] = 0.4;
  }
  let j = i.groundAt(A.p, 0.3, 3),
    y = j ? A.p[1] - j.y : 3;
  if (!i.dead && ![I.pelvis, I.spine, I.spine1, I.chest].some((b) => i.touching(b, 0.4)) && y > 0.75 && n.t > 0.35 && !i.touching(I.head, 0.3)) return startFall(i, 'air');
  if (!d && n.t < 2.5) {
    let b = i.up(I.chest)[1],
      E = smooth(0.24, 0.4, y) + smooth(0.35, 0.7, b);
    if (E > 0.05) {
      n.tipDir ??= mul(norm(flat(i.left(I.chest)), [1, 0, 0]), Math.sign(dot(i.vel, i.left(I.chest))) || n.asym);
      let C = mul(n.tipDir, i.rig.mass * i.w.g * 0.11 * Math.min(1, E) * smooth(0.1, 0.5, n.t));
      s.force(mul(C, 0.6));
      A.force(mul(C, 0.4));
    }
  }
  if (d && !i.held) {
    let b = vlerp(i.b[I.calfL].p, i.b[I.calfR].p, 0.5),
      E = i.groundAt(b, 0.1, 3),
      C = Math.max(y, E ? A.p[1] - E.y : 0);
    if (((n.hung = C > 0.58 && n.t > 0.2 && l < 0.8 ? (n.hung || 0) + t : Math.max(0, (n.hung || 0) - t * 2)), n.hung > 0.05)) {
      let g = smooth(0.05, 0.4, n.hung),
        v = i.up(I.chest)[1],
        k = vlerp(i.b[I.footL].p, i.b[I.footR].p, 0.5);
      (n.hung < 0.4 || !n.hangTo) && (n.hangTo = mul(norm(flat(sub(k, s.p)), mul(i.fwd(0), -1)), v > -0.55 ? 1 : -1));
      let $ = v > -0.55,
        x = 0.8 + 0.2 * Math.sin(n.t * 6),
        S = mul(
          n.hangTo,
          i.rig.mass * i.w.g * 0.3 * g * x * ($ ? 1 - 0.6 * smooth(0, 0.7, v) : 1) * sat(1.3 - dot(i.vel, n.hangTo)) * (1 + Math.min(1.2, Math.max(0, n.hung - 0.5))),
        );
      if (
        ((S[1] += $ ? i.rig.mass * i.w.g * (0.12 + 0.3 * smooth(0.4, 1.4, n.hung)) * g : 0),
        A.force(mul(S, 0.55)),
        s.force(mul(S, 0.45)),
        (n.still = 0),
        $ &&
          s.torque(
            mul(norm(cross(flat(mul(n.hangTo, -1)), [0, 1, 0])), (120 * sat((0.5 - v) * 1.4) - 60 * sat(dot(s.w_, norm(cross(flat(mul(n.hangTo, -1)), [0, 1, 0]))) * 0.4)) * g),
          ),
        $)
      )
        for (let M of [I.spine, I.spine1, I.chest]) {
          i.mix(M, QI, g * 0.7);
          i.K[M] = lerp(i.K[M], 0.8, g);
          i.F[M] = Math.max(i.F[M], 0.9 * g);
        }
      if (
        ((i.fric = (M) => (M === I.footL || M === I.footR || M === I.toeL || M === I.toeR ? 1 : lerp(1, 0.25, g))),
        SIDE.forEach((M, w) => {
          i.mix(M.thigh, qaxis([1, 0, 0], $ ? -0.12 - 0.1 * n.asym * (w ? 1 : -1) : -0.5), g * 0.9);
          i.mix(M.calf, qaxis([1, 0, 0], $ ? 0.2 : 0.7), g * 0.9);
          i.K[M.thigh] = lerp(i.K[M.thigh], 0.8, g);
          i.K[M.calf] = lerp(i.K[M.calf], 0.7, g);
        }),
        $ && v > 0.35 && SIDE.some((M) => i.touching(M.foot, 0.06)) && len(i.vel) < 1.6)
      )
        return regainFeet(i);
    }
  }
  if (d) {
    let b = i.up(I.chest),
      E = A.p[1] - s.p[1];
    if (((n.tk = (n.tk || 0) + 1), n.tk % 12 === 1)) {
      let g = i.groundAt(s.p, 0.15, 1.2),
        v = vlerp(i.b[I.calfL].p, i.b[I.calfR].p, 0.5),
        k = i.groundAt(vlerp(A.p, v, 0.6), 0.15, 1.2);
      n.stepUp = g && k ? smooth(0.05, 0.14, k.y - g.y) : 0;
    }
    let C = Math.max(smooth(0.1, 0.26, E), n.stepUp || 0) * smooth(0.25, 0.7, n.t);
    if (C > 0.02 && (n.slid = (n.slid || 0) + t) < 4.2) {
      let g = flat(sub(s.p, A.p));
      n.off = norm(add(mul(norm(n.off || [b[0], 0, b[2]]), 0.6), len(g) > 0.15 ? mul(norm(g), 0.4) : [0, 0, 0]));
      let v = n.off,
        k = sat(1 - dot(i.vel, v) / 0.9);
      i.fric = (x) => (x === I.handL || x === I.handR || x === I.foreL || x === I.foreR ? 0.6 : lerp(1, 0.35, C));
      let $ = mul(v, i.rig.mass * i.w.g * 0.8 * C * k * (0.7 + 0.3 * Math.sin(n.t * 7)));
      $[1] += i.rig.mass * i.w.g * 0.45 * C;
      A.force(mul($, 0.7));
      s.force(mul($, 0.3));
      n.still = 0;
      A.torque(mul(norm(sub(s.p, A.p)), n.asym * 55 * C));
      SIDE.forEach((x, S) => {
        let M = 0.5 + 0.5 * Math.sin(n.t * 7 + S * Math.PI);
        i.mix(x.thigh, qaxis([1, 0, 0], -(0.1 + 0.7 * M)), C * 0.7);
        i.mix(x.calf, qaxis([1, 0, 0], 0.3 + 0.9 * M), C * 0.7);
        i.K[x.thigh] = lerp(i.K[x.thigh], 0.5, C);
        i.K[x.calf] = lerp(i.K[x.calf], 0.5, C);
      });
    }
  }
  if (d) {
    let b = i.up(I.chest),
      E = y > 0.25 && b[1] < -0.25 && l < 0.7 && n.t > 0.3;
    if (((n.fold = E ? (n.fold || 0) + t : Math.max(0, (n.fold || 0) - t * 2)), n.fold > 0.08 && n.fold < 1.8)) {
      let C = norm(flat(i.left(I.pelvis)), [1, 0, 0]);
      n.foldTo ??= Math.sign(i.left(I.pelvis)[1]) || n.asym;
      let g = mul(C, -n.foldTo),
        v = smooth(0.08, 0.35, n.fold) * sat(1.2 - dot(i.vel, g));
      A.force(mul(g, i.rig.mass * i.w.g * 0.3 * v));
      A.torque(mul(norm(cross([0, 1, 0], g)), 85 * v));
      s.torque(mul(norm(cross([0, 1, 0], g)), 45 * v));
      for (let k of SIDE) {
        i.K[k.thigh] *= 1 - 0.5 * v;
        i.K[k.calf] *= 1 - 0.5 * v;
      }
    }
  }
  if (d && i.roll !== undefined && i.t - i.roll < 0.9 && n.t < 0.9) {
    let b = norm(flat(i.vel), i.fallS?.dir || [0, 0, 1]),
      E = cross([0, 1, 0], b),
      C = dot(vlerp(s.w_, A.w_, 0.5), E),
      g = 1 - smooth(0.45, 0.9, n.t),
      v = mul(E, Math.max(0, 5.6 - C) * 30 * g);
    s.torque(mul(v, 0.5));
    A.torque(mul(v, 0.5));
    i.trunkForce(mul(b, i.rig.mass * Math.max(0, 2 - dot(i.vel, b)) * 4 * g));
    i.fric = () => 0.45;
  }
  if (d) {
    if (l > 0.03) {
      SIDE.forEach((v, k) => {
        let $ = n.asym * (k ? 1 : -1) * 0.22;
        i.mix(v.thigh, qmul(qaxis([1, 0, 0], -(1.15 + $)), qaxis([0, 0, 1], 0.12 * v.s)), l * 0.85);
        i.mix(v.calf, qaxis([1, 0, 0], 1.35 - $), l * 0.85);
        i.K[v.thigh] = lerp(i.K[v.thigh], 0.95, l);
        i.K[v.calf] = lerp(i.K[v.calf], 0.75, l);
        i.F[v.thigh] = 0.55 + 0.6 * l;
        i.F[v.calf] = 0.55 + 0.45 * l;
      });
      for (let v of [I.spine, I.spine1, I.chest]) {
        i.mix(v, qvec([0.27, 0, 0]), l * 0.85);
        i.K[v] = lerp(i.K[v], 0.9, l);
        i.F[v] = 0.55 + 0.55 * l;
      }
      i.mix(I.neck, qvec([0.35, 0, 0]), l);
      i.mix(I.head, qvec([0.2, 0, 0]), l);
      i.K[I.neck] = lerp(i.K[I.neck], 0.95, l);
      i.K[I.head] = lerp(i.K[I.head], 0.9, l);
      let g = i.fwd(I.chest);
      for (let v = 0; v < 2; v++) {
        let k = SIDE[v],
          $ = n.catch[v],
          x = $ ? sat(-dot(g, $.hit.n) * 1.3 + 0.45) : 0,
          S = l * x;
        S > 0.05 &&
          catchWith(i, v, n, {
            w: S,
            K: 0.6,
          });
        let M = l * (1 - x) * 0.8 * smooth(2.6, 5, p);
        if (M > 0.05) {
          let w = i.b[I.head],
            T = add(add(w.c, mul(i.fwd(I.head), 0.17)), mul(i.left(I.head), 0.1 * k.s));
          i.reach(v, T, {
            w: M,
            K: 0.5,
            F: 0.6,
            pole: add(mul(i.fwd(I.chest), 0.5), mul(i.up(I.chest), -0.8)),
          });
        }
      }
    }
    let b = 1 - l;
    n.still = a < 0.35 && p < 1.2 ? n.still + t : 0;
    let E = Math.sin(i.t * (2.6 + 2 * i.pain)) * 0.035 * b;
    i.addRot(I.spine1, [-E, 0, 0]);
    i.addRot(I.chest, [-E * 0.8, 0, 0]);
    i.K[I.spine1] = i.K[I.chest] = lerp(i.K[I.chest], 0.35, b);
    let C = i.fwd(I.chest)[1];
    b > 0.4 && (i.mix(I.neck, qvec([C > 0 ? 0.25 : -0.12, 0, 0]), 0.03), (i.K[I.neck] = lerp(i.K[I.neck], 0.45, b)), (i.K[I.head] = lerp(i.K[I.head], 0.45, b)));
    i.wounds.length && b > 0.3 ? writhe(i, n, t, b) : b > 0.2 && stir(i, n, t, b);
    b > 0.15 && (i.rx.length || i.held) && groundReact(i, n, t, smooth(0.15, 0.5, b));
    b > 0.2 && !i.rx.some((g) => g.e > 0.1) && !i.held && settle(i, n, t, b);
    n.still > n.down && i.opt.getup && !i.stay && !i.held && !(i.wounds.length && i.opt.stayWounded !== false && i.t - i.wounds.at(-1).t < (i.opt.woundTime ?? 7)) && startGetup(i);
  }
}
function writhe(i, t, n, s) {
  t.wr = (t.wr || 0) + n;
  let A = t.wr,
    a = 0.62 + 0.38 * Math.exp(-A * 0.14),
    p = 0.75 + 0.5 * Math.max(0, noise1(A * 0.55, t.ph + 40) + 0.3);
  t.wp = (t.wp ?? 0) + n * (2.1 + 2.4 * a) * p;
  let c = smooth(0.05, 0.5, A) * s,
    l = (S, M = 0) => noise1(S, t.ph + M),
    _ = i.legHurt,
    u = norm(sub(i.b[I.chest].p, i.b[0].p)),
    d = i.b[I.chest],
    f = i.b[0];
  t.side ??= _ !== undefined ? SIDE[_].s : t.asym;
  let j = i.fwd(I.chest)[1],
    y = i.left(I.chest)[1],
    b = Math.atan2(y, j),
    E = -t.side * (0.85 + 0.62 * Math.sin(t.wp * 0.5 + t.ph) + 0.3 * l(A * 0.7, 5)),
    C = wrap(E - b),
    g = torsoDown(i);
  if (g) {
    let S = dot(vlerp(d.w_, f.w_, 0.5), u);
    t.heave = damp(t.heave || 0, Math.abs(C) > 0.5 && Math.abs(S) < 0.7 ? 1 : 0, 1.6, n);
    let M = 185 * (1 + 1.2 * t.heave),
      w = -clamp(C * 170 * (1 + 1.2 * t.heave), -M, M) * c * (0.6 + 0.4 * a),
      T = mul(u, w - S * 16 * c);
    d.torque(mul(T, 0.5));
    f.torque(mul(T, 0.5));
  }
  SIDE.forEach((S, M) => {
    let w = _ === undefined || M !== _,
      T = 0.5 + 0.5 * Math.sin(t.wp + M * 2.2),
      R = w ? a : 0.35,
      N = w ? 0.35 + 1.05 * T * R + 0.15 * l(A, M) : 1.2 + 0.3 * Math.sin(t.wp * 0.5) * a,
      L = w ? 0.45 + 1.35 * T * R + 0.15 * l(A * 1.1, M + 3) : 1.4 + 0.3 * l(A * 0.9, 8);
    i.mix(S.thigh, qmul(qaxis([1, 0, 0], -N), qaxis([0, 0, 1], 0.05 * S.s)), c * 0.9);
    i.mix(S.calf, qaxis([1, 0, 0], L), c * 0.9);
    i.mix(S.foot, qaxis([1, 0, 0], 0.2 + 0.25 * l(A * 1.4, M + 30)), c * 0.8);
    i.K[S.thigh] = lerp(i.K[S.thigh], 1, c);
    i.K[S.calf] = lerp(i.K[S.calf], 0.95, c);
    i.F[S.thigh] = 1.1;
    i.F[S.calf] = 1;
    w || ((i.K[S.thigh] = 1.6), (i.F[S.thigh] = 1.8), (i.K[S.calf] = 1.8), (i.F[S.calf] = 1.8));
  });
  let v = (0.17 + 0.17 * Math.sin(t.wp * 0.5 + 1) * a) * (1 - 0.8 * smooth(0.35, 0.8, j));
  for (let S of [I.spine, I.spine1, I.chest]) {
    i.mix(S, qvec([v, 0.1 * l(A * 0.8, 13), 0.1 * l(A * 0.7, 17)]), c * 0.9);
    i.K[S] = lerp(i.K[S], 0.6, c);
    i.F[S] = 0.8;
  }
  let k = nextStir(i, t, n, c, ['kick', 'curl', 'arch', 'kick']);
  if (k) {
    let S = k.e * a;
    if (k.k === 'kick') {
      let M = _ === undefined ? k.s : 1 - _,
        w = SIDE[M],
        T = Math.sin(((Math.PI * k.t) / k.dur) * 2) > 0 ? 1 : 0;
      i.mix(w.thigh, qaxis([1, 0, 0], -(T ? 0.15 : 1.25)), S * 0.9);
      i.mix(w.calf, qaxis([1, 0, 0], T ? 0.15 : 1.6), S * 0.9);
      i.K[w.thigh] = i.K[w.calf] = 1.1;
    } else {
      let M = k.k === 'curl' ? 1 : -1;
      for (let T of [I.spine, I.spine1, I.chest]) i.mix(T, qvec([M > 0 ? 0.33 : -0.1, 0.1 * k.sg, 0]), S * 0.8);
      i.mix(I.neck, qvec([M * 0.38, 0.2 * k.sg, 0]), S * 0.9);
      i.mix(I.head, qvec([M * 0.3, 0.15 * k.sg, 0]), S * 0.9);
      i.K[I.neck] = i.K[I.head] = 0.8;
      let w = mul(u, k.sg * 45 * S);
      g && f.torque(w);
    }
  }
  let $ = j > 0.5 ? 1 : 0;
  (!k || k.k === 'kick') && i.mix(I.neck, qvec([0.2 + 0.22 * l(A * 1.2, 21) - 0.25 * $ * sat(l(A * 0.8, 22)), 0.4 * l(A * 0.9, 23), 0.1 * l(A, 24)]), c * 0.8);
  i.mix(I.head, qvec([0.1 + 0.2 * l(A * 1.1, 25), 0.3 * l(A * 0.8, 26), 0]), c * 0.7);
  i.K[I.neck] = lerp(i.K[I.neck], 0.65, c);
  let x = y > 0 ? 1 : 0;
  t.heave > 0.15 &&
    i.reach(x, add(i.b[I.chest].c, mul(i.fwd(I.chest), 0.2)), {
      w: t.heave * c * 0.8,
      K: 0.5,
      F: 0.6,
    });
  i.nurse(c, {
    K: 0.7,
  });
}
function settle(i, t, n, s) {
  t.sag ??= [0, 0, 0];
  t.gap ??= [0, 0, 0];
  let A = [I.footL, I.footR, I.head],
    a = [I.thighL, I.thighR, I.neck],
    p = [0.06, 0.06, 0.115];
  (t.rk = (t.rk || 0) + 1) % 6 === 1 &&
    A.forEach((c, l) => {
      let _ = i.b[c],
        u = i.groundAt(_.c, 0.2, 0.9);
      if (((t.gap[l] = u ? _.c[1] - u.y - p[l] : 0), !l)) {
        let d = i.b[0],
          f = i.groundAt(d.c, 0.2, 0.9);
        t.pg = f ? d.c[1] - f.y - 0.125 : 0;
      }
    });
  A.forEach((c, l) => {
    let _ = t.act,
      d =
        (_ && _.k && (l === 2 ? /head|push|curl|arch/.test(_.k) : _.s === l && /kick|knee|slide/.test(_.k))) || (l < 2 && t.pg > 0.035 && t.gap[l] < 0.06)
          ? -2.5
          : t.gap[l] > 0.03
            ? 1.8 * Math.min(1, 0.35 + t.gap[l] * 5)
            : -0.9;
    if (((t.sag[l] = clamp(t.sag[l] + d * n, 0, l === 2 ? 0.75 : 0.85)), t.sag[l] < 0.01)) return;
    if (l < 2) {
      let g = SIDE[l],
        v = lerp(1, 0.45, sat(t.sag[l] * 4));
      i.K[g.thigh] = Math.min(i.K[g.thigh], 1) * v;
      i.F[g.thigh] *= v;
      i.K[g.calf] = Math.min(i.K[g.calf], 1) * v;
      i.F[g.calf] *= v;
    }
    let f = a[l],
      j = PARENT[f],
      y = sub(i.b[c].c, i.b[f].p),
      b = cross(y, [0, -1, 0]),
      E = len(b);
    if (E < 0.03) return;
    let C = qrot(qconj(i.b[j].q), mul(b, (t.sag[l] * s) / E));
    i.T[f] = qmul(qvec(l === 2 ? mul(C, 0.6) : C), i.T[f]);
    l === 2 && (i.T[I.head] = qmul(qvec(mul(C, 0.4)), i.T[I.head]));
  });
}
const STIRS = {
  back: ['knee', 'head', 'sore', 'roll', 'slide', 'sore'],
  front: ['knee', 'push', 'head', 'sweep', 'roll'],
  side: ['knee', 'head', 'sore', 'roll'],
};
function nextStir(i, t, n, s, A) {
  let a = i.rng;
  t.act ??= {
    wait: a.range(0.05, 0.3),
  };
  let p = t.act;
  if (p.wait > 0) {
    if (((p.wait -= n), p.wait <= 0)) {
      let c;
      do c = A[Math.floor(a.next() * A.length)];
      while (c === t.lastAct && A.length > 1);
      t.lastAct = c;
      t.act = {
        k: c,
        t: 0,
        dur: a.range(0.55, 1.05),
        s: a.next() < 0.5 ? 0 : 1,
        amt: a.range(0.65, 1.1),
        wait: 0,
        sg: a.sign(),
      };
    }
    return null;
  }
  return (
    (p.t += n),
    p.t > p.dur
      ? ((t.act = {
          wait: a.range(0.08, 0.4),
        }),
        null)
      : ((p.e = Math.sin(Math.PI * Math.min(1, p.t / p.dur)) ** 0.8 * p.amt * s), p)
  );
}
function stir(i, t, n, s) {
  t.st = (t.st || 0) + n;
  let A = smooth(0.25, 0.75, t.st) * s,
    a = (x, S) => noise1(x, t.ph + S),
    p = i.fwd(I.chest)[1],
    c = smooth(0.25, 0.7, p),
    l = smooth(0.25, 0.7, -p),
    _ = 1 - c - l,
    u = t.st,
    d = i.b[I.chest],
    f = i.b[0],
    j = nextStir(i, t, n, A, c > 0.5 ? STIRS.back : l > 0.5 ? STIRS.front : STIRS.side),
    y = (x) => (j && j.k === x ? j.e : 0),
    b = t.asym > 0 ? 0 : 1;
  SIDE.forEach((x, S) => {
    let M = S === b ? 1 : 0,
      w = j && j.s === S ? 1 : 0,
      T = smooth(0.2, 1.3, u) * (M ? 0.62 : 0.08),
      R = w * y('knee'),
      N = w * y('slide'),
      L = clamp(0.08 + 0.95 * T + 0.55 * R - 0.3 * N + 0.05 * a(u * 0.9, S), 0.04, 1.15),
      W = c * L + l * (0.04 + 1 * R) + _ * (0.55 + 0.4 * T + 0.45 * R),
      tt = c * L * 2.08 + l * (0.08 + 1.35 * R) + _ * (0.75 + 0.5 * T + 0.5 * R),
      Q = Math.max(R, N);
    i.mix(x.thigh, qmul(qaxis([1, 0, 0], -W), qaxis([0, 0, 1], (0.09 + l * 0.5 * R) * x.s)), A * 0.85);
    i.mix(x.calf, qaxis([1, 0, 0], tt), A * 0.85);
    i.K[x.thigh] = lerp(i.K[x.thigh], 0.22 + 0.6 * Q, A);
    i.K[x.calf] = lerp(i.K[x.calf], 0.2 + 0.55 * Q, A);
    i.F[x.thigh] = 0.55 + 0.4 * Q;
    i.F[x.calf] = 0.55 + 0.35 * Q;
    i.mix(x.foot, qaxis([1, 0, 0], c * (0.1 - 0.05 * L) + l * 0.6), A * 0.6);
  });
  let E = y('push'),
    C = y('head');
  for (let x of [I.spine, I.spine1, I.chest]) {
    i.mix(x, qvec([-0.14 * E + 0.05 * c * C, 0.05 * a(u * 0.5, 12), 0.05 * a(u * 0.45, 13)]), A * 0.8);
    i.K[x] = lerp(i.K[x], 0.22 + 0.5 * E, A);
  }
  let g = qvec([c * (0.02 + 0.4 * C) - l * (0.12 + 0.35 * Math.max(C, E)) + _ * 0.15 * C, 0.5 * a(u * 0.5, 22) + 0.35 * C * (j ? j.sg : 0), 0.12 * a(u * 0.6, 23)]);
  i.mix(I.neck, g, A * 0.85);
  i.mix(I.head, g, A * 0.6);
  i.K[I.neck] = lerp(i.K[I.neck], 0.3 + 0.5 * Math.max(C, E), A);
  i.K[I.head] = lerp(i.K[I.head], 0.3 + 0.4 * C, A);
  let v = y('roll');
  if (v > 0.01 && torsoDown(i)) {
    let x = norm(sub(d.p, f.p)),
      S = j.sg * 62 * v - dot(vlerp(d.w_, f.w_, 0.5), x) * 9;
    f.torque(mul(x, S * 0.6));
    d.torque(mul(x, S * 0.4));
  }
  let k = i.sore !== undefined && /arm|fore|hand|calf|foot|toe/.test(NAMES[i.sore]),
    $ = i.sore !== undefined && !k ? (/L$/.test(NAMES[i.sore]) ? 0 : /R$/.test(NAMES[i.sore]) ? 1 : b) : b;
  SIDE.forEach((x, S) => {
    let M = smooth(0.3 + 0.25 * S, 1.1 + 0.25 * S, u) * A;
    if (M < 0.02) return;
    let w = mul(i.left(I.chest), x.s);
    if (S === $ && !l) {
      let tt = y('sore'),
        Q = i.sore !== undefined && !k ? i.b[i.sore] : i.b[I.spine1],
        Z = i.sore === I.head ? add(mul(i.left(I.head), 0.09 * x.s), mul(i.up(I.head), 0.06)) : add(mul(i.fwd(I.spine1), 0.125), mul(i.left(I.spine1), 0.03 * x.s)),
        yt = mul(i.up(I.spine1), 0.05 * tt * Math.sin(u * 9));
      i.reach(S, add(add(Q.c, Z), yt), {
        w: M * 0.9,
        K: 0.3 + 0.35 * tt,
        F: 0.5,
        palm: i.sore === I.head ? null : i.fwd(I.spine1),
      });
      return;
    }
    let T = j && j.s === S ? y('sweep') : 0,
      R = E,
      N = add(d.p, add(mul(w, 0.3 + 0.1 * l - 0.1 * R), mul(i.up(I.chest), l * (-0.02 + 0.36 * T - 0.1 * R) - (1 - l) * 0.28))),
      L = i.groundAt(N, 0.35, 0.8),
      W = L ? [N[0], L.y + 0.03, N[2]] : N;
    i.reach(S, W, {
      w: M * 0.8,
      K: 0.24 + 0.7 * Math.max(T, R),
      F: 0.5 + 0.5 * R,
      palm: L ? L.n : null,
    });
  });
}
