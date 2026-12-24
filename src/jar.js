// What makes a crash feel heavy: the world all but stops for a moment, and the picture is jolted. src/main.js draws through this; nothing in the ride itself changes.
import * as THREE from 'three';
import { clamp } from './data.js';
import { quiet, wave } from './feel.js';

/** How slowly the world runs while it is held, the longest it is held (s), how fast a jolt dies away (1/s), and the most it turns the picture: [up and down, side to side, tilt] (rad). */
const CREEP = .04, LONGEST = .13, FADE = 1.9, TURN = [.05, .042, .07], SHIFT = .07;
const E = new THREE.Euler(0, 0, 0, 'YXZ'), Q = new THREE.Quaternion(), V = new THREE.Vector3();

export class Jar {
  constructor() { this.hold = 0; this.k = 0; this.t = 0; this.push = new THREE.Vector3(); this.p = new THREE.Vector3(); this.q = new THREE.Quaternion(); }
  /** hard: 0..1; hold: how long the world stops, s; way: [x, z], the way the rider was going when it happened. */
  hit(hard, hold = 0, way) { hard = clamp(hard, 0, 1); this.hold = Math.max(this.hold, Math.min(hold, LONGEST)); if (hard <= this.k) return; this.k = hard; if (way) { const l = Math.hypot(...way) || 1; this.push.set(way[0] / l, 0, way[1] / l); } else this.push.set(0, 0, 0); }
  /** Takes a frame's real time and gives back how much of it the world gets. */
  pass(raw, dt) { this.t += raw; if (this.hold > 0) { this.hold -= raw; return dt * CREEP; } this.k = Math.max(0, this.k - raw * FADE * (.35 + this.k)); return dt; }
  /** Draws with the picture jolted, then puts the camera back, so that what follows it never sees the jolt. */
  draw(cam, f) {
    if (this.k < .01 || quiet.matches) return f(); const a = this.k * this.k, t = this.t * 17; this.p.copy(cam.position); this.q.copy(cam.quaternion);
    cam.position.addScaledVector(this.push, SHIFT * a).add(V.set(wave(t, 41), wave(t, 42), wave(t, 43)).multiplyScalar(SHIFT * .4 * a)); cam.quaternion.multiply(Q.setFromEuler(E.set((wave(t, 44) - .5) * TURN[0] * a, wave(t, 45) * TURN[1] * a, wave(t * .8, 46) * TURN[2] * a))); cam.updateMatrixWorld();
    try { f(); } finally { cam.position.copy(this.p); cam.quaternion.copy(this.q); cam.updateMatrixWorld(); }
  }
}
