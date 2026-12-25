// Borisgram: photos that riders took in the game, for everybody to see. Kept in Postgres (DATABASE_URL). GRAM=memory keeps them only until the server stops, for tests and for trying it out; with neither, it is closed.
//   GET  /gram?before=ID         the newest 12 (older than ID)
//   POST /gram?cap=&place=&name= a photo: a JPEG as the body. Answers with its number
//   GET  /gram/ID.jpg            the photo
//   POST /gram/ID/like?on=1|0    likes, or no longer
//   POST /gram/ID/report         three riders, and it is hidden
//   POST /gram/ID/remove         by whoever posted it, or by the keeper (x-keeper: GRAM_KEEPER)
//   GET  /p/ID                   a page of its own, for links from elsewhere: X shows its picture as a card
// x-rider is a secret of the rider's browser. Only its hash is stored.
import { createHash, timingSafeEqual } from 'node:crypto'; import { sql } from './db.mjs'; import { tidy } from './wire.mjs'; import { CAPTIONS } from './captions.mjs';
const PAGE = 12, MOST = +(process.env.GRAM_MOST || 1000) /* photos kept; the oldest go first */, HEAVY = 900e3, WIDE = 1400, HIDE = 3, KEEPER = process.env.GRAM_KEEPER || '', TEN = 600e3;
const hash = s => createHash('sha256').update(s).digest(), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** Width and height, or null if this is not a whole, ordinary JPEG. */
export function jpeg(b) {
  if (b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8 || b[b.length - 2] !== 0xff || b[b.length - 1] !== 0xd9) return null;
  for (let i = 2; i + 9 < b.length;) { if (b[i] !== 0xff) return null; const k = b[i + 1]; if (k >= 0xc0 && k <= 0xc2) { const h = b.readUInt16BE(i + 5), w = b.readUInt16BE(i + 7); return w >= 100 && h >= 100 && w <= WIDE && h <= WIDE ? { w, h } : null; } if (k === 0xda) return null; i += 2 + b.readUInt16BE(i + 2); } return null;
}

// ---- where they are kept
function memory() {
  let n = 0; const L = []; const see = (p, who) => ({ id: p.id, at: p.at, name: p.name, cap: p.cap, place: p.place, w: p.w, h: p.h, likes: p.likes.size, liked: p.likes.has(who), mine: p.who === who }), on = id => L.find(p => p.id === id && !p.hidden);
  return {
    list: async (before, who) => L.filter(p => !p.hidden && (!before || p.id < before)).slice(0, PAGE + 1).map(p => see(p, who)), one: async id => { const p = on(id); return p && see(p, ''); }, image: async id => on(id)?.jpeg,
    add: async p => { L.unshift({ ...p, id: ++n, at: Date.now(), likes: new Set(), told: new Set() }); L.length = Math.min(L.length, MOST); return n; }, like: async (id, who, yes) => { const p = on(id); if (p) yes ? p.likes.add(who) : p.likes.delete(who); },
    report: async (id, who) => { const p = on(id); if (p && p.told.add(who).size >= HIDE) p.hidden = true; }, remove: async (id, who) => { const i = L.findIndex(p => p.id === id && (who === null || p.who === who)); if (i >= 0) L.splice(i, 1); return i >= 0; },
  };
}
function postgres() {
  let made; const ready = () => made ??= (async () => {
    await sql`create table if not exists photos (id integer generated always as identity primary key, at timestamptz not null default now(), who text not null, name text not null, cap smallint not null, place text not null, w smallint not null, h smallint not null, jpeg bytea not null, hidden boolean not null default false)`;
    await sql`create table if not exists likes (photo integer not null references photos on delete cascade, who text not null, primary key (photo, who))`; await sql`create table if not exists reports (photo integer not null references photos on delete cascade, who text not null, primary key (photo, who))`;
  })().catch(e => { made = null; throw e; });
  const rows = (where, who, n) => sql`select id, (extract(epoch from at) * 1000)::float8 as at, name, cap, place, w, h, (select count(*)::int from likes where photo = id) as likes, exists (select 1 from likes where photo = id and likes.who = ${who}) as liked, photos.who = ${who} as mine from photos where not hidden and ${where} order by id desc limit ${n}`;
  return {
    list: async (before, who) => { await ready(); return rows(before ? sql`id < ${before}` : sql`true`, who, PAGE + 1); }, one: async id => { await ready(); return (await rows(sql`id = ${id}`, '', 1))[0]; }, image: async id => { await ready(); return (await sql`select jpeg from photos where id = ${id} and not hidden`)[0]?.jpeg; },
    add: async p => { await ready(); const [{ id }] = await sql`insert into photos ${sql(p, 'who', 'name', 'cap', 'place', 'w', 'h', 'jpeg')} returning id`; await sql`delete from photos where id <= (select id from photos order by id desc offset ${MOST} limit 1)`; return id; },
    like: async (id, who, yes) => { await ready(); if (yes) await sql`insert into likes select id, ${who} from photos where id = ${id} and not hidden on conflict do nothing`; else await sql`delete from likes where photo = ${id} and who = ${who}`; },
    report: async (id, who) => { await ready(); await sql`insert into reports select id, ${who} from photos where id = ${id} on conflict do nothing`; await sql`update photos set hidden = true where id = ${id} and (select count(*) from reports where photo = ${id}) >= ${HIDE}`; },
    remove: async (id, who) => { await ready(); return (await sql`delete from photos where id = ${id} ${who === null ? sql`` : sql`and who = ${who}`} returning id`).length > 0; },
  };
}
const store = (process.env.GRAM || '') === 'memory' ? memory() : sql ? postgres() : null;

// ---- so that nobody floods it. Kept in memory, and forgotten after ten minutes
const used = new Map(); setInterval(() => { const t = Date.now() - TEN; for (const [k, L] of used) { while (L[0] < t) L.shift(); if (!L.length) used.delete(k); } }, 60e3).unref();
function room(k, most) { const t = Date.now(), L = used.get(k) || []; while (L[0] < t - TEN) L.shift(); if (L.length >= most) return false; L.push(t); used.set(k, L); return true; }
const from = q => hash(String(q.headers['x-forwarded-for'] || q.socket.remoteAddress).split(',')[0].trim()).toString('base64url').slice(0, 16);
const body = q => new Promise((ok, no) => { const L = []; let n = 0; q.on('data', c => { n += c.length; if (n > HEAVY) { no(Object.assign(new Error('too big'), { code: 413 })); q.resume(); q.removeAllListeners('data'); } else L.push(c); }); q.on('end', () => ok(Buffer.concat(L))); q.on('error', no); });
const plain = s => String(s || '').normalize('NFC').replace(/[^\p{L}\p{N} ,.’'&-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60);

function page(p, at) {
  const cap = CAPTIONS[p.cap] || 'A ride through London', T = esc(`${cap} · ${p.name} on Borisgram`), D = esc(`${p.place}. Taken in Boris Bikes, a ride through London in your browser.`), I = `${at}/gram/${p.id}.jpg`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${T}</title><meta name="description" content="${D}"><meta name="robots" content="noindex"><meta property="og:type" content="article"><meta property="og:title" content="${T}"><meta property="og:description" content="${D}"><meta property="og:url" content="${at}/p/${p.id}"><meta property="og:image" content="${I}"><meta property="og:image:width" content="${p.w}"><meta property="og:image:height" content="${p.h}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${T}"><meta name="twitter:description" content="${D}"><meta name="twitter:image" content="${I}"><meta name="twitter:image:alt" content="${esc(cap)}"><link rel="icon" href="/icon.svg" type="image/svg+xml">
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;gap:14px;padding:20px;box-sizing:border-box;background:#14161a;color:#f7f5ee;font:500 17px/1.4 Cabin,'Gill Sans',Optima,sans-serif;text-align:center}img{max-width:100%;max-height:68vh;border-radius:6px}h1{font-size:24px;margin:0}p{margin:0;opacity:.8}a{background:#c8102e;color:#fff;font-weight:700;text-decoration:none;padding:13px 24px;border-radius:24px;margin-top:8px}</style></head>
<body><img src="/gram/${p.id}.jpg" width="${p.w}" height="${p.h}" style="height:auto" alt="${esc(cap)}"><h1>${esc(cap)}</h1><p>${esc(p.name)}, ${esc(p.place)}</p><a href="/">Ride through London</a></body></html>`;
}

/** Answers if the request is for Borisgram; false if it is not. ours: whether a page may post here; also: its address, if that is not this server's own. */
export async function gram(q, r, ours) {
  const u = new URL(q.url, 'http://x'), m = /^\/(?:gram(?:\/(\d{1,9})(\.jpg|\/like|\/report|\/remove))?|p\/(\d{1,9}))$/.exec(u.pathname); if (!m) return false;
  const get = q.method === 'GET' || q.method === 'HEAD', o = q.headers.origin, cors = o && ours(q) ? { 'access-control-allow-origin': o, vary: 'origin' } : {}, say = (code, b = {}, h = {}) => { const t = Buffer.isBuffer(b) || typeof b === 'string' ? b : JSON.stringify(b); r.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-length': Buffer.byteLength(t), ...cors, ...h }); r.end(q.method === 'HEAD' ? '' : t); return true; };
  if (q.method === 'OPTIONS') return say(204, '', { 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'x-rider, content-type', 'access-control-max-age': '86400' }); if (!get && q.method !== 'POST') return say(405, {}, { allow: 'GET, HEAD, POST' }); if (!store) return say(503);
  try {
    const id = +(m[1] || m[3]) || 0, does = m[2];
    if (m[3]) { const p = get && await store.one(id), host = String(q.headers['x-forwarded-host'] || q.headers.host || ''); if (!p) return say(404, 'This photo is gone.', { 'content-type': 'text/plain; charset=utf-8' }); const at = `${q.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${/^[\w.:-]+$/.test(host) ? host : 'localhost'}`; return say(200, page(p, at), { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', 'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'" }); }
    if (does === '.jpg') { const b = get && await store.image(id); return b ? say(200, Buffer.from(b), { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=3600' }) : say(404); }
    const key = String(q.headers['x-rider'] || ''), who = /^[\w-]{16,64}$/.test(key) ? hash('gram ' + key).toString('base64url').slice(0, 22) : '';
    if (get) { if (does) return say(405, {}, { allow: 'POST' }); const L = await store.list(Math.min(+u.searchParams.get('before') || 0, 2 ** 31 - 1), who); return say(200, { posts: L.slice(0, PAGE), more: L.length > PAGE }); }
    const boss = does === '/remove' && KEEPER && q.headers['x-keeper'] && timingSafeEqual(hash(String(q.headers['x-keeper'])), hash(KEEPER)); if (boss) return say(await store.remove(id, null) ? 200 : 404);
    if (!ours(q) || !who) return say(403); const a = from(q);
    if (!does) { if (!room('p' + who, 8) || !room('a' + a, 30) || !room('all', 400)) return say(429); const b = await body(q), s = jpeg(b); if (!s) return say(400); const cap = Math.trunc(+u.searchParams.get('cap')); return say(200, { id: await store.add({ who, name: tidy(u.searchParams.get('name') || '') || 'Somebody', cap: cap >= 0 && cap < CAPTIONS.length ? cap : 0, place: plain(u.searchParams.get('place')) || 'London', ...s, jpeg: b }) }); }
    if (!room('d' + a, 300)) return say(429); if (does === '/like') await store.like(id, who, u.searchParams.get('on') === '1'); if (does === '/report') { if (!room('r' + a + id, 1)) return say(200); await store.report(id, who); } if (does === '/remove') return say(await store.remove(id, who) ? 200 : 404); return say(200);
  } catch (e) { if (!e.code || e.code !== 413) grumble(e); if (r.headersSent || r.destroyed) return true; return say(e.code === 413 ? 413 : 500); }
}
let said = 0; const grumble = e => { if (Date.now() - said > 60e3) { said = Date.now(); console.error('gram', e.code || e.message); } };
export const shut = () => sql?.end({ timeout: 3 });
