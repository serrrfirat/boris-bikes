// The same people for every rider nearby. Each person on foot is moved by one game, which tells the others where they are; there they are guests. Docs: docs/PEOPLE.md, "Shared between riders".
// Whoever's game made somebody moves them, until that rider is too far away (then the nearest one goes on with them) or somebody else knocks them over (then it is theirs, because they see best what they hit).
import { clamp, lerp, angleTo } from '../data.js'; import { CAST, IDS } from './cast.js'; import { MAX } from '../people.js'; import { solve } from './pose.js';
import { WALK, STAND, SIT, FLAT, LEFT, GONE, MOST_PEOPLE, packPeople } from '../../world/wire.mjs';
const EVERY = .2, BEHIND = 420 /* ms: guests are shown this late, so that there is always a next place to walk to */, REACH = 125 /* metres from another rider: that far off somebody is worth telling about */, TAKE = 112, LAST = 118, SILENT = 3000, FRESH = 8;
const HANDS = [null, 'phone', 'coffee', 'pocket', 'call', 'bag', 'push', 'stick', 'strap', 'camera', 'umbrella', 'lap', 'talk', 'hip', 'folded'], THINGS = ['umbrella', 'umbrellaL', 'coffee', 'coffeeL', 'phone', 'phoneL', 'paperbag', 'paperbagL', 'carrier', 'briefcase', 'stick', 'camera', 'pushchair'];
const newer = (a, b) => { const d = a - b & 255; return d > 0 && d < 128; }, MODE = { [WALK]: 'walk', [STAND]: 'stand', [SIT]: 'sit' };

export class Shared {
  /** people: the crowd; T: Together. */
  constructor(people, T) { this.P = people; this.T = T; people.shared = T.shared = this; this.by = new Map(); this.looks = new Map(); this.R = []; this.out = []; this.wait = 0; this.n = 0; this.met = new Set(); this.fresh = -99; /* when this rider came here */ this.joined = true; this.ghosts = []; }
  get on() { return !!this.T.code && this.T.clock !== undefined; }
  /** This rider starts somewhere with nobody about. */
  cold() { if (this.P.t - this.fresh < 5 && this.joined) return; this.fresh = this.P.t; this.joined = false; }
  /** Is another rider within r of here? */
  seen(x, z, r) { return this.R.some(o => Math.hypot(o.x - x, o.z - z) < r); }
  /** Once a frame, before anybody walks. Returns the other riders near who are on their bikes: { id, x, z, f, v }. */
  update(dt, B, want) {
    this.B = B; const R = this.R = [...this.T.near.values()].filter(r => r.S.length && Math.hypot(r.x - B.x, r.z - B.z) < 260).map(r => { const leap = r.px === undefined || Math.hypot(r.x - r.px, r.z - r.pz) > 30 * dt + .4; /* put somewhere else, not ridden there */ r.px = r.x; r.pz = r.z; return { id: r.id, leap, fell: !!r.fell /* on foot, or on the way there */, off: r.gone, x: r.x, z: r.z, f: [Math.sin(r.yaw), -Math.cos(r.yaw)], v: r.fell ? 0 : Math.abs(r.v) }; });
    if (R.length) { // where two crowds have come together there are too many: those whom nobody sees well go
      const L = this.P.p; let n = L.length - Math.round(want * 1.12) - 4, k = 2; if (n > 0) for (const p of L) { if (!k || n <= 0) break; if (!p.from && !p.guest && !p.gone && !p.down && !p.due && Math.hypot(p.x - B.x, p.z - B.z) > 58 && !this.seen(p.x, p.z, 58)) { this.tell(p, GONE); p.gone = 1; k--; n--; } }
    }
    this.wait += dt; if (this.wait >= EVERY) { this.wait = Math.min(this.wait - EVERY, EVERY); this.send(); } return R.filter(r => !r.off);
  }

  /** Whatever pushes people who are down: the other riders' bikes, and cars that only another rider can see. */
  pushers(R, dt) { const now = performance.now(); this.ghosts = this.ghosts.filter(g => g.until > now); for (const g of this.ghosts) { g.x += g.gx * dt; g.z += g.gz * dt; const k = Math.max(0, 1 - 4 * dt / (Math.hypot(g.gx, g.gz) || 1)); g.gx *= k; g.gz *= k; } return [...R.filter(o => !o.leap && !o.fell), ...this.ghosts]; }

  // ---- telling
  line(p, how = 0) { return { id: p.uid, x: p.x, z: p.z, yaw: p.yaw, v: p.down ? 0 : p.v, turn: p.turn, how: how | (p.mode === 'sit' ? SIT : p.mode === 'stand' ? STAND : WALK) | (p.down ? FLAT : 0) }; }
  tell(p, how) { if (p.told) this.out.push(this.line(p, how)); p.told = 0; }
  send() {
    const B = this.B, T = this.T, near = T.near; let news = false; for (const id of near.keys()) if (!this.met.has(id)) news = true; this.met = new Set(near.keys()); if (!this.on || !near.size) { this.out.length = 0; return; } this.n++;
    const lines = this.out.splice(0), looks = []; for (const p of this.P.p) {
      if (p.from || p.guest || p.gone || lines.length >= MOST_PEOPLE) continue; if (!this.seen(p.x, p.z, REACH)) { p.told = 0; continue; } if (!p.uid) { p.uid = crypto.getRandomValues(new Uint32Array(1))[0] || 1; p.turn = 0; } this.by.set(p.uid, p);
      const first = !p.told, still = !first && !p.down && p.v < .02 && p.last0 === p.mode && Math.abs(p.x - p.x0) + Math.abs(p.z - p.z0) < .03; if (first || news || (this.n + p.uid) % 10 === 0) looks.push(this.look(p)); if (still && (this.n + p.uid) % 5) continue; /* who stands is mentioned once a second */ p.told = 1; p.last0 = p.mode; p.x0 = p.x; p.z0 = p.z; lines.push(this.line(p));
    }
    if (lines.length || looks.length) T.send(packPeople(B.x, B.z, this.P.t - this.fresh < FRESH * 2, lines, looks));
  }
  look(p) { const hand = h => Math.max(0, HANDS.indexOf(h ?? null)); let has = 0; for (const h of p.has) has |= 1 << THINGS.indexOf(h); return { id: p.uid, n: p.n, shade: p.shade, has, body: IDS.indexOf(p.body.id), pal: p.pal, scale: p.scale, wide: p.wide, L: hand(p.L), R: hand(p.R), sit: p.mode === 'sit' ? p.sit : 0, seed: p.seed }; }
  /** This rider, or a car that slides (car) in their game, has knocked p over: from now on p is theirs, and everybody nearby is told at once. */
  hit(p, B, f, v, car) { if (p.from) this.take(p); else if (p.uid) p.turn = p.turn + 1 & 255; p.felled = 0; if (!this.on || !p.uid) return; const r = v => Math.round(v * 1000) / 1000; this.T.send(JSON.stringify({ t: 'fall', id: p.uid, turn: p.turn, x: r(p.x), z: r(p.z), yaw: r(p.yaw), v: r(p.v), ph: r(p.ph), bx: r(B.x), bz: r(B.z), bh: r(Math.atan2(f[0], -f[1])), bv: r(v), hl: car ? r(car.B[4]) : 0, hw: car ? r(car.B[5]) : 0, gx: r(car?.loose?.vx ?? 0), gz: r(car?.loose?.vz ?? 0) })); }
  /** Somebody leaves this rider's crowd: too far away, or gone for good. */
  drop(p) { if (!p.uid) return; if (!p.from) this.tell(p, !p.gone && this.seen(p.x, p.z, LAST) ? LEFT : GONE); if (this.by.get(p.uid) === p) this.by.delete(p.uid); }
  /** This rider is off to another place at once: the others keep the people. */
  leave() { if (this.B && this.on) { for (const p of this.P.p) if (!p.from && !p.guest && !p.gone) this.tell(p, LEFT); const L = this.out.splice(0); if (L.length) this.T.send(packPeople(this.B.x, this.B.z, false, L.slice(0, MOST_PEOPLE), [])); } this.by.clear(); this.fresh = this.P.t; this.joined = false; }

  // ---- hearing
  hear({ by, now, fresh, lines, looks }) {
    const P = this.P, me = this.T.id, B = this.B; if (!P.crowd || !B || by === me) return; for (const q of looks) { if (this.looks.size > 1500) this.looks.clear(); this.looks.set(q.id, q); const p = this.by.get(q.id); if (p?.from && !p.down) this.dress(p, q); }
    const here = lines.filter(q => !(q.how & (GONE | LEFT)) && Math.hypot(q.x - B.x, q.z - B.z) < TAKE).length; if (here >= 8 && !this.joined && P.t - this.fresh < FRESH && (!fresh || by < me)) { this.joined = true; for (const p of P.p) if (!p.from && !p.guest && !p.gone && !p.down) { this.tell(p, GONE); p.gone = 1; } } // whoever has only just come takes the crowd that is there already
    for (const q of lines) {
      let p = this.by.get(q.id); if (p?.gone) p = null; if (p && p.from !== by) { if (!(newer(q.turn, p.turn) || (q.turn === p.turn && (by < (p.from || me) || (p.from && performance.now() - p.heard > 1000))))) continue; this.yield(p, by); }
      if (q.how & GONE) { if (p) p.gone = 1; continue; } if (!p) { const l = this.looks.get(q.id); if (!l || q.how & (FLAT | LEFT)) continue; const d = Math.hypot(q.x - B.x, q.z - B.z); if (d > TAKE || !this.room(d)) continue; p = P.borrow(this.plain(l)); if (!p) continue; p.from = by; p.uid = q.id; p.S = []; p.ex = p.ez = 0; p.x = q.x; p.z = q.z; p.yaw = q.yaw; this.by.set(p.uid, p); p.mode = MODE[q.how & 3] || 'walk'; }
      const S = p.S, l = S.at(-1); q.t = now; p.turn = q.turn; p.heard = performance.now(); if (l && now - l.t > 320) S.push({ ...l, t: now - 200 }); /* stood still until just now */ S.push(q); if (S.length > 12) S.shift(); if (q.how & LEFT) p.left = by;
    }
  }
  /** Is there room for one more, d metres away? For somebody close by, whoever is furthest off makes room. */
  room(d) {
    const P = this.P, most = P.density < .5 ? 90 /* a slow machine, or a rider who wants few people about */ : MAX + 12; /* a few places stay free for riders who come off */ if (P.p.length < most && P.free.length) return true; if (d > 50) return false;
    let far = null, g = 65; for (const p of P.p) if (!p.guest && !p.gone && !p.down && !p.due) { const e = Math.hypot(p.x - this.B.x, p.z - this.B.z); if (e > g) { g = e; far = p; } } if (far) { if (!far.from) this.tell(far, LEFT); far.gone = 1; } return false; // the place is free a moment later, and by then this person is mentioned again
  }
  plain(l) { return { id: IDS[l.body] ?? IDS[0], n: l.n, shade: l.shade, has: THINGS.filter((h, i) => l.has >> i & 1), pal: l.pal, scale: l.scale, wide: l.wide, L: HANDS[l.L], R: HANDS[l.R], sit: l.sit, seat: l.sit, seed: l.seed }; }
  dress(p, l) { p.L = p.s0.L = HANDS[l.L]; p.R = p.s0.R = HANDS[l.R]; p.seat = l.sit; }
  /** p is moved by rider `by` from now on. */
  yield(p, by) { if (!p.from) { if (p.at) p.at.wait = 0; p.seat = p.sit; p.at = p.lead = p.team = p.how = null; p.over = 0; if (p.mode === 'cross') p.mode = 'walk'; } p.from = by; p.S = []; p.ex = undefined; p.told = 0; p.left = 0; }
  /** p is moved by this rider's game from now on: it has to work out where they were going. */
  take(p) {
    const P = this.P; p.from = 0; p.turn = p.turn + 1 & 255; p.told = 0; p.left = 0; p.due = null; p.S = null; p.av = p.dg = p.jam = p.hold = 0; p.no = 3; p.until = 0; p.sp = p.v > .7 ? p.v : p.C.speed || 1.32;
    if (p.mode === 'walk') { p.lead = { gone: 1 }; return; } p.home = [p.x, p.z, p.yaw]; let b = .7; for (const s of P.spots.near(p.x, p.z, 2)) { const g = Math.hypot(s.x - p.x, s.z - p.z); if (g < b) { b = g; p.spot = s.id; p.how = s.how; } } if (p.mode === 'stand' && !p.spot) { p.until = P.clock + 6; p.stare = p.yaw; }
  }
  /** Is this rider the nearest to p of all who are here? */
  mine(p, but) { const d = Math.hypot(p.x - this.B.x, p.z - this.B.z); return d < LAST && !this.R.some(o => o.id !== but && Math.hypot(p.x - o.x, p.z - o.z) < d); }

  // ---- moving guests
  /** Puts a guest where they were a moment ago, and starts the fall that another rider has caused. */
  guide(p, dt, d) {
    if (p.due) { const m = p.due, r = this.R.find(o => o.id === m.by); if (m.hl || performance.now() > m.until || !r || !r.leap && (r.x - m.bx) * Math.sin(m.bh) - (r.z - m.bz) * Math.cos(m.bh) > -.05) return this.fell(p, m, d); const k = Math.min(1, dt * 9); p.x += (m.x - p.x) * k; p.z += (m.z - p.z) * k; p.yaw += angleTo(p.yaw, m.yaw) * k; p.v = m.v; return; }
    const quiet = performance.now() - p.heard; if (!this.on ? quiet > SILENT : (p.left || quiet > SILENT) && (this.mine(p, p.left) || quiet > SILENT * 2)) return this.take(p);
    const S = p.S, at = performance.now() - (this.T.clock ?? 0) - BEHIND; while (S.length > 2 && S[1].t <= at) S.shift(); const a = S[0], b = S[1]; if (!a) return; let x, z, yaw, v, q = a; if (b && at < b.t) { const k = clamp((at - a.t) / (b.t - a.t), 0, 1); x = lerp(a.x, b.x, k); z = lerp(a.z, b.z, k); yaw = a.yaw + angleTo(a.yaw, b.yaw) * k; v = lerp(a.v, b.v, k); } else { q = b || a; const late = clamp((at - q.t) / 1000, 0, .4); x = q.x + Math.sin(q.yaw) * q.v * late; z = q.z - Math.cos(q.yaw) * q.v * late; yaw = q.yaw; v = late < .4 ? q.v : 0; }
    if (q.how & FLAT) { p.v = 0; p.ex = undefined; return; } // on the ground over there, and here on their feet again already, or never seen to fall
    if (p.ex === undefined) { p.ex = p.x - x; p.ez = p.z - z; } const e = Math.hypot(p.ex, p.ez), k = e > .01 ? Math.max(0, 1 - Math.min(1.6, .25 + e * .8) * dt / e) : 0; p.ex *= k; p.ez *= k; p.x = x + p.ex; p.z = z + p.ez; p.yaw += angleTo(p.yaw, yaw) * Math.min(1, dt * 9); p.v = v; p.mode = MODE[q.how & 3] || 'walk'; p.sit = p.mode === 'sit' ? p.seat || .455 : 0;
  }
  /** Another rider knocked somebody over. It is played here once that rider is seen to get there. */
  fall(m) { m.until = performance.now() + 700; const p = this.by.get(m.id); if (!p || p.gone || !(newer(m.turn, p.turn) || (m.turn === p.turn && p.from === m.by))) return; if (p.from !== m.by) this.yield(p, m.by); p.turn = m.turn; p.heard = performance.now(); if (p.down) return; p.due = m; }
  fell(p, m, d) { p.due = null; p.heard = performance.now(); p.ex = undefined; if (d > 70 || !this.P.falls || p.R === 'push') return; p.x = m.x; p.z = m.z; p.yaw = m.yaw; p.v = m.v; const B = this.P.crowd.bonesOf(p.row); p.ph = p.s0.ph = m.ph; solve(p.body, p.s0, B); /* the same step, or they would fall another way */ const F = this.P.falls.start(p, B); if (F) { p.down = F; p.back = null; p.felled = m.by; if (m.hl) this.ghosts.push({ id: 'car ' + m.id, x: m.bx, z: m.bz, f: [Math.sin(m.bh), -Math.cos(m.bh)], hl: Math.min(6, m.hl), hw: Math.min(2, m.hw), gx: clamp(m.gx, -20, 20), gz: clamp(m.gz, -20, 20), until: performance.now() + 900 }); } }
  /** A guest is on their feet again: from here they walk over to where they are for the rider who moves them. */
  up(p) { p.ex = undefined; p.mode = 'walk'; p.sit = p.seat = 0; for (const h of ['L', 'R']) if (p[h] === 'lap') p[h] = p.s0[h] = null; }
}
