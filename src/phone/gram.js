// Borisgram, as the phone sees it. The photos are on the same server as the shared London (world/gram.mjs); without one the app is not there.
import { nameOf, ADDRESS } from '../together.js';
import { CAPTIONS } from '../../world/captions.mjs';
export { CAPTIONS };
/** The server's web address, from that of the shared London: '' for the page's own. */
const base = () => { const w = ADDRESS; if (!w) return null; if (w[0] === '/') return location.origin; try { const u = new URL(w); return `${u.protocol === 'ws:' ? 'http:' : 'https:'}//${u.host}`; } catch { return null; } };
export class Gram {
  constructor(ui) { this.ui = ui; this.at = base(); this.there = this.at !== null; this.list = []; this.more = false; this.trouble = ''; }
  /** A secret of this browser: it shows the server which photos and likes are yours. */
  get key() { const S = this.ui.saved; if (!S.gram) { S.gram = [...crypto.getRandomValues(new Uint8Array(18))].map(b => b.toString(16).padStart(2, '0')).join(''); this.ui.save(); } return S.gram; }
  async ask(path, o = {}) { let r; try { r = await fetch(this.at + '/gram' + path, { ...o, headers: { 'x-rider': this.key, ...o.headers } }); } catch { throw new Error('No signal. Try again in a moment.'); } if (r.ok) return r.json(); throw new Error(r.status === 429 ? 'That is a lot of photos. Wait a minute.' : r.status === 503 ? 'Borisgram is not open yet.' : 'That did not work. Try again.'); }
  get(id) { return this.list.find(p => p.id === id); }
  src(p) { return `${this.at}/gram/${p.id}.jpg`; }
  async load(older) { if (this.loading) return; this.loading = true; try { const last = older && this.list.at(-1)?.id, q = await this.ask(last ? '?before=' + last : ''); this.list = last ? [...this.list, ...q.posts] : q.posts; this.more = q.more; this.trouble = ''; } catch (e) { this.trouble = e.message; } this.loading = false; }
  async post(p, cap) { const q = new URLSearchParams({ cap, place: p.place, name: nameOf(this.ui.saved.name) }); return (await this.ask('?' + q, { method: 'POST', body: p.blob, headers: { 'content-type': 'image/jpeg' } })).id; }
  like(id) { const p = this.get(id); if (!p) return; p.liked = !p.liked; p.likes += p.liked ? 1 : -1; this.ask(`/${id}/like?on=${+p.liked}`, { method: 'POST' }).catch(() => {}); }
  report(id) { const p = this.get(id); if (!p || p.told) return; p.told = true; this.ask(`/${id}/report`, { method: 'POST' }).catch(() => {}); }
  async remove(id) { try { await this.ask(`/${id}/remove`, { method: 'POST' }); this.list = this.list.filter(p => p.id !== id); for (const p of this.ui.phone.roll.list) if (p.post === id) { p.post = 0; this.ui.phone.roll.keep(p); } } catch (e) { this.trouble = e.message; } }
  /** Opens X with the words filled in; the rider presses Post there. The photo comes with the link: X shows the picture of the page it points to. */
  toX(p, w) { if (!p) return; const u = new URL('https://x.com/intent/tweet'); u.searchParams.set('text', `${CAPTIONS[p.cap] || 'Riding through London'} (${p.place})`); u.searchParams.set('url', `${this.at}/p/${p.id}`); if (w && !w.closed) w.location.replace(u.href); else window.open(u.href, '_blank', 'noopener'); }
}
