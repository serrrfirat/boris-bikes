// How a rider's place travels: 16 bytes, the same in both directions. The game (src/together.js) and the server both use this file.
//   0 flags   1 height of a hop (cm)   2 lean (1/100 rad)   3 only used off the bike   4 speed (cm/s)   6 heading (1/65536 turn)   8 x   12 z (metres)
// Somebody who has come off (src/spill.js): x and z are where they are, not the bike; bytes 2 and 3 say how far away that lies, east and south (half metres). While they tumble, speed, heading and byte 1 (1/25 m/s upwards) are those they were thrown with.
export const SIZE = 16, HEAD = 8, EACH = SIZE + 4, OFF_BIKE = 1, DOWN = 2, FOOT = 4;
/** Filled in by the server, in the same byte: nobody can run into them just now; they are "it" in a game of tag; they are in such a game. */
export const SAFE = 8, IT = 16, PLAYS = 32;
const TURN = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Writes a rider {x, z, yaw, v, lean, hop, off}, or of somebody off the bike {x, z, yaw, v, hop, down, foot, bx, bz}, into a DataView at byte o. */
export function write(d, o, q) {
  const fell = q.down || q.foot, far = v => clamp(Math.round((v || 0) * 2), -127, 127); d.setUint8(o, (q.off ? OFF_BIKE : 0) | (q.down ? DOWN : 0) | (q.foot ? FOOT : 0)); d.setUint8(o + 1, clamp(Math.round((q.hop || 0) * 100), 0, 255)); d.setInt8(o + 2, fell ? far(q.bx) : clamp(Math.round((q.lean || 0) * 100), -127, 127)); d.setInt8(o + 3, fell ? far(q.bz) : 0);
  d.setInt16(o + 4, clamp(Math.round(q.v * 100), -32767, 32767), true); d.setUint16(o + 6, Math.round((q.yaw % TURN + TURN) % TURN / TURN * 65536) & 65535, true);
  d.setFloat32(o + 8, q.x, true); d.setFloat32(o + 12, q.z, true);
}
export const read = (d, o) => { const f = d.getUint8(o), fell = f & (DOWN | FOOT); return { off: !!(f & OFF_BIKE), down: !!(f & DOWN), foot: !!(f & FOOT), safe: !!(f & SAFE), it: !!(f & IT), hop: d.getUint8(o + 1) / 100, lean: fell ? 0 : d.getInt8(o + 2) / 100, bx: fell ? d.getInt8(o + 2) / 2 : 0, bz: fell ? d.getInt8(o + 3) / 2 : 0, v: d.getInt16(o + 4, true) / 100, yaw: d.getUint16(o + 6, true) / 65536 * TURN, x: d.getFloat32(o + 8, true), z: d.getFloat32(o + 12, true) }; };

/** A name somebody typed, made fit to show: one line of at most 20 letters, digits, spaces and . ' - _ in any alphabet. '' if nothing is left. */
export const MOST_NAME = 20;
export const tidy = s => typeof s !== 'string' ? '' : [...s.slice(0, 200).normalize('NFKC').replace(/’/g, "'").replace(/\s+/g, ' ').replace(/[^\p{L}\p{M}\p{N} .'_-]/gu, '').replace(/(\p{M}{2})\p{M}+/gu, '$1').replace(/ +/g, ' ').trim()].slice(0, MOST_NAME).join('').trim();

// What the server sends ten times a second: how many follow (1 byte), what the server knows about you yourself (1: SAFE, IT, PLAYS), riders in all of London (2), the server's clock in ms (4), and then for each rider nearby a number (4) and the 16 bytes above.
export const head = (d, n, online, now, mine = 0) => { d.setUint8(0, n); d.setUint8(1, mine); d.setUint16(2, Math.min(65535, online), true); d.setUint32(4, now >>> 0, true); };
export function unpack(buf) {
  const d = new DataView(buf), n = d.getUint8(0), list = [];
  for (let i = 0; i < n; i++) { const o = HEAD + i * EACH; list.push({ id: d.getUint32(o, true), ...read(d, o + 4) }); }
  const m = d.getUint8(1); return { safe: !!(m & SAFE), it: !!(m & IT), plays: !!(m & PLAYS), online: d.getUint16(2, true), now: d.getUint32(4, true), list };
}

// A voice: a byte 255 (no other message starts with it), from the server also the speaker's number (4), and then a few pieces of Opus, each with its length (2) in front.
export const VOICE = 255;
export function packVoice(frames) { const b = new Uint8Array(1 + frames.reduce((n, f) => n + 2 + f.length, 0)), d = new DataView(b.buffer); b[0] = VOICE; let o = 1; for (const f of frames) { d.setUint16(o, f.length, true); b.set(f, o + 2); o += 2 + f.length; } return b; }
export function unpackVoice(buf) { const d = new DataView(buf), frames = []; for (let o = 5; o + 2 <= buf.byteLength;) { const n = d.getUint16(o, true); o += 2; if (!n || o + n > buf.byteLength) break; frames.push(new Uint8Array(buf, o, n)); o += n; } return { id: d.getUint32(1, true), frames }; }

// Pedestrians: every one of them is moved by the game of one rider, which tells the others five times a second (src/people/shared.js). First 254, how many lines follow (1), how many looks (1),
// 1 if that rider has only just come here (1), the rider's number (4) and the server's clock (4), both filled in by the server, and x and z of the middle (4 + 4, metres). Then the lines and the looks:
//   line, 12 bytes: 0 who   4 x   6 z (1/50 m from the middle)   8 heading (1/256 turn)   9 speed (1/25 m/s)   10 what they do (WALK ... GONE)   11 how often they have changed hands
//   look, 18 bytes: 0 who   4 their number n   6 shade of their clothes   8 things they hold (a bit each)   10 body   11 set of clothes   12 height   13 width   14 what each hand does (4 bits)   15 height of the seat (cm)   16 seed   17 unused
export const PEOPLE = 254, LINE = 12, LOOK = 18, TOP = 20, MOST_PEOPLE = 240;
export const WALK = 0, STAND = 1, SIT = 2, FLAT = 4, LEFT = 8 /* no longer mine: whoever is nearest goes on with them */, GONE = 16;
export function packPeople(x, z, fresh, lines, looks) {
  const b = new ArrayBuffer(TOP + lines.length * LINE + looks.length * LOOK), d = new DataView(b); d.setUint8(0, PEOPLE); d.setUint8(1, lines.length); d.setUint8(2, looks.length); d.setUint8(3, fresh ? 1 : 0); d.setFloat32(12, x, true); d.setFloat32(16, z, true); let o = TOP; x = d.getFloat32(12, true); z = d.getFloat32(16, true);
  const far = v => clamp(Math.round(v * 50), -32767, 32767);
  for (const q of lines) { d.setUint32(o, q.id, true); d.setInt16(o + 4, far(q.x - x), true); d.setInt16(o + 6, far(q.z - z), true); d.setUint8(o + 8, Math.round((q.yaw % TURN + TURN) % TURN / TURN * 256) & 255); d.setUint8(o + 9, clamp(Math.round(q.v * 25), 0, 255)); d.setUint8(o + 10, q.how); d.setUint8(o + 11, q.turn); o += LINE; }
  for (const q of looks) { d.setUint32(o, q.id, true); d.setUint16(o + 4, q.n & 65535, true); d.setUint16(o + 6, q.shade, true); d.setUint16(o + 8, q.has, true); d.setUint8(o + 10, q.body); d.setUint8(o + 11, q.pal); d.setUint8(o + 12, clamp(Math.round((q.scale - .9) * 1275), 0, 255)); d.setUint8(o + 13, clamp(Math.round((q.wide - .9) * 1275), 0, 255)); d.setUint8(o + 14, q.L | q.R << 4); d.setUint8(o + 15, clamp(Math.round(q.sit * 100), 0, 255)); d.setUint8(o + 16, clamp(Math.round(q.seed * 25), 0, 255)); d.setUint8(o + 17, 0); o += LOOK; }
  return b;
}
export function unpackPeople(buf) {
  const d = new DataView(buf), n = d.getUint8(1), m = d.getUint8(2), x = d.getFloat32(12, true), z = d.getFloat32(16, true), lines = [], looks = []; let o = TOP;
  for (let i = 0; i < n; i++, o += LINE) lines.push({ id: d.getUint32(o, true), x: x + d.getInt16(o + 4, true) / 50, z: z + d.getInt16(o + 6, true) / 50, yaw: d.getUint8(o + 8) / 256 * TURN, v: d.getUint8(o + 9) / 25, how: d.getUint8(o + 10), turn: d.getUint8(o + 11) });
  for (let i = 0; i < m; i++, o += LOOK) looks.push({ id: d.getUint32(o, true), n: d.getUint16(o + 4, true), shade: d.getUint16(o + 6, true), has: d.getUint16(o + 8, true), body: d.getUint8(o + 10), pal: d.getUint8(o + 11), scale: .9 + d.getUint8(o + 12) / 1275, wide: .9 + d.getUint8(o + 13) / 1275, L: d.getUint8(o + 14) & 15, R: d.getUint8(o + 14) >> 4, sit: d.getUint8(o + 15) / 100, seed: d.getUint8(o + 16) / 25 });
  return { by: d.getUint32(4, true), now: d.getUint32(8, true), fresh: d.getUint8(3) === 1, x, z, lines, looks };
}
/** Is this a whole message of that kind? b: Uint8Array */
export const isPeople = b => b[0] === PEOPLE && b.length >= TOP && b[1] <= MOST_PEOPLE && b[2] <= MOST_PEOPLE && b.length === TOP + b[1] * LINE + b[2] * LOOK;
/** Somebody is knocked over: who, their turn, place, heading, speed, how far into a stride; place, heading and speed of the bike, or of the car that slid into them; and for a car half its length and width (0 for a bike) and which way it slides (m/s). */
export const FALL = ['id', 'turn', 'x', 'z', 'yaw', 'v', 'ph', 'bx', 'bz', 'bh', 'bv', 'hl', 'hw', 'gx', 'gz'];
