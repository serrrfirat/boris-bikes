import {
  QI,
  Rng,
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
  norm,
  perp,
  qaxis,
  qbasis,
  qconj,
  qlog,
  qmul,
  qnlerp,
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
import { BONES, I, NAMES, PARENT, SIDE, TRUNK, limbOf, solveLimb } from './rig.js';
import { KIND, applyHits, knockOut, press, react, siteAt, siteOn, strike } from './react.js';
import { toWorld } from './clips.js';
import { plantFeet } from './feet.js';
import { balance, startBalance } from './balance.js';
import { fall, startFall } from './fall.js';
import { ground } from './ground.js';
import { getup, readyGetup } from './getup.js';
const DEFAULTS = {
  assist: 0.38,
  assistV: 0.22,
  assistT: 0.45,
  cheat: 0.28,
  skill: 1,
  tone: 1,
  getup: true,
};
export const Ragdoll = class {
  constructor(t, n, s, A = {}) {
    this.w = t;
    this.rig = n;
    this.clips = s;
    this.opt = {
      ...DEFAULTS,
      ...A,
    };
    this.rng = new Rng(A.seed ?? 7);
    this.seed = A.seed ?? 7;
    let a = [],
      p = (_, u) => {
        let d = (y) => {
            let b = [];
            for (; y >= 0;) {
              b.push(y);
              y = PARENT[y];
            }
            return b;
          },
          f = d(_),
          j = d(u);
        for (let y = 0; y < f.length; y++) {
          let b = j.indexOf(f[y]);
          if (b >= 0) return y + b;
        }
        return 99;
      },
      c = new Set(['pelvis', 'spine', 'spine1', 'chest', 'neck', 'head', 'clavL', 'clavR'].map((_) => I[_]));
    for (let _ = 0; _ < BONES; _++) for (let u = _ + 1; u < BONES; u++) (p(_, u) <= 2 || (c.has(_) && c.has(u))) && a.push([_, u]);
    for (let _ of SIDE) a.push([I.spine1, _.arm], [I.thighL, _.toe], [I.thighR, _.toe]);
    let l = t.selfFilter(BONES, a);
    this.b = n.parts.map((_, u) => {
      let d = t.add({
        shape: _.shape,
        pos: n.joint[u],
        motion: 'dynamic',
        layer: 2,
        mass: _.mass,
        friction: _.friction,
        group: {
          ...l,
          sub: u,
        },
        linDamp: 0.02,
        angDamp: 0.25,
        inertia: _.mass < 1.6 ? 2.2 : 1.25,
        maxW: 35,
        sleep: false,
        ccd: _.name === 'head' || _.name === 'pelvis' || _.name === 'chest',
      });
      return ((d.sink = this), (d.part = u), (d.owner = this), d);
    });
    this.b.forEach((_) => _.read());
    this.comL = this.b.map((_) => sub(_.c, _.p));
    this.j = n.parts.map((_, u) => (u ? t.joint(this.b[_.parent], this.b[u], n.joint[u], _.joint) : null));
    this.armB = SIDE.map((_) => limbOf(n, _.arm, _.fore, _.hand, null));
    this.legB = SIDE.map((_) => limbOf(n, _.thigh, _.calf, _.foot, [1, 0, 0]));
    this.handB = SIDE.map((_) => {
      let u = norm(n.parts[_.hand].end),
        f = norm(cross(u, [0, -0.2, 0.97]));
      return (
        f[0] * _.s > 0 && (f = mul(f, -1)),
        (f = norm(reject(f, u))),
        {
          f: u,
          n: f,
          qi: qconj(qbasis(u, f, cross(u, f))),
        }
      );
    });
    this.T = NAMES.map(() => QI.slice());
    this.K = new Float32Array(BONES).fill(1);
    this.D = new Float32Array(BONES).fill(1);
    this.F = new Float32Array(BONES).fill(1);
    this.shock = new Float32Array(BONES);
    this.weak = new Float32Array(BONES);
    this.touch = NAMES.map(() => ({
      t: -9,
      n: [0, 1, 0],
      p: [0, 0, 0],
      vn: 0,
      other: null,
    }));
    this.grip = [null, null];
    this.tone = 1;
    this.stam = 1;
    this.rattle = 0;
    this.jolt_ = null;
    this.dead = false;
    this.mode = 'anim';
    this.t = 0;
    this.modeT = 0;
    this.pain = 0;
    this.wounds = [];
    this.flinch = {
      t: 9,
      t0: -9,
      dir: [0, 0, 1],
      amt: 0,
      part: 0,
    };
    this.impact = 0;
    this.wind = 0;
    this.events = [];
    this.pulses = [];
    this.presses = [];
    this.rx = [];
    this.rxN = 0;
    this.tender = {};
    this.numb = [0, 0];
    this.slip = [0, 0];
    this.daze = 0;
    this.tws = [0, 0];
    this.eld = [
      {
        t: -9,
        d: [0, 1, 0],
      },
      {
        t: -9,
        d: [0, 1, 0],
      },
    ];
    this.fgs = [
      {
        t: -9,
        f: [0, 1, 0],
      },
      {
        t: -9,
        f: [0, 1, 0],
      },
    ];
    this.elb = [
      {
        t: -9,
        p: [0, 0, 0],
      },
      {
        t: -9,
        p: [0, 0, 0],
      },
    ];
    this.foe = null;
    this.ext = [0, 0, 0];
    this.extS = [0, 0, 0];
    this.extY = 1.2;
    this.out = 0;
    this.yaw = A.yaw || 0;
    this.look = null;
    this.face = {
      pain: 0,
      eyes: 1,
      mouth: 0,
    };
    this.animRoot = {
      p: [...(A.pos || [0, 0, 0])],
      yaw: this.yaw,
    };
    this.anim = {
      clip: s[A.clip || 'idle_neutral_01'],
      t: this.rng.next() * 3,
      speed: 1,
      blend: null,
    };
    this.idleClip = s.idle_neutral_01;
    this.idleT = this.rng.next() * 8;
    this.poseTo(this.animPose(0));
    this._setKin(true);
    this.read();
  }
  _setKin(t) {
    if (this.kin !== t) {
      this.kin = t;
      for (let n of this.b) n.motion(t ? 'kinematic' : 'dynamic');
    }
  }
  read() {
    let t = 0,
      n = [0, 0, 0],
      s = [0, 0, 0];
    for (let A of this.b) {
      A.read();
      let a = A.mass;
      t += a;
      for (let p = 0; p < 3; p++) {
        n[p] += A.c[p] * a;
        s[p] += A.v[p] * a;
      }
    }
    this.com = mul(n, 1 / t);
    this.vel = mul(s, 1 / t);
    this.pq = this.b[0].q;
    this.cq = this.b[I.chest].q;
  }
  up(t) {
    return qrot(this.b[t].q, [0, 1, 0]);
  }
  fwd(t) {
    return qrot(this.b[t].q, [0, 0, 1]);
  }
  left(t) {
    return qrot(this.b[t].q, [1, 0, 0]);
  }
  groundAt(t, n = 0.9, s = 2.5) {
    let A = this.w.ray([t[0], t[1] + n, t[2]], [0, -1, 0], n + s, 3);
    return A
      ? {
          y: A.p[1],
          n: A.n,
          body: A.body,
        }
      : null;
  }
  onContact(t, n, s, A, a, p, c, l, _) {
    let u = t.part,
      d = this.touch[u];
    n.owner === this ||
      n.def?.sensor ||
      ((d.t = this.t),
      (d.n = A),
      (d.p = s),
      (d.other = n),
      l ? ((d.vn = a), (d.t0 = this.t), a > 0.6 && this.onImpact(u, n, s, A, a, p)) : (d.vn *= 0.9),
      this.fric && (c.mCombinedFriction = Math.min(1.4, (this.b[u].def.friction * this.fric(u) * 1.15 * (n.def.friction ?? 0.7)) / 0.7)));
  }
  onImpact(t, n, s, A, a, p) {
    let c = a * Math.sqrt(this.rig.parts[t].mass);
    this.impact = Math.max(this.impact, c);
    c > (this.soreE || 6) && ((this.soreE = c), (this.sore = t));
    this.events.push({
      type: 'impact',
      part: t,
      v: a,
      p: s,
      n: A,
      other: n,
      t: this.t,
    });
    this.events.length > 64 && this.events.shift();
    this.shock[t] = Math.max(this.shock[t], sat(a / 5));
    let l = PARENT[t];
    l >= 0 && (this.shock[l] = Math.max(this.shock[l], sat(a / 8)));
    let _ = n.def.motion === 'dynamic' ? n.mass : n.fixed ? 0 : 1e4;
    if (
      !_ &&
      (this.mode === 'balance' || (this.mode === 'fall' && this.up(I.chest)[1] > 0.6)) &&
      Math.abs(A[1]) < 0.5 &&
      a > 1.3 &&
      !/thigh|calf|foot|toe/.test(NAMES[t]) &&
      this.t - (this.bumpT || -9) > 0.35 &&
      (t < 6 || dot(this.vel, A) < -1.3)
    ) {
      this.bumpT = this.t;
      let u = Math.max(a, -dot(this.vel, A));
      this.bal && this.mode === 'balance' && (this.bal.commit = 0.2);
      this.recoil = {
        dir: norm(flat(A)),
        J: this.rig.mass * Math.min(u, 6) * 0.6,
        t: 0,
        dur: 0.15,
        tw: this.rng.range(-0.8, 0.8),
      };
      this.rattle = Math.min(1, this.rattle + 0.25 * u);
      this.pain = Math.min(1, this.pain + u / 9);
      this.wind = Math.max(this.wind, smooth(1.5, 4.5, u));
      this.flinch = {
        t: 0,
        t0: this.t,
        dir: A,
        amt: clamp(u / 4, 0.3, 1.1),
        part: t,
        kind: 'bump',
      };
      for (let d = 0; d < BONES; d++) this.shock[d] = Math.max(this.shock[d], sat(u / 7) * (d === t ? 1 : 0.6));
    }
    if (this.mode === 'anim')
      _ &&
        (this._wake = {
          i: t,
          p: s,
          J: mul(A, Math.min(_, 400) * a),
          kin: _ > 1e3,
        });
    else if (_ && !n.owner && !this.dead) {
      let u = Math.min(_, 60) * a;
      u > 6 && this.t - this.flinch.t0 > 0.12 && this.feel(t, mul(A, 1), u, s);
    }
  }
  feel(t, n, s, A) {
    let a = sat(s / 70);
    t <= I.chest && (this.wind = Math.max(this.wind, smooth(45, 170, s)));
    this.shock[t] = Math.max(this.shock[t], 0.3 + 0.6 * a);
    let p = PARENT[t];
    p >= 0 && (this.shock[p] = Math.max(this.shock[p], 0.5 * a));
    this.flinch = {
      t: 0,
      t0: this.t,
      dir: norm(n),
      amt: clamp(s / 50, 0.25, 1.2),
      part: t,
      kind: 'melee',
    };
    this.pain = Math.min(1, this.pain + s / 160);
    A && ((n = norm(n)), react(this, siteAt(this, t, A, n), t, A, n, Math.min(s / 60, 1.6), 'bump'));
  }
  touching(t, n = 0.05) {
    return this.t - this.touch[t].t < n;
  }
  animPose(t) {
    let n = this.anim;
    n.t += t * n.speed;
    let s = n.clip.sample(n.t),
      A = qyaw(this.animRoot.yaw),
      a = s.l.slice(),
      p = s.root.slice();
    if (n.clip.loop) {
      let _ = n.clip.travel,
        u = Math.hypot(_[0], _[2]);
      if (u > 0.3) {
        let d = (((n.t % n.clip.dur) + n.clip.dur) % n.clip.dur) / n.clip.dur;
        p = [p[0] - _[0] * d, p[1], p[2] - _[2] * d];
        let f = (n.pace = (u / n.clip.dur) * n.speed),
          j = qrot(A, [0, 0, 1]);
        this.animRoot.p = mad(this.animRoot.p, j, f * t);
      } else {
        p = [0, p[1], 0];
        n.pace = 0;
      }
    }
    a[0] = qmul(A, a[0]);
    let c = add(this.animRoot.p, qrot(A, p));
    if (n.blend) {
      let _ = n.blend;
      _.t += t;
      let u = 1 - smooth(0, _.dur, _.t);
      if (u <= 0) n.blend = null;
      else {
        for (let d = 0; d < BONES; d++) a[d] = qmul(a[d], qvec(mul(_.dq[d], u)));
        c = mad(c, _.dp, u);
      }
    }
    let l = toWorld(a);
    if ((n.lock || (c = plantFeet(this, c, l, t)), n.lock)) {
      let _ = this.fk(c, l);
      SIDE.forEach((u, d) => {
        let f = n.lock[d],
          j = solveLimb(this.legB[d], _[u.thigh], f.p, qrot(qyaw(f.yaw), [0.12 * u.s, 0, 1]), 0.999);
        l[u.thigh] = j.qu;
        l[u.calf] = j.qf;
        l[u.foot] = f.q;
        l[u.toe] = f.qt;
      });
    }
    return {
      root: c,
      g: l,
    };
  }
  fk(t, n) {
    let s = this.rig.joint,
      A = [t];
    for (let a = 1; a < BONES; a++) A.push(add(A[PARENT[a]], qrot(n[PARENT[a]], sub(s[a], s[PARENT[a]]))));
    return A;
  }
  poseTo({ root: t, g: n }) {
    let s = this.fk(t, n);
    for (let A = 0; A < BONES; A++) this.b[A].place(s[A], n[A]);
  }
  setClip(t, { speed: n = 1, blend: s = 0.25 } = {}) {
    let A = this.clips[t];
    if (!A || (this.anim.clip === A && this.anim.speed === n)) return;
    let a = this.b.map((p) => p.q);
    this.mode === 'anim' ? this.startBlend(A, a, s, n) : ((this.anim.clip = A), (this.anim.speed = n));
  }
  startBlend(t, n, s, A = 1, a = 0) {
    let p = this.anim;
    p.clip = t;
    p.speed = A;
    p.t = a;
    p.blend = null;
    let c = [...this.animRoot.p],
      l = this.animPose(0);
    this.animRoot.p = c;
    let _ = l.g.map((d, f) => (PARENT[f] < 0 ? d : qmul(qconj(l.g[PARENT[f]]), d))),
      u = n.map((d, f) => (PARENT[f] < 0 ? d : qmul(qconj(n[PARENT[f]]), d)));
    p.blend = {
      t: 0,
      dur: s,
      dq: _.map((d, f) => qlog(qmul(qconj(d), u[f]))),
      dp: sub(this.b[0].p, l.root),
    };
  }
  toAnim() {
    this.regain = 0;
    let t = this.fwd(0);
    this.yaw = Math.atan2(t[0], t[2]);
    let n = vlerp(this.b[I.footL].p, this.b[I.footR].p, 0.5),
      s = this.groundAt(this.b[0].p, 0, 2);
    this.animRoot = {
      p: [n[0], s ? s.y : 0, n[2]],
      yaw: this.yaw,
    };
    this.anim.lock = SIDE.map((A) => ({
      p: this.b[A.foot].p.slice(),
      q: this.b[A.foot].q.slice(),
      qt: this.b[A.toe].q.slice(),
      yaw: yawOf(this.b[A.foot].q),
    }));
    this.startBlend(
      this.idleClip,
      this.b.map((A) => A.q),
      0.9,
      1,
      this.idleT,
    );
    this.setMode('anim');
    this._setKin(true);
  }
  grab(t, n, { max: s = 800, stiff: A = 2400 } = {}) {
    this.release();
    this.activate('grab');
    let a = this.w.add({
        shape: {
          type: 'sphere',
          r: 0.02,
        },
        pos: n,
        motion: 'kinematic',
        sensor: true,
        layer: 1,
      }),
      p = this.b[t];
    p.read();
    let c = norm(sub(n, p.c), this.fwd(t));
    this.held = {
      i: t,
      a,
      site: siteAt(this, t, n, mul(c, -1)),
      nl: qrot(qconj(p.q), c),
      stiff: A,
      p: n.slice(),
      to: n.slice(),
      off: qrot(qconj(p.q), sub(n, p.p)),
      lag: s / A,
      con: this.w.point(a, p, n, n, {
        stiff: A,
        damp: 240,
      }),
    };
    this.alarm = 1;
    this.stam = Math.max(this.stam, 0.4);
  }
  drag(t) {
    this.held && (this.held.to = t.slice());
  }
  release() {
    let t = this.held;
    t && (t.con.remove(), this.w.remove(t.a), (this.held = null));
  }
  _hold(t) {
    let n = this.held,
      s = this.b[n.i],
      A = add(s.p, qrot(s.q, n.off));
    n.p = vdamp(n.p, n.to, 28, t);
    let a = sub(n.p, A),
      p = len(a);
    n.a.moveTo(p > n.lag ? mad(A, a, n.lag / p) : n.p, QI);
    n.now = A;
    n.f = vdamp(n.f || [0, 0, 0], p > 1e-4 ? mul(a, (n.stiff * Math.min(p, n.lag)) / p) : [0, 0, 0], 40, t);
  }
  dispose() {
    this.release();
    for (let t of this.grip) t && t.con && t.con.remove();
    for (let t of this.j) t && t.remove();
    for (let t of this.b) this.w.remove(t);
  }
  setMode(t) {
    this.prev = this.mode;
    this.mode = t;
    this.modeT = 0;
  }
  activate(t = 'hit') {
    this.mode === 'anim' && ((this.lastPose = this.localPose()), this._setKin(false), this.read(), startBalance(this), (this.reason = t));
  }
  localPose() {
    return this.b.map((t, n) => (PARENT[n] < 0 ? t.q.slice() : qmul(qconj(this.b[PARENT[n]].q), t.q)));
  }
  strike(t, n, s, A) {
    return strike(this, t, n, s, A);
  }
  strikeAt(t, n = {}) {
    let s = siteOn(this, t);
    return strike(this, s.part, s.p, n.dir || mul(s.n, -1), n);
  }
  press(t, n, s, A) {
    return press(this, t, n, s, A);
  }
  grabAt(t, n) {
    let s = siteOn(this, t);
    return (this.grab(s.part, s.p, n), s.p);
  }
  siteAt(t) {
    return siteOn(this, t);
  }
  knockOut(t) {
    this.activate('ko');
    knockOut(this, t);
  }
  hit(t, n, s, A = 'melee') {
    if ((A === 'melee' && (A = 'punch'), A === 'shove' && (A = 'push'), A !== 'shot' && KIND[A]))
      return this.strike(t, n, norm(s), {
        kind: A,
        J: len(s),
      });
    this.activate(A);
    let a = len(s),
      p = norm(s),
      c = PARENT[t];
    if (A === 'shot') {
      this.b[t].impulse(mul(s, 0.72), n);
      c >= 0 && this.b[c].impulse(mul(s, 0.28));
      let _ = TRUNK.includes(t) || t === I.neck || t === I.clavL || t === I.clavR,
        u = /arm|fore|hand/.test(NAMES[t]);
      this.recoil = {
        dir: p,
        J: a * (_ ? 1.9 : u ? 1.1 : 0.35),
        t: 0,
        dur: 0.16,
        tw: _ || u ? clamp(cross(sub(n, this.com), p)[1] * 5 + this.rng.range(-0.25, 0.25), -1, 1) : 0,
      };
      this.rattle = Math.min(1, this.rattle + (_ ? 0.85 : 0.5));
    } else {
      this.b[t].impulse(mul(s, 0.6), n);
      c >= 0 && this.b[c].impulse(mul(s, 0.4));
    }
    t <= I.chest && A !== 'shot' && (this.wind = Math.max(this.wind, smooth(70, 230, a)));
    let l = sat(a / 45);
    this.shock[t] = Math.max(this.shock[t], 0.35 + 0.65 * l);
    c >= 0 && (this.shock[c] = Math.max(this.shock[c], 0.7 * l));
    for (let _ = 0; _ < BONES; _++) PARENT[_] === t && (this.shock[_] = Math.max(this.shock[_], 0.6 * l));
    this.flinch = {
      t: 0,
      t0: this.t,
      dir: p,
      amt: clamp(a / 40, 0.3, 1.3),
      part: t,
      kind: A,
    };
    this.pain = Math.min(1, this.pain + a / 90);
    this.alarm = 1;
    A === 'shot' && (react(this, siteAt(this, t, n, p), t, n, p, a / 26, 'shot'), this.wound(t, n), this.mode === 'getup' && startFall(this));
    this.mode === 'getup' && a > 40 && startFall(this);
  }
  blast(t, n = 9, s = 5) {
    this.activate('blast');
    let A = this.rng,
      a = norm(flat(sub(this.com, t)), [0, 0, 1]),
      p = norm(add(mul(cross([0, 1, 0], a), A.sign() * A.range(0.7, 1.2)), [A.range(-0.4, 0.4), A.range(-1, 1), A.range(-0.4, 0.4)])),
      c = A.range(0.35, 0.75),
      l = 0;
    for (let _ = 0; _ < BONES; _++) {
      let u = this.b[_],
        d = sub(u.c, t),
        f = len(d),
        j = sat(1.15 - f / s) * (1.25 - 0.35 * sat(u.c[1] - t[1]));
      if (j <= 0) continue;
      let y = u.mass * n * j;
      l = Math.max(l, j * n);
      u.impulse(add(mul(norm([d[0], Math.max(d[1], 0) + 0.35, d[2]]), y), mul(cross(p, sub(u.c, this.com)), u.mass * j * n * c)));
    }
    l > 1.2 &&
      (this.shock.fill(sat(l / 14)),
      (this.shock[I.neck] = this.shock[I.head] = sat(l / 6)),
      (this.flinch = {
        t: 0,
        t0: this.t,
        dir: norm(sub(this.com, t)),
        amt: 1.2,
        part: I.chest,
        kind: 'blast',
      }),
      (this.pain = 1),
      (this.wind = 1),
      (this.shield = t.slice()),
      startFall(this, 'blast'));
  }
  trip(t = 0, n = 1) {
    this.activate('trip');
    let s = this.vel;
    for (let A of [SIDE[t].foot, SIDE[t].toe, SIDE[t].calf]) this.b[A].impulse(mul(s, -this.b[A].mass * 1 * n));
    this.b[SIDE[t].thigh].impulse(mul(s, -this.b[SIDE[t].thigh].mass * 0.45 * n));
    this.bal.stub = t;
  }
  threats() {
    let t = null;
    for (let n of this.w.hazards) {
      let s = sub(n.v, this.vel),
        A = Math.hypot(s[0], s[2]);
      if (A < 2.5) continue;
      let a = [-s[0] / A, 0, -s[2] / A],
        p = [a[2], 0, -a[0]],
        c = sub(n.p, this.com);
      if (!(dot(c, a) < 0 || len(c) > A * 0.7 + 5))
        for (let l of [0, 0.3, -0.3]) {
          let _ = mad(
              [this.com[0], clamp(n.def.shape.type === 'compound' ? this.b[I.calfL].p[1] + 0.12 : n.p[1], this.b[I.footL].p[1] + 0.1, this.b[I.head].p[1] + 0.1), this.com[2]],
              p,
              l,
            ),
            u = this.w.ray(_, a, A * 0.65, 2);
          if (u && u.body === n) {
            let d = u.t / A;
            (!t || d < t.eta) &&
              (t = {
                h: n,
                eta: d,
                dir: mul(a, -1),
                at: u.p,
                big: n.def.shape.type === 'compound',
              });
            break;
          }
        }
    }
    if (!t) {
      this.threat && this.t - this.threat.t > 0.5 && (this.threat = null);
      return;
    }
    this.react ??= this.rng.range(0.22, 0.5) * (this.opt.wary ?? 1);
    t.t = this.t;
    t.eta < Math.max(this.react, 0.05) && (this.threat || (this.threat0 = this.t), (this.threat = t), this.mode === 'anim' && this.activate('threat'));
  }
  wound(t, n) {
    this.stam -= /thigh|calf|foot/.test(NAMES[t]) ? 0.2 : /arm|fore|hand/.test(NAMES[t]) ? 0.07 : 0.27;
    let s = this.b[t],
      A = qrot(qconj(s.q), sub(n, s.p));
    this.wounds.push({
      part: t,
      off: A,
      t: this.t,
      n: null,
    });
    this.wounds.length > 6 && this.wounds.shift();
    let a = NAMES[t];
    if (/thigh|calf|foot/.test(a)) {
      let p = a.endsWith('L') ? 0 : 1;
      this.weak[SIDE[p].thigh] = Math.max(this.weak[SIDE[p].thigh], 0.72);
      this.weak[SIDE[p].calf] = 0.9;
      this.weak[SIDE[p].foot] = 0.8;
      this.legHurt = p;
    } else if (/arm|fore|hand/.test(a)) {
      let p = a.endsWith('L') ? 0 : 1;
      for (let c of ['arm', 'fore', 'hand']) this.weak[SIDE[p][c]] = 0.75;
    } else if (a === 'head') this.kill('instant');
    else {
      for (let p of TRUNK) this.weak[p] = Math.max(this.weak[p], 0.25);
      this.gut = a === 'spine' || a === 'pelvis' || a === 'spine1' ? 1 : 0.5;
    }
  }
  kill(t = 'slump') {
    (this.dead && !this.out) || ((this.out = 0), (this.dead = true), (this.deadT = this.t), (this.how = t), this.mode === 'anim' && this.activate('death'));
  }
  revive() {
    this.dead = false;
    this.stam = 1;
    this.tone = 1;
    this.weak.fill(0);
    this.wounds.length = 0;
    this.pain = 0;
    this.gut = 0;
    this.wind = 0;
    this.legHurt = undefined;
    this.stay = 0;
    this.out = 0;
    this.daze = 0;
    this.rx.length = 0;
    this.tender = {};
    this.numb = [0, 0];
    this.foe = null;
  }
  base(t, n = 1, s = 1, A = 1) {
    for (let a = 1; a < BONES; a++) {
      this.T[a] = t[a];
      this.K[a] = n;
      this.D[a] = s;
      this.F[a] = A;
    }
  }
  set(t, n, s, A, a) {
    this.T[t] = n;
    s !== undefined && (this.K[t] = s);
    A !== undefined && (this.D[t] = A);
    a !== undefined && (this.F[t] = a);
  }
  mix(t, n, s) {
    this.T[t] = qnlerp(this.T[t], n, s);
  }
  gains(t, n, s, A) {
    for (let a of t) {
      this.K[a] = n;
      s !== undefined && (this.D[a] = s);
      A !== undefined && (this.F[a] = A);
    }
  }
  addRot(t, n) {
    this.T[t] = qmul(this.T[t], qvec(n));
  }
  drive() {
    let t = this.tone;
    for (let n = 1; n < BONES; n++) {
      let s = this.rig.parts[n].muscle,
        A = n === I.thighL || n === I.calfL ? this.numb[0] : n === I.thighR || n === I.calfR ? this.numb[1] : 0,
        a = (1 - 0.85 * this.shock[n]) * (1 - this.weak[n] * 0.8) * (1 - 0.85 * Math.min(1, A)) * t,
        p = s[1] * this.K[n] * a,
        c = s[0] * this.F[n] * (0.05 + 0.95 * a),
        l = s[2] * (this.D[n] * (0.12 + 0.88 * Math.sqrt(Math.max(a, 0))));
      this.j[n].drive(this.T[n], p, l, c);
    }
  }
  reach(t, n, { w: s = 1, pole: A = null, ext: a = 0.97, K: p = 0.7, D: c = 1, F: l = 0.8, rel: _ = 'actual', palm: u = null, fingers: d = null } = {}) {
    let f = SIDE[t],
      j = this.armB[t],
      y = this.b[f.arm].p,
      b = this.cq,
      E = norm(sub(n, y)),
      C = this.eld[t],
      g = reject(norm(A || qrot(b, [0.55 * f.s, -0.45, -0.8])), E);
    this.t - C.t < 0.1 && (g = mad(g, reject(qrot(b, C.d), E), Math.max(0.1, 0.9 - 2 * len(g))));
    g = norm(g, perp(E));
    C.d = qrot(qconj(b), g);
    C.t = this.t;
    let v = solveLimb(j, y, n, g, a),
      k = this.b[f.clav].q,
      $ = qmul(qconj(k), v.qu),
      x = v.qf,
      S = QI;
    if (u) {
      let T = this.handB[t],
        R = norm(d || sub(v.W, v.E)),
        N = this.fgs[t];
      this.t - N.t < 0.1 && (R = norm(vdamp(N.f, R, 22, this.w.dt), R));
      N.f = R;
      N.t = this.t;
      R = norm(reject(R, u), perp(u));
      let L = mul(u, -1),
        W = qmul(qbasis(R, L, cross(R, L)), T.qi),
        tt = norm(sub(v.W, v.E)),
        Q = qmul(W, qconj(x)),
        Z = 2 * Math.atan2(dot([Q[0], Q[1], Q[2]], tt), Q[3]),
        yt = wrap(Z);
      Math.abs(yt) > 1.8 && yt * this.tws[t] < 0 && (yt = -yt);
      let ht = clamp(yt, -1.25, 1.25);
      Math.abs(ht) > 0.3 && (this.tws[t] = Math.sign(ht));
      x = qmul(qaxis(tt, ht), x);
      S = qmul(qconj(x), W);
    }
    let M = qmul(qconj(v.qu), x);
    this.mix(f.arm, $, s);
    this.mix(f.fore, M, s);
    u && this.mix(f.hand, S, s);
    for (let T of [f.arm, f.fore, f.hand]) {
      this.K[T] = lerp(this.K[T], p, s);
      this.D[T] = lerp(this.D[T], c, s);
      this.F[T] = lerp(this.F[T], l, s);
    }
    let w = qrot(qconj(b), norm(sub(n, y)));
    return (this.mix(f.clav, qvec([0, -0.16 * f.s * Math.max(0, w[2]), 0.2 * f.s * Math.max(0, w[1] + 0.1)]), s), v);
  }
  legTo(t, n, s, A, { pole: a = null, K: p = 1, D: c = 1, F: l = 1, ext: _ = 0.995, calfWorld: u = true } = {}) {
    let d = SIDE[t],
      f = a || qrot(A, [0.1 * d.s, 0, 1]),
      j = solveLimb(this.legB[t], n, s, f, _);
    this.T[d.thigh] = qmul(qconj(A), j.qu);
    this.T[d.calf] = qmul(qconj(j.qu), j.qf);
    for (let y of [d.thigh, d.calf]) {
      this.K[y] = p;
      this.D[y] = c;
      this.F[y] = l;
    }
    return j;
  }
  footTo(t, n, s = 1, A = 1, a = 1, p = null) {
    let c = SIDE[t];
    this.T[c.foot] = qmul(qconj(p || this.b[c.calf].q), n);
    this.K[c.foot] = s;
    this.D[c.foot] = A;
    this.F[c.foot] = a;
  }
  headTo(t, n = 1, s = 0.8) {
    let A = norm(t),
      a = this.cq,
      p = qrot(qconj(a), A),
      c = clamp(Math.atan2(p[0], p[2]), -1.1, 1.1),
      l = clamp(-Math.asin(clamp(p[1], -1, 1)), -0.8, 0.8),
      _ = qmul(qaxis([0, 1, 0], c / 2), qaxis([1, 0, 0], l / 2));
    this.mix(I.neck, _, n);
    this.mix(I.head, _, n);
    this.K[I.neck] = lerp(this.K[I.neck], s, n);
    this.K[I.head] = lerp(this.K[I.head], s, n);
  }
  headUp(t = 1, n = 0.8, s = QI) {
    let A = qmul(qyaw(yawOf(this.cq)), s),
      a = qmul(qconj(this.cq), A),
      p = limit(qlog(a), 1),
      c = qvec(mul(p, 0.5));
    this.mix(I.neck, c, t);
    this.mix(I.head, c, t);
    this.K[I.neck] = lerp(this.K[I.neck], n, t);
    this.K[I.head] = lerp(this.K[I.head], n, t);
  }
  trunkForce(t) {
    for (let [n, s] of [
      [I.pelvis, 0.42],
      [I.spine1, 0.2],
      [I.chest, 0.38],
    ])
      this.b[n].force(mul(t, s));
  }
  legTorque(t, n, s) {
    let A = SIDE[t];
    for (let [a, p, c] of [
      [A.foot, A.calf, A.foot],
      [A.calf, A.thigh, A.calf],
      [A.thigh, I.pelvis, A.thigh],
    ]) {
      let l = limit(cross(sub(s, this.b[a].p), n), this.rig.parts[c].muscle[0] * 1.15);
      this.b[p].torque(l);
      this.b[c].torque(mul(l, -1));
    }
  }
  applyFlinch(t) {
    let n = this.flinch;
    n.t += t;
    let s = n.amt * smooth(0, 0.05, n.t) * (1 - smooth(0.16, 0.55, n.t));
    if (s <= 0.01) return;
    let A = qrot(qconj(this.cq), n.dir),
      a = [-0.16 * A[2] * -1 * s, 0, 0.14 * A[0] * -1 * s];
    for (let p of [I.spine, I.spine1, I.chest]) this.addRot(p, [a[0] * (A[2] < 0 ? 1 : -0.7), 0.1 * A[0] * s * -1, a[2]]);
    for (let p of SIDE) {
      this.addRot(p.clav, [0, -0.08 * p.s * s, 0.2 * p.s * s]);
      this.K[p.fore] = Math.min(1, this.K[p.fore] + 0.2 * s);
      this.addRot(p.fore, mul(this.rig.parts[p.fore].joint.hinge, 0.45 * s));
    }
    this.addRot(I.neck, [0.22 * s * (A[2] < 0 ? 1 : -0.4), 0, 0]);
  }
  nurse(t = 1, n = {}) {
    let s = this.wounds[this.wounds.length - 1];
    if (!s || this.dead) return false;
    let A = this.t - s.t,
      a = 1 - smooth(0.5, 1.4, A),
      p = Math.max(t, a * 0.95) * smooth(0.07, 0.24, A);
    if (p < 0.02) return false;
    let c = this.b[s.part],
      l = add(c.p, qrot(c.q, s.off)),
      _ = NAMES[s.part],
      u = 0;
    if (_ === 'chest') {
      let b = qrot(qconj(this.cq), sub(l, this.b[I.chest].p))[0];
      if (Math.abs(b) > 0.09) {
        let E = add(this.b[SIDE[b > 0 ? 0 : 1].arm].p, qrot(this.cq, [-Math.sign(b) * 0.035, -0.01, 0.075]));
        len(sub(E, l)) < 0.24 && ((l = E), (u = Math.sign(b)));
      }
    }
    let d = _.endsWith('L'),
      f = _.endsWith('R'),
      j = /arm|fore|hand/.test(_),
      y = false;
    return (
      SIDE.forEach((b, E) => {
        if (this.weak[b.arm] > 0.5 || (n.only !== undefined && n.only !== E) || (j && ((E === 0 && d) || (E === 1 && f)))) return;
        let C = /spine|pelvis|thigh|calf/.test(_),
          g = u ? (u > 0 ? 1 : 0) : d ? 0 : f || qrot(qconj(this.cq), sub(l, this.b[I.chest].p))[0] > 0 ? 1 : 0;
        if (!C && E !== g && !j && n.only === undefined) return;
        let v = add(this.b[s.part].c, [0, 0, 0]),
          k = u ? norm(qrot(this.cq, [u * 0.35, 0.3, 0.9])) : norm(sub(l, v), this.fwd(I.chest)),
          $ = norm(reject(sub(l, this.b[b.fore].p), k), this.left(I.chest)),
          x = mad(mad(l, k, 0.035), $, -0.075),
          S = E === g ? 0 : 0.05;
        this.reach(E, mad(x, this.left(I.chest), S * b.s), {
          w: p * (E === g ? 1 : 0.8),
          ext: 0.98,
          K: (n.K || 0.65) * (1 + 0.9 * a),
          D: 1,
          F: 0.6 + 0.6 * a,
          palm: k,
          fingers: $,
          pole: qrot(this.cq, dot(sub(l, this.b[I.chest].p), this.left(I.chest)) * b.s < -0.03 ? [0.45 * b.s, -0.65, 0.6] : [0.75 * b.s, -0.55, -0.25]),
        });
        y = true;
      }),
      y
    );
  }
  update() {
    let t = this.w.dt;
    if (
      ((this.t += t),
      (this.modeT += t),
      (this.idleT += t),
      (this._tick = (this._tick || 0) + 1),
      !this.dead && this.w.hazards.size && this._tick % 4 === 0 && (this.mode === 'anim' || this.mode === 'balance' || this.mode === 'getup') && this.threats(),
      this.mode === 'anim')
    ) {
      let n = this.animPose(t),
        s = this.fk(n.root, n.g);
      for (let A = 0; A < BONES; A++) this.b[A].moveTo(s[A], n.g[A]);
      if (this._wake) {
        let A = this._wake;
        if (((this._wake = null), this.activate('bump'), (this.alarm = 1), !A.kin)) {
          this.b[A.i].impulse(mul(A.J, 0.7), A.p);
          let a = PARENT[A.i];
          a >= 0 && this.b[a].impulse(mul(A.J, 0.3));
        }
        this.feel(A.i, A.J, Math.min(len(A.J), 90), A.kin ? null : A.p);
      } else {
        this.read();
        this.decay(t);
        return;
      }
    }
    this.read();
    this.decay(t);
    this.fric = null;
    this.held && this._hold(t);
    applyHits(this, t);
    this.mode === 'balance' && balance(this, t);
    this.mode === 'fall' && fall(this, t);
    (this.mode === 'fall' || this.mode === 'ground') && this._tick % 4 === 0 && readyGetup(this);
    this.mode === 'ground' && ground(this, t);
    this.mode === 'getup' && getup(this, t);
    this.mode !== 'anim' && ((!this.dead || this.tone > 0.3) && this.applyFlinch(t), this.drive());
  }
  decay(t) {
    this.rattle *= Math.exp(-t * 1.5);
    let n = this.recoil;
    if (n && this.mode !== 'anim') {
      n.t += t;
      let s = n.t < n.dur ? (Math.sin((Math.PI * n.t) / n.dur) * Math.PI) / 2 / n.dur : 0;
      if (n.t >= n.dur) this.recoil = null;
      else {
        let A = mul(n.dir, n.J * s);
        for (let [a, p] of [
          [I.chest, 0.45],
          [I.spine1, 0.25],
          [I.pelvis, 0.3],
        ])
          this.b[a].force(mul(A, p));
        this.b[I.chest].torque([0, n.tw * 42 * s * 0.16, 0]);
      }
    }
    for (let s = 0; s < BONES; s++) this.shock[s] *= Math.exp(-t * 5.5);
    if (
      ((this.pain = Math.max(0, this.pain - t * 0.06)),
      (this.wind = Math.max(0, this.wind - t * (this.mode === 'balance' ? 0.3 : 0.12))),
      (this.impact *= Math.exp(-t * 3)),
      this.soreE && (this.soreE *= Math.exp(-t * 0.4)),
      (this.alarm = Math.max(0, (this.alarm || 0) - t * 0.35)),
      this.dead)
    ) {
      let s = this.t - this.deadT,
        A = this.how === 'instant' ? 0.1 : this.how === 'slump' ? 1.6 : this.how === 'ko' ? 0.22 : 0.6,
        a = this.how === 'instant' ? 0.015 : this.how === 'ko' ? 0.05 : 0.03;
      this.tone = lerp(1, a, smooth(this.how === 'slump' ? 0.25 : 0, A, s));
    } else this.tone = damp(this.tone, this.opt.tone, 3, t);
  }
};
