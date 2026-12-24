// Rosie as the physics and the walkers' gait know her: the 22 joints of the game's other people, measured on her own body, and the way back from those to her skeleton.
import * as THREE from 'three';
import { REST, PAR, SIDE, RELAX, FIST } from './body.js';
import { INDEX, BONES } from './rig.js';
import { shapesOf } from '../ragdoll/rig.js';

const R = n => REST[INDEX[n]].toArray(), limb = s => ['clav', 'arm', 'fore', 'hand'].map(n => n + s), leg = s => ['thigh', 'shin', 'foot', 'toe'].map(n => n + s);
/** Her bone for each of the 22. She has one spine bone where they have two. */
const HERS = ['hips', 'spine', 'spine', 'chest', 'neck', 'head', ...limb('L'), ...limb('R'), ...leg('L'), ...leg('R')], AT = HERS.map(n => INDEX[n]);
const J = [[0, R('thighL')[1], 0], [0, 1.08, .015], [0, 1.2, .022], [0, 1.33, .027], ...HERS.slice(4).map(R)];
const FING = ['L', 'R'].map(s => { const { P, ax } = SIDE[s].fingers.middle; return [P[0].toArray(), P[1].toArray(), ax.toArray()]; });
const M = new THREE.Matrix4(), W = new THREE.Matrix4(), T = new THREE.Vector3(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);

/** Her measures, read off the light version of her body. */
export function bodyOf(hero) {
  const g = hero.L.far[0].geometry.attributes, L = J.map(() => []), part = new Map(); for (const [i, n] of HERS.entries()) if (i > 3) part.set(INDEX[n], i);
  // the small bones that only smooth a joint, and the fingers, go with the big one next to them
  for (const [i, [n]] of BONES.entries()) { if (part.has(i)) continue; const s = n.at(-1), k = n.slice(0, -1), to = { elbow: 'fore', twist: 'fore', knee: 'shin', hip: 'thigh' }[k]; if (to) part.set(i, part.get(INDEX[to + s])); else if (/^(thumb|index|middle|ring|little)/.test(n)) part.set(i, part.get(INDEX['hand' + s])); else if (n !== 'bag' && i > INDEX.head) part.set(i, 5); }
  for (let v = 0; v < g.position.count; v++) {
    if (g.kind.getX(v) > 1.5) continue; /* hair */ const p = [g.position.getX(v), g.position.getY(v), g.position.getZ(v)], w = {}; for (let j = 0; j < 4; j++) { const b = g.skinIndex.getComponent(v, j), k = b <= INDEX.chest ? (p[1] < 1.04 ? 0 : p[1] < 1.15 ? 1 : p[1] < 1.27 ? 2 : 3) : part.get(b); if (k !== undefined) w[k] = (w[k] || 0) + g.skinWeight.getComponent(v, j); }
    for (const k in w) if (w[k] > .42) L[k].push(p.map((c, j) => c - J[k][j]));
  }
  return { id: 'rosie', J, H: 1.75, fing: FING, skin: shapesOf(L) };
}

/** Her bones as she is now, 12 numbers for each of the 22, in the space of somebody who stands at p: { x, y, z, yaw }. */
export function bonesFrom(hero, p, out = new Float32Array(22 * 12)) {
  const B = hero.body; hero.root.updateMatrixWorld(true); W.compose(T.set(p.x, p.y, p.z), Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -p.yaw), ONE).invert().multiply(hero.root.matrixWorld);
  for (let i = 0; i < 22; i++) { const b = AT[i], c = REST[b]; M.makeRotationFromQuaternion(B.q[b]); T.copy(c).applyQuaternion(B.q[b]).negate().add(B.p[b]); M.setPosition(T).premultiply(W); const e = M.elements; for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) out[i * 12 + r * 4 + k] = e[k * 4 + r]; } return out;
}

/** Poses her by 22 such rows, in the space of hero.root. face: as Body.face() takes it. gait: { ph, go, run } if she is on foot, for arms that swing. */
export function follow(hero, m, face, gait) {
  const at = 0;
  const B = hero.body, q = B.q, I = INDEX, get = (i, o) => { const a = at + i * 12; M.set(m[a], m[a + 1], m[a + 2], 0, m[a + 4], m[a + 5], m[a + 6], 0, m[a + 8], m[a + 9], m[a + 10], 0, 0, 0, 0, 1); return o.setFromRotationMatrix(M).normalize(); };
  for (let i = 0; i < 22; i++) if (i !== 2) get(i, q[AT[i]]); q[I.spine].slerp(get(2, Q), .5); const c = REST[0]; B.p[0].set(...[0, 4, 8].map(r => m[at + r] * c.x + m[at + r + 1] * c.y + m[at + r + 2] * c.z + m[at + r + 3]));
  between(B); chain(B); if (gait) swing(B, gait); for (const s of 'LR') B.fingers(s, gait?.run ? LOOSE : RELAX); if (face) B.face(face); B.commit();
}
/** Her own arms on foot. She was modelled with them held out from her sides, so those of the other people (people/pose.js) would swing far too wide and high on her. Each goes with the leg of the other side. */
function swing(B, { ph, go, run }) {
  const C = B.Q('chest'), mix = (a, b, k) => a + (b - a) * k; for (const [s, m] of [['L', -1], ['R', 1]]) {
    const fw = (.5 + .5 * m * Math.cos(ph * Math.PI * 2 - .22)) * go + .5 * (1 - go), { la, lf } = SIDE[s], up = run ? mix(-.8, .3, fw) : mix(-.3, .24, fw) * go, bend = run ? mix(1.35, 1.75, fw) : mix(.16, .3 + .16 * go, fw), out = run ? .2 : .13, inw = run ? mix(.08, .42, fw) : .02;
    const e = new THREE.Vector3(m * out, -Math.cos(up), -Math.sin(up)).normalize().multiplyScalar(la), w = new THREE.Vector3(-m * inw, -Math.cos(up + bend), -Math.sin(up + bend)).normalize().multiplyScalar(lf).add(e), pole = e.clone().addScaledVector(w, -.5).normalize().applyQuaternion(C), at = w.applyQuaternion(C).add(B.P('arm' + s));
    B.arm(s, at, C.clone(), pole); B.arm(s, at, B.Q('fore' + s).clone(), pole);
  }
}
/** Hands of somebody who runs: half closed. */
const LOOSE = Object.fromEntries(Object.entries(RELAX).map(([f, a]) => [f, a.map((x, i) => x + (FIST[f][i] - x) * .5)]));
/** The bones that only smooth a joint, halfway between their neighbours. */
function between(B) {
  const q = B.q, I = INDEX; q[I.bag].copy(q[I.chest]); for (const n of ['lipU', 'lipD']) q[I[n]].copy(q[I.head]);
  for (const s of 'LR') { q[I['elbow' + s]].slerpQuaternions(q[I['arm' + s]], q[I['fore' + s]], .5); q[I['hip' + s]].slerpQuaternions(q[0], q[I['thigh' + s]], .5); q[I['knee' + s]].slerpQuaternions(q[I['thigh' + s]], q[I['shin' + s]], .5); for (const n of ['eye', 'lid', 'low', 'brow', 'cheek', 'corn']) q[I[n + s]].copy(q[I.head]);
    // part of the hand's roll goes into the forearm, as in Body.arm()
    const F = q[I['fore' + s]], ax = SIDE[s].fore.clone().normalize().applyQuaternion(F), k = Q.copy(F).invert().premultiply(q[I['hand' + s]]), a = 2 * Math.atan2(k.x * ax.x + k.y * ax.y + k.z * ax.z, k.w); q[I['twist' + s]].copy(F).premultiply(Q2.setFromAxisAngle(ax, Math.atan2(Math.sin(a), Math.cos(a)) * .6)); }
}
const chain = B => { for (let i = 1; i < BONES.length; i++) { const j = PAR[i]; B.p[i].copy(REST[i]).sub(REST[j]).applyQuaternion(B.q[j]).add(B.p[j]); } };

/** Remembers how she is, wherever she then goes. */
export function keep(hero) { const { root, body: B } = hero; root.updateMatrixWorld(true); return { p: B.p[0].clone().applyMatrix4(root.matrixWorld), q: B.q.map(q => root.quaternion.clone().multiply(q)) }; }
/** From a remembered pose (k 0) to the one she has just been given (k 1). */
export function ease(hero, was, k) {
  if (k >= 1) return; const { root, body: B } = hero, inv = root.quaternion.clone().invert(); k = k * k * (3 - 2 * k); root.updateMatrixWorld(true); const p = was.p.clone(); root.worldToLocal(p); B.p[0].lerpVectors(p, B.p[0], k); B.q.forEach((q, i) => q.slerpQuaternions(Q.copy(inv).multiply(was.q[i]), q.clone(), k)); chain(B); B.commit();
}
