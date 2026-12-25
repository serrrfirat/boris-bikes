// The photos taken with the phone. They stay in this browser (IndexedDB), the newest first; where that is not allowed they last until the page is closed.
const MOST = 60, LONG = 1200; // how many are kept, and the longer side of each, in dots
export class Roll {
  constructor() { this.list = []; this.n = 0; this.ready = this.open().catch(() => { this.db = null; }); }
  async open() {
    this.db = await new Promise((ok, no) => { const q = indexedDB.open('london-bike-photos', 1); q.onupgradeneeded = () => q.result.createObjectStore('photos', { keyPath: 'id' }); q.onsuccess = () => ok(q.result); q.onerror = q.onblocked = () => no(q.error); });
    const L = await this.ask('readonly', s => s.getAll()); for (const p of L.sort((a, b) => b.id - a.id)) if (!this.list.some(q => q.id === p.id)) this.list.push(this.show(p));
  }
  ask(how, f) { return new Promise((ok, no) => { const q = f(this.db.transaction('photos', how).objectStore('photos')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); }
  show(p) { return { ...p, url: URL.createObjectURL(p.blob) }; }
  get(id) { return this.list.find(p => p.id === +id); }
  /** Keeps what is inside r (in page dots) of the picture that has just been drawn. */
  async take(canvas, r, about) {
    const k = canvas.width / innerWidth, w = r.w * k, h = r.h * k, s = Math.min(2, LONG / Math.max(w, h)) /* X shows nothing under 300 dots wide */, c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s); c.getContext('2d').drawImage(canvas, r.x * k, r.y * k, w, h, 0, 0, c.width, c.height);
    const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .84)); if (!blob) return null; const p = this.show({ id: Math.max(Date.now(), (this.list[0]?.id || 0) + 1), blob, w: c.width, h: c.height, ...about }); this.list.unshift(p); this.keep(p); for (const o of this.list.slice(MOST)) this.drop(o.id); return p;
  }
  async keep({ url, ...p }) { await this.ready; if (this.db) await this.ask('readwrite', s => s.put(p)).catch(() => {}); }
  drop(id) { const p = this.get(id); if (!p) return; this.list = this.list.filter(q => q !== p); URL.revokeObjectURL(p.url); if (this.db) this.ask('readwrite', s => s.delete(p.id)).catch(() => {}); }
}
