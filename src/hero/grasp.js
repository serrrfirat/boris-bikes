// How a phone lies in her right hand: for her own view of it (src/phone/held.js) and for the view from outside (texting() in acts.js).
import * as THREE from 'three';
import { SIDE, turn } from './body.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** how thick the phone is, m */
export const DEEP = .0085;
/** at: this point of the palm (the hand's own numbers, cm) touches the back of the phone at `on` (m from its middle); d: the way the fingers point, n: the way the palm faces; to: from the wrist to the shoulder and pole: the way of the elbow, both only for her own view. */
export const GRASP = {
  at: [7.2, .2, -1.9], on: [.0025, -.030], d: V(-.82, .57, -.02), n: V(.06, .03, 1), to: V(.24, -.44, .2), pole: V(.7, -.9, .1),
  grip: { thumb: [-.42, .1, .2, 0], index: [-.12, .5, 1.3, .2], middle: [.03, .77, 1.22, .1], ring: [.1, .8, 1.22, .03], little: [.12, .76, 1.2, -.05] },
};
/** place and turn of the wrist, for a phone at 0 that is upright with its glass towards +z */
export function clasp(P = GRASP) { const H = SIDE.R, q = turn(H.d, H.n, P.d, P.n); return { p: V(P.on[0], P.on[1], -DEEP / 2).sub(H.pt(...P.at).sub(H.pt(0, 0, 0)).applyQuaternion(q)), q }; }
