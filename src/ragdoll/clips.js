import { lerp, qmul, qnlerp } from './math.js';
import { PARENT } from './rig.js';
const Clip = class {
  constructor(t, n) {
    Object.assign(this, t);
    this.root = new Float32Array(n.slice(t.off, t.off + t.n * 12));
    this.rot = new Int16Array(n.slice(t.off + t.n * 12, t.off + t.n * 12 + t.n * 176));
    this.dur = (t.n - 1) / t.fps;
  }
  sample(t) {
    let n = t * this.fps;
    if (this.loop) {
      let l = this.n - 1;
      n = ((n % l) + l) % l;
    } else n = Math.min(Math.max(n, 0), this.n - 1);
    let s = Math.floor(n),
      A = Math.min(s + 1, this.n - 1),
      a = n - s,
      p = [];
    for (let l = 0; l < 22; l++) {
      let _ = s * 88 + l * 4,
        u = A * 88 + l * 4,
        d = 1 / 32767,
        f = this.rot;
      p.push(qnlerp([f[_] * d, f[_ + 1] * d, f[_ + 2] * d, f[_ + 3] * d], [f[u] * d, f[u + 1] * d, f[u + 2] * d, f[u + 3] * d], a));
    }
    let c = this.root;
    return {
      root: [0, 1, 2].map((l) => lerp(c[s * 3 + l], c[A * 3 + l], a)),
      l: p,
    };
  }
  get travel() {
    let t = (this.n - 1) * 3;
    return [this.root[t] - this.root[0], 0, this.root[t + 2] - this.root[2]];
  }
};
/** Reads the recordings: j is public/data/getups.json. */
export function readClips(j) {
  const s = atob(j.b),
    a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return Object.fromEntries(j.clips.map((c) => [c.name, new Clip(c, a.buffer)]));
}
/** The same recordings for legs of another length: only how high the hips are and how far they travel changes. */
export const fitClips = (C, k) =>
  Object.fromEntries(
    Object.entries(C).map(([n, c]) => {
      const o = Object.create(c);
      o.root = c.root.map((x) => x * k);
      return [n, o];
    }),
  );
/** Height of the hips above the ground when the recorded person stands. */
export const HIP = 0.895;
export const toWorld = (i) => {
  let t = [];
  for (let n = 0; n < 22; n++) t.push(PARENT[n] < 0 ? i[n] : qmul(t[PARENT[n]], i[n]));
  return t;
};
