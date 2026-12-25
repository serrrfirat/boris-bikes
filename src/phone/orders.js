// Scoff, the orders app: go online, take an order, collect it, and bring it to the door hot and in one piece. The order rides along as the game's job (src/game.js), so the beam, the route and the signpost are the same as for the errands.
import * as THREE from 'three';
import { project, clamp } from '../data.js';
import { rbox, rod, merge } from '../shapes.js';
import { KITCHENS, HUNGRY } from './menu.js';

export const OFFERS = 3, LASTS = 75; // how many orders to choose from, and for how many seconds each
const NAG = 90, NEAR = 11, SLOW = 3; // seconds between two buzzes; how close and how slow counts as there
const pick = L => L[Math.floor(Math.random() * L.length)], pence = v => Math.round(v * 20) / 20;
export const money = v => '£' + v.toFixed(2);

export class Orders {
  constructor(game) {
    this.game = game; this.S = game.ui.saved; const old = this.S.orders; this.S.orders = Object.assign({ on: false, done: 0, earned: 0, tips: 0, stars: [], best: 0 }, old); this.offers = []; this.cur = null; this.last = null; this.wait = 0; this.nag = 20; this.n = 0;
    this.kitchens = KITCHENS.map(([name, lat, lon, dishes, pics, tone]) => { const [x, z] = project(lat, lon), g = game.streets.nearest(x, z, 150, 6); return g && { name, dishes, pics, tone, x: g.x, z: g.z, street: this.street(g.e) }; }).filter(Boolean);
  }
  get log() { return this.S.orders; }
  /** The mean of the last twenty, as customers see it. */
  get rating() { const L = this.log.stars; return L.length ? L.reduce((a, b) => a + b, 0) / L.length : 0; }
  street(e) { const S = this.game.streets; return S.names[S.name[e] - 1] || ''; }
  online(on) { this.log.on = on; this.offers = []; this.wait = 0; this.nag = NAG; this.game.ui.save(); if (on) for (let i = 0; i < 8 && this.offers.length < OFFERS; i++) this.offer(); }

  /** Somewhere on a named street, a fair ride from the kitchen. */
  door(k) {
    const S = this.game.streets, [x0, z0, x1, z1] = this.game.bounds;
    for (let i = 0; i < 400; i++) { const e = Math.floor(Math.random() * S.n); if (!S.name[e] || S.rank[e] > 5 || S.len[e] < 30) continue; const o = S.at(e, S.len[e] * (.3 + Math.random() * .4)), d = Math.hypot(o.x - k.x, o.z - k.z); if (d < 300 || d > 1100 || o.x < x0 + 60 || o.x > x1 - 60 || o.z < z0 + 60 || o.z > z1 - 60 || S.resolve({ x: o.x, z: o.z }, .9)) continue; return { x: o.x, z: o.z, name: `${1 + Math.floor(Math.random() * 60)} ${this.street(e)}` }; } return null;
  }
  /** Thinks up one more order near the rider. */
  offer() {
    const p = this.game.bike.pos, taken = new Set(this.offers.map(o => o.from.name)), who = new Set(this.offers.map(o => o.who[0])), L = this.kitchens.filter(k => !taken.has(k.name)).map(k => ({ k, d: Math.hypot(k.x - p.x, k.z - p.z) })).sort((a, b) => a.d - b.d).slice(0, 5); if (!L.length) return null;
    const { k, d } = pick(L), to = this.door(k), r = to && this.game.path(k.x, k.z, to.x, to.z); if (!r || r.len > 2400) return null;
    const S = this.S, dish = pick(k.dishes), rain = !!+S.rain, late = S.time === 'night', fare = pence((2.4 + r.len * .0022) * (rain ? 1.25 : 1) + (late ? 1 : 0)), o = { id: ++this.n, from: k, to, dish, pic: k.pics[k.dishes.indexOf(dish)], who: pick(HUNGRY.filter(h => !who.has(h[0]))), fare, tip: pence(1 + fare * .5), len: r.len, away: d * 1.3, left: LASTS, why: rain ? 'Rain bonus' : late ? 'Night rate' : '' }; this.offers.push(o); return o;
  }
  take(id) {
    const o = this.offers.find(q => q.id === id); if (!o || this.cur) return false; this.game.stop(); this.offers = []; this.cur = { ...o, stage: 'collect', t: 0, whole: 1, par: Math.round(o.len / 8.2 + 12) }; this.head(o.from.name, o.from.x, o.from.z); return true;
  }
  /** Points the game at the next stop. */
  head(name, x, z) { const G = this.game, p = G.bike.pos, C = this.cur; G.route = G.path(p.x, p.z, x, z); G.job = { j: { id: 'order', name: C.dish, b: [name] }, order: C, t: 0, on: true, x, z, par: Infinity, len: G.route?.len || 0 }; G.beam.position.set(x, 0, z); G.beam.visible = true; }
  /** The rider gave up on it, or took on something else. */
  dropped() { this.cur = null; this.wait = 4; }

  /** 1 while it is as hot as it left the kitchen, 0 when it is stone cold. */
  get heat() { const C = this.cur; return C ? clamp(1 - (C.t - C.par) / (C.par * 1.4), 0, 1) : 1; }
  /** What the bike went through, the bag went through. v: m/s */
  jolt(what, v = 0) { const C = this.cur; if (C?.stage !== 'deliver') return; const k = what === 'thrown' ? .3 : what === 'bump' ? clamp(v * .022, .04, .22) : what === 'land' ? .02 : 0; if (!k) return; C.whole = Math.max(0, C.whole - k); if (this.bag) this.bag.scale.set(1 + (1 - C.whole) * .12, .7 + .3 * C.whole, 1); if (k > .1) this.said = C.whole > .6 ? 'The bag took a knock' : C.whole > .25 ? 'Something is leaking' : 'It is mostly soup now'; }
  /** One line for the signpost. */
  line(d) { const C = this.cur; return C.stage === 'collect' ? `${d}, ${C.near ? 'stop here to collect' : 'collect the food'}` : `${d}, ${C.near ? 'stop at the door' : `${this.warm()}, ${Math.round(C.whole * 100)}% intact`}`; }
  warm() { const h = this.heat; return h > .95 ? 'hot' : h > .55 ? 'warm' : h > .15 ? 'going cold' : 'stone cold'; }

  /** Called every step of a ride. afoot: she is off the bike, so the food is not with her. Returns news to show. */
  update(dt, d, afoot) {
    const L = this.log, C = this.cur, G = this.game;
    if (C) {
      if (C.stage === 'deliver') C.t += dt; if (d === undefined) return null; C.near = d < NEAR && !afoot; if (this.said) { const text = this.said; this.said = ''; return { title: text, text: `${Math.round(C.whole * 100)}% intact` }; } if (!C.near || Math.abs(G.bike.v) > SLOW) return null;
      if (C.stage === 'collect') { C.stage = 'deliver'; C.near = false; this.pack(); this.head(C.to.name, C.to.x, C.to.z); G.sound.ping(784, .2, .07); G.sound.ping(1175, .4, .07, 'sine', .12); return { title: C.dish, text: `For ${C.who[0]}, ${C.to.name}. “${C.who[1]}”`, note: `Hot for ${Math.floor(C.par / 60)}:${String(C.par % 60).padStart(2, '0')}. Mind the bumps.` }; }
      return this.deliver();
    }
    if (!L.on) return null; for (const o of this.offers) o.left -= dt; this.offers = this.offers.filter(o => o.left > 0); this.wait -= dt; this.nag -= dt; if (this.offers.length < OFFERS && this.wait <= 0) { this.wait = 2.5; const o = this.offer(); if (o && this.nag <= 0 && !G.job) { this.nag = NAG; this.buzz?.(o); } } return null;
  }
  deliver() {
    const C = this.cur, G = this.game, L = this.log, h = this.heat, w = C.whole, q = Math.min(h, w) * .7 + (h + w) * .15, stars = clamp(Math.round(1 + 4.3 * q), 1, 5), tip = stars < 3 ? 0 : pence(C.tip * h * w), pay = C.fare + tip, words = C.who[stars > 3 ? 2 : 3];
    L.done++; L.earned = +(L.earned + pay).toFixed(2); L.tips = +(L.tips + tip).toFixed(2); L.best = Math.max(L.best, pay); L.stars.push(stars); if (L.stars.length > 20) L.stars.shift(); this.last = { stars, tip, fare: C.fare, pay, words, who: C.who[0], dish: C.dish, pic: C.pic, tone: C.from.tone, t: C.t, whole: w, warm: this.warm() }; G.stop(); this.wait = 3; this.nag = 25; G.ui.save(); G.sound.found(); G.unlocks(); this.paid?.(this.last);
    return { title: `${'★'.repeat(stars)}${'☆'.repeat(5 - stars)}  ${money(pay)}`, text: `${this.last.who}: “${words}”`, note: tip ? `${money(C.fare)} and a ${money(tip)} tip` : 'No tip this time' };
  }
  /** A paper bag for the front tray, folded over at the top. */
  pack() {
    const K = 0xb98a56, D = 0x8f6638, m = this.stuff ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), g = new THREE.Group(), b = new THREE.Mesh(merge([rbox(.23, .27, .15, .012, K, 0, .135, 0), rbox(.236, .05, .05, .01, D, 0, .285, 0), rbox(.12, .1, .004, .002, 0xf7f5ee, 0, .15, .077), rbox(.12, .1, .004, .002, 0x0f7a55, 0, .15, -.077), rod([-.05, .13, .08], [.05, .13, .08], .003, 0x14161a), rod([-.05, .16, .08], [.03, .16, .08], .003, 0x14161a)]), m); b.castShadow = b.receiveShadow = true; g.add(b); g.tick = () => {}; this.bag = b; this.game.tray?.removeFromParent(); this.game.tray = g; this.game.bike.carry(g);
  }
}
