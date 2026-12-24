// How a rider's place travels: 16 bytes, the same in both directions. The game (src/together.js) and the server both use this file.
//   0 flags   1 height of a hop (cm)   2 lean (1/100 rad)   3 unused   4 speed (cm/s)   6 heading (1/65536 turn)   8 x   12 z (metres)
export const SIZE = 16, HEAD = 8, EACH = SIZE + 4, OFF_BIKE = 1;
const TURN = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Writes a rider {x, z, yaw, v, lean, hop, off} into a DataView at byte o. */
export function write(d, o, q) {
  d.setUint8(o, q.off ? OFF_BIKE : 0); d.setUint8(o + 1, clamp(Math.round((q.hop || 0) * 100), 0, 255)); d.setInt8(o + 2, clamp(Math.round((q.lean || 0) * 100), -127, 127)); d.setUint8(o + 3, 0);
  d.setInt16(o + 4, clamp(Math.round(q.v * 100), -32767, 32767), true); d.setUint16(o + 6, Math.round((q.yaw % TURN + TURN) % TURN / TURN * 65536) & 65535, true);
  d.setFloat32(o + 8, q.x, true); d.setFloat32(o + 12, q.z, true);
}
export const read = (d, o) => ({ off: !!(d.getUint8(o) & OFF_BIKE), hop: d.getUint8(o + 1) / 100, lean: d.getInt8(o + 2) / 100, v: d.getInt16(o + 4, true) / 100, yaw: d.getUint16(o + 6, true) / 65536 * TURN, x: d.getFloat32(o + 8, true), z: d.getFloat32(o + 12, true) });

/** A name somebody typed, made fit to show: one line of at most 20 letters, digits, spaces and . ' - _ in any alphabet. '' if nothing is left. */
export const MOST_NAME = 20;
export const tidy = s => typeof s !== 'string' ? '' : [...s.slice(0, 200).normalize('NFKC').replace(/’/g, "'").replace(/\s+/g, ' ').replace(/[^\p{L}\p{M}\p{N} .'_-]/gu, '').replace(/(\p{M}{2})\p{M}+/gu, '$1').replace(/ +/g, ' ').trim()].slice(0, MOST_NAME).join('').trim();

// What the server sends ten times a second: how many follow (1 byte), 1 unused, riders in all of London (2), the server's clock in ms (4), and then for each rider nearby a number (4) and the 16 bytes above.
export const head = (d, n, online, now) => { d.setUint8(0, n); d.setUint8(1, 0); d.setUint16(2, Math.min(65535, online), true); d.setUint32(4, now >>> 0, true); };
export function unpack(buf) {
  const d = new DataView(buf), n = d.getUint8(0), list = [];
  for (let i = 0; i < n; i++) { const o = HEAD + i * EACH; list.push({ id: d.getUint32(o, true), ...read(d, o + 4) }); }
  return { online: d.getUint16(2, true), now: d.getUint32(4, true), list };
}

// A voice: a byte 255 (no other message starts with it), from the server also the speaker's number (4), and then a few pieces of Opus, each with its length (2) in front.
export const VOICE = 255;
export function packVoice(frames) { const b = new Uint8Array(1 + frames.reduce((n, f) => n + 2 + f.length, 0)), d = new DataView(b.buffer); b[0] = VOICE; let o = 1; for (const f of frames) { d.setUint16(o, f.length, true); b.set(f, o + 2); o += 2 + f.length; } return b; }
export function unpackVoice(buf) { const d = new DataView(buf), frames = []; for (let o = 5; o + 2 <= buf.byteLength;) { const n = d.getUint16(o, true); o += 2; if (!n || o + n > buf.byteLength) break; frames.push(new Uint8Array(buf, o, n)); o += n; } return { id: d.getUint32(1, true), frames }; }
