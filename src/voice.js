// Talking to the riders nearby. Your voice goes to the server in world/, which passes it on to whoever is close; the nearer they are, the louder they hear you. It never goes straight from player to player, so nobody learns anybody's address.
// Nothing is recorded, and the microphone is only asked for once you want to talk.
import { clamp } from './data.js';
import { packVoice, unpackVoice } from '../world/wire.mjs';
const RATE = 48000, FRAME = 960 /* 20 ms */, BUNDLE = 3, LATE = .14; // three frames travel together; each voice is played this many seconds late, so that a hiccup on the line is not heard
export const REACH = 40; // metres; the server uses the same (world/server.mjs)
/** Runs on the audio thread: hands over the microphone in pieces of 20 ms. */
const TAP = `registerProcessor('tap', class extends AudioWorkletProcessor { constructor() { super(); this.b = new Float32Array(${FRAME}); this.n = 0; } process([i]) { const c = i[0]; if (c) for (let k = 0; k < c.length; k++) { this.b[this.n++] = c[k]; if (this.n === ${FRAME}) { this.port.postMessage(this.b); this.n = 0; } } return true; } });`;
const CODEC = { codec: 'opus', sampleRate: RATE, numberOfChannels: 1 };

export class Voice {
  /** saved: the settings, whose `voice` is '' (off), 'hold' or 'open'. send: takes bytes to the server; false if there is no line. */
  constructor(saved, send) {
    this.saved = saved; this.send = send; this.can = !!(self.isSecureContext && navigator.mediaDevices?.getUserMedia && self.AudioEncoder && self.AudioDecoder && self.AudioWorkletNode); this.said = new Map(); this.muted = new Set(); this.out = []; this.trouble = '';
    const go = () => { if (!this.on) return; this.open(); if (this.saved.voice === 'open') this.listen(); }; for (const e of ['pointerdown', 'keydown']) addEventListener(e, go); // sound is only allowed after a click or a key
  }
  get on() { return this.can && !!this.saved.voice; }
  /** Off, hold a key to talk, or the microphone always open. */
  set(how) { this.saved.voice = how; this.trouble = ''; if (!how) return this.close(); this.open(); return this.listen(); }
  open() { if (this.c) { if (this.c.state === 'suspended') this.c.resume(); return; } this.c = new AudioContext({ sampleRate: RATE, latencyHint: 'interactive' }); const l = this.c.createDynamicsCompressor(); l.threshold.value = -12; this.main = this.c.createGain(); this.main.connect(l).connect(this.c.destination); }
  close() { this.hold = false; for (const id of [...this.said.keys()]) this.forget(id); this.mic?.getTracks().forEach(t => t.stop()); this.mic = null; if (this.enc?.state !== 'closed') this.enc?.close(); this.enc = null; this.c?.close(); this.c = this.asking = null; }

  /** Asks for the microphone, once. */
  listen() {
    if (this.asking || !this.c) return this.asking; const c = this.c, mine = () => this.c === c; return this.asking = (async () => {
      try {
        const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); if (!mine()) return mic.getTracks().forEach(t => t.stop()); this.mic = mic;
        const u = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' })); await c.audioWorklet.addModule(u); URL.revokeObjectURL(u); if (!mine()) return;
        this.enc = new AudioEncoder({ output: k => { const b = new Uint8Array(k.byteLength); k.copyTo(b); this.out.push(b); if (this.out.length >= BUNDLE) this.post(); }, error: e => { this.trouble = 'Your voice cannot be sent from this browser.'; console.warn(e); } }); this.enc.configure({ ...CODEC, bitrate: 24000 });
        const tap = new AudioWorkletNode(c, 'tap', { numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' }), quiet = c.createGain(); quiet.gain.value = 0; c.createMediaStreamSource(mic).connect(tap).connect(quiet).connect(c.destination); this.at = 0; tap.port.onmessage = e => this.take(e.data); this.trouble = '';
      } catch (e) { if (!mine()) return; this.asking = null; this.trouble = e.name === 'NotAllowedError' ? 'The browser does not allow the microphone. You can still listen.' : e.name === 'NotFoundError' ? 'No microphone found. You can still listen.' : 'The microphone did not start. You can still listen.'; }
    })();
  }
  /** 20 ms of the microphone. With an open microphone only speech is sent, not the silence between. */
  take(b) {
    const now = performance.now(); let s = 0; for (const v of b) s += v * v; if (Math.sqrt(s / b.length) > .012) this.loud = now;
    const want = this.saved.voice === 'open' ? now - (this.loud || -1e9) < 500 : this.hold; if (want !== this.talking) { this.talking = want; if (!want) this.enc?.flush().then(() => this.post()).catch(() => {}); }
    if (!want || this.enc?.state !== 'configured' || this.enc.encodeQueueSize > 10) return; const d = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: FRAME, numberOfChannels: 1, timestamp: this.at, data: b }); this.at += 20000; this.enc.encode(d); d.close();
  }
  post() { if (this.out.length) this.send(packVoice(this.out)); this.out.length = 0; }

  /** Somebody nearby said something. */
  hear(buf) {
    if (!this.on || !this.c || this.c.state !== 'running') return; const { id, frames } = unpackVoice(buf); if (this.muted.has(id)) return; let q = this.said.get(id);
    if (!q) { const c = this.c, g = c.createGain(), f = c.createBiquadFilter(), p = c.createStereoPanner(); g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 12000; g.connect(f).connect(p).connect(this.main); q = { g, f, p, next: 0, t: 0 }; q.dec = new AudioDecoder({ output: d => this.play(q, d), error: () => this.forget(id) }); q.dec.configure(CODEC); this.said.set(id, q); }
    q.last = performance.now(); for (const data of frames) { if (q.dec.state !== 'configured' || q.dec.decodeQueueSize > 12) return; // a slow computer leaves some out rather than hearing it late
      q.dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: q.t, data })); q.t += 20000; }
  }
  play(q, d) {
    const c = this.c; if (!c) return d.close(); const b = c.createBuffer(1, d.numberOfFrames, d.sampleRate); d.copyTo(b.getChannelData(0), { planeIndex: 0, format: 'f32-planar' }); d.close(); const now = c.currentTime; if (q.next < now + .01) q.next = now + LATE; else if (q.next > now + .5) return; const fast = q.next > now + LATE + .08 ? 1.08 : 1; // after a hiccup it is behind: talk a touch faster until it has caught up
    const s = c.createBufferSource(); s.buffer = b; s.playbackRate.value = fast; s.connect(q.g); s.start(q.next); q.next += b.duration / fast; q.heard = (q.heard || 0) + 1;
  }
  forget(id) { const q = this.said.get(id); if (!q) return; this.said.delete(id); if (q.dec.state !== 'closed') q.dec.close(); q.p.disconnect(); }
  mute(id, yes) { if (yes) { this.muted.add(id); this.forget(id); } else this.muted.delete(id); }
  speaking(id) { const q = this.said.get(id); return !!q && performance.now() - q.last < 350; }
  /** Once a frame: loudness and direction. near: the riders around by number, ear: where you are and which way is right. */
  update(near, ear, vol) {
    if (!this.c) return; const n = this.c.currentTime; this.main.gain.setTargetAtTime(vol * 1.25, n, .05);
    for (const [id, q] of this.said) { const r = near.get(id); if (!r || performance.now() - q.last > 20000) { this.forget(id); continue; } const dx = r.x - ear.x, dz = r.z - ear.z, d = Math.hypot(dx, dz); q.g.gain.setTargetAtTime(loud(d), n, .06); q.f.frequency.setTargetAtTime(clamp(13000 - d * 220, 2500, 12000), n, .1); q.p.pan.setTargetAtTime(d < 1 ? 0 : clamp((dx * ear.rx + dz * ear.rz) / d, -1, 1) * .7, n, .06); }
  }
}
/** Full voice beside each other, half at about 12 m, nothing at 40. */
export const loud = d => d >= REACH ? 0 : (1 / (1 + (d / 14) ** 2)) * Math.min(1, (REACH - d) / 12);
