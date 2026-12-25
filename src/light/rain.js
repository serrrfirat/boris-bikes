// Rain: drops that fall round the rider, and the small splashes where they meet the ground.
// The drops are sums on the graphics chip. The splashes are placed here, because only src/streets.js knows road from pavement from river.
// The idea of recycled drops with splashes on their own clock is from ektogamat's threejs-conference (MIT), as described at blueprintbin.com/weather-effects; the code is our own.
import * as THREE from 'three';
import { U } from '../data.js';
import { phone } from '../lean.js';

const DROPS = phone ? 2200 : 4200, HITS = phone ? 700 : 1500, LIFE = .38, FALL = [8.5, 2], WIND = 1.1; // how many; seconds a splash lasts; metres a second: slowest drop, and how much faster the quickest falls; the wind
// alpha in the picture is a note to the finishing pass (how much a wet road mirrors), so it is left alone
const mat = (name, o) => new THREE.ShaderMaterial({ name, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, ...o });
const many = (key, size, n, usage) => { const g = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1)), a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size); a.setUsage(usage); g.setAttribute(key, a); g.instanceCount = n; return [g, a]; };

export class Rain extends THREE.Group {
  constructor() {
    super(); const [g, a] = many('a', 3, DROPS, THREE.StaticDrawUsage); for (let i = 0; i < a.array.length; i++) a.array[i] = Math.random();
    // each streak is the way a drop moves as the rider sees it: ride fast and the rain comes at you
    this.ride = { value: new THREE.Vector3() }; const drops = new THREE.Mesh(g, mat('rain', { uniforms: { t: U.uTime, n: U.uNight, ride: this.ride }, vertexShader: `attribute vec3 a; uniform float t; uniform vec3 ride; varying vec2 v; varying float k;
      void main() { float s = ${FALL[0].toFixed(1)} + a.x * ${FALL[1].toFixed(1)}; vec3 c = cameraPosition, b = vec3(30., 17., 30.), q = a * b; q.y -= t * s; q.x += t * ${WIND.toFixed(1)}; vec3 w = mod(q - c, b) - b * .5 + c, go = vec3(${WIND.toFixed(1)}, -s, 0.) - ride, ax = normalize(go), to = c - w; float d = length(to); vec3 side = cross(ax, to); side /= max(length(side), 1e-4);
        w += ax * position.y * mix(.045, .095, a.z) * length(go) + side * position.x * max(.007, d * .0019); v = uv; k = smoothstep(.7, 2.2, d) * smoothstep(15., 7., d) * mix(.35, 1., a.y); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: 'uniform float n; varying vec2 v; varying float k; void main() { float e = 1. - abs(v.x * 2. - 1.); e *= smoothstep(0., .25, v.y) * smoothstep(1., .6, v.y); gl_FragColor = vec4(mix(vec3(.86, .89, .93), vec3(.55, .52, .47), n), e * k * .3); }' }));
    // a splash: a flat ring that widens, and three thin spikes of water that jump and fall back. s: place, and when it began
    const [h, s] = many('s', 4, HITS, THREE.DynamicDrawUsage); s.array.fill(-1e3); this.s = s; const hits = this.hits = new THREE.Mesh(h, mat('rain-splash', { uniforms: { t: U.uTime, n: U.uNight }, vertexShader: `attribute vec4 s; uniform float t; varying vec2 v; varying float f, r, k;
      void main() { f = (t - s.w) / ${LIFE}; if (f <= 0. || f >= 1.) { gl_Position = vec4(0., 0., 2., 1.); return; } r = fract(s.x * 7.31 + s.z * 3.17); float z = mix(.05, .15, r) * (.55 + f * .6); vec4 p = viewMatrix * vec4(s.xyz, 1.); k = smoothstep(14., 9., -p.z) * smoothstep(.5, 1.4, -p.z); p.xy += vec2(position.x, position.y + .32) * z; v = position.xy; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `uniform float n; varying vec2 v; varying float f, r, k; void main() { float y = v.y + .32, ring = smoothstep(.09, 0., abs(length(vec2(v.x, y * 3.4)) - .06 - .38 * sqrt(f))) * (1. - f) * (1. - f), top = 2.48 * f * (1. - f), j = 0.;
        for (int i = 0; i < 3; i++) { float x = v.x - ((float(i) - 1.) * .16 + (r - .5) * .12) * (.4 + y * 2.2); j += smoothstep(.045, 0., abs(x)) * smoothstep(-.02, .07, y) * smoothstep(top * (.55 + .45 * fract(r * 9. + float(i) * .41)) + .001, 0., y); }
        gl_FragColor = vec4(mix(vec3(.84, .87, .9), vec3(.72, .64, .52), n), min(ring * .55 + j * .8, 1.) * k * .55); }` }));
    drops.renderOrder = 20; hits.renderOrder = 19; for (const o of [drops, hits]) { o.frustumCulled = false; this.add(o); } this.visible = false; this.was = new THREE.Vector3(1e9, 0, 0); this.then = 0;
  }
  /** Once a frame while it rains: cam sees it, streets knows the ground, [vx, vz] is how fast the rider goes. */
  update(cam, streets, vx = 0, vz = 0) {
    this.ride.value.set(vx, 0, vz); const t = U.uTime.value, c = cam.position, A = this.s.array, e = cam.matrixWorld.elements, yaw = Math.atan2(-e[8], -e[10]), wide = 2 * Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect) + .3; if (t === this.then) return;
    const fresh = c.distanceTo(this.was) > 6 || t < this.then || t - this.then > 1; this.was.copy(c); this.then = t; // after a jump all of them start again, at different moments
    let n = 0; for (let i = 0; i < HITS; i++) { const o = i * 4; if (!fresh && t - A[o + 3] < LIFE) continue; const r = 1.3 + Math.random() ** .7 * 12.5, a = yaw + (Math.random() - .5) * wide, x = c.x + Math.sin(a) * r + vx * .2, z = c.z + Math.cos(a) * r + vz * .2, on = streets.surface(x, z); n++;
      A[o] = x; A[o + 1] = (on ? streets.height(x, z) : 0) + .015; A[o + 2] = z; A[o + 3] = fresh ? t - Math.random() * LIFE : t + Math.random() * .05; if (on < 0) A[o + 1] = -50; } // none on the river
    if (n) this.s.needsUpdate = true;
  }
}
