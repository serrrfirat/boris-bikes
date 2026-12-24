import { I, NAMES, PARENT, SIDE } from './rig.js';
import {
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
  qmul,
  qrot,
  qvec,
  qyaw,
  reject,
  sat,
  smooth,
  sub,
  vdamp,
  vlerp,
  wrap,
  yawOf,
} from './math.js';
import { startFall } from './fall.js';
const SITES = {};
const site = (i, t, n, s, A, a) => {
  SITES[i] = {
    id: i,
    label: t,
    part: I[n],
    o: s,
    n: norm(A),
    zone: a,
    s: 0,
  };
};
const sitePair = (i, t, n, s, A, a) => {
  for (let [p, c, l] of [
    ['L', 1, 'Left'],
    ['R', -1, 'Right'],
  ])
    SITES[i + p] = {
      id: i + p,
      label: t.includes('%') ? t.replace('%', l.toLowerCase()) : l + ' ' + t,
      part: I[n + p] ?? I[n],
      o: [s[0] * c, s[1], s[2]],
      n: norm([A[0] * c, A[1], A[2]]),
      zone: a,
      s: c,
    };
};
site('face', 'Face', 'head', [0, 0.05, 0.02], [0, 0, 1], 'face');
site('nape', 'Back of the head', 'head', [0, 0.08, -0.03], [0, 0, -1], 'skull');
sitePair('ear', 'ear', 'head', [0, 0.07, -0.01], [1, 0, 0], 'ear');
site('crown', 'Top of the head', 'head', [0, 0.08, 0], [0, 1, 0], 'crown');
site('throat', 'Throat', 'neck', [0, 0.03, 0], [0, 0, 1], 'throat');
site('neck', 'Back of the neck', 'neck', [0, 0.03, 0], [0, 0, -1], 'neck');
site('chest', 'Chest', 'chest', [0, 0.06, 0], [0, 0, 1], 'chest');
site('back', 'Between the shoulder blades', 'chest', [0, 0.06, 0], [0, 0, -1], 'back');
sitePair('shoulder', 'shoulder', 'clav', [0.13, -0.03, 0], [0, 0, 1], 'shoulder');
sitePair('blade', 'shoulder blade', 'clav', [0.11, -0.06, 0], [0, 0, -1], 'shoulder');
sitePair('delt', 'Side of the % shoulder', 'arm', [0.02, -0.03, 0], [1, 0.35, 0], 'shoulder');
site('gut', 'Stomach', 'spine1', [0, 0.03, 0], [0, 0, 1], 'gut');
sitePair('ribs', 'ribs', 'spine1', [0, 0.09, 0], [1, 0, 0], 'ribs');
sitePair('kidney', 'Lower back, %', 'spine', [0.065, 0.08, 0], [0, 0, -1], 'kidney');
site('groin', 'Groin', 'pelvis', [0, -0.07, 0], [0, -0.25, 1], 'groin');
site('tail', 'Backside', 'pelvis', [0.03, -0.06, 0], [0, 0, -1], 'tail');
sitePair('hip', 'hip', 'pelvis', [0, 0.01, 0], [1, 0, 0], 'hip');
sitePair('upper', 'upper arm', 'arm', [0.11, -0.105, 0], [0.6, 0.6, 0.35], 'arm');
sitePair('elbow', 'elbow', 'fore', [0, 0, 0], [0.5, 0.1, -0.9], 'elbow');
sitePair('fore', 'forearm', 'fore', [0.09, -0.095, 0.05], [0.5, 0.5, 0.7], 'fore');
sitePair('hand', 'hand', 'hand', [0.035, -0.05, 0.03], [0.3, 0.3, 1], 'hand');
sitePair('thigh', 'thigh', 'thigh', [0.01, -0.2, 0], [0, 0, 1], 'thigh');
sitePair('dead', 'Outside of the % thigh', 'thigh', [0.01, -0.22, 0], [1, 0, 0], 'thigh');
sitePair('ham', 'Back of the % thigh', 'thigh', [0.01, -0.22, 0], [0, 0, -1], 'ham');
sitePair('knee', 'knee', 'calf', [0, -0.005, 0], [0, 0, 1], 'knee');
sitePair('kneeback', 'Back of the % knee', 'calf', [0, -0.03, 0], [0, 0, -1], 'kneeback');
sitePair('kneeside', 'Side of the % knee', 'calf', [0, -0.01, 0], [1, 0, 0], 'kneeside');
sitePair('shin', 'shin', 'calf', [0, -0.2, 0], [0, 0, 1], 'shin');
sitePair('calf', 'calf', 'calf', [0, -0.15, -0.01], [0, 0, -1], 'calf');
sitePair('foot', 'foot', 'foot', [0.02, -0.05, 0.07], [0, 1, 0.2], 'foot');
sitePair('ankle', 'ankle', 'foot', [0, -0.02, 0], [1, 0, 0], 'ankle');
export function siteOn(i, t) {
  let n = SITES[t],
    s = i.b[n.part].read(),
    A = qrot(s.q, n.n),
    a = add(s.p, qrot(s.q, n.o)),
    p = (i._own ??= new Set(i.b.map((l) => l.idx)));
  p.delete(s.idx);
  let c = i.w.ray(mad(a, A, 0.4), mul(A, -1), 0.6, 4, p);
  return (
    p.add(s.idx),
    {
      part: n.part,
      p: c && c.body === s ? c.p : mad(a, A, 0.05),
      n: A,
      site: n,
    }
  );
}
export function siteAt(i, t, n, s) {
  let A = i.b[t],
    a = qconj(A.q),
    p = NAMES[t],
    c = qrot(a, sub(n, A.p)),
    l = qrot(a, mul(s, -1)),
    _ = null;
  for (let u in SITES) {
    let d = SITES[u];
    if (!(d.part === t || (t === I.spine && d.part === I.spine1 && d.zone === 'gut') || (t === I.toeL && d.part === I.footL) || (t === I.toeR && d.part === I.footR))) continue;
    let j = len(sub(mad(d.o, d.n, 0.07), c)) * 3.2 - dot(d.n, l) * 1;
    (!_ || j < _.e) &&
      (_ = {
        e: j,
        s: d,
      });
  }
  if (!_) return p === 'chest' ? SITES.chest : SITES.gut;
  if (t === I.chest) {
    let u = c[0];
    if (Math.abs(u) > 0.1 && Math.abs(l[2]) > 0.5) return SITES[(l[2] > 0 ? 'shoulder' : 'blade') + (u > 0 ? 'L' : 'R')];
    if (Math.abs(l[0]) > 0.75) return SITES[(c[1] > 0.1 ? 'delt' : 'ribs') + (l[0] > 0 ? 'L' : 'R')];
  }
  return t === I.spine && Math.abs(l[0]) > 0.75 ? SITES['ribs' + (l[0] > 0 ? 'L' : 'R')] : t === I.spine1 && l[2] < -0.6 ? SITES['kidney' + (c[0] > 0 ? 'L' : 'R')] : _.s;
}
const COUNT = 22;
export const KIND = {
  punch: {
    v: 7.5,
    dur: 0.045,
    ref: 26,
    pain: 1,
    J: 26,
  },
  kick: {
    v: 8.5,
    dur: 0.07,
    ref: 46,
    pain: 1.1,
    J: 52,
  },
  bat: {
    v: 12,
    dur: 0.03,
    ref: 32,
    pain: 1.4,
    J: 38,
  },
  stomp: {
    v: 5,
    dur: 0.09,
    ref: 46,
    pain: 1.2,
    J: 55,
  },
  push: {
    v: 3.4,
    dur: 0.2,
    ref: 120,
    pain: 0.12,
    J: 110,
  },
  slap: {
    v: 7,
    dur: 0.03,
    ref: 9,
    pain: 0.7,
    J: 8,
  },
  shot: {
    v: 60,
    dur: 0.012,
    ref: 26,
    pain: 1,
    J: 26,
  },
  bump: {
    v: 9,
    dur: 0.05,
    ref: 60,
    pain: 0.7,
    J: 0,
  },
};
const REACT = {
  face: {
    easy: 1.8,
    hands: 2,
    pitch: 0.34,
    sink: 0.05,
    head: [0.35, 0.5, 0.1],
    hold: 1.5,
    daze: 0.34,
    blind: 1,
    back: 0.5,
  },
  skull: {
    easy: 1.8,
    hands: 1,
    pitch: 0.42,
    sink: 0.07,
    head: [0.5, 0.15, 0.1],
    hold: 1.3,
    daze: 0.4,
    turn: 1,
    shrug: 1,
  },
  ear: {
    easy: 1.8,
    hands: 1,
    pitch: 0.2,
    roll: -0.2,
    sink: 0.05,
    head: [0.25, 0.1, 0.45],
    hold: 1.5,
    daze: 0.42,
    shrug: 0.6,
  },
  crown: {
    hands: 2,
    pitch: 0.4,
    sink: 0.13,
    head: [0.55, 0, 0],
    hold: 1.2,
    daze: 0.34,
    shrug: 1,
  },
  throat: {
    easy: 1.8,
    hands: 2,
    pitch: 0.38,
    sink: 0.05,
    head: [0.3, 0.2, 0],
    hold: 2.6,
    cough: 1,
    wind: 0.5,
    back: 0.4,
  },
  neck: {
    easy: 1.6,
    hands: 1,
    pitch: 0.25,
    sink: 0.05,
    head: [-0.25, 0.3, 0.2],
    hold: 1.4,
    turn: 1,
    daze: 0.2,
    shrug: 1,
  },
  chest: {
    hands: 1,
    pitch: 0.24,
    sink: 0.03,
    head: [0.2, 0, 0],
    hold: 1.1,
    wind: 0.35,
    round: 0.5,
    back: 0.3,
  },
  back: {
    hands: 0,
    pitch: -0.26,
    sink: 0.02,
    head: [-0.35, 0, 0],
    hold: 0.8,
    turn: 1,
    pinch: 1,
  },
  shoulder: {
    hands: 1,
    cross: 1,
    pitch: 0.12,
    roll: 0.16,
    twist: 0.38,
    sink: 0.02,
    head: [0.15, -0.35, 0.1],
    hold: 1.5,
    arm: 0.6,
    tuck: 0.6,
  },
  gut: {
    hands: 2,
    pitch: 0.98,
    sink: 0.13,
    head: [0.1, 0, 0],
    hold: 1.9,
    wind: 0.8,
    kneel: 1.05,
    back: 0.4,
  },
  ribs: {
    hands: 1,
    cross: 1,
    pitch: 0.26,
    roll: 0.36,
    twist: 0.12,
    sink: 0.06,
    head: [0.25, 0.1, -0.1],
    hold: 1.8,
    clamp: 1,
    wind: 0.35,
  },
  kidney: {
    hands: 1,
    pitch: -0.34,
    roll: 0.2,
    twist: 0.2,
    sink: 0.07,
    head: [-0.4, 0, 0],
    hold: 1.7,
    turn: 0.8,
    limp: 0.15,
    kneel: 1.35,
  },
  groin: {
    hands: 2,
    pitch: 0.85,
    sink: 0.17,
    head: [0.15, 0, 0],
    hold: 2.6,
    knock: 1,
    kneel: 0.95,
    wind: 0.4,
  },
  tail: {
    hands: 1,
    pitch: -0.18,
    sink: 0,
    head: [-0.15, 0, 0],
    hold: 0.9,
    turn: 1,
  },
  hip: {
    hands: 1,
    pitch: 0.12,
    roll: 0.3,
    sink: 0.05,
    head: [0.25, -0.2, 0],
    hold: 1.6,
    limp: 0.4,
  },
  arm: {
    hands: 1,
    cross: 1,
    pitch: 0.12,
    roll: 0.12,
    twist: 0.26,
    head: [0.3, -0.45, 0],
    hold: 1.6,
    arm: 0.85,
    tuck: 0.8,
  },
  elbow: {
    hands: 1,
    cross: 1,
    pitch: 0.2,
    roll: 0.08,
    twist: 0.12,
    head: [0.4, -0.4, 0],
    hold: 1.9,
    arm: 0.9,
    tuck: 1,
  },
  fore: {
    hands: 1,
    cross: 1,
    pitch: 0.2,
    twist: 0.12,
    head: [0.45, -0.35, 0],
    hold: 1.6,
    arm: 0.8,
    tuck: 1,
  },
  hand: {
    hands: 1,
    cross: 1,
    pitch: 0.24,
    sink: 0.03,
    head: [0.5, -0.3, 0],
    hold: 1.8,
    arm: 0.35,
    tuck: 1,
    shake: 1,
  },
  thigh: {
    hands: 1,
    pitch: 0.42,
    roll: 0.12,
    sink: 0.09,
    head: [0.4, -0.2, 0],
    hold: 1.8,
    leg: 'give',
    limp: 0.55,
  },
  ham: {
    easy: 1.5,
    hands: 1,
    pitch: 0.12,
    roll: 0.1,
    twist: 0.3,
    sink: 0.07,
    head: [0.1, -0.4, 0],
    hold: 1.5,
    leg: 'give',
    limp: 0.4,
    turn: 0.6,
  },
  knee: {
    hands: 2,
    pitch: 0.62,
    roll: 0.06,
    sink: 0.07,
    head: [0.35, -0.1, 0],
    hold: 2,
    leg: 'lift',
    up: [1.25, 1.35],
    limp: 0.7,
  },
  kneeback: {
    easy: 2.2,
    hands: 0,
    pitch: 0.2,
    sink: 0.05,
    head: [-0.1, 0, 0],
    hold: 0.9,
    leg: 'give',
    kneel: 0.62,
    limp: 0.25,
    turn: 0.6,
  },
  kneeside: {
    hands: 1,
    pitch: 0.45,
    roll: 0.1,
    sink: 0.08,
    head: [0.35, -0.2, 0],
    hold: 1.9,
    leg: 'give',
    limp: 0.75,
  },
  shin: {
    hands: 2,
    pitch: 0.62,
    sink: 0.05,
    head: [0.35, -0.1, 0],
    hold: 1.6,
    leg: 'lift',
    up: [1.5, 1.75],
    limp: 0.45,
  },
  calf: {
    hands: 1,
    pitch: 0.42,
    twist: 0.2,
    sink: 0.06,
    head: [0.3, -0.3, 0],
    hold: 1.3,
    leg: 'lift',
    up: [1, 1.7],
    limp: 0.4,
  },
  foot: {
    hands: 1,
    pitch: 0.6,
    sink: 0.04,
    head: [0.4, -0.1, 0],
    hold: 1.5,
    leg: 'lift',
    up: [1.55, 1.6],
    limp: 0.5,
  },
  ankle: {
    hands: 1,
    pitch: 0.6,
    roll: 0.05,
    sink: 0.05,
    head: [0.35, -0.2, 0],
    hold: 1.4,
    leg: 'lift',
    up: [1.35, 1.75],
    limp: 0.55,
  },
};
const LEG = /thigh|calf|foot|toe/;
const ARM = /arm|fore|hand/;
const sideOf = (i) => {
  let t = NAMES[i];
  return t.endsWith('L') ? 0 : t.endsWith('R') ? 1 : -1;
};
export function strike(i, t, n, s, { kind: A = 'punch', J: a, power: p = 1, from: c } = {}) {
  let l = KIND[A] || KIND.punch;
  a = (a ?? l.J) * (a === undefined ? p : 1);
  s = norm(s);
  i.activate(A);
  let _ = siteAt(i, t, n, s),
    u = sat(a / l.ref),
    d = t === I.clavL || t === I.clavR ? I.chest : t === I.toeL ? I.footL : t === I.toeR ? I.footR : t,
    f = i.b[d];
  i.pulses.push({
    i: d,
    off: qrot(qconj(f.q), sub(n, f.p)),
    dir: s,
    J: a,
    v: l.v * (0.75 + 0.25 * Math.min(1.6, a / l.ref)),
    dur: l.dur * i.rng.range(0.9, 1.15),
    t: 0,
  });
  let j = A === 'push';
  if ((shockAt(i, t, (j ? 0.25 : 0.35) + (j ? 0.4 : 0.65) * u), !j && A !== 'shot' && A !== 'slap')) {
    let y = cross(sub(n, i.com), s)[1],
      b = LEG.test(NAMES[t]);
    i.recoil = {
      dir: norm([s[0], 0, s[2]], s),
      J: a * (b ? 0.12 : A === 'punch' ? 1.05 : 0.6),
      t: 0,
      dur: 0.13,
      tw: b ? 0 : clamp(y * 6, -1.6, 1.6) * Math.min(1.5, a / l.ref),
    };
    i.rattle = Math.min(1, i.rattle + (b ? 0.2 : 0.35) * u);
  }
  if (_.zone === 'crown' && !j)
    for (let y of [1, -1])
      i.pulses.push({
        i: I.head,
        off: [0, 0.08, 0.1 * y],
        dir: [0, -y, 0],
        J: 2.4 * u,
        v: 9,
        dur: 0.05,
        t: 0,
      });
  if (i.mode === 'balance' && i.modeT < 0.02 && Math.hypot(i.vel[0], i.vel[2]) > 0.9) {
    let y = LEG.test(NAMES[t]),
      b = (a / l.ref) * (j ? 1 : l.pain);
    i.rng.next() < (y ? 0.75 : 1.35) - 0.55 * b && (i.bal.grace = 0.85);
  }
  return (react(i, _, t, n, s, (a / l.ref) * ((j && REACT[_.zone].easy) || 1), A, c), _);
}
function shockAt(i, t, n) {
  let s = i.shock;
  s[t] = Math.max(s[t], n);
  let A = PARENT[t];
  A >= 0 && (s[A] = Math.max(s[A], 0.65 * n));
  for (let a = 0; a < COUNT; a++) PARENT[a] === t && (s[a] = Math.max(s[a], 0.6 * n));
}
export function react(i, t, n, s, A, a, p = 'bump', c) {
  let l = KIND[p] || KIND.bump,
    _ = REACT[t.zone],
    u = i.rng,
    d = i.b[n],
    f = a * l.pain,
    j = i.tender[t.id] || 0,
    y = i.rx.length ? 0.12 * Math.min(3, i.rx.length) : 0;
  a = Math.min(1.8, a * (1 + 0.3 * j + y));
  i.tender[t.id] = Math.min(3, j + sat(f));
  for (let v of i.rx) v.t += 0.35;
  let b = t.s ? (t.s > 0 ? 0 : 1) : -1,
    E = yawOf(i.b[0].q),
    C = {
      site: t,
      z: t.zone,
      D: _,
      i: n,
      k: b,
      s: t.s,
      off: qrot(qconj(d.q), sub(s, d.p)),
      nl: qrot(qconj(d.q), mul(A, -1)),
      dir: A,
      amt: a,
      pain: Math.min(1.7, f * (1 + 0.3 * j)),
      kind: p,
      t: 0,
      lag: u.range(0.07, 0.15),
      rise: u.range(0.12, 0.2),
      hold: _.hold * (0.45 + 0.65 * Math.min(a * Math.min(1, l.pain * 2.5), 1.5)) * u.range(0.75, 1.3),
      fade: u.range(0.35, 0.7) * (/face|skull|ear|crown|neck/.test(t.zone) ? 1.6 : 1),
      a: u.range(0.8, 1.2),
      b: u.range(-1, 1),
      hand: u.next() < 0.72 ? 0 : 1,
      lead: u.next() < 0.5 ? 0 : 1,
      n: j,
      src: c || mad(mad(s, A, -1.6), [0, 1, 0], 1.55 - s[1]),
      front: qrot(qyaw(-E), A)[2] < 0,
      ph: u.next() * 6,
      off2: u.range(0.45, 0.8),
    };
  if (
    (i.rx.push(C),
    i.rx.length > 4 && i.rx.shift(),
    i.rxN++,
    (i.flinch = {
      t: 0,
      t0: i.t,
      dir: A,
      amt: clamp(0.25 + 0.7 * f, 0.2, 1.2),
      part: n,
      kind: p,
    }),
    (i.pain = Math.min(1, i.pain + 0.3 * f)),
    (i.alarm = 1),
    (i.sore = n),
    (i.soreE = Math.max(i.soreE || 0, 5 * f)),
    (i.soreOff = C.off),
    _.wind && (i.wind = Math.max(i.wind, _.wind * smooth(0.35, 1.3, f + (p === 'push' ? 0.25 * a : 0)))),
    p !== 'push' &&
      p !== 'shot' &&
      !i.dead &&
      (i.foe = {
        src: C.src,
        t: i.t,
        n: (i.foe && i.t - i.foe.t < 5 ? i.foe.n : 0) + 1,
      }),
    _.daze &&
      p !== 'shot' &&
      ((i.daze = Math.min(1.6, i.daze + _.daze * f * (p === 'bat' ? 1.5 : 1))), i.daze > u.range(0.85, 1.15) && f > 0.6 && knockOut(i, u.range(1.6, 3.2) + i.daze)),
    t.zone === 'crown' && p !== 'push')
  ) {
    let v = sat(a);
    i.numb[0] = Math.max(i.numb[0], 0.62 * v);
    i.numb[1] = Math.max(i.numb[1], 0.55 * v);
  }
  let g = i.bal;
  if (i.mode === 'balance' && g && !i.dead) {
    if (!LEG.test(NAMES[n])) {
      let v = cross(sub(s, i.com), A)[1],
        k = clamp(v * 4.2 * Math.min(1.4, a), -0.85, 0.85);
      Math.abs(k) > 0.12 && (g.yawT = i.yaw + k);
    }
    if (b >= 0 && LEG.test(NAMES[n])) {
      let v = g.feet[b],
        k = v.load;
      C.load = k;
      i.numb[b] = Math.max(i.numb[b], _.leg === 'give' ? Math.min(1.3, 0.35 + (p === 'push' ? 0.6 : 0.95) * a) : 0.25 * a);
      ((n !== I.thighL && n !== I.thighR) || a > 0.8) && (i.slip[b] = t.zone === 'kneeside' || t.zone === 'thigh' ? 0 : 0.1 + 0.1 * sat(a));
      _.kneel &&
        a * (0.55 + 0.6 * k) > _.kneel * u.range(0.85, 1.15) &&
        (g.kneelAsk = {
          k: b,
          hold: u.range(0.25, 0.8) * (0.6 + a),
        });
      /ankle|calf/.test(t.zone) && a > 1.05 && k > 0.35 && ((v.st = 'air'), (i.numb[b] = 1));
    } else
      _.kneel &&
        f > _.kneel * u.range(0.85, 1.2) &&
        (g.kneelAsk = {
          k: b >= 0 ? b : C.lead,
          hold: u.range(0.7, 1.8) * (0.5 + 0.6 * f),
          both: f > _.kneel * 1.35,
        });
    Math.hypot(i.vel[0], i.vel[2]) > 2.2 && /shin|ankle|foot|calf|knee/.test(t.zone) && a > 0.35 && b >= 0 && (g.stub = b);
  }
  i.mode === 'getup' && a > 0.45 && startFall(i, 'lost');
}
export function knockOut(i, t = 2.5) {
  i.dead || ((i.dead = true), (i.out = t), (i.deadT = i.t), (i.how = 'ko'), (i.daze = 0));
}
export function press(i, t, n, s, { sec: A = 1e9 } = {}) {
  i.activate('press');
  let a = i.b[t],
    p = {
      i: t,
      off: qrot(qconj(a.q), sub(n, a.p)),
      F: s.slice(),
      left: A,
      set(c) {
        this.F = c.slice();
      },
      stop() {
        this.left = 0;
      },
    };
  return ((p.site = siteAt(i, t, n, norm(s))), i.presses.push(p), (i.alarm = 1), p);
}
export function applyHits(i, t) {
  let n = [0, 0, 0],
    s = 0,
    A = 0;
  for (let c of i.pulses) {
    let l = i.b[c.i],
      _ = add(l.p, qrot(l.q, c.off));
    c.t += t;
    let u = dot(add(l.v, cross(l.w_, sub(_, l.c))), c.dir),
      d = ((c.J * Math.PI) / 2 / c.dur) * Math.sin(Math.PI * sat((c.t - t / 2) / c.dur)),
      f = ((l.mass * Math.max(0, c.v - u)) / t) * 0.6;
    l.force(mul(c.dir, Math.min(d, f)), _);
  }
  i.pulses = i.pulses.filter((c) => c.t < c.dur);
  for (let c of i.presses) {
    let l = i.b[c.i],
      _ = add(l.p, qrot(l.q, c.off));
    c.left -= t;
    l.force(c.F, _);
    n = add(n, c.F);
    let u = len(c.F);
    s += _[1] * u;
    A += u;
    c.at = _;
  }
  i.presses = i.presses.filter((c) => c.left > 0);
  let a = i.held;
  if (a && a.f) {
    n = add(n, a.f);
    let c = len(a.f);
    s += a.now[1] * c;
    A += c;
  }
  i.ext = n;
  i.extY = A > 1 ? s / A : (i.extY ?? 1.2);
  let p = len(n) > len(i.extS);
  i.extS = vdamp(i.extS, n, p ? 4.2 : 5.5, t);
  for (let c in i.tender) {
    i.tender[c] -= t * 0.28;
    i.tender[c] <= 0 && delete i.tender[c];
  }
  for (let c = 0; c < 2; c++) i.slip[c] = Math.max(0, i.slip[c] - t);
  (i.slip[0] > 0 || i.slip[1] > 0) &&
    (i.fric = (c) => {
      let l = c === I.footL || c === I.toeL ? 0 : c === I.footR || c === I.toeR ? 1 : -1;
      return l >= 0 && i.slip[l] > 0 ? 0.22 : 1;
    });
  for (let c = 0; c < 2; c++) i.numb[c] = Math.max(0, i.numb[c] - t * (i.numb[c] > 0.5 ? 2.6 : 1.1));
  i.daze = Math.max(0, i.daze - t * 0.16);
  for (let c of i.rx) {
    c.t += t;
    c.e = envelope(c);
  }
  i.rx = i.rx.filter((c) => c.t < c.lag + c.rise + c.hold + c.fade + (c.D.limp ? 2.2 : 0));
  i.out > 0 && i.dead && ((i.out -= t), i.out <= 0 && ((i.dead = false), (i.out = 0), (i.pain = Math.max(i.pain, 0.6)), (i.daze = 0.3), i.gs && (i.gs.still = 0)));
}
const envelope = (i) => {
  let t = i.t - i.lag;
  return t <= 0 ? 0 : smooth(0, i.rise, t) * (1 - smooth(i.hold, i.hold + i.fade, t - i.rise)) * i.a;
};
const ache = (i) => {
  let t = Math.max(0, i.t - i.lag - i.rise),
    n = sat(t / i.hold);
  return (1 + 0.3 * Math.exp(-t * 3.2)) * (1 - 0.42 * n * n) + 0.13 * noise1(i.t * 1.7, i.ph + 3) * smooth(0.3, 0.8, t);
};
export const stillReacting = (i) => i.rx.some((t) => t.t < t.lag + t.rise + t.hold + t.fade * 0.6) || i.presses.length > 0 || len(i.extS) > 25;
export function posture(i, t, n, { fw: s, lf: A, u: a }) {
  let p = {
    arms: i.held && LEG.test(NAMES[i.held.i]) ? 0.62 : t.feet.some((_) => _.st === 'up') && !i.rx.some((_) => _.e > 0.4) ? 0.35 : 0,
    pitch: 0,
    roll: 0,
    twist: 0,
    sink: 0,
    ex: [0, 0],
    f: [0, 0],
    limp: [0, 0],
    knock: 0,
  };
  if (i.dead) return p;
  for (let _ of i.rx) {
    let u = _.D,
      d = Math.min(1.35, _.kind === 'push' ? _.amt * 0.42 : _.amt) * _.e * ache(_),
      f = _.s || 0,
      j = d * (1 - 0.45 * smooth(0.5, 0.95, a)),
      y = u.pitch;
    if (!_.turned && _.t > _.lag + 0.5 + 0.25 * _.b * _.b && a < 0.4 && !i.held && !t.kn && !t.shift && (u.turn || (!_.front && _.z !== 'kneeback' && _.amt > 0.4))) {
      _.turned = true;
      let b = sub(_.src, i.com);
      t.yawT = i.yaw + clamp(wrap(Math.atan2(b[0], b[2]) - i.yaw) * (u.turn || 0.7), -1.35, 1.35);
      t.slowTurn = i.t;
    }
    if (
      ((_.z === 'gut' || _.z === 'chest' || _.z === 'groin') && (y = _.front ? y : -0.2),
      (p.pitch += y * j),
      (p.roll += 0.09 * noise1(_.t * 1.1, _.ph + 7) * j),
      (p.roll += -(u.roll || 0) * f * j),
      (p.twist += (u.twist || 0) * f * j * (_.front ? 1 : -1)),
      (p.sink += (u.sink || 0) * j),
      u.knock && (p.knock = Math.max(p.knock, j)),
      u.cough)
    ) {
      let b = Math.max(0, Math.sin(_.t * 8.5 + _.ph)) ** 3 * _.e;
      p.pitch += 0.16 * b;
    }
    if (u.limp && _.k >= 0) {
      let b = _.t > _.lag ? 1 - smooth(_.hold, _.hold + _.fade + 2.2, _.t - _.lag - _.rise) : 0;
      p.limp[_.k] = Math.max(p.limp[_.k], u.limp * Math.min(1, _.amt * (_.kind === 'push' ? 0.4 : 1)) * b);
    }
    u.back && _.front && _.kind !== 'push' && ((p.ex[0] -= _.dir[0] * 0.07 * d * u.back), (p.ex[1] -= _.dir[2] * 0.07 * d * u.back));
  }
  for (let _ = 0; _ < 2; _++)
    if (p.limp[_] > 0) {
      let u = 0.15 * p.limp[_] * SIDE[_].s;
      p.ex[0] += A[0] * u;
      p.ex[1] += A[2] * u;
      p.roll += 0.12 * p.limp[_] * SIDE[_].s;
      p.sink += 0.02 * p.limp[_];
    }
  for (let _ = 0; _ < 2; _++) {
    let u = sat(i.numb[_] * 1.2 - 0.35);
    u > 0 && ((p.sink += 0.17 * u), (p.roll -= 0.24 * u * SIDE[_].s));
  }
  if (i.daze > 0.15) {
    let _ = Math.min(1, i.daze);
    p.ex[0] += noise1(i.t * 0.9, t.noise + 61) * 0.2 * _;
    p.ex[1] += noise1(i.t * 0.8, t.noise + 71) * 0.2 * _;
    p.sink += 0.05 * _;
    p.pitch += 0.12 * _;
    p.roll += noise1(i.t * 0.7, t.noise + 81) * 0.2 * _;
  }
  let c = [i.extS[0], 0, i.extS[2]],
    l = len(c);
  if (l > 4) {
    let _ = clamp(i.extY - t.gy, 0.1, 1.7),
      u = Math.min((l * _) / (i.rig.mass * i.w.g), 0.23 * Math.min(1.1, i.opt.skill)),
      d = mul(c, 1 / l),
      f = headHeld(i),
      j = 1 - 0.6 * smooth(0.5, 0.95, a);
    p.f = [d[0] * u * (1 - f) * j, d[2] * u * (1 - f) * j];
    let y = clamp(u * 1.7, 0, 0.42) * (1 - f),
      b = 1 - 0.65 * smooth(0.35, 0.9, a);
    p.pitch -= dot(d, s) * y * b * (dot(d, s) > 0 ? 0.6 : 1);
    p.roll += dot(d, A) * y * 0.8 * b;
    p.sink += 0.35 * u;
  }
  return ((p.pitch = clamp(p.pitch, -0.5, 1.12)), (p.roll = clamp(p.roll, -0.6, 0.6)), (p.twist = clamp(p.twist, -0.7, 0.7)), (p.sink = clamp(p.sink, 0, 0.3)), p);
}
const headHeld = (i) => {
  let t = i.held;
  return t && /face|skull|ear|crown|throat|neck/.test(t.site?.zone || '') ? 0.75 : 0;
};
function handTo(i, t, n, s, A, { K: a = 0.95, F: p = 1, lift: c = 0.03, early: l = 0, away: _ = 0 } = {}) {
  let u = SIDE[t],
    d = i.left(I.chest),
    f = i.b[u.hand],
    j = norm(reject(sub(n, i.b[u.fore].p), s), mul(d, -u.s)),
    y = dot(sub(n, i.b[I.chest].p), d) * u.s,
    b = dot(sub(n, i.b[u.arm].p), i.up(I.chest)),
    E = smooth(0.1, -0.5, dot(s, i.fwd(I.chest))),
    C = mad(mad(n, s, c), j, -0.075);
  if ((E > 0.05 && (C = mad(C, d, u.s * 0.2 * E * l)), _ > 0)) {
    let Q = _ * Math.max(smooth(-0.2, 0.05, b), E);
    C = vlerp(C, add(i.b[u.arm].p, qrot(i.cq, [0.02 * u.s, -0.3, 0.27])), Q);
    s = norm(vlerp(s, qrot(i.cq, [-u.s, 0, 0.2]), Q), s);
  }
  let g = smooth(-0.05, 0.09, b),
    v = (1 - g) * smooth(0.15, 0.45, E),
    k = (1 - g - v) * smooth(0.06, -0.12, y),
    $ = 1 - g - v - k,
    x = [
      [0.85 * u.s, -0.45, 0.35 - 0.5 * E],
      [0.9 * u.s, 0.1, -0.7],
      [0.45 * u.s, -0.65, 0.6],
      [0.8 * u.s, -0.5, -0.3],
    ],
    S = [g, v, k, $],
    M = [0, 0, 0];
  for (let Q = 0; Q < 4; Q++) M = mad(M, x[Q], S[Q]);
  let w = i.elb[t];
  M = w.t > i.t - 0.1 ? vdamp(w.p, M, 14, i.w.dt) : M;
  w.p = M;
  w.t = i.t;
  let T = qrot(i.cq, M),
    R = i.reach(t, C, {
      w: A,
      ext: 0.985,
      K: a,
      D: 1,
      F: p,
      palm: s,
      fingers: j,
      pole: T,
    }),
    N = sub(C, f.p),
    L = limit(mad(mul(N, 520 * p), sub(f.v, i.b[I.chest].v), -9), 46 * p * i.tone),
    W = smooth(0.4, 0.18, len(N)),
    tt = A * A * W;
  return ((i.elb[t].on = A * W), f.force(mul(L, tt)), i.b[I.chest].force(mul(L, -tt)), R);
}
export function nurseReactions(i, t, n, { u: s, out: A }) {
  if (i.dead) return;
  let a = [0, 0],
    p = 1 - 0.75 * smooth(0.55, 0.95, s);
  for (let c = i.rx.length - 1; c >= 0; c--) {
    let l = i.rx[c],
      _ = l.D;
    if (l.kind === 'shot') {
      headReact(i, l, p);
      continue;
    }
    let u = i.b[l.i],
      d = l.t - l.lag,
      f = 1 - smooth(0.35, 0.9, d),
      j = add(u.p, qrot(u.q, l.off)),
      y = norm(qrot(u.q, l.nl)),
      b = smooth(0.18, 0.5, l.pain),
      E = l.e * Math.max(p, 0.8 * f) * b;
    if (_.arm && l.k >= 0) {
      let g = SIDE[l.k],
        v = l.e * sat(l.amt) * (l.kind === 'push' ? 0.35 : 1);
      if (_.tuck && E > 0.02 && !(i.held && i.held.i === g.hand)) {
        let k = _.shake ? 0.02 : -0.06,
          $ = add(i.b[I.spine1].p, qrot(i.b[I.spine1].q, [0.02 * g.s, k, 0.2])),
          x = $;
        if (_.shake) {
          let S = (1 - smooth(0.55, 1.05, d)) * smooth(0, 0.1, d);
          x = add($, qrot(i.cq, [0.14 * g.s * S, 0.05 * S + 0.035 * S * Math.sin(d * 42), 0.1 * S]));
          i.addRot(g.hand, [0.55 * S * Math.sin(d * 42), 0, 0.3 * S * Math.sin(d * 42 + 1)]);
        }
        i.reach(l.k, x, {
          w: E * _.tuck * 0.9,
          K: 0.42,
          F: 0.6,
          pole: qrot(i.cq, [0.8 * g.s, -0.6, -0.35]),
        });
        i.addRot(g.clav, [0, -0.1 * g.s * E, (l.z === 'shoulder' ? -0.12 : 0.1) * g.s * E]);
      }
      i.K[g.arm] *= 1 - 0.5 * _.arm * v * f;
      a[l.k] = Math.max(a[l.k], E);
    }
    if (_.clamp && l.k >= 0) {
      let g = SIDE[l.k];
      i.reach(l.k, add(i.b[I.spine1].p, qrot(i.b[I.spine1].q, [0.1 * g.s, -0.02, 0.17])), {
        w: E * 0.95,
        K: 0.8,
        F: 0.9,
        pole: qrot(i.cq, [0.25 * g.s, -1, -0.1]),
      });
      a[l.k] = Math.max(a[l.k], E);
    }
    if (
      (_.pinch &&
        SIDE.forEach((g, v) => {
          let k = l.e * Math.min(1, l.amt) * (1 - smooth(0.35, 0.8, d)) * (l.kind === 'push' ? 0.5 : 1);
          i.addRot(g.clav, [0, 0.22 * g.s * k, 0.12 * g.s * k]);
          i.reach(v, add(i.b[g.arm].p, qrot(i.cq, [0.32 * g.s, -0.3, -0.1])), {
            w: k * 0.7,
            K: 0.5,
            F: 0.7,
          });
        }),
      _.shrug)
    )
      for (let g of SIDE) i.addRot(g.clav, [0, -0.06 * g.s * l.e, 0.3 * g.s * l.e * Math.min(1, l.amt)]);
    if (_.round) for (let g of SIDE) i.addRot(g.clav, [0, -0.3 * g.s * _.round * l.e * Math.min(1, l.amt), 0]);
    let C = l.kind === 'push' && /face|throat|ear/.test(l.z) ? l.e * 0.8 * p : 0;
    if ((E > 0.02 || C > 0.05) && _.hands) {
      let g = _.hands,
        v = l.k >= 0 ? l.k : l.lead,
        k = _.cross && l.k >= 0 ? 1 - l.k : v;
      LEG.test(NAMES[l.i]) && l.k >= 0 && ((k = l.z === 'ham' || l.z === 'calf' ? l.k : l.hand ? 1 - l.k : l.k), l.pain > 1 && g < 2 && !/ham|calf/.test(l.z) && (g = 2));
      g < 2 && l.pain > 1.05 && /ear|shoulder|chest|skull/.test(l.z) && (g = 2);
      for (let $ = 0; $ < g; $++) {
        let x = $ ? 1 - k : k,
          S = SIDE[x];
        if (a[x] > 0.5 || i.weak[S.arm] > 0.5 || (i.grip[x] && i.grip[x].con) || (i.held && sideOf(i.held.i) === x && ARM.test(NAMES[i.held.i]))) continue;
        let M = j,
          w = y,
          T = mul(i.left(l.i), S.s);
        if (l.z === 'face') {
          M = mad(mad(j, T, 0.045 + 0.015 * $), i.up(I.head), -0.02 + 0.05 * $ * l.b);
          w = i.fwd(I.head);
        } else if (l.z === 'throat') {
          M = mad(j, T, 0.035);
          w = i.fwd(I.neck);
        } else if (l.z === 'gut' || l.z === 'groin') {
          M = mad(mad(j, T, 0.05 + 0.02 * $), i.up(l.i), 0.035 * ($ ? -1 : 1));
          l.front || (M = add(u.c, mad(mul(i.fwd(l.i), 0.13), T, 0.06)));
          w = i.fwd(l.i);
        } else if (l.z === 'crown') {
          M = mad(j, T, 0.06);
          w = i.up(I.head);
        } else if (l.z === 'foot' || l.z === 'ankle' || l.z === 'shin' || l.z === 'calf') {
          let Q = i.b[SIDE[l.k].calf],
            Z = i.up(SIDE[l.k].calf),
            yt = l.z === 'shin' || l.z === 'calf' ? 0.17 : 0.25;
          M = mad(mad(Q.p, Z, -(yt + ($ ? 0.1 : 0))), mad(mul(i.fwd(SIDE[l.k].calf), l.z === 'calf' ? -0.6 : 1), T, 0.4), 0.055);
          w = norm(mad(mul(i.fwd(SIDE[l.k].calf), l.z === 'calf' ? -0.6 : 1), T, 0.6));
        } else if (LEG.test(NAMES[l.i]) && g > 1) {
          let Q = norm(qrot(u.q, i.rig.parts[l.i].end));
          M = mad(j, Q, $ ? 0.09 : -0.05);
          w = norm(mad(y, T, 0.5));
        } else _.cross && $ === 0 && l.z !== 'ribs' && (w = norm(mad(y, i.fwd(I.chest), 0.7)));
        if (l.z === 'ribs') {
          M = mad(mad(j, i.fwd(l.i), 0.07), T, 0.02);
          w = norm(mad(y, i.fwd(l.i), 1));
        } else if (l.z === 'shoulder' && !l.front) {
          let Q = SIDE[l.k];
          M = add(i.b[Q.arm].p, qrot(i.cq, [-0.05 * Q.s, 0.07, 0.03]));
          w = norm(qrot(i.cq, [0, 1, 0.5]));
        } else
          l.z === 'ham' || l.z === 'tail'
            ? ((M = mad(mad(j, T, 0.05), i.fwd(l.i), 0.02)), (w = norm(mad(y, T, 0.7))))
            : l.z === 'elbow' && ((M = mad(j, i.fwd(I.chest), 0.03)), (w = norm(mad(y, i.fwd(I.chest), 0.9))));
        let R =
          l.z !== 'face' && l.z !== 'throat' && l.z !== 'groin'
            ? (LEG.test(NAMES[l.i]) || /tail|fore|arm/.test(l.z) ? 0.035 : 0.02) * Math.sin(d * (9 + 2 * l.b) + l.ph) * smooth(0.4, 0.7, d)
            : 0;
        R && (M = mad(M, norm(qrot(u.q, i.rig.parts[l.i].end)), R));
        let N = d - l.rise > l.hold,
          L = $ ? 1 - smooth(l.hold * l.off2, l.hold * l.off2 + 0.35, d - l.rise) : 1,
          W = N ? sat(l.e / l.a) * L : L,
          tt = Math.max(N ? E / Math.max(0.05, l.e / l.a) : E, C) * ($ ? 0.92 : 1) * smooth(0, 0.3, W);
        handTo(i, x, M, w, tt, {
          K: 0.8 + 0.5 * f,
          F: 0.9 + 0.4 * f,
          early: 1 - smooth(0.1, 0.4, d),
          away: 1 - smooth(0.45, 1, W),
        });
        a[x] = Math.max(a[x], tt);
      }
    }
    headReact(i, l, p);
  }
  i.held && resistHold(i, t, n, s, a);
  for (let c of i.presses) pushBack(i, c, s, a);
  putGuardUp(i, t, n, s, a);
}
function headReact(i, t, n) {
  let s = t.D,
    A = s.head;
  if (!A) return;
  let a = t.i === I.head || t.i === I.neck,
    p = t.e * Math.min(1.15, t.kind === 'push' ? t.amt * 0.5 : t.amt) * (a ? 1 : n);
  if (p < 0.01) return;
  let c = qrot(qconj(i.cq), t.dir),
    l = t.s ? -t.s : Math.sign(c[0] || t.b),
    _ = mul([A[0] * (0.8 + 0.2 * t.b), A[1] * (a ? l : t.s || t.b) * (A[1] < 0 ? -1 : 1) * (A[1] < 0, 1), A[2] * (t.s || t.b) * -1], 0.5 * p),
    u = t.t - t.lag,
    d = smooth(s.blind ? 0.9 : 0.5, s.blind ? 1.3 : 0.85, u) * (1 - smooth(1.5, 2.1, u + 0.4 * t.b)) * sat(t.amt * 1.5) * n * 0.85;
  if (d > 0.02 && !i.held) {
    i.headTo(sub(t.src, i.b[I.head].p), d, 0.75);
    for (let f = 0; f < 3; f++) _[f] *= 1 - d;
  }
  i.T[I.neck] = qmul(i.T[I.neck], qvec(_));
  i.T[I.head] = qmul(i.T[I.head], qvec(_));
  i.K[I.neck] = Math.max(i.K[I.neck], 0.8 * sat(p));
  i.K[I.head] = Math.max(i.K[I.head], 0.8 * sat(p));
}
function putGuardUp(i, t, n, s, A) {
  let a = i.foe;
  t.gd ??= 0;
  let p = 0;
  if (a && !i.wounds.length) {
    let u = i.t - a.t;
    p = sat(0.45 * (a.n - 1) + 0.3 * sat(i.pain)) * smooth(0.35, 0.7, u) * (1 - smooth(2.4, 3.6, u)) * (1 - 0.6 * smooth(0.5, 0.9, s));
  }
  if (((t.gd = damp(t.gd, p, p > t.gd ? 7 : 4, n)), t.gd < 0.02 || !a)) return;
  let c = norm(flat(sub(a.src, i.com)), i.fwd(I.chest)),
    l = [c[2], 0, -c[0]],
    _ = i.rig.armLen;
  SIDE.forEach((u, d) => {
    let f = t.gd * (1 - A[d]);
    if (f < 0.03 || i.weak[u.arm] > 0.5 || (i.grip[d] && i.grip[d].con)) return;
    let j = dot(l, i.left(I.chest)) >= 0 ? u.s : -u.s,
      y = d === t.lead ? 1 : 0;
    i.reach(d, add(i.b[u.arm].p, add(mul(c, _ * (0.5 + 0.12 * y)), add(mul(l, -0.08 * j), [0, _ * (0.3 + 0.07 * y + 0.03 * Math.sin(i.t * 7 + d * 2)), 0]))), {
      w: f * 0.95,
      K: 0.7,
      F: 0.85,
      palm: mul(c, -1),
      fingers: [0, 1, 0],
      pole: add(mul(l, 0.35 * j), [0, -1, 0]),
    });
  });
  i.T[I.neck] = qmul(i.T[I.neck], qvec([0.16 * t.gd, 0, 0]));
}
function resistHold(i, t, n, s, A) {
  let a = i.held,
    p = a.site?.zone;
  if (!p) return;
  a.t = (a.t || 0) + n;
  let c = len(a.f || [0, 0, 0]),
    l = sat(c / 220);
  a.T = damp(a.T || 0, l, 6, n);
  let _ = smooth(0.12, 0.4, a.t),
    u = norm(a.f || [0, 0, 0], i.fwd(I.chest)),
    d = sideOf(a.i),
    f = a.now,
    j = 1 - 0.6 * smooth(0.6, 0.95, s);
  a.next ??= i.rng.range(0.5, 1);
  a.next -= n;
  a.next < 0 && ((a.heave = 0.38), (a.next = i.rng.range(0.8, 1.7)), (a.hs = i.rng.sign()));
  a.heave = Math.max(0, (a.heave || 0) - n);
  let y = a.heave > 0 ? Math.sin(Math.PI * (1 - a.heave / 0.38)) : 0;
  if (((a.hv = y * a.T), y > 0 && i.mode === 'balance' && !/face|skull|ear|crown|throat|neck/.test(p) && !LEG.test(NAMES[a.i]))) {
    let E = Math.min(230, 60 + c * 0.8) * y * a.T;
    i.trunkForce(mul(norm(flat(u)), -E));
    i.b[I.chest].torque([0, 26 * y * a.hs * a.T, 0]);
  }
  let b = (E, C, g = {}) => {
    if (A[E] > 0.6) return;
    let v = SIDE[E];
    handTo(i, E, add(f, mul(i.up(I.chest), 0.03 * v.s)), norm(sub(f, i.b[a.i].c), u), C, {
      K: 0.9 + 0.3 * y,
      F: 1,
      ...g,
    });
    A[E] = Math.max(A[E], C);
  };
  if (ARM.test(NAMES[a.i]) && d >= 0) {
    let E = SIDE[d],
      C = a.T,
      g = i.b[E.arm].p,
      v = sub(f, g);
    i.reach(d, mad(g, norm(v), i.rig.armLen * (0.93 - 0.35 * y)), {
      w: 0.9 * _,
      K: 0.3 + 0.55 * y,
      F: 0.6 + 0.5 * y,
    });
    i.addRot(E.clav, [0, -0.35 * E.s * C * (1 - y), 0]);
    a.t > 0.35 &&
      b(1 - d, _ * j * sat(0.35 + a.T) * smooth(0.35, 0.7, a.t), {
        lift: 0.045,
      });
    i.headTo(sub(f, i.b[I.head].p), 0.75 * _, 0.7);
  } else if (/face|skull|ear|crown|throat|neck/.test(p)) {
    if ((b(0, _ * 0.95), b(1, _ * 0.95), p !== 'throat')) for (let E of SIDE) i.addRot(E.clav, [0, 0, 0.25 * E.s * _]);
  } else if (LEG.test(NAMES[a.i])) i.headTo(sub(f, i.b[I.head].p), 0.6 * _, 0.7);
  else if (!(dot(qrot(i.b[a.i].q, a.nl || [0, 0, 1]), i.fwd(I.chest)) < -0.2)) {
    b(0, _ * j * 0.9);
    b(1, _ * j * 0.9);
    i.headTo(sub(f, i.b[I.head].p), 0.5 * _, 0.7);
  } else {
    let C = (a.hs || 1) > 0 ? 0 : 1;
    SIDE.forEach((g, v) => {
      let k = v === C ? y : 0;
      i.reach(v, add(i.b[g.arm].p, qrot(i.cq, [(0.12 + 0.15 * k) * g.s, -0.12 - 0.1 * k, 0.44 - 0.34 * k])), {
        w: 0.75 * _ * j,
        K: 0.5 + 0.5 * k,
        F: 0.8,
      });
    });
    i.headTo(add(mul(i.left(I.chest), SIDE[C].s), mul(i.fwd(I.chest), 0.25)), 0.7 * _, 0.8);
  }
}
function pushBack(i, t, n, s) {
  if (!t.at) return;
  let A = len(t.F),
    a = sat(A / 160) * smooth(0, 0.3, i.t - (t.t0 ??= i.t)) * (1 - 0.6 * smooth(0.6, 0.95, n));
  if (a < 0.05) return;
  let p = i.b[t.i],
    c = mul(norm(t.F), -1),
    l = dot(c, i.fwd(I.chest));
  l > 0.1 &&
    SIDE.forEach((_, u) => {
      s[u] > 0.5 ||
        (handTo(i, u, mad(t.at, mul(i.left(I.chest), _.s), 0.07), c, a * 0.9, {
          K: 0.9,
          lift: 0.06,
        }),
        (s[u] = a));
    });
  i.headTo(mad(mul(c, 0.8), [0, -1, 0], l > 0 ? 0.15 : 0), 0.55 * a, 0.7);
}
export function dangle(i, t) {
  let n = i.held;
  if (!n || i.dead) return 0;
  let s = sat(((n.f?.[1] || 0) / (i.rig.mass * i.w.g) - 0.35) * 2.5);
  if (s < 0.02) return 0;
  n.sw = (n.sw || 0) + t * (6 + 3 * Math.sin(i.t * 0.9));
  let A = 0.55 + 0.45 * noise1(i.t * 0.8, 17),
    a = n.site?.zone || '',
    p = sideOf(n.i),
    c = LEG.test(NAMES[n.i]),
    l = n.now;
  return (
    SIDE.forEach((_, u) => {
      let d = Math.sin(n.sw + u * Math.PI * (0.8 + 0.2 * A));
      (c && u === p) ||
        (i.mix(_.thigh, qmul(qaxis([1, 0, 0], -(0.45 + 0.6 * d * A)), qaxis([0, 0, 1], 0.1 * _.s)), s),
        i.mix(_.calf, qaxis([1, 0, 0], 0.75 + 0.55 * Math.cos(n.sw + u * Math.PI) * A), s),
        (i.K[_.thigh] = lerp(i.K[_.thigh], 0.55, s)),
        (i.K[_.calf] = lerp(i.K[_.calf], 0.5, s)));
      !((ARM.test(NAMES[n.i]) && u === p) || i.weak[_.arm] > 0.5) &&
        (c
          ? i.reach(u, add(i.b[_.arm].p, add([0, -0.42, 0], mul(i.left(I.chest), (0.2 + 0.12 * d) * _.s))), {
              w: s * 0.9,
              K: 0.5,
              F: 0.7,
            })
          : handTo(i, u, mad(l, i.left(I.chest), 0.035 * _.s), norm(sub(l, i.b[n.i].c), i.fwd(I.chest)), s * 0.95, {
              K: 1,
              F: 1.1,
            }));
    }),
    c || i.headUp(0.6 * s, 0.7, qaxis([1, 0, 0], -0.15)),
    s
  );
}
export function groundReact(i, t, n, s) {
  if (i.dead) return;
  let A = i.b[I.chest],
    a = i.b[0],
    p = norm(sub(A.p, a.p)),
    c = i.rx.findLast((_) => _.kind !== 'shot' && _.e > 0.02);
  if (c) {
    let _ = c.e * Math.min(1.2, c.kind === 'push' ? c.amt * 0.5 : c.amt) * s,
      u = i.b[c.i],
      d = add(u.p, qrot(u.q, c.off)),
      f = c.i === I.head || c.i === I.neck,
      j = c.t - c.lag;
    t.still = 0;
    let y = /back|kidney|tail/.test(c.z) ? -0.16 : 0.3;
    for (let C of [I.spine, I.spine1, I.chest]) {
      i.mix(C, qvec([y, 0.06 * c.b, -0.12 * (c.s || 0)]), _ * 0.9);
      i.K[C] = lerp(i.K[C], 0.75, _);
    }
    let b = dot(cross(sub(d, vlerp(A.p, a.p, 0.5)), c.dir), p),
      E = clamp((b || 0.1 * c.b) * 9, -1, 1) * 95 * _ * (1 - smooth(0.5, 1.1, j));
    A.torque(mul(p, E * 0.5));
    a.torque(mul(p, E * 0.5));
    SIDE.forEach((C, g) => {
      let v = c.k === g && LEG.test(NAMES[c.i]),
        k = y > 0 ? (v ? 1.5 : 1.05 + 0.2 * c.b * (g ? 1 : -1)) : 0.3;
      if (
        (i.mix(C.thigh, qaxis([1, 0, 0], -k), _ * 0.9),
        i.mix(C.calf, qaxis([1, 0, 0], y > 0 ? 1.55 : 0.9), _ * 0.9),
        (i.K[C.thigh] = lerp(i.K[C.thigh], 0.8, _)),
        (i.K[C.calf] = lerp(i.K[C.calf], 0.7, _)),
        i.weak[C.arm] > 0.5 || (ARM.test(NAMES[c.i]) && c.k === g))
      )
        return;
      let $ = mul(i.left(c.i), C.s);
      if (f || (c.n > 0.8 && !LEG.test(NAMES[c.i]))) {
        let x = i.b[I.head];
        handTo(i, g, add(mad(x.p, i.up(I.head), 0.1), mad(mul($, 0.085), i.fwd(I.head), 0.05)), norm(mad(mul($, 0.8), i.fwd(I.head), 0.6)), Math.min(1, _ * 1.2), {
          K: 1,
          F: 1.1,
        });
      } else
        handTo(i, g, mad(d, $, 0.04), norm(qrot(u.q, c.nl)), _ * (c.k < 0 || g === c.k || LEG.test(NAMES[c.i]) ? 0.95 : 0.6), {
          K: 0.8,
          F: 0.9,
        });
    });
    i.mix(I.neck, qvec([y > 0 ? 0.4 : -0.2, 0.2 * c.b, 0]), _);
    i.mix(I.head, qvec([y > 0 ? 0.3 : -0.15, 0.15 * c.b, 0]), _);
    i.K[I.neck] = Math.max(i.K[I.neck], 0.7 * _);
    i.K[I.head] = Math.max(i.K[I.head], 0.7 * _);
  }
  let l = i.held;
  if (l && l.f) {
    l.t = (l.t || 0) + n;
    let _ = len(l.f),
      u = sat(_ / 160) * s;
    if (((t.still = 0), u < 0.05)) return;
    let d = sideOf(l.i),
      f = norm(flat(l.f), i.fwd(0));
    if (((l.sw = (l.sw || 0) + n * 7), LEG.test(NAMES[l.i]))) {
      let j = 1 - d,
        y = SIDE[j],
        b = 0.5 + 0.5 * Math.sin(l.sw * 1.15);
      i.mix(y.thigh, qaxis([1, 0, 0], -(1.35 - 1 * b)), u);
      i.mix(y.calf, qaxis([1, 0, 0], 1.6 - 1.45 * b), u);
      i.K[y.thigh] = i.K[y.calf] = 1.1 * u + 0.3;
      SIDE.forEach((E, C) => {
        let g = add(A.p, add(mul(i.left(I.chest), 0.36 * E.s), mul(f, -0.32 + 0.14 * Math.sin(l.sw * 0.6 + C * Math.PI)))),
          v = i.groundAt(g, 0.4, 0.9);
        i.reach(C, v ? [g[0], v.y + 0.03, g[2]] : g, {
          w: u * 0.9,
          K: 0.8,
          F: 1,
          palm: v ? v.n : null,
        });
      });
      i.fric = (E) => (E === I.handL || E === I.handR ? 1.5 : 1);
    } else
      SIDE.forEach((j, y) => {
        let b = 0.5 + 0.5 * Math.sin(l.sw * 0.8 + y * Math.PI);
        i.mix(j.thigh, qaxis([1, 0, 0], -(0.4 + 0.9 * b)), u * 0.8);
        i.mix(j.calf, qaxis([1, 0, 0], 0.5 + 1.1 * b), u * 0.8);
        i.K[j.thigh] = i.K[j.calf] = 0.7;
        !((y === d && ARM.test(NAMES[l.i])) || i.weak[j.arm] > 0.5) &&
          handTo(i, y, mad(l.now, i.left(I.chest), 0.03 * j.s), norm(sub(l.now, i.b[l.i].c), f), u * 0.95, {
            K: 0.95,
            F: 1,
          });
      });
  }
}
