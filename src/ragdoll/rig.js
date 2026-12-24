import { DEG, add, clamp, cross, dot, len, mad, mul, norm, perp, qaxis, qbasis, qconj, qfromto, qmul, qrot, reject, sub } from './math.js';
export const NAMES = [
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
export const I = Object.fromEntries(NAMES.map((i, t) => [i, t]));
export const PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20];
const DG = DEG;
const MASS = {
  pelvis: 0.118,
  spine: 0.085,
  spine1: 0.09,
  chest: 0.125,
  neck: 0.018,
  head: 0.066,
  clav: 0.013,
  arm: 0.028,
  fore: 0.0165,
  hand: 0.0062,
  thigh: 0.128,
  calf: 0.0435,
  foot: 0.0115,
  toe: 0.0025,
};
const MUSCLE = {
  spine: [260, 560, 42],
  spine1: [240, 520, 38],
  chest: [220, 480, 34],
  neck: [55, 95, 6],
  head: [36, 60, 3.6],
  clav: [90, 260, 12],
  arm: [95, 135, 11],
  fore: [70, 85, 5.2],
  hand: [14, 13, 0.7],
  thigh: [270, 430, 46],
  calf: [230, 330, 26],
  foot: [150, 190, 12],
  toe: [24, 18, 0.9],
};
const stem = (i) => i.replace(/[LR]$/, '');
/** Joints of the skeleton that the recordings were made for (metres, facing +z, left hand at +x). Every body is brought to this rest pose before anything else looks at it. */
const BIND = [
  [0, 0.8952, -0],
  [0, 1.0154, -0.0016],
  [0, 1.1685, -0.0086],
  [0, 1.3212, -0.0197],
  [0, 1.5208, -0.0122],
  [0, 1.5871, 0.0081],
  [0.0728, 1.4594, -0.0236],
  [0.2104, 1.4281, -0.0254],
  [0.4161, 1.2299, -0.0192],
  [0.5876, 1.0456, 0.0809],
  [-0.0728, 1.4594, -0.0236],
  [-0.2104, 1.4281, -0.0254],
  [-0.4161, 1.2299, -0.0192],
  [-0.5876, 1.0456, 0.0809],
  [0.0884, 0.8952, -0],
  [0.1095, 0.497, 0.0163],
  [0.117, 0.1016, -0.0145],
  [0.1511, 0.0024, 0.1192],
  [-0.0884, 0.8952, 0],
  [-0.1095, 0.497, 0.0163],
  [-0.117, 0.1016, -0.0145],
  [-0.1511, 0.0024, 0.1192],
];
/** From wrist to middle knuckle, and from the first knuckle to the last, on the left hand of that skeleton. */
const HAND = [norm([0.0588, -0.0691, 0.0303]), norm([0.0014, -0.0085, -0.0647])];
/** The bone that shows which way each bone of a limb points. */
const NEXT = { clavL: 'armL', armL: 'foreL', foreL: 'handL', clavR: 'armR', armR: 'foreR', foreR: 'handR', thighL: 'calfL', calfL: 'footL', thighR: 'calfR', calfR: 'footR' };
const LIMB = ['arm', 'fore', 'thigh', 'calf'];
/** The game's people face -z with the left hand at -x; the ragdoll faces +z with it at +x. */
const turned = (v) => [-v[0], v[1], -v[2]];

/** What a rig needs to know of a body from people/crowd.js: a few points on the skin of every bone. Read it before the crowd lets go of `b.v`. */
export function skinOf(b) {
  const D = new DataView(b.v.buffer, b.v.byteOffset),
    k = b.span / 65535,
    L = NAMES.map(() => []),
    to = (i) => (i < 22 ? i : i > 27 ? I.head : i > 25 ? I.handR : i > 23 ? I.handL : -1);
  for (let i = 0; i < b.n; i++) {
    const o = i * 24,
      W = {};
    for (let j = 0; j < 4; j++) W[to(b.v[o + 20 + j])] = (W[to(b.v[o + 20 + j])] || 0) + b.v[o + 16 + j] / 255;
    for (const q in W) if (q >= 0 && W[q] > 0.42) L[q].push([0, 1, 2].map((j) => b.lo[j] + D.getUint16(o + j * 2, true) * k - b.J[q][j]));
  }
  return shapesOf(L);
}
/** From the points on the skin of each of the 22 parts, measured from its joint: those that its shape is made of. */
export function shapesOf(L) {
  return L.map((P, i) => {
    if (!LIMB.includes(stem(NAMES[i]))) return hullOf(P, null);
    const s = Math.max(1, Math.floor(P.length / 160));
    return P.filter((_, j) => j % s === 0);
  });
}

/** A rig for one person. body: { J, fing } as loaded; skin: from skinOf; wide and tall: how far the person is stretched sideways and upwards. */
export function makeRig(body, skin, { mass: t = 76, wide = 1, tall = 1 } = {}) {
  const size = (v) => [v[0] * wide, v[1] * tall, v[2] * wide],
    G = body.J.map((v) => turned(size(v))),
    fix = NAMES.map((n, i) => {
      if (NEXT[n]) return qfromto(norm(sub(G[I[NEXT[n]]], G[i])), norm(sub(BIND[I[NEXT[n]]], BIND[i])));
      const s = n === 'handL' ? 1 : n === 'handR' ? -1 : 0,
        F = s && body.fing?.[s > 0 ? 0 : 1];
      if (!F) return s ? qfromto(norm(sub(G[i], G[i - 1])), norm(sub(BIND[i], BIND[i - 1]))) : [0, 0, 0, 1];
      const f = norm(sub(turned(size(F[0])), G[i])),
        a = norm(reject(turned(F[2]), f)),
        g = [HAND[0][0] * s, HAND[0][1], HAND[0][2]],
        c = norm(reject([HAND[1][0] * s, HAND[1][1], HAND[1][2]].map((x) => x * s), g));
      return qmul(qbasis(g, c, cross(g, c)), qconj(qbasis(f, a, cross(f, a))));
    }),
    A = [G[0].slice()];
  for (let i = 1; i < 22; i++) A.push(add(A[PARENT[i]], qrot(fix[PARENT[i]], sub(G[i], G[PARENT[i]]))));
  const drop = G[I.footL][1] - A[I.footL][1];
  for (const v of A) v[1] += drop;
  const c = skin.map((P, i) => P.map((v) => qrot(fix[i], turned(size(v)))));
  let d = {
      pelvis: 'spine',
      spine: 'spine1',
      spine1: 'chest',
      chest: 'neck',
      neck: 'head',
      clavL: 'armL',
      armL: 'foreL',
      foreL: 'handL',
      clavR: 'armR',
      armR: 'foreR',
      foreR: 'handR',
      thighL: 'calfL',
      calfL: 'footL',
      footL: 'toeL',
      thighR: 'calfR',
      calfR: 'footR',
      footR: 'toeR',
    },
    f = NAMES.reduce((b, E) => b + MASS[stem(E)] || b, 0),
    j = NAMES.map((b, E) => {
      let C = stem(b),
        g = d[b],
        v = g ? sub(A[I[g]], A[E]) : b === 'head' ? [0, 0.14, 0.02] : C === 'hand' ? mul(norm(sub(A[E], A[PARENT[E]])), 0.09) : [0, -0.01, 0.05],
        k;
      if (['arm', 'fore', 'thigh', 'calf'].includes(C)) {
        let $ = norm(v),
          x = len(v),
          S = (T, R) => {
            let N = c[E].filter((L) => {
              let W = dot(L, $) / x;
              return W > T && W < R;
            })
              .map((L) => len(reject(L, $)))
              .sort((L, W) => L - W);
            return N.length ? N[Math.floor(N.length * 0.55)] : 0.045;
          },
          M = clamp(S(0.05, 0.5), 0.028, 0.085),
          w = clamp(S(0.5, 0.95), 0.024, 0.07);
        k = {
          type: 'capsule',
          a: mul($, C === 'thigh' ? 0.05 : 0.01),
          b: mul($, x - (C === 'calf' ? 0.03 : 0)),
          r0: M,
          r1: w,
        };
      } else
        C === 'clav'
          ? (k = {
              type: 'capsule',
              a: mul(v, 0.35),
              b: mul(v, 0.92),
              r0: 0.05,
              r1: 0.052,
            })
          : C === 'neck'
            ? (k = {
                type: 'capsule',
                a: [0, 0, 0],
                b: [0, 0.07, 0.015],
                r0: 0.055,
                r1: 0.055,
              })
            : C === 'toe'
              ? (k = {
                  type: 'hull',
                  pts: toeHull(c[E], A[E]),
                })
              : (k = {
                  type: 'hull',
                  pts: hullOf(c[E], C === 'foot' ? A[E] : null),
                });
      return {
        name: b,
        i: E,
        parent: PARENT[E],
        mass: (MASS[C] / f) * t,
        end: v,
        shape: k,
        muscle: MUSCLE[C] || null,
        friction: C === 'foot' || C === 'toe' ? 1.05 : C === 'hand' ? 0.7 : C === 'head' ? 0.45 : 0.46,
      };
    });
  j.forEach((b, E) => {
    E && (b.joint = jointOf(b, j, A));
  });
  const y = A[I.footL];
  return {
    parts: j,
    joint: A,
    fix,
    wide,
    tall,
    mass: t,
    height: Math.max(...c[I.head].map((v) => v[1])) + A[I.head][1],
    legLen: len(sub(A[I.thighL], A[I.calfL])) + len(sub(A[I.calfL], A[I.footL])),
    ankleH: y[1],
    hipW: Math.abs(A[I.thighL][0]),
    armLen: len(sub(A[I.armL], A[I.foreL])) + len(sub(A[I.foreL], A[I.handL])),
  };
}
const SPHERE = (() => {
  let i = [],
    n = Math.PI * (3 - Math.sqrt(5));
  for (let s = 0; s < 72; s++) {
    let A = 1 - (2 * (s + 0.5)) / 72,
      a = Math.sqrt(1 - A * A);
    i.push([Math.cos(n * s) * a, A, Math.sin(n * s) * a]);
  }
  return i;
})();
function hullOf(i, t) {
  let n = [],
    s = new Set();
  for (let A of SPHERE) {
    let a = -1e9,
      p = -1;
    i.forEach((c, l) => {
      let _ = dot(c, A);
      _ > a && ((a = _), (p = l));
    });
    p >= 0 && !s.has(p) && (s.add(p), n.push(i[p]));
  }
  if (t) {
    let A = -t[1],
      a = i.map((d) => d[0]),
      p = i.map((d) => d[2]),
      c = Math.min(...a) + 0.012,
      l = Math.max(...a) - 0.012,
      _ = Math.min(...p) + 0.012,
      u = Math.max(...p) - 0.004;
    n.push([c, A, _], [l, A, _], [c, A, u], [l, A, u]);
  }
  return n;
}
function toeHull(i, t) {
  let n = -t[1],
    s = -0.045,
    A = 0.045,
    a = 0.075;
  i.length && ((s = Math.min(...i.map((c) => c[0]))), (A = Math.max(...i.map((c) => c[0]))), (a = Math.max(...i.map((c) => c[2]))));
  let p = n + 0.045;
  return [
    [s, n, -0.012],
    [A, n, -0.012],
    [s + 0.012, n, a - 0.004],
    [A - 0.012, n, a - 0.004],
    [s, p, -0.012],
    [A, p, -0.012],
    [s + 0.015, p - 0.012, a - 0.012],
    [A - 0.015, p - 0.012, a - 0.012],
  ];
}
function jointOf(i, t, n) {
  let s = stem(i.name),
    A = i.name.endsWith('L') ? 1 : -1,
    a = norm(i.end),
    p = (l, _, u, d, f, j, y, b = 'cone') => {
      let E = norm(reject(l, a)),
        C = norm(cross(E, a)),
        g = norm(cross(a, E)),
        v = qmul(qaxis(E, ((_ + u) / 2) * DG), qaxis(g, ((d + f) / 2) * DG));
      return {
        x2: a,
        y2: C,
        x1: qrot(v, a),
        y1: qrot(v, C),
        plane: ((u - _) / 2) * DG,
        normal: ((f - d) / 2) * DG,
        tw0: j * DG,
        tw1: y * DG,
        type: b,
        flex: E,
        side: g,
        lo: _ * DG,
        hi: u * DG,
      };
    },
    c = [1, 0, 0];
  switch (s) {
    case 'spine':
      return p(c, -14, 34, -16, 16, -13, 13);
    case 'spine1':
      return p(c, -14, 30, -15, 15, -14, 14);
    case 'chest':
      return p(c, -13, 24, -14, 14, -14, 14);
    case 'neck':
      return p(c, -26, 30, -22, 22, -34, 34);
    case 'head':
      return p(c, -24, 26, -20, 20, -34, 34);
    case 'clav':
      return p([0, 1, 0], -14, 14, -16, 16, -12, 12);
    case 'arm': {
      let l = norm([0.72 * A, -0.18, 0.62]),
        _ = norm(cross([0, 1, 0], l)),
        u = norm(reject(_, a)),
        d = qfromto(a, l);
      return {
        x2: a,
        y2: u,
        x1: l,
        y1: qrot(d, u),
        plane: 98 * DG,
        normal: 98 * DG,
        tw0: -85 * DG,
        tw1: 85 * DG,
        type: 'cone',
        flex: u,
        side: cross(a, u),
        lo: -1,
        hi: 1,
      };
    }
    case 'fore': {
      let l = norm(t[i.parent].end),
        _ = norm(cross(l, a)),
        u = Math.acos(clamp(dot(l, a), -1, 1)) / DG,
        d = p(_, -u + 1, 138 - u, -3, 3, -75, 75, 'pyramid');
      return ((d.bent = u * DG), (d.hinge = _), d);
    }
    case 'hand': {
      let l = t[i.parent].end;
      return p(norm(cross(norm(l), [0, 0, 1])), -55, 60, -22, 22, -9, 9);
    }
    case 'thigh':
      return p(
        c.map((l) => -l),
        -22,
        118,
        -32,
        24,
        -38,
        38,
      );
    case 'calf': {
      let l = p(c, -6, 140, -2.5, 2.5, -14, 14, 'pyramid'),
        _ = norm(t[i.parent].end);
      return ((l.bent = Math.acos(clamp(dot(norm([0, _[1], _[2]]), norm([0, a[1], a[2]])), -1, 1))), (l.hinge = c), l);
    }
    case 'foot':
      return p(c, -24, 42, -16, 16, -16, 16);
    case 'toe':
      return p(c, -52, 18, -2, 2, -2, 2, 'pyramid');
  }
}
export function limbOf(i, t, n, s, A) {
  let a = i.joint,
    p = sub(a[n], a[t]),
    c = sub(a[s], a[n]),
    l = len(p),
    _ = len(c),
    u = norm(p),
    d = norm(c),
    f = norm(reject(A || cross(u, d), u)),
    j = norm(reject(A || cross(u, d), d));
  return {
    L1: l,
    L2: _,
    u0: u,
    f0: d,
    qu0: qconj(qbasis(u, f, cross(u, f))),
    qf0: qconj(qbasis(d, j, cross(d, j))),
  };
}
export function solveLimb(i, t, n, s, A = 0.985) {
  let a = sub(n, t),
    p = len(a),
    c = norm(a, [0, -1, 0]),
    l = (i.L1 + i.L2) * A;
  p = clamp(p, Math.abs(i.L1 - i.L2) + 0.06, l);
  let _ = clamp((i.L1 * i.L1 + p * p - i.L2 * i.L2) / (2 * i.L1 * p), -1, 1),
    u = Math.sqrt(1 - _ * _),
    d = reject(s, c);
  d = len(d) < 0.001 ? perp(c) : norm(d);
  let f = add(mul(c, _), mul(d, u)),
    j = mad(t, f, i.L1),
    y = mad(t, c, p),
    b = norm(sub(y, j)),
    E = norm(cross(c, d)),
    C = mul(E, -1),
    g = qmul(qbasis(f, C, cross(f, C)), i.qu0),
    v = qmul(qbasis(b, C, cross(b, C)), i.qf0);
  return {
    qu: g,
    qf: v,
    E: j,
    W: y,
    ext: len(a) / (i.L1 + i.L2),
  };
}
export const BONES = 22;
export const SIDE = [
  {
    s: 1,
    clav: I.clavL,
    arm: I.armL,
    fore: I.foreL,
    hand: I.handL,
    thigh: I.thighL,
    calf: I.calfL,
    foot: I.footL,
    toe: I.toeL,
  },
  {
    s: -1,
    clav: I.clavR,
    arm: I.armR,
    fore: I.foreR,
    hand: I.handR,
    thigh: I.thighR,
    calf: I.calfR,
    foot: I.footR,
    toe: I.toeR,
  },
];
export const TRUNK = [I.pelvis, I.spine, I.spine1, I.chest];
