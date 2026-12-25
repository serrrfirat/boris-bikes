// The phone she carries. It slides up over the ride, which goes on behind it. A few apps, each a function that writes its screen: Scoff (orders), the camera and its photos, and Borisgram.
import { money, OFFERS } from './orders.js';
import { Roll } from './roll.js';
import { Gram, CAPTIONS } from './gram.js';
import { clock, miles } from '../game.js';
const safe = s => String(s ?? '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const far = m => m < 900 ? `${Math.round(m / 9.144) * 10} yds` : `${miles(m)} mi`;
const mins = m => Math.max(1, Math.round(m / 6.5 / 60)); // at an easy pace
const HOUR = { morning: 8 * 60 + 10, noon: 12 * 60 + 25, golden: 19 * 60 + 40, night: 22 * 60 + 15 };
const ICON = {
  orders: '<path d="M7 9h18l-2 18H9Z"/><path d="M12 12V8a4 4 0 0 1 8 0v4"/>', camera: '<path d="M4 10h6l2-3h8l2 3h6v15H4Z"/><circle cx="16" cy="17" r="5"/>', photos: '<rect x="5" y="6" width="22" height="20" rx="2"/><path d="m5 22 7-7 5 5 3-3 7 6"/>',
  gram: '<circle cx="9" cy="21" r="5"/><circle cx="23" cy="21" r="5"/><path d="m9 21 5-10h7l2 10M14 11l5 10H9"/>', map: '<path d="M5 8l7-2 8 3 7-2v18l-7 2-8-3-7 2ZM12 6v18M20 9v18"/>', jobs: '<rect x="5" y="11" width="22" height="14" rx="2"/><path d="M12 11V7h8v4"/>',
};
const icon = k => `<svg viewBox="0 0 32 32" aria-hidden="true">${ICON[k]}</svg>`;

export class Phone {
  constructor(ui, A) {
    this.ui = ui; this.A = A; this.app = 'home'; this.up = false; this.roll = new Roll(); this.gram = new Gram(ui); this.live = {}; const e = this.el = document.createElement('div'); e.className = 'phone off'; e.setAttribute('role', 'dialog'); e.setAttribute('aria-label', 'Phone');
    e.innerHTML = '<div class="glass"><header><b></b><i></i><button data-do="close" aria-label="Put the phone away">Close</button></header><main></main><button class="home" data-do="home" aria-label="Home screen"></button></div>'; ui.root.append(e); this.time = e.querySelector('header b'); this.main = e.querySelector('main');
    e.addEventListener('click', q => { const b = q.target.closest('[data-do]'); if (!b) return; const [k, v] = b.dataset.do.split(':'); this.press(k, v); if (this.up) document.getElementById('view').focus({ preventScroll: true }); });
  }
  attach(game) { this.game = game; this.orders = game.orders; this.orders.buzz = o => { if (this.up && this.app === 'orders') return; this.buzz(); if (!this.up) this.ui.toast(`New order, ${money(o.fare)}`, `${o.dish}, from ${o.from.name}`, this.key('to look')); }; this.orders.paid = () => this.badge(); this.badge(); }
  key(what) { return this.ui.root.classList.contains('touch') ? `Phone ${what}` : `F ${what}`; }
  buzz() { const s = this.game.sound; s.ping(1568, .09, .05); s.ping(1568, .09, .05, 'sine', .14); navigator.vibrate?.([60, 60, 60]); this.news = !this.up; this.badge(); }
  badge() { this.ui.phoneButton?.classList.toggle('news', !!this.news); }
  toggle() { this.up ? this.close() : this.open(); }
  open(app) { if (app) this.app = app; else if (this.orders.cur || this.news) this.app = 'orders'; this.news = false; this.badge(); this.up = true; this.el.classList.remove('off'); this.ui.root.classList.add('phoning'); this.draw(); }
  close() { if (!this.up) return; this.up = false; this.el.classList.add('off'); this.ui.root.classList.remove('phoning'); }
  go(app, v) { this.app = app; this.v = v; this.draw(); this.main.scrollTop = 0; }
  /** The number keys press the numbered buttons. */
  number(n) { const b = this.main.querySelector(`[data-key="${n}"]`); if (b && !b.disabled) b.click(); }

  press(k, v) {
    const O = this.orders; if (k === 'close') return this.close(); if (k === 'home') return this.app === 'home' ? this.close() : this.go('home');
    if (k === 'app') { if (v === 'camera') return this.A.photo(true); if (v === 'map') return this.A.map(); if (v === 'jobs') return this.A.pause('jobs'); if (v === 'orders') O.last = null; if (v === 'gram') this.gram.load().then(() => this.redraw('gram')); return this.go(v); }
    if (k === 'online') { O.online(!!+v); return this.draw(); } if (k === 'take') { if (O.take(+v)) { this.close(); this.ui.toast('Order accepted', `Collect it from ${O.cur.from.name}, ${O.cur.from.street}`, 'Follow the arrow'); } else this.draw(); return; }
    if (k === 'cancel') { this.game.stop(); return this.draw(); } if (k === 'again') { O.last = null; return this.draw(); }
    if (k === 'photo') { this.cap = 0; this.note = ''; return this.go('photo', +v); } if (k === 'photos') return this.go('photos'); if (k === 'bin') { this.roll.drop(+v); return this.go('photos'); }
    if (k === 'save') return this.save(this.roll.get(v)); if (k === 'cap') { this.cap = +v; return this.draw(); } if (k === 'post') return this.post(this.roll.get(v)); if (k === 'x') return this.tweet(this.roll.get(v));
    if (k === 'like') { this.gram.like(+v); return this.draw(); } if (k === 'xpost') return this.gram.toX(this.gram.get(+v)); if (k === 'report') { this.gram.report(+v); return this.draw(); } if (k === 'unpost') { this.gram.remove(+v).then(() => this.redraw('gram')); return; } if (k === 'more') { this.gram.load(true).then(() => this.redraw('gram')); return; }
  }
  redraw(app) { if (this.up && this.app === app) this.draw(); }

  // ---- the screens
  draw() { const f = this[this.app + 'App'], h = f.call(this); this.main.className = 'at-' + this.app; this.el.classList.toggle('white', this.app === 'orders'); this.main.innerHTML = h; this.was = this.kind(); this.live = {}; for (const e of this.main.querySelectorAll('[data-live]')) this.live[e.dataset.live] = e; this.tick(9); }
  /** What the shape of the orders screen depends on; the rest is only numbers, changed where they stand, so that no button moves away from under a finger. */
  kind() { const O = this.orders; return this.app !== 'orders' ? this.app : [O.log.on, O.cur?.stage, O.last?.pay, O.offers.map(o => o.id)].join(); }
  homeApp() { const L = [['orders', 'Scoff'], ['camera', 'Camera'], ['photos', 'Photos'], ...this.gram.there ? [['gram', 'Borisgram']] : [], ['map', 'Map'], ['jobs', 'Jobs']]; return `<ul class="apps">${L.map(([k, t], i) => `<li><button data-do="app:${k}" data-key="${i + 1}" class="i-${k}">${icon(k)}</button><span>${t}</span></li>`).join('')}</ul>`; }
  title(t, sub = '') { return `<h2>${t}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}`; }
  /** Looks like the delivery apps everybody knows: white, black buttons, a card with a picture for every order, and a map once you are on your way. */
  ordersApp() {
    const O = this.orders, L = O.log, C = O.cur, D = O.last, pic = (o, tone) => `<div class="pic" style="background:${tone}">${o.pic}</div>`;
    if (C) { const got = C.stage === 'deliver'; return `<div class="way"><canvas width="588" height="400"></canvas><span class="pill"><b data-live="mins"></b></span></div><div class="sheet"><h2>${got ? `Deliver to ${safe(C.who[0])}` : 'Collect the order'}</h2><p class="sub" data-live="next"></p><div class="bars"><i class="on"></i><i class="${got ? 'on' : ''}"></i><i class="${got ? 'now' : ''}"></i></div><div class="item">${pic(C, C.from.tone)}<div><b>${safe(C.dish)}</b><span>${safe(C.from.name)}</span></div><strong>${money(C.fare)}</strong></div>${got ? '<div class="meter"><span>Heat</span><i data-live="heat"></i></div><div class="meter"><span>In one piece</span><i data-live="whole"></i></div>' : ''}<ol class="steps"><li class="${got ? 'past' : 'now'}"><b>${safe(C.from.name)}</b>${safe(C.from.street)}</li><li class="${got ? 'now' : ''}"><b>${safe(C.to.name)}</b>“${safe(C.who[1])}”</li></ol><button class="quiet" data-do="cancel">Cancel the order</button></div>`; }
    if (D) return `<div class="paid"><h2>Delivered</h2><p class="big">${money(D.pay)}</p><p class="stars" aria-label="${D.stars} of 5 stars">${[1, 2, 3, 4, 5].map(n => `<i class="${n <= D.stars ? 'on' : ''}">★</i>`).join('')}</p></div><p class="say"><b>${safe(D.who)}</b>“${safe(D.words)}”</p><ul class="lines"><li><span>Fare</span>${money(D.fare)}</li><li><span>Tip</span>${money(D.tip)}</li><li><span>Time</span>${clock(D.t)}</li><li><span>Arrived</span>${D.warm}, ${Math.round(D.whole * 100)}% intact</li></ul><button class="go" data-do="again" data-key="1">Find the next order</button>`;
    const top = `<div class="bank"><span><small>Earned</small><b>${money(L.earned)}</b></span><span><small>Delivered</small><b>${L.done}</b></span><span><small>Rating</small><b>${L.stars.length ? O.rating.toFixed(1) + ' ★' : 'New'}</b></span></div>`;
    if (!L.on) return `<div class="hero"><h2>Scoff</h2><p>Hungry London, one bag at a time.</p><div class="feast">🍜🍕🥟🍔🍰🍣</div></div>${top}<p>Orders come from the kitchens near you. Bring them hot and in one piece: the tip depends on it.</p><button class="go" data-do="online:1" data-key="1">Go online</button>`;
    return `<div class="near2"><small>Orders near</small><b data-live="here"></b></div>${top}` + (O.offers.length ? `<ul class="offers">${O.offers.slice(0, OFFERS).map((o, i) => `<li><button data-do="take:${o.id}" data-key="${i + 1}">${pic(o, o.from.tone)}<em>${o.why || `Tip up to ${money(o.tip)}`}</em><i data-live="o${o.id}"></i><span class="t"><b>${safe(o.from.name)}</b><strong>${money(o.fare)}</strong></span><span>${safe(o.dish)}</span><span class="s">${mins(o.away + o.len)} min · ${far(o.away)} away · to ${safe(o.to.name)}</span></button></li>`).join('')}</ul>` : '<p class="sub wait">Looking for orders…</p>') + '<button class="quiet" data-do="online:0">Go offline</button>';
  }
  /** The streets round the way there, drawn once, and over them the route and the rider. */
  chart() {
    const c = this.main.querySelector('.way canvas'), J = this.game.job, C = this.orders.cur; if (!c || !J || !C) return; const g = c.getContext('2d'), W = c.width, H = c.height, p = this.game.bike.pos, R = this.game.route?.pts || [], S = this.game.streets, f = this.frame;
    const out = f && f.id === C.id + C.stage && (Math.abs((p.x - f.x) * f.k) > W * .46 || Math.abs((p.z - f.z) * f.k) > H * .44); if (!f || f.id !== C.id + C.stage || out) {
      const X = [p.x, J.x, ...R.map(q => q[0])], Z = [p.z, J.z, ...R.map(q => q[1])], x0 = Math.min(...X), x1 = Math.max(...X), z0 = Math.min(...Z), z1 = Math.max(...Z), k = Math.min(1.6, (W - 130) / Math.max(1, x1 - x0), (H - 130) / Math.max(1, z1 - z0)), b = document.createElement('canvas'), m = this.frame = { id: C.id + C.stage, x: (x0 + x1) / 2, z: (z0 + z1) / 2, k, b }; b.width = W; b.height = H; const q = b.getContext('2d'); q.fillStyle = '#eceae4'; q.fillRect(0, 0, W, H); q.setTransform(k, 0, 0, k, W / 2 - m.x * k, H / 2 - m.z * k); if (this.ui.water) { q.fillStyle = '#b4d3e4'; q.fill(this.ui.water); }
      q.lineCap = 'round'; q.strokeStyle = '#fff'; const rw = W / 2 / k + 40, rh = H / 2 / k + 40; for (const [e, ax, az, bx, bz] of S.segs) { if (S.rank[e] > 6 || Math.min(ax, bx) > m.x + rw || Math.max(ax, bx) < m.x - rw || Math.min(az, bz) > m.z + rh || Math.max(az, bz) < m.z - rh) continue; q.lineWidth = Math.max(S.w[e], (S.rank[e] < 4 ? 7 : 3.5) / k); q.beginPath(); q.moveTo(ax, az); q.lineTo(bx, bz); q.stroke(); }
    }
    const m = this.frame, x = v => W / 2 + (v - m.x) * m.k, z = v => H / 2 + (v - m.z) * m.k, dot = (a, b, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(a, b, r, 0, 7); g.fill(); }; g.drawImage(m.b, 0, 0); g.strokeStyle = '#111'; g.lineWidth = 9; g.lineJoin = g.lineCap = 'round'; g.beginPath(); R.forEach((q, i) => i ? g.lineTo(x(q[0]), z(q[1])) : g.moveTo(x(q[0]), z(q[1]))); g.stroke();
    { const a = x(J.x), b = z(J.z); g.fillStyle = '#111'; g.fillRect(a - 15, b - 15, 30, 30); g.fillStyle = '#fff'; g.fillRect(a - 5, b - 5, 10, 10); } g.save(); g.translate(x(p.x), z(p.z)); dot(0, 0, 21, '#fff'); dot(0, 0, 17, '#0f7a55'); g.rotate(this.game.bike.yaw); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 8); g.lineTo(0, 4); g.lineTo(-8, 8); g.fill(); g.restore();
  }
  photosApp() { const L = this.roll.list; return this.title('Photos') + (L.length ? `<ul class="roll">${L.map(p => `<li><button data-do="photo:${p.id}" aria-label="${safe(p.place)}"><img src="${p.url}" alt=""></button></li>`).join('')}</ul>` : '<p class="sub">Nothing here yet.</p>') + '<button class="go" data-do="app:camera" data-key="1">Take a photo</button>'; }
  photoApp() {
    const p = this.roll.get(this.v); if (!p) return this.photosApp(); const G = this.gram.there, can = this.sheet(p);
    return `<button class="back" data-do="photos">Photos</button><img class="one" src="${p.url}" alt=""><p class="sub">${safe(p.place)}</p>${G && !p.post ? `<div class="caps" role="group" aria-label="Caption">${CAPTIONS.map((c, i) => `<button data-do="cap:${i}" aria-pressed="${i === (this.cap || 0)}">${c}</button>`).join('')}</div>` : ''}<p class="note" role="status">${safe(this.note || (p.post ? 'On Borisgram' : ''))}</p>${G && !p.post ? `<button class="go" data-do="post:${p.id}" ${this.busy ? 'disabled' : ''}>Post to Borisgram</button>` : ''}${G ? `<button class="go x" data-do="x:${p.id}" ${this.busy ? 'disabled' : ''}>Share to X</button>${p.post ? '' : '<p class="small">Sharing to X posts it on Borisgram too, where anyone can see it.</p>'}` : ''}<div class="two"><button class="quiet" data-do="save:${p.id}">${can ? 'Save or send' : 'Save'}</button><button class="quiet" data-do="bin:${p.id}">Delete</button></div>`;
  }
  gramApp() {
    const G = this.gram, L = G.list; return this.title('Borisgram') + (G.trouble ? `<p class="sub">${safe(G.trouble)}</p>` : !L.length ? `<p class="sub">${G.loading ? 'Loading…' : 'No photos yet. Be the first.'}</p>` : '') + L.map(p => `<article><header><b>${safe(p.name)}</b><span>${safe(p.place)}</span></header><img src="${G.src(p)}" alt="Photo by ${safe(p.name)}" loading="lazy" style="aspect-ratio:${p.w}/${p.h}"><div class="acts"><button data-do="like:${p.id}" aria-pressed="${p.liked}">${p.liked ? '♥' : '♡'} ${p.likes}</button><button data-do="xpost:${p.id}">Share to X</button>${p.mine ? `<button data-do="unpost:${p.id}">Delete</button>` : `<button data-do="report:${p.id}" ${p.told ? 'disabled' : ''}>${p.told ? 'Reported' : 'Report'}</button>`}</div><p>${safe(CAPTIONS[p.cap] || '')}</p><small>${this.ago(p.at)}</small></article>`).join('') + (G.more ? '<button class="quiet" data-do="more">Older photos</button>' : '');
  }
  ago(t) { const m = Math.max(0, (Date.now() - t) / 60000); return m < 1 ? 'Just now' : m < 60 ? `${Math.floor(m)} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`; }

  /** Numbers that change while a screen is open. */
  tick(dt) {
    if (!this.up || (this.gap = (this.gap || 0) + dt) < .25) return; this.gap = 0; const O = this.orders, m = (HOUR[this.ui.saved.time] + Math.floor(this.game.trip.t / 60)) % 1440; this.time.textContent = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; if (this.app !== 'orders') return; if (this.kind() !== this.was) return this.draw();
    const V = this.live, C = O.cur; for (const o of O.offers) { const e = V['o' + o.id]; if (e) e.style.width = Math.max(0, o.left / 75 * 100) + '%'; } if (V.here) V.here.textContent = this.ui.st || this.ui.ho || 'you'; if (!C) return; const J = this.game.job, p = this.game.bike.pos; if (V.next && J) { const d = Math.hypot(J.x - p.x, J.z - p.z); V.next.textContent = `${far(d)} to ${C.stage === 'collect' ? 'the kitchen' : 'the door'}`; V.mins.textContent = `${mins(d * 1.3)} min`; } this.chart(); if (V.heat) { V.heat.style.setProperty('--k', O.heat); V.whole.style.setProperty('--k', C.whole); }
  }

  // ---- photos, once they are taken
  /** The picture has just been drawn: keep what is in the frame. */
  async shot(canvas, r, place) { const p = await this.roll.take(canvas, r, { place }); if (p) this.ui.lastShot(p.url); return p; }
  file(p) { return new File([p.blob], `boris-bikes-${p.id}.jpg`, { type: 'image/jpeg' }); }
  sheet(p) { try { return this.ui.root.classList.contains('touch') && !!navigator.canShare?.({ files: [this.file(p)] }); } catch { return false; } }
  async save(p) { if (!p) return; if (this.sheet(p)) { try { await navigator.share({ files: [this.file(p)] }); return; } catch (e) { if (e.name === 'AbortError') return; } } const a = document.createElement('a'); a.href = p.url; a.download = this.file(p).name; a.click(); }
  async post(p) { if (!p || this.busy) return null; if (p.post) return p.post; this.busy = true; this.note = 'Posting…'; this.redraw('photo'); try { p.post = await this.gram.post(p, this.cap || 0); this.roll.keep(p); this.note = 'Posted to Borisgram'; } catch (e) { this.note = e.message; } this.busy = false; this.redraw('photo'); return p.post || null; }
  /** X opens at once, in answer to the press, or the browser would block it; it is sent on when the photo has its own page. */
  async tweet(p) { if (!p || this.busy) return; const w = window.open('about:blank', '_blank'); if (w) w.opener = null; const id = await this.post(p); if (!id) return w?.close(); this.gram.toX({ id, cap: this.cap || 0, place: p.place }, w); }
}
