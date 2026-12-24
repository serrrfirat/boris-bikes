import { add, clamp, damp, qrot } from './math.js';
import { SIDE, solveLimb } from './rig.js';
/** Puts both feet of a standing pose on the ground, wherever that is, and lowers the hips to match. */
export function plantFeet(i, t, n, s) {
  let A = i.animRoot.p[1],
    a = (i.plant ??= [0, 0]),
    p = i.fk(t, n);
  if (
    (SIDE.forEach((l, _) => {
      let u = i.groundAt(p[l.foot], 0.45, 0.6),
        d = u ? clamp(u.y - A, -0.4, 0.4) : 0;
      a[_] = s ? damp(a[_], d, 22, s) : d;
    }),
    Math.abs(a[0]) < 0.008 && Math.abs(a[1]) < 0.008)
  )
    return t;
  let c = Math.min(a[0], a[1], 0);
  return (
    (t = [t[0], t[1] + c, t[2]]),
    SIDE.forEach((l, _) => {
      let u = add(p[l.thigh], [0, c, 0]),
        d = add(p[l.foot], [0, a[_], 0]),
        f = solveLimb(i.legB[_], u, d, qrot(n[0], [0.1 * l.s, 0, 1]), 0.998);
      n[l.thigh] = f.qu;
      n[l.calf] = f.qf;
    }),
    t
  );
}
