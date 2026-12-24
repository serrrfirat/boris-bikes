import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { zip } from './tools/zip.mjs';
import { HOLD } from './tools/hold.mjs';
import { COUNT } from './tools/count.mjs';
// Where the shared London is (world/). A full wss:// address, or a path if the same server brings the game. Without it everybody rides alone.
const WORLD = (process.env.WORLD_URL || '').trim(); if (WORLD && !/^(wss:\/\/[\w.:-]+)?\/[\w./-]*$/.test(WORLD)) throw new Error('WORLD_URL is neither a wss:// address nor a path: ' + WORLD);
// Hosts tell browsers to keep files, so every name carries a fingerprint of what is inside: an update is seen at once, and what has not changed is not fetched again.
const prints = d => readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap(e => e.isDirectory() ? prints(`${d}/${e.name}`) : e.name[0] === '.' ? [] : [`${d}/${e.name} ` + createHash('sha256').update(readFileSync(`${d}/${e.name}`)).digest('hex')]);
const DATA = () => 'data-' + createHash('sha256').update([...prints('public/data'), readFileSync('tools/zip.mjs', 'utf8')].join('\n')).digest('hex').slice(0, 10);
/** The game's code travels zipped as well, and the page opens it: a few lines in the page fetch it, ask for the map, and start the game. An import map gives the unzipped copy to the other parts that ask for it. If any of that fails, the plain file is used. */
const START = (app, data) => `(async () => { ${WORLD ? `self.WORLD = '${WORLD}';` : ''} ${COUNT}
  ${HOLD}
  const at = self.APP = new URL('./assets/${app}.js', document.baseURI).href;
  if (!self.DecompressionStream) { document.querySelector('.load p').textContent = 'This browser is too old for the ride. Please update it, or try another one.'; return; }
  try { const r = await fetch('./assets/${app}.z'); if (!r.ok) throw r.status; const b = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    for (const n of ['ground', 'buildings', 'streets', 'layout']) document.head.append(Object.assign(document.createElement('link'), { rel: 'preload', as: 'fetch', crossOrigin: 'anonymous', href: './${data}/' + n + '.z' }));
    document.head.append(Object.assign(document.createElement('script'), { type: 'importmap', textContent: JSON.stringify({ imports: { [at]: URL.createObjectURL(new Blob([b], { type: 'text/javascript' })) } }) })); } catch (e) { console.warn('zipped start failed', e); }
  await import(at); })();`;
function start(out, data) {
  const page = `${out}/index.html`, h = readFileSync(page, 'utf8'), tag = /<script type="module" src="\.\/assets\/(app-[\w-]+)\.js"><\/script>\s*/, app = tag.exec(h)[1], js = readFileSync(`${out}/assets/${app}.js`, 'utf8');
  writeFileSync(`${out}/assets/${app}.z`, gzipSync(js.replaceAll('import.meta.url', 'self.APP').replace(/import\(`\.\/([\w-]+\.js)`\)/g, 'import(new URL(`$1`,self.APP).href)'), { level: 9 }));
  writeFileSync(page, h.replace(tag, '').replace('</body>', () => `<script>${START(app, data)}</script>\n</body>`));
}
function freshData() {
  let name, out; const swap = code => code.includes('./data/') ? { code: code.replaceAll('./data/', `./${name}/`), map: null } : null;
  return { name: 'fresh-data', apply: 'build', configResolved(c) { out = c.build.outDir; name = DATA(); }, renderChunk: swap,
    async closeBundle() { renameSync(`${out}/data`, `${out}/${name}`); const [a, b] = await zip(`${out}/${name}`); console.log(`data: ${(a / 1e6).toFixed(1)} MB zipped to ${(b / 1e6).toFixed(1)} MB`); start(out, name); } };
}
// Relative paths, so the build can be hosted from any folder.
export default defineConfig({
  base: './', server: { port: 5199, strictPort: true }, build: { chunkSizeWarningLimit: 1200, rollupOptions: { output: { entryFileNames: 'assets/app-[hash].js', assetFileNames: 'assets/app-[hash][extname]' } } },
  // Link previews need the full web address of the picture. Set SITE_URL (such as https://example.com) when building.
  plugins: [freshData(), { name: 'plain-tags', enforce: 'post', transformIndexHtml: h => { const site = (process.env.SITE_URL || '').trim().replace(/\/+$/, ''); h = h.replace(/ crossorigin(?=[ >])/g, ''); return site ? h.replace(/(<meta property="og:image" content=")[^"]*"/, `$1${site}/share.jpg"`).replace('</head>', `<meta property="og:url" content="${site}/">\n</head>`) : h; } }],
});
