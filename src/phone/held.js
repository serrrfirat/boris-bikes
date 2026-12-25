// The phone as a thing in her hand. Through her own eyes: her right arm, cut from the same model as the rest of her, holds up a phone whose glass lies exactly where the page draws the screen (phone.js), so that it can still be read and pressed. From outside: the same phone in the hand of the Hero.
import * as THREE from 'three';
import { Body } from '../hero/body.js'; import { INDEX } from '../hero/rig.js'; import { GRASP, DEEP, clasp } from '../hero/grasp.js'; import { looks, bodyGeo } from '../hero/skin.js'; import { quiet } from '../feel.js'; import { clamp } from '../data.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), WIDE = .075, AWAY = .34; // metres; AWAY: how far from her eye it is drawn. The hand is enlarged to match, for a real one would be too close to read
/** The phone itself: x right, y up, the glass towards +z, its middle at 0. ratio: height to width; r: how round the corners are, to the width. */
export function handset(ratio = 1.955, r = .128) {
  const w = WIDE / 2, h = w * ratio, c = WIDE * r, s = new THREE.Shape(), b = .0012; const x = w - b, y = h - b, k = c - b;
  s.moveTo(-x + k, -y); s.lineTo(x - k, -y); s.absarc(x - k, -y + k, k, -Math.PI / 2, 0); s.lineTo(x, y - k); s.absarc(x - k, y - k, k, 0, Math.PI / 2); s.lineTo(-x + k, y); s.absarc(-x + k, y - k, k, Math.PI / 2, Math.PI); s.lineTo(-x, -y + k); s.absarc(-x + k, -y + k, k, Math.PI, Math.PI * 1.5);
  const g = new THREE.ExtrudeGeometry(s, { depth: DEEP - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 10 }); g.translate(0, 0, -DEEP / 2 + b); return g;
}
export const caseLook = () => { const m = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: .38, metalness: .55 }); m.name = 'phone'; return m; };

export class Held {
  constructor(scene, hero, el) {
    this.hero = hero; this.el = el; this.on = false; const G = this.root = new THREE.Group(); G.name = 'held'; G.visible = false; G.matrixAutoUpdate = false; scene.add(G);
    this.body = new Body(); this.skel = new THREE.Skeleton(this.body.bones); this.pose(); G.add(this.body.root); this.case = new THREE.Mesh(handset(), caseLook()); this.case.receiveShadow = true; this.case.frustumCulled = false; G.add(this.case);
    { const w = clasp(), m = this.other = new THREE.Mesh(handset(), this.case.material), g = new THREE.Mesh(new THREE.PlaneGeometry(WIDE * .92, WIDE * 1.86), new THREE.MeshBasicMaterial({ color: 0xc9d6e2 })); g.position.z = DEEP / 2 + .0003; m.add(g); m.quaternion.copy(w.q).invert(); m.position.copy(w.p).negate().applyQuaternion(m.quaternion); m.castShadow = true; m.visible = false; hero.body.bones[INDEX.handR].add(m); } // for the view from outside
  }
  /** Her arm, from tools/hero/hold-bake.mjs. It wears the skin and cloth of the Hero. */
  async load() { const r = await fetch('./data/hero-hold.json'); if (!r.ok) throw new Error('hero-hold ' + r.status); const arm = this.arm = new THREE.SkinnedMesh(bodyGeo(await r.json()), looks().body); arm.frustumCulled = false; arm.receiveShadow = true; this.root.add(arm); arm.bind(this.skel, new THREE.Matrix4()); return this; }
  /** Closes her hand round it. Only the arm counts; the rest of the bones stay where they are. */
  pose(P = GRASP) { const B = this.body, { p, q } = clasp(P), I = INDEX; B.rest(); B.p[I.chest].add(p.clone().add(P.to).sub(B.p[I.armR])); for (let n = 0; n < 2; n++) this.short = B.arm('R', p, q, P.pole, 0); B.fingers('R', P.grip); B.commit(); }
  /** Every frame, just before drawing. up: the phone is out; mine: she is seen through her own eyes. The page moves its phone (style.css); this one goes with it, dot for dot. */
  follow(cam, up, mine, bike) {
    const H = this.hero, e = this.el; H.calls = up && !mine; this.other.visible = H.on && H.s.phone > .35; const could = mine && !!this.arm; if (this.can !== could) { this.can = could; e.classList.toggle('held', could); }
    let m = null; if (could && (up || this.on)) { const t = quiet.matches ? 0 : clamp((bike.bump || 0) * 420, -14, 14), x = quiet.matches ? 0 : clamp((bike.lean || 0) * 26, -8, 8); e.style.translate = `${x.toFixed(1)}px ${(-t).toFixed(1)}px`; const c = getComputedStyle(e); if (up || c.visibility !== 'hidden') { m = c.transform === 'none' ? [1, 0, 0, 1, 0, 0] : c.transform.slice(7, -1).split(',').map(Number); m[4] += x; m[5] -= t; this.org = c.transformOrigin.split(' ').map(parseFloat); } }
    if (this.on !== !!m) { this.on = !!m; this.root.visible = this.on; if (!m) e.style.translate = ''; const h = bike.hands.geometry, a = bike.arms.geometry; if (h.index) h.setDrawRange(this.on ? h.index.count / 2 : 0, Infinity); if (a.index) a.setDrawRange(0, this.on ? a.index.count / 2 : Infinity); /* the right hand is off the bars: src/rider.js puts it first of the two, and its sleeve last */ } if (!m) return;
    const w = e.offsetWidth, h = e.offsetHeight, ratio = h / w; if (Math.abs(ratio - (this.ratio ?? 1.955)) > .003) { this.ratio = ratio; this.case.geometry.dispose(); this.case.geometry = handset(ratio, 40 / w); }
    const ox = this.org[0], oy = this.org[1], x = w / 2 - ox, y = h / 2 - oy; this.set(cam, e.offsetLeft + ox + m[0] * x + m[2] * y + m[4], e.offsetTop + oy + m[1] * x + m[3] * y + m[5], w, innerWidth, innerHeight, -Math.atan2(m[1], m[0]));
  }
  /** px, py: the middle of the phone on the page; w: its width there; a: how far it is turned */
  set(cam, px, py, w, W, H, a = 0) { const f = 2 * AWAY * Math.tan(cam.fov * Math.PI / 360) / H /* metres to a dot */, s = w * f / WIDE; M.makeRotationZ(a).scale(S.set(s, s, s)).setPosition((px - W / 2) * f, (H / 2 - py) * f, -AWAY + -DEEP / 2 * s); this.root.matrix.multiplyMatrices(cam.matrixWorld, M); this.root.matrixWorldNeedsUpdate = true; }
}
const M = new THREE.Matrix4(), S = new THREE.Vector3();
