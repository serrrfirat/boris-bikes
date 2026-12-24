export const clamp = (i, t, n) => (i < t ? t : i > n ? n : i);
export const sat = (i) => (i < 0 ? 0 : i > 1 ? 1 : i);
export const lerp = (i, t, n) => i + (t - i) * n;
export const smooth = (i, t, n) => {
  let s = sat((n - i) / (t - i));
  return s * s * (3 - 2 * s);
};
export const damp = (i, t, n, s) => i + (t - i) * (1 - Math.exp(-n * s));
export const add = (i, t) => [i[0] + t[0], i[1] + t[1], i[2] + t[2]];
export const sub = (i, t) => [i[0] - t[0], i[1] - t[1], i[2] - t[2]];
export const mul = (i, t) => [i[0] * t, i[1] * t, i[2] * t];
export const mad = (i, t, n) => [i[0] + t[0] * n, i[1] + t[1] * n, i[2] + t[2] * n];
export const dot = (i, t) => i[0] * t[0] + i[1] * t[1] + i[2] * t[2];
export const cross = (i, t) => [i[1] * t[2] - i[2] * t[1], i[2] * t[0] - i[0] * t[2], i[0] * t[1] - i[1] * t[0]];
export const len = (i) => Math.hypot(i[0], i[1], i[2]);
export const norm = (i, t = [0, 1, 0]) => {
  let n = len(i);
  return n > 1e-9 ? [i[0] / n, i[1] / n, i[2] / n] : t.slice();
};
export const vlerp = (i, t, n) => [i[0] + (t[0] - i[0]) * n, i[1] + (t[1] - i[1]) * n, i[2] + (t[2] - i[2]) * n];
export const vdamp = (i, t, n, s) => vlerp(i, t, 1 - Math.exp(-n * s));
export const limit = (i, t) => {
  let n = len(i);
  return n > t ? mul(i, t / n) : i;
};
export const flat = (i) => [i[0], 0, i[2]];
export const reject = (i, t) => mad(i, t, -dot(i, t));
export const perp = (i) => {
  let t = Math.abs(i[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  return norm(cross(i, t));
};
export const QI = [0, 0, 0, 1];
export const qmul = (i, t) => [
  i[3] * t[0] + i[0] * t[3] + i[1] * t[2] - i[2] * t[1],
  i[3] * t[1] - i[0] * t[2] + i[1] * t[3] + i[2] * t[0],
  i[3] * t[2] + i[0] * t[1] - i[1] * t[0] + i[2] * t[3],
  i[3] * t[3] - i[0] * t[0] - i[1] * t[1] - i[2] * t[2],
];
export const qconj = (i) => [-i[0], -i[1], -i[2], i[3]];
const qnorm = (i) => {
  let t = Math.hypot(i[0], i[1], i[2], i[3]) || 1;
  return [i[0] / t, i[1] / t, i[2] / t, i[3] / t];
};
export const qrot = (i, t) => {
  let [n, s, A, a] = i,
    p = 2 * (s * t[2] - A * t[1]),
    c = 2 * (A * t[0] - n * t[2]),
    l = 2 * (n * t[1] - s * t[0]);
  return [t[0] + a * p + s * l - A * c, t[1] + a * c + A * p - n * l, t[2] + a * l + n * c - s * p];
};
export const qaxis = (i, t) => {
  let n = Math.sin(t / 2);
  return [i[0] * n, i[1] * n, i[2] * n, Math.cos(t / 2)];
};
export const qvec = (i) => {
  let t = len(i);
  return t < 1e-8 ? [i[0] / 2, i[1] / 2, i[2] / 2, 1] : qaxis(mul(i, 1 / t), t);
};
export const qlog = (i) => {
  let [t, n, s, A] = i;
  A < 0 && ((t = -t), (n = -n), (s = -s), (A = -A));
  let a = Math.hypot(t, n, s);
  if (a < 1e-8) return [2 * t, 2 * n, 2 * s];
  let p = (2 * Math.atan2(a, A)) / a;
  return [t * p, n * p, s * p];
};
export const qnlerp = (i, t, n) => {
  let s = i[0] * t[0] + i[1] * t[1] + i[2] * t[2] + i[3] * t[3] < 0 ? -1 : 1;
  return qnorm([i[0] + (s * t[0] - i[0]) * n, i[1] + (s * t[1] - i[1]) * n, i[2] + (s * t[2] - i[2]) * n, i[3] + (s * t[3] - i[3]) * n]);
};
export const qslerp = (i, t, n) => {
  let s = qmul(qconj(i), t);
  return qnorm(qmul(i, qvec(mul(qlog(s), n))));
};
export const qfromto = (i, t) => {
  let n = dot(i, t);
  if (n < -0.99999) return qaxis(perp(i), Math.PI);
  let s = cross(i, t);
  return qnorm([s[0], s[1], s[2], 1 + n]);
};
export const qbasis = (i, t, n) => {
  let s = i[0],
    A = i[1],
    a = i[2],
    p = t[0],
    c = t[1],
    l = t[2],
    _ = n[0],
    u = n[1],
    d = n[2],
    f = s + c + d,
    j;
  return f > 0
    ? ((j = Math.sqrt(f + 1) * 2), [(l - u) / j, (_ - a) / j, (A - p) / j, j / 4])
    : s > c && s > d
      ? ((j = Math.sqrt(1 + s - c - d) * 2), [j / 4, (p + A) / j, (_ + a) / j, (l - u) / j])
      : c > d
        ? ((j = Math.sqrt(1 + c - s - d) * 2), [(p + A) / j, j / 4, (u + l) / j, (_ - a) / j])
        : ((j = Math.sqrt(1 + d - s - c) * 2), [(_ + a) / j, (u + l) / j, j / 4, (A - p) / j]);
};
export const qyaw = (i) => [0, Math.sin(i / 2), 0, Math.cos(i / 2)];
export const yawOf = (i) => {
  let t = qrot(i, [0, 0, 1]);
  return Math.atan2(t[0], t[2]);
};
export const wrap = (i) => {
  for (; i > Math.PI;) i -= 2 * Math.PI;
  for (; i < -Math.PI;) i += 2 * Math.PI;
  return i;
};
export const DEG = Math.PI / 180;
export const Rng = class {
  constructor(t = 1) {
    this.s = t >>> 0 || 1;
  }
  next() {
    let t = (this.s += 1831565813);
    return ((t = Math.imul(t ^ (t >>> 15), t | 1)), (t ^= t + Math.imul(t ^ (t >>> 7), t | 61)), ((t ^ (t >>> 14)) >>> 0) / 4294967296);
  }
  range(t, n) {
    return t + (n - t) * this.next();
  }
  sign() {
    return this.next() < 0.5 ? -1 : 1;
  }
};
export const noise1 = (i, t = 0) => {
  let n = Math.floor(i),
    s = i - n,
    A = (p) => {
      let c = Math.sin((p + t * 57.31) * 127.1) * 43758.5453;
      return (c - Math.floor(c)) * 2 - 1;
    },
    a = s * s * (3 - 2 * s);
  return A(n) + (A(n + 1) - A(n)) * a;
};
/** Quaternion of the turn in a row-major 3x4 matrix at m[o]. */
export const toQ = (m, o = 0) => {
  const a = m[o],
    b = m[o + 1],
    c = m[o + 2],
    d = m[o + 4],
    e = m[o + 5],
    f = m[o + 6],
    g = m[o + 8],
    h = m[o + 9],
    i = m[o + 10],
    t = a + e + i;
  let q;
  if (t > 0) q = [h - f, c - g, d - b, 1 + t];
  else if (a > e && a > i) q = [1 + a - e - i, b + d, c + g, h - f];
  else if (e > i) q = [b + d, 1 + e - a - i, f + h, c - g];
  else q = [c + g, f + h, 1 + i - a - e, d - b];
  const k = 1 / Math.hypot(...q);
  return q.map((x) => x * k);
};
/** The other way: rows of four, the last of each untouched. */
export const toM = ([x, y, z, w], m) => {
  m[0] = 1 - 2 * (y * y + z * z);
  m[1] = 2 * (x * y - w * z);
  m[2] = 2 * (x * z + w * y);
  m[4] = 2 * (x * y + w * z);
  m[5] = 1 - 2 * (x * x + z * z);
  m[6] = 2 * (y * z - w * x);
  m[8] = 2 * (x * z - w * y);
  m[9] = 2 * (y * z + w * x);
  m[10] = 1 - 2 * (x * x + y * y);
  return m;
};
