/* Service worker leve (sem Workbox, ~2 KB): segunda visita sem rede para tiles, malhas e dados.
   - PMTiles: cada Range lido vira uma entrada de cache (chave url?__r=bytes=a-b); se o ETag/tamanho do arquivo mudar, o cache do arquivo é zerado.
   - data/, js/, css/, imagens: "stale-while-revalidate" (responde do cache e atualiza em segundo plano).
   - index.html e tudo fora da pasta: passa direto para a rede. */
const VER = 'fozmapa-v3';
const RANGE = VER + '-range';
const ASSET = VER + '-asset';
const checados = new Set();

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (!k.startsWith(VER)) await caches.delete(k);
  await self.clients.claim();
})()));

async function validaPmtiles(url) {
  if (checados.has(url)) return; checados.add(url);
  try {
    const h = await fetch(url, { method: 'HEAD', cache: 'no-cache' });
    const sig = (h.headers.get('etag') || '') + '|' + (h.headers.get('content-length') || '') + '|' + (h.headers.get('last-modified') || '');
    const c = await caches.open(RANGE), k = new Request(url + '?__sig');
    const old = await c.match(k);
    if (old && (await old.text()) !== sig) for (const r of await c.keys()) if (r.url.startsWith(url + '?__r=')) await c.delete(r);
    await c.put(k, new Response(sig));
  } catch (_) { /* offline: usa o que tiver */ }
}

async function porRange(req) {
  const url = req.url.split('#')[0], rg = req.headers.get('range');
  await validaPmtiles(url);
  const c = await caches.open(RANGE), key = new Request(url + '?__r=' + rg.replace('=', ''));
  const hit = await c.match(key);
  if (hit) {
    const h = new Headers(hit.headers);
    return new Response(hit.body, { status: 206, headers: h });
  }
  const r = await fetch(req);
  if (r.status === 206) {
    const buf = await r.clone().arrayBuffer();
    const h = new Headers();
    ['content-range', 'etag', 'content-type', 'cache-control'].forEach((n) => { const v = r.headers.get(n); if (v) h.set(n, v); });
    h.set('content-length', String(buf.byteLength));
    c.put(key, new Response(buf, { status: 200, headers: h })).catch(() => {});
  }
  return r;
}

async function swr(req) {
  const c = await caches.open(ASSET);
  const hit = await c.match(req);
  if (hit && /[?&]v=/.test(req.url)) return hit;   // versionado (?v=): o nome muda quando o arquivo muda, então cache direto
  const rede = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()).catch(() => {}); return r; });
  if (hit) { rede.catch(() => {}); return hit; }
  return rede;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin !== location.origin) return;
  const base = new URL('./', self.registration.scope).pathname;
  if (!u.pathname.startsWith(base) || u.pathname === base || /\.html$/.test(u.pathname) || /sw\.js$/.test(u.pathname)) return;
  if (u.pathname.endsWith('.pmtiles') && req.headers.get('range')) { e.respondWith(porRange(req)); return; }
  if (/\.(pmtiles)$/.test(u.pathname)) return;
  if (/\/(data|js|css|img|fonts)\//.test(u.pathname) || /\.(webp|png|pbf|woff2?)$/.test(u.pathname)) e.respondWith(swr(req));
});
