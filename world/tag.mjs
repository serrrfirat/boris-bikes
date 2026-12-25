// Riders who knock each other off, and the game of tag that grows out of it. The server decides both, so that everybody sees the same thing happen.
// `r` is a rider as server.mjs keeps them: at (their last place), met (the riders they can see), calm (wants no crashes), safe (until when nobody can hit them, nor they anybody).
const haste = process.env.HASTE || '1', H = +haste; // the tests play faster
/** How long somebody is left alone after a fall, after arriving, and after jumping across the map (ms). */
export const SPARE = 5000 / H, ARRIVE = 12000 / H;
const FALL = 3000 / H; // and from the knock itself until their game says that they are down
const LAST = 180000 / H, REST = 45000 / H; // a round, and the pause after it
const GATHER = 10000 / H, CLOSE = 60, ENOUGH = 3; // this many riders this near each other for this long start a round by themselves
const JOIN = 100, LOST = 250, AWAY = 12000 / H; // metres from whoever is it: near enough to be drawn in, too far to be still playing, and for how long that may last
const FASTEST = 17.5, apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), fell = r => r.at.down || r.at.foot, pace = r => Math.min(FASTEST, Math.abs(r.at.v)); // whatever speed a game claims
/** On the bike, in the street and up for it. */
const fit = r => !r.gone && !!r.at && !r.calm && !r.at.off;

/** One rider's game says that they have run into another. True if it counts. say: (rider, message) */
export function knock(r, m, now, say) {
  let o; for (const q of r.met) if (q.id === m.id) o = q; const l = Math.hypot(m.nx, m.nz), back = r.hitBy === o && now - r.hitAt < 600; // they ran into each other: both go down, though the server hears of one first
  if (!o || !(l > 0) || !Number.isFinite(l) || !fit(r) || !fit(o) || now < (r.struck || 0) + 500 || fell(o) || now < o.safe || !back && (fell(r) || now < r.safe) || r.at.v < 2 || apart(r.at, o.at) > 4 + (pace(r) + pace(o)) * .5) { if (o) say(r, { t: 'miss', id: o.id }); return false; } // the places are up to half a second old
  r.struck = now; o.hitBy = r; o.hitAt = now; o.safe = now + FALL; const v = Math.min(FASTEST, r.at.v), two = n => +n.toFixed(2), q = { t: 'knock', by: r.id, id: o.id, vx: two(Math.sin(r.at.yaw) * v), vz: two(-Math.cos(r.at.yaw) * v), nx: two(m.nx / l), nz: two(m.nz / l) }; say(o, q); say(r, q); return true;
}

/** To be called with every place that comes in: whoever has fallen, arrived or jumped is left alone for a while. */
export function spare(r, q, now) { if (q.down || q.foot || q.off || r.at && apart(r.at, q) > 25) r.safe = Math.max(r.safe, now + SPARE); }

export class Tag {
  constructor(say) { this.say = say; this.rounds = new Set(); }
  /** What a rider is told about their round: who is it, and how long there is still to go. */
  tell(r, R = r.round) { this.say(r, R ? { t: 'tag', it: R.it.id, name: R.it.name, left: Math.max(0, Math.round((R.ends - Date.now()) / 1000)), n: R.riders.size } : { t: 'tag', it: 0 }); }
  all(R) { R.told = Date.now(); for (const r of R.riders) this.tell(r); }
  start(L, it, now) { const R = { it, riders: new Set(L), ends: now + LAST, told: 0 }; for (const r of L) { r.round = R; r.away = 0; } this.rounds.add(R); this.all(R); return R; }
  /** r has knocked o off. With nobody playing yet that starts a round: whoever was hit is it, and wants their own back. */
  knocked(r, o, now) {
    const R = r.round; if (R) { if (R.it === r && o.round === R) { R.it = o; this.all(R); } return; }
    if (!o.round && now > (r.rest || 0) && now > (o.rest || 0)) this.start([r, o], o, now);
  }
  drop(R, r) { R.riders.delete(r); r.round = null; r.rest = Date.now() + REST; if (!r.gone) this.tell(r); }
  /** lost: time is up, and whoever is it has lost. Otherwise there was simply nobody left to play with. */
  end(R, lost) { this.rounds.delete(R); for (const r of R.riders) { r.round = null; r.rest = Date.now() + REST; r.gather = 0; this.say(r, lost ? { t: 'tag', it: 0, lost: R.it.id, name: R.it.name } : { t: 'tag', it: 0, alone: 1 }); } }
  /** The same rider on a new line (server.mjs, hello). */
  swap(old, r) { const R = old.round; if (!R) return; R.riders.delete(old); R.riders.add(r); old.round = null; r.round = R; if (R.it === old) R.it = r; this.tell(r); }
  /** Twice a second. active: everybody whose place is known. */
  tick(active, now) {
    for (const R of this.rounds) {
      for (const r of R.riders) { const lone = r === R.it ? ![...R.riders].some(o => o !== r && o.at && apart(o.at, r.at) < LOST) : !R.it.at || apart(r.at, R.it.at) > LOST; if (!r.gone && !(lone || !fit(r) || now - r.seen > 5000)) r.away = 0; else r.away ||= now; if (r.gone || r.away && now - r.away > AWAY) this.drop(R, r); }
      if (R.riders.size < 2) { this.end(R); continue; } if (now > R.ends) { this.end(R, true); continue; }
      if (!R.riders.has(R.it)) { const was = R.it.at; R.it = [...R.riders].sort((a, b) => apart(a.at, was) - apart(b.at, was))[0]; this.all(R); }
      for (const r of active) if (!r.round && fit(r) && now > (r.rest || 0) && now > r.safe && apart(r.at, R.it.at) < JOIN) { r.round = R; r.away = 0; R.riders.add(r); this.tell(r); }
      if (now - R.told > 5000) this.all(R); // now and then again, in case somebody missed it
    }
    const free = r => !r.round && fit(r) && now > (r.rest || 0);
    for (const r of active) { if (!free(r)) { r.gather = 0; continue; } const L = [...r.met].filter(o => free(o) && apart(o.at, r.at) < CLOSE); if (L.length + 1 < ENOUGH) { r.gather = 0; continue; } r.gather ||= now; if (now - r.gather > GATHER) { L.push(r); this.start(L, L[Math.floor(Math.random() * L.length)], now); } }
  }
}
