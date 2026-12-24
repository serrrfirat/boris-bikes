// Plays the server with small pretend riders: node test.mjs. `node test.mjs load 300` rides that many at once instead and prints what it costs.
import { spawn } from 'node:child_process'; import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import path from 'node:path'; import http from 'node:http'; import assert from 'node:assert/strict'; import WebSocket from 'ws';
import { write, read, unpack, tidy, SIZE, VOICE, packVoice, unpackVoice, PEOPLE, packPeople, unpackPeople, DOWN } from './wire.mjs';
const PORT = 5393, at = `localhost:${PORT}`, crowd = process.argv[2] === 'load' ? +process.argv[3] || 200 : 0, site = mkdtempSync(path.join(tmpdir(), 'site-')); writeFileSync(path.join(site, 'index.html'), 'the game'); writeFileSync(path.join(site, '.secret'), 'no'); mkdirSync(path.join(site, 'assets')); writeFileSync(path.join(site, 'assets', 'a.js'), '1'); writeFileSync(site + '-other', 'no');
const p = spawn(process.execPath, ['server.mjs'], { cwd: import.meta.dirname, env: { ...process.env, PORT, SITE: site, ORIGINS: '', MAX_RIDERS: crowd ? crowd + 5 : 8 }, stdio: ['ignore', 'pipe', 'inherit'] }); process.on('exit', () => p.kill('SIGKILL')); await new Promise(r => p.stdout.once('data', r));
const wait = ms => new Promise(r => setTimeout(r, ms)), till = async (f, what, ms = 3000) => { for (const t = Date.now(); !f();) { assert(Date.now() - t < ms, 'waited in vain: ' + what); await wait(20); } };
let n = 0; async function rider(o = {}) {
  const w = new WebSocket(`ws://${at}/world`, { origin: o.origin ?? `http://${at}` }), r = { w, met: new Map(), bells: 0, snaps: 0, bytes: 0, key: o.key ?? 'test-rider-number-' + ++n, late: [] }; w.binaryType = 'arraybuffer';
  w.on('message', (d, b) => { if (b && new Uint8Array(d)[0] === PEOPLE) { (r.crowd ??= []).push(unpackPeople(d)); return; } if (b && new Uint8Array(d)[0] === VOICE) { (r.said ??= []).push(unpackVoice(d)); return; } if (b) { r.snaps++; r.bytes += d.byteLength; r.last = unpack(d); return; } const m = JSON.parse(d); if (m.t === 'welcome') r.hi = m; if (m.t === 'meet') r.met.set(m.id, m); if (m.t === 'part') r.met.delete(m.id); if (m.t === 'bell') r.bells++; if (m.t === 'name') r.met.get(m.id).name = m.name; if (m.t === 'map') r.map = m.all; if (m.t === 'fall') (r.falls ??= []).push(m); }); w.on('error', () => {}); w.on('close', (c) => { r.closed = c; });
  r.go = (x, z, q = {}) => { const b = new DataView(new ArrayBuffer(SIZE)); write(b, 0, { x, z, yaw: 1, v: 5, lean: 0, ...q }); w.send(b.buffer); }; await new Promise(k => { w.once('open', k); w.once('close', k); }); if (r.closed === undefined && o.hello !== false) { w.send(JSON.stringify({ t: 'hello', key: r.key, name: o.name ?? 5, coat: 2, people: o.people ?? 1, with: o.with })); await till(() => r.hi || r.closed, 'a welcome'); } return r;
}
const keep = (r, ...a) => { r.go(...a); r.beat = setInterval(() => r.go(...a), 100); return r; };

if (crowd) {
  const usage = () => +spawnSyncText('ps', ['-o', 'time=', '-p', String(p.pid)]), { spawnSync } = await import('node:child_process'), spawnSyncText = (c, a) => spawnSync(c, a).stdout.toString().trim().split(':').reduce((s, v) => s * 60 + +v, 0);
  const L = []; for (let i = 0; i < crowd; i++) { const r = await rider(); let a = i, x = (i % 20) * 12, z = Math.floor(i / 20) * 12; setInterval(() => { a += .02; r.go(x + Math.cos(a) * 30, z + Math.sin(a) * 30, { yaw: a }); }, 100); L.push(r); } await wait(2000);
  const b0 = L.reduce((s, r) => s + r.bytes, 0), s0 = L.reduce((s, r) => s + r.snaps, 0), c0 = usage(); await wait(10000); const b = L.reduce((s, r) => s + r.bytes, 0) - b0, s = L.reduce((s, r) => s + r.snaps, 0) - s0;
  console.log(`${crowd} riders in one crowd: ${(s / crowd / 10).toFixed(1)} updates a second each, ${(b / crowd / 1e4).toFixed(1)} kB/s to each, ${((usage() - c0) * 10).toFixed(0)}% of one processor, ${(+spawnSync('ps', ['-o', 'rss=', '-p', String(p.pid)]).stdout / 1024).toFixed(0)} MB; ${L.filter(r => r.closed).length} dropped`); process.exit(0);
}

const tests = {
  async 'a place survives the journey'() { const d = new DataView(new ArrayBuffer(SIZE)), q = { x: -1234.5, z: 678.25, yaw: 6.1, v: -1.25, lean: -.31, hop: .4, off: true }; write(d, 0, q); const r = read(d, 0); for (const k in q) assert(Math.abs(r[k] - q[k]) < .01, k); write(d, 0, { ...q, yaw: -1 }); assert(Math.abs(read(d, 0).yaw - (Math.PI * 2 - 1)) < .001); },
  async 'two riders nearby see and hear one another; a third far away does not'() {
    const a = keep(await rider(), 0, 0), b = keep(await rider(), 100, 0), c = keep(await rider(), 3000, 0); await till(() => a.met.size === 1 && b.met.size === 1 && a.last?.list.length, 'meeting'); const q = a.last.list[0]; assert.equal(q.x, 100); assert.deepEqual([...a.met.values()][0], { t: 'meet', id: q.id, name: 5, coat: 2 });
    a.w.send('{"t":"bell"}'); await till(() => b.bells === 1, 'the bell'); assert.equal(c.bells, 0); assert.equal(c.met.size, 0); await till(() => c.last?.online === 3, 'the count'); clearInterval(b.beat); keep(b, 280, 0); await wait(300); assert.equal(a.met.size, 1, 'still there at the edge'); clearInterval(b.beat); keep(b, 320, 0); await till(() => !a.met.size, 'parting'); for (const r of [a, b, c]) { clearInterval(r.beat); r.w.close(); } await wait(200);
  },
  async 'an invitation leads to the friend, and a newcomer to other riders'() {
    const a = await rider(); assert.equal(a.hi.at, null); keep(a, 500, -200); await wait(250); const b = await rider({ with: a.hi.code }); assert.equal(b.hi.friend, true); assert.equal(b.hi.at.x, 500); const c = await rider(); assert.equal(c.hi.at.z, -200); assert.equal(c.hi.friend, undefined); const d = await rider({ with: 'nobody' }); assert.equal(d.hi.friend, false); assert(!JSON.stringify([...b.met.values()]).includes(a.hi.code), 'the invitation is not shown to strangers');
    const a2 = await rider({ key: a.key }); await till(() => a.closed === 4001, 'the older window closing'); assert.equal(a2.hi.code, a.hi.code); clearInterval(a.beat); for (const r of [b, c, d, a2]) r.w.close(); await wait(200);
  },
  async 'a rider can have a name of their own, and change it'() {
    assert.equal(tidy('  Zoë   O’Neil '), "Zoë O'Neil"); assert.equal(tidy('李小龍 2'), '李小龍 2'); assert.equal(tidy('<b>\u202e\u200b\n</b>'), 'b b'); assert.equal([...tidy('x'.repeat(90))].length, 20); assert.equal(tidy('🚲🚲'), ''); assert.equal(tidy({}), ''); assert.equal(tidy('a' + '\u0335'.repeat(50)).length, 3);
    const a = keep(await rider(), 0, 0), b = keep(await rider({ name: ' <Ada> ' }), 9, 0), c = keep(await rider({ name: '🚲' }), 9, 9), of = r => a.met.get(r.hi.id)?.name; await till(() => a.met.size === 2, 'both'); assert.equal(of(b), 'Ada'); assert.equal(of(c), 0);
    b.w.send('{"t":"name","name":"Grace"}'); await till(() => of(b) === 'Grace', 'the new name'); for (const r of [a, b, c]) { clearInterval(r.beat); r.w.close(); } await wait(200);
  },
  async 'the city map shows everybody, however far'() {
    const a = keep(await rider({ name: 'Ada' }), 0, 0), b = keep(await rider({ name: 'Bo' }), 4000.4, -9, { off: true }), quiet = await rider(); await wait(1200); a.w.send('{"t":"map"}'); await till(() => a.map, 'the map'); assert.deepEqual(a.map, [[a.hi.id, 'Ada', 0, 0, 0], [b.hi.id, 'Bo', 4000, -9, 1]]); assert(!JSON.stringify(a.map).includes(b.hi.code));
    b.w.send('{"t":"map"}'); b.w.send('{"t":"map"}'); await wait(200); assert.equal(b.closed, undefined); for (const r of [a, b, quiet]) { clearInterval(r.beat); r.w.close(); } await wait(200);
  },
  async 'a rider moves to a new line without the others noticing, even when London is full'() {
    const L = []; for (let i = 0; i < 8; i++) L.push(keep(await rider(), i, 0)); const [a, b] = L; await till(() => a.met.size === 7 && b.met.size === 7, 'everybody'); let parted = 0; a.w.on('message', (d, bin) => { if (!bin && JSON.parse(d).t === 'part') parted++; });
    const b2 = await rider({ key: b.key }); assert.equal(b2.hi.id, b.hi.id); await till(() => b.closed === 4001 && b2.met.size === 7, 'the change'); clearInterval(b.beat); keep(b2, 1, 0); await wait(300); assert.equal(parted, 0); assert(a.last.list.some(q => q.id === b.hi.id)); assert.equal((await rider()).closed, 4002); for (const r of [...L, b2]) { clearInterval(r.beat); r.w.close(); } await wait(200);
  },
  async 'a voice reaches those nearby who listen, and nobody else'() {
    const [a, near, deaf, far] = [keep(await rider(), 0, 0), keep(await rider(), 20, 0), keep(await rider(), 5, 0), keep(await rider(), 60, 0)], say = JSON.stringify({ t: 'ears', on: true }); for (const r of [near, far]) r.w.send(say); await till(() => a.met.size === 3 && near.met.size === 3, 'meeting');
    const f = [Uint8Array.of(1, 2, 3), new Uint8Array(100).fill(7)]; a.w.send(packVoice(f)); await wait(200); assert.equal(near.said, undefined, 'whoever does not listen cannot talk either'); a.w.send(say); a.w.send(packVoice(f)); await till(() => near.said, 'the voice'); assert.equal(near.said[0].id, a.hi.id); assert.deepEqual(near.said[0].frames.map(q => [...q]), f.map(q => [...q])); await wait(150); assert.equal(deaf.said, undefined); assert.equal(far.said, undefined); assert.equal(a.said, undefined);
    for (let i = 0; i < 60; i++) { a.w.send(packVoice(f)); await wait(58); } assert.equal(a.closed, undefined, 'talking on does not count as too much'); assert(near.said.length > 55); for (const r of [a, near, deaf, far]) { clearInterval(r.beat); r.w.close(); } await wait(200);
  },
  async 'pedestrians reach the riders nearby, and nobody else'() {
    const line = { id: 4e9, x: 12.34, z: -7.5, yaw: 3, v: 1.32, how: DOWN, turn: 255 }, look = { id: 4e9, n: 700, shade: 996, has: 4097, body: 24, pal: 4, scale: 1.03, wide: .98, L: 14, R: 3, sit: .455, seed: 9.96 }, msg = (x = 0, L = [line], K = [look]) => packPeople(x, 0, true, L, K);
    const q = unpackPeople(msg()); assert.equal(q.fresh, true); for (const [a, b] of [[line, q.lines[0]], [look, q.looks[0]]]) for (const k in a) assert(Math.abs(a[k] - b[k]) < .03, k);
    const [a, near, old, far] = [keep(await rider(), 0, 0), keep(await rider(), 100, 0), keep(await rider({ people: 0 }), 20, 0), keep(await rider(), 2000, 0)]; await till(() => a.met.size === 2 && near.met.size === 2, 'meeting');
    a.w.send(msg()); await till(() => near.crowd, 'the people'); assert.equal(near.crowd[0].by, a.hi.id); assert.equal(near.crowd[0].lines[0].id, 4e9); assert(near.crowd[0].now > 0); a.w.send(msg(500)); await wait(150); assert.equal(near.crowd.length, 1, 'only round oneself');
    const m = { t: 'fall', id: 4e9, turn: 0, x: 1, z: 2, yaw: 3, v: 1, ph: .5, bx: 0, bz: 1, bh: 3, bv: 6, extra: 'no' }; a.w.send(JSON.stringify({ ...m, x: '1' })); a.w.send(JSON.stringify({ ...m, x: 900 })); a.w.send(JSON.stringify(m)); await till(() => near.falls, 'the fall'); const { extra, ...rest } = m; assert.deepEqual(near.falls, [{ ...rest, by: a.hi.id }]);
    for (let i = 0; i < 25; i++) { a.w.send(msg()); await wait(200); } assert.equal(near.crowd.length, 26); for (let i = 0; i < 20; i++) a.w.send(msg()); await wait(200); assert(near.crowd.length < 32, 'not faster than they may'); assert.equal(a.closed, undefined); for (const r of [old, far, a]) assert(!r.crowd && !r.falls);
    a.w.send(Buffer.from(msg()).subarray(0, 40)); await till(() => a.closed === 1008, 'nonsense'); for (const r of [a, near, old, far]) { clearInterval(r.beat); r.w.close(); } await wait(200);
  },
  async 'somebody who leaves or falls silent disappears'() { const a = keep(await rider(), 0, 0), b = keep(await rider(), 10, 0), c = await rider(); c.go(20, 0); await till(() => a.met.size === 2, 'both'); b.w.terminate(); clearInterval(b.beat); await till(() => a.met.size === 1, 'leaving'); await till(() => a.met.size === 0, 'silence', 6500); clearInterval(a.beat); a.w.close(); c.w.close(); await wait(200); },
  async 'nonsense is shown the door'() {
    assert.notEqual((await rider({ origin: 'https://elsewhere.example', hello: false })).closed, undefined); assert.notEqual((await rider({ origin: '', hello: false })).closed, undefined);
    for (const f of [r => r.w.send('{'), r => r.w.send('null'), r => r.w.send(Buffer.alloc(3)), r => r.go(NaN, 0), r => r.go(1e9, 0), r => r.w.send('x'.repeat(2000)), r => { for (let i = 0; i < 200; i++) r.go(0, 0); }]) { const r = await rider(); f(r); if (f.toString().includes('null')) { await wait(100); assert.equal(r.closed, undefined); r.w.close(); } await till(() => r.closed, f.toString()); }
    const s = await rider({ hello: false }); s.go(0, 0); await till(() => s.closed, 'a place before hello'); assert.equal((await rider({ key: '<script>' })).closed, 1008); await wait(200);
  },
  async 'a full London says so'() { const L = []; for (let i = 0; i < 8; i++) L.push(await rider()); const x = await rider(); await till(() => x.closed === 4002, 'being turned away'); for (const r of L) r.w.close(); await wait(200); },
  async 'it brings the game, and nothing else'() {
    const g = async (u, o) => { const r = await fetch(`http://${at}${u}`, o); return [r.status, await r.text(), r.headers.get('cache-control')]; }; assert.deepEqual(await g('/'), [200, 'the game', 'no-cache']); assert.deepEqual(await g('/?with=abc'), [200, 'the game', 'no-cache']); assert.match((await g('/assets/a.js'))[2], /immutable/); assert.equal((await g('/healthz'))[1], 'ok'); assert.equal((await g('/', { method: 'POST' }))[0], 405);
    const raw = u => new Promise(k => http.get({ port: PORT, path: u }, r => { r.resume(); k(r.statusCode); })); for (const u of ['/.secret', '/../server.mjs', '/%2e%2e/server.mjs', `/..%2f${path.basename(site)}-other`, '/%00', '/%', '/assets', '/none']) assert.equal(await raw(u), 404, u);
  },
};
let bad = 0; for (const k in tests) try { await tests[k](); console.log('ok   ' + k); } catch (e) { bad++; console.log('BAD  ' + k + '\n     ' + (e.stack || e)); } process.exit(bad ? 1 : 0);
