// The shared London: every rider sends where they are, and the server passes it on to the riders nearby. Nothing about a ride is stored: when somebody leaves, all that is known about them is gone. Only photos that riders post are kept (gram.mjs).
//   GET /world    the WebSocket (see README.md for the messages)
//   GET /healthz  answers "ok"
//   /gram, /p      Borisgram, the photos (gram.mjs)
//   GET /...      the built game, if SITE names its folder
import http from 'node:http'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { createReadStream } from 'node:fs'; import { stat } from 'node:fs/promises'; import { pipeline } from 'node:stream';
import { WebSocketServer } from 'ws';
import { SIZE, HEAD, EACH, head, read, tidy, VOICE, PEOPLE, isPeople, MOST_PEOPLE, TOP, LINE, LOOK, FALL, goodFall, SAFE, IT, PLAYS } from './wire.mjs';
import { knock, spare, Tag, ARRIVE } from './tag.mjs';
import { gram, shut } from './gram.mjs';

const { PORT = 8080 } = process.env, MOST = +process.env.MAX_RIDERS || 300, SITE = process.env.SITE ? path.resolve(process.env.SITE) : '';
const FROM = (process.env.ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean); // empty: only pages from this same address
const TICK = 100, NEAR = 250, LOSE = 300 /* a little further, so that nobody flickers at the edge */, CROWD = 30, QUIET = 5000, REACH = 20000;
const HEARD = 40 /* metres, as in src/voice.js */, VOICES = 6 /* how many can be heard at once */, SAID = 512; // bytes in one voice message: the game sends about 200
const IDLE = (+process.env.IDLE || 180) * 1000; // whoever sends no place for this long, such as a tab left in the background, makes room for somebody else
const STREET = 5.5 /* messages a second about pedestrians: the game sends 5, and one more when it hands them all over */, BIG = TOP + MOST_PEOPLE * (LINE + LOOK);
const NAMES = 1e6, COATS = 12;

// ---- the riders
const riders = new Set(), byCode = new Map(); let next = 1, active = [];
/** The word in an invitation link. It comes from a secret that only the rider's own page knows, so it stays the same if the line drops, and nobody else can take it over. */
const codeOf = key => createHash('sha256').update('rider ' + key).digest('base64url').replace(/[-_]/g, '').slice(0, 10);
const say = (r, m) => { if (r.ws.readyState === 1) r.ws.send(JSON.stringify(m)); };
const tag = new Tag(say);
/** What the server itself knows about a rider and puts into the first byte of their place. */
const marks = (r, now) => (r.calm || now < r.safe ? SAFE : 0) | (r.round?.it === r ? IT : 0) | (r.round ? PLAYS : 0);
const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const place = q => ({ x: +q.x.toFixed(1), z: +q.z.toFixed(1), yaw: +q.yaw.toFixed(2) });

/** Where a newcomer starts: beside somebody, and rather where a few people already are. Null if London is empty. */
function company() {
  let best = null, most = -1; for (let i = 0; i < 8 && active.length; i++) { const r = active[Math.floor(Math.random() * active.length)], n = r.met.size; if (n < CROWD * .7 && n > most) { most = n; best = r; } }
  return best && place(best.at);
}

/** A number stands for a name from the game's own lists; anything else is one that the rider typed. */
const nameIn = n => Number.isInteger(n) && n >= 0 && n < NAMES ? n : tidy(n) || 0;

/** Everybody in London, for the city map: [id, name, x, z, off the bike]. Written once a second at most, however many ask. */
let sheet = '', drawn = 0;
function map(now) { if (now - drawn >= 1000) { drawn = now; sheet = JSON.stringify({ t: 'map', all: active.map(r => [r.id, r.name, Math.round(r.at.x), Math.round(r.at.z), r.at.off ? 1 : 0]) }); } return sheet; }

function hello(r, m) {
  if (r.code || typeof m.key !== 'string' || !/^[\w-]{16,64}$/.test(m.key)) return r.ws.close(1008, 'bad hello');
  const code = codeOf(m.key), old = byCode.get(code); if (!old && byCode.size >= MOST) return r.ws.close(4002, 'London is full'); r.code = code; r.people = !!m.people; r.name = nameIn(m.name); r.coat = Number.isInteger(m.coat) && m.coat >= 0 && m.coat < COATS ? m.coat : 0;
  r.safe = Date.now() + ARRIVE;
  if (old) { for (const k of ['id', 'at', 'raw', 'seen', 'rang', 'ears', 'calm', 'safe', 'rest', 'struck', 'hitBy', 'hitAt', 'since']) r[k] = old[k]; for (const o of riders) if (o.met.delete(old)) { o.met.add(r); if (old.name !== r.name) say(o, { t: 'name', id: r.id, name: r.name }); } leave(old); old.ws.close(4001, 'riding elsewhere'); } byCode.set(code, r); // the same rider on a new line: the others notice nothing
  const friend = typeof m.with === 'string' && m.with ? byCode.get(m.with) : undefined, there = friend && friend !== r && friend.at;
  say(r, { t: 'welcome', id: r.id, code: r.code, online: active.length, at: there ? place(there) : company(), friend: m.with ? !!there : undefined }); if (old) tag.swap(old, r);
}

/** Passes a voice on to those close by who want to hear any. Nothing of it is kept. Whoever is off the street (at a dock, say) is not drawn for the others, who could neither see nor mute them: they do not talk or listen either. */
function speak(r, data, now) {
  if (!r.at || r.at.off || !r.ears || now - r.seen > QUIET || data.length < 4) return; let b; for (const o of active) {
    if (o === r || o.at.off || !o.ears || !o.met.has(r) || apart(o.at, r.at) > HEARD || o.ws.bufferedAmount > 16384) continue; if (!o.voices.has(r) && o.voices.size >= VOICES) { for (const [q, t] of o.voices) if (now - t > 1000) o.voices.delete(q); if (o.voices.size >= VOICES) continue; } o.voices.set(r, now);
    if (!b) { b = Buffer.alloc(data.length + 4); b[0] = VOICE; b.writeUInt32LE(r.id, 1); data.copy(b, 5, 1); } o.ws.send(b);
  }
}

/** Passes on what a rider's game says about the pedestrians it moves, to the riders who can see that rider. */
function crowd(r, data, now) {
  if (!isPeople(data)) return r.ws.close(1008, 'bad people'); if (!r.at || now - r.seen > QUIET) return; r.street = Math.min(4, (r.street ?? 4) + (now - (r.crowd || now)) / 1000 * STREET); r.crowd = now; if (r.street < 1) return; r.street--;
  const x = data.readFloatLE(12), z = data.readFloatLE(16); if (!(Math.hypot(x - r.at.x, z - r.at.z) < 60)) return; // only round themselves; NaN fails this too
  const b = Buffer.from(data); b.writeUInt32LE(r.id, 4); b.writeUInt32LE(now >>> 0, 8); for (const o of active) if (o !== r && o.people && o.met.has(r) && o.ws.bufferedAmount < 32768) o.ws.send(b);
}
/** One rider has knocked somebody over: the others see it too. */
function fall(r, m, now) {
  if (!r.at || !goodFall(m) || !(Math.hypot(m.x - r.at.x, m.z - r.at.z) < 70)) return; r.fells = Math.min(6, (r.fells ?? 6) + (now - (r.felled || now)) / 200); r.felled = now; if (r.fells < 1) return; r.fells--; // a car can hit several at once
  const q = { t: 'fall', by: r.id }; for (const k of FALL) q[k] = m[k]; for (const o of active) if (o !== r && o.people && o.met.has(r)) say(o, q);
}

function leave(r) { if (r.gone) return; r.gone = true; riders.delete(r); for (const o of riders) o.voices.delete(r); if (byCode.get(r.code) === r) byCode.delete(r.code); }

function heard(r, data, binary) {
  const now = Date.now(); r.room = Math.min(60, r.room + (now - r.last) * .045); r.last = now; if (r.room < 1) return r.ws.close(1008, 'too much'); r.room--; // 45 messages a second for long; the game sends 10, 5 about pedestrians, and 17 more while its rider talks
  if (binary) {
    if (data[0] === VOICE) return data.length > SAID ? r.ws.close(1008, 'bad voice') : speak(r, data, now); if (data[0] === PEOPLE && r.code) return crowd(r, data, now);
    if (!r.code || data.length !== SIZE) return r.ws.close(1008, 'bad place'); const q = read(new DataView(data.buffer, data.byteOffset, SIZE), 0);
    if (!(Math.abs(q.x) < REACH && Math.abs(q.z) < REACH)) return r.ws.close(1008, 'bad place'); // NaN fails this too
    spare(r, q, now); r.at = q; r.raw = Buffer.from(data); r.raw[0] &= 7; // the rest of that byte is the server's to fill in
    r.seen = now; return;
  }
  if (data.length > 512) return r.ws.close(1008, 'bad message'); let m; try { m = JSON.parse(data.toString()); } catch { return r.ws.close(1008, 'bad message'); }
  if (m?.t === 'hello') return hello(r, m);
  if (!r.code || !m) return;
  if (m.t === 'ears') r.ears = !!m.on;
  if (m.t === 'map' && now - (r.asked || 0) > 900 && r.ws.bufferedAmount < 32768) { r.asked = now; r.ws.send(map(now)); }
  if (m.t === 'name' && now - (r.named || 0) > 250) { r.named = now; r.name = nameIn(m.name); for (const o of riders) if (o.met.has(r)) say(o, { t: 'name', id: r.id, name: r.name }); }
  if (m.t === 'fall') fall(r, m, now);
  if (m.t === 'calm') r.calm = !!m.on;
  if (m.t === 'knock' && r.at && knock(r, m, now, say)) for (const o of r.met) if (o.id === m.id) tag.knocked(r, o, now);
  if (m.t === 'bell' && r.at && now - (r.rang || 0) > 250) { r.rang = now; for (const o of active) if (o !== r && o.met.has(r)) say(o, { t: 'bell', id: r.id }); }
}

/** Ten times a second: everybody hears about the riders near them, the nearest first. */
function tick() {
  const now = Date.now(); active = []; const cells = new Map(), cell = (x, z) => Math.floor(x / LOSE) * 4096 + Math.floor(z / LOSE);
  for (const r of riders) if (r.at && now - r.seen < QUIET) { active.push(r); const k = cell(r.at.x, r.at.z); let c = cells.get(k); if (!c) cells.set(k, c = []); c.push(r); }
  for (const r of riders) {
    if (!r.code || !r.at || r.ws.bufferedAmount > 32768) continue; // a line that cannot keep up misses a few
    const L = []; if (now - r.seen < QUIET) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of cells.get(cell(r.at.x + i * LOSE, r.at.z + j * LOSE)) || []) { if (o === r) continue; const d = apart(o.at, r.at); if (d < (r.met.has(o) ? LOSE : NEAR)) L.push([r.met.has(o) ? d - 20 : d, o]); }
    if (L.length > CROWD) { L.sort((a, b) => a[0] - b[0]); L.length = CROWD; }
    const met = new Set(L.map(q => q[1])); for (const o of met) if (!r.met.has(o)) say(r, { t: 'meet', id: o.id, name: o.name, coat: o.coat }); for (const o of r.met) if (!met.has(o)) say(r, { t: 'part', id: o.id }); r.met = met;
    if (!met.size && now - r.told < 2000) continue; r.told = now;
    const b = Buffer.alloc(HEAD + met.size * EACH), d = new DataView(b.buffer, b.byteOffset, b.length); head(d, met.size, active.length, now, marks(r, now)); let o = HEAD; for (const q of met) { d.setUint32(o, q.id, true); q.raw.copy(b, o + 4); b[o + 4] |= marks(q, now); o += EACH; } r.ws.send(b);
  }
}

// ---- the game's files
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2' };
async function file(q, r, url) {
  let rel; try { rel = decodeURIComponent(url); } catch { rel = '\0'; } const f = path.join(SITE, rel.endsWith('/') ? rel + 'index.html' : rel);
  const s = !rel.includes('\0') && f.startsWith(SITE + path.sep) && !/[\\/]\./.test(rel) && await stat(f).catch(() => null); if (!s || !s.isFile()) { r.writeHead(404, { 'content-type': 'text/plain' }); return r.end('Not found'); }
  const tag = `"${s.size.toString(36)}-${Math.floor(s.mtimeMs).toString(36)}"`, h = { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream', 'x-content-type-options': 'nosniff', etag: tag, 'cache-control': /^\/(assets|data-\w+)\//.test(rel) ? 'public, max-age=31536000, immutable' : 'no-cache' }; // those two folders carry a fingerprint in their names
  if (q.headers['if-none-match'] === tag) { r.writeHead(304, h); return r.end(); } r.writeHead(200, { ...h, 'content-length': s.size }); if (q.method === 'HEAD') return r.end(); pipeline(createReadStream(f), r, () => {}); // unlike pipe(), this also closes the file when somebody leaves halfway
}
export const server = http.createServer((q, r) => {
  const url = q.url.split('?')[0]; if (/^\/(gram|p)(\/|$)/.test(url)) return gram(q, r, ours).then(done => { if (!done) { r.writeHead(404); r.end(); } }).catch(() => r.destroy()); if (q.method !== 'GET' && q.method !== 'HEAD') { r.writeHead(405, { allow: 'GET, HEAD' }); return r.end(); }
  if (url === '/healthz') { r.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' }); return r.end('ok'); }
  if (SITE) return file(q, r, url).catch(() => r.destroy()); r.writeHead(404); r.end();
});

// ---- the line
const wss = new WebSocketServer({ noServer: true, maxPayload: BIG, perMessageDeflate: false });
const ours = q => { const o = q.headers.origin; if (FROM.length) return FROM.includes(o); try { return new URL(o).host === (q.headers['x-forwarded-host'] || q.headers.host); } catch { return false; } };
server.on('upgrade', (q, s, h) => {
  s.on('error', () => {}); if (q.url.split('?')[0] !== '/world' || !ours(q)) return s.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
  wss.handleUpgrade(q, s, h, ws => {
    ws.on('error', () => {}); // first of all: even a line that is being turned away can still send nonsense, and nobody listening would end the server for everybody
    if (riders.size >= MOST + 5) return ws.close(4002, 'London is full');
    const r = { ws, id: next++, code: '', name: 0, coat: 0, at: null, raw: null, seen: 0, met: new Set(), told: 0, ears: false, voices: new Map(), calm: false, safe: 0, round: null, room: 60, last: Date.now(), since: Date.now(), alive: true }; riders.add(r);
    ws.on('message', (d, b) => { if (!r.gone) heard(r, d, b); }); ws.on('pong', () => { r.alive = true; }); ws.on('close', () => leave(r)); setTimeout(() => { if (!r.code) ws.close(1008, 'no hello'); }, 10000).unref();
  });
});
setInterval(tick, TICK); setInterval(() => tag.tick(active, Date.now()), 500); setInterval(() => { const now = Date.now(); for (const r of riders) if (r.code && now - (r.seen || r.since) > IDLE) r.ws.close(4003, 'nobody riding'); }, 1000); setInterval(() => { for (const r of riders) { if (!r.alive) { r.ws.terminate(); continue; } r.alive = false; r.ws.ping(); } }, 25000); // also keeps the line open through whatever stands in between
server.listen(+PORT, () => console.log(`London is open on ${PORT}, for ${MOST} riders${SITE ? ', with the game from ' + SITE : ''}`));
process.on('SIGTERM', () => { for (const r of riders) r.ws.close(1001, 'back in a moment'); setTimeout(() => shut()?.catch(() => {}), 100); setTimeout(() => process.exit(0), 500); });
