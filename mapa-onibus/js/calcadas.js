/* Calçadas, postes de luz e árvores em canteiros (Foz do Iguaçu).
   - Calçadas: linhas com line-gap-width dos dois lados das ruas urbanas (sem dados extras).
   - Postes e árvores: pontos pré-calculados em data/calcadas/<grade>.gz (mesma grade de data/veg/),
     montados como fill-extrusion só em zoom alto e perto do centro da tela.
   Não altera as camadas existentes, exceto limitar os pontinhos de lâmpada da noite a zoom < 16,
   onde os postes 3D assumem. */
(function () {
  'use strict';
  const BASE = 'data/calcadas/';
  const MIN_Z_CALCADA = 15.2;
  const MIN_Z_OBJ = 15.9;
  const CLS = { local: 7, binario: 10, coletora: 10, conectora: 12, especial: 14, arterial: 16, estrutural: 20 };
  const CALC_W = 3.2;          // largura da calçada (m), cada lado
  const CURB_W = 0.45;         // meio-fio (m)
  const PX20 = 14.84;          // px por metro no zoom 20 nesta latitude (tiles 512)
  // Relevo de calçada sem geometria extra: o meio-fio (topo do degrau) fica mais claro que a calçada,
  // e uma sombra suave e escura cai na borda externa (lado da grama/rua), como se a calçada fosse ~18 cm mais alta.
  const DAY = { calc: '#d8d4cb', curb: '#ebe7dc', edge: 'rgba(38,42,30,0.40)' };
  const NIGHT = { calc: '#55596a', curb: '#6a6e80', edge: 'rgba(0,0,0,0.5)' };
  const TREE_COLS = [
    ['#3f6f34', '#4f8240', '#62954c'],
    ['#356535', '#447a40', '#56904c'],
    ['#4a7a38', '#5b8d45', '#71a052'],
    ['#2f5e33', '#3d7240', '#4f874a']
  ];
  let map, mask = null, idx = null, ready = false;
  const cache = new Map();
  let lastKey = '', timer = 0, ver = 0, lastNight = -1;
  const stats = { regions: 0, posts: 0, trees: 0, polys: 0, ms: 0 };
  window.__CALCADAS__ = { stats };

  function m2px(m) { return ['interpolate', ['exponential', 2], ['zoom'], 14, m * PX20 / 64, 20, m * PX20, 22, m * PX20 * 4]; }

  async function gz(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error('calcadas ' + url + ' ' + r.status);
    const b = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return JSON.parse(new TextDecoder().decode(b));
  }

  function nightPhase() {
    const n = window.__FOZ_NIGHT__;
    return n && typeof n.phase === 'number' && n.phase > 0 ? Math.min(1, n.phase) : 0;
  }
  function mix(a, b, t) {
    const pa = parse(a), pb = parse(b);
    const c = pa.map((v, i) => v + (pb[i] - v) * t);
    return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + c[3].toFixed(3) + ')';
  }
  function parse(c) {
    if (c[0] === '#') return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16), 1];
    const m = c.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m.length > 3 ? m[3] : 1];
  }

  function addSidewalks() {
    const before = map.getLayer('road-asphalt-local') ? 'road-asphalt-local' : undefined;
    const within = mask ? ['within', mask] : true;
    Object.keys(CLS).forEach((cls) => {
      const w = CLS[cls];
      const filt = ['all', ['==', ['get', 'cls'], cls], within];
      const op = ['interpolate', ['linear'], ['zoom'], MIN_Z_CALCADA, 0, MIN_Z_CALCADA + 0.5, 1];
      map.addLayer({ id: 'calcada-borda-' + cls, type: 'line', source: 'municipal', 'source-layer': 'roads', minzoom: MIN_Z_CALCADA, filter: filt,
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: { 'line-color': DAY.edge, 'line-gap-width': m2px(w + 2 * CALC_W), 'line-width': m2px(1.1), 'line-blur': m2px(0.8), 'line-opacity': op } }, before);
      map.addLayer({ id: 'calcada-' + cls, type: 'line', source: 'municipal', 'source-layer': 'roads', minzoom: MIN_Z_CALCADA, filter: filt,
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: { 'line-color': DAY.calc, 'line-gap-width': m2px(w), 'line-width': m2px(CALC_W), 'line-opacity': op } }, before);
      map.addLayer({ id: 'calcada-meiofio-' + cls, type: 'line', source: 'municipal', 'source-layer': 'roads', minzoom: MIN_Z_CALCADA, filter: filt,
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: { 'line-color': DAY.curb, 'line-gap-width': m2px(w), 'line-width': m2px(CURB_W), 'line-opacity': op } }, before);
      // sombra do degrau na sarjeta: faixa escura e borrada logo dentro da borda do asfalto (por cima dele)
      map.addLayer({ id: 'calcada-sombra-' + cls, type: 'line', source: 'municipal', 'source-layer': 'roads', minzoom: MIN_Z_CALCADA, filter: filt,
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: { 'line-color': 'rgba(10,12,14,0.42)', 'line-gap-width': m2px(Math.max(1, w - 1.4)), 'line-width': m2px(0.7), 'line-blur': m2px(0.5), 'line-opacity': op } },
        map.getLayer('road-centerdash-coletora') ? 'road-centerdash-coletora' : undefined);
    });
  }

  function addObjectLayers() {
    map.addSource('calcadas-obj', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, buffer: 32, tolerance: 0.1 });
    map.addSource('calcadas-luz', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    const before = map.getLayer('veg-trees') ? 'veg-trees' : undefined;
    const under = map.getLayer('footprints-flat') ? 'footprints-flat' : before;
    map.addLayer({ id: 'calcadas-luz-chao', type: 'circle', source: 'calcadas-luz', minzoom: MIN_Z_OBJ,
      layout: { visibility: 'none' },
      paint: { 'circle-radius': m2px(11.5), 'circle-color': 'rgba(255,232,168,0.88)', 'circle-blur': 0.88, 'circle-pitch-alignment': 'map', 'circle-opacity': 0 } }, under);
    map.addLayer({ id: 'calcadas-luz-nucleo', type: 'circle', source: 'calcadas-luz', minzoom: MIN_Z_OBJ,
      layout: { visibility: 'none' },
      paint: { 'circle-radius': m2px(5.0), 'circle-color': 'rgba(255,246,210,0.92)', 'circle-blur': 0.7, 'circle-pitch-alignment': 'map', 'circle-opacity': 0 } }, under);
    map.addLayer({ id: 'calcadas-lum-halo', type: 'fill-extrusion', source: 'calcadas-obj', minzoom: MIN_Z_OBJ,
      filter: ['==', ['get', 'k'], 'halo'],
      layout: { visibility: 'none' },
      paint: { 'fill-extrusion-color': '#fff8d0', 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'b'],
        'fill-extrusion-opacity': 0.48, 'fill-extrusion-vertical-gradient': false } }, before);
    map.addLayer({ id: 'calcadas-3d', type: 'fill-extrusion', source: 'calcadas-obj', minzoom: MIN_Z_OBJ,
      filter: ['!=', ['get', 'k'], 'halo'],
      paint: { 'fill-extrusion-color': ['get', 'c'], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'b'],
        'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': true } }, before);
    // pontinhos de lâmpada da noite (noite.js) ficam só no zoom afastado; perto, os postes 3D acendem
    ['night-lamp-glow', 'night-lamps'].forEach((id) => { if (map.getLayer(id)) map.setLayerZoomRange(id, 13, MIN_Z_OBJ); });
  }

  // ---- geometria ----
  function poly(lon, lat, kx, ky, pts) {
    const ring = pts.map(([x, y]) => [lon + x * kx, lat + y * ky]);
    ring.push(ring[0]);
    return { type: 'Polygon', coordinates: [ring] };
  }
  function rect(cx, cy, len, wid, ang) { // centro (m), comprimento ao longo de ang, largura
    const a = ang * Math.PI / 180, ux = Math.sin(a), uy = Math.cos(a), vx = uy, vy = -ux;
    const l = len / 2, w = wid / 2;
    return [[cx + ux * l + vx * w, cy + uy * l + vy * w], [cx - ux * l + vx * w, cy - uy * l + vy * w],
      [cx - ux * l - vx * w, cy - uy * l - vy * w], [cx + ux * l - vx * w, cy + uy * l - vy * w]];
  }
  function oct(r, rot) {
    const out = [];
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2 + rot; out.push([Math.cos(a) * r, Math.sin(a) * r]); }
    return out;
  }
  const nightCache = new Map();
  function nightOf(c) { let n = nightCache.get(c); if (!n) { n = mix(c, '#161a28', 0.58); nightCache.set(c, n); } return n; }
  function F(geom, c, b, h, k) { return { type: 'Feature', properties: { c, n: nightOf(c), b, h, k }, geometry: geom }; }

  function buildPost(out, luz, p, kx, ky, lumColor) {
    const [lon, lat, ang] = p;
    out.push(F(poly(lon, lat, kx, ky, rect(0, 0, 0.32, 0.32, ang)), '#a8a39a', 0, 0.35, 'base'));
    out.push(F(poly(lon, lat, kx, ky, rect(0, 0, 0.2, 0.2, ang)), '#80858c', 0, 8.6, 'poste'));
    out.push(F(poly(lon, lat, kx, ky, rect(0.95 * Math.sin(ang * Math.PI / 180), 0.95 * Math.cos(ang * Math.PI / 180), 1.9, 0.12, ang)), '#80858c', 8.35, 8.5, 'braco'));
    const lx = 1.85 * Math.sin(ang * Math.PI / 180), ly = 1.85 * Math.cos(ang * Math.PI / 180);
    out.push(F(poly(lon, lat, kx, ky, rect(lx, ly, 1.85, 1.2, ang)), '#fff8d0', 7.55, 9.1, 'halo'));
    out.push(F(poly(lon, lat, kx, ky, rect(lx, ly, 0.88, 0.42, ang)), lumColor, 8.05, 8.55, 'lum'));
    const gx = 3.0 * Math.sin(ang * Math.PI / 180), gy = 3.0 * Math.cos(ang * Math.PI / 180);
    luz.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [lon + gx * kx, lat + gy * ky] } });
  }
  function buildTree(out, t, kx, ky) {
    const [lon, lat, ang, v] = t;
    const s = 0.86 + ((v * 37 + Math.round(lon * 1e5)) % 7) * 0.05;
    const cols = TREE_COLS[v % 4];
    const rot = (ang % 45) * Math.PI / 180;
    out.push(F(poly(lon, lat, kx, ky, rect(0, 0, 1.4, 1.4, ang)), '#bdb6a6', 0, 0.16, 'canteiro'));
    out.push(F(poly(lon, lat, kx, ky, rect(0, 0, 1.05, 1.05, ang)), '#6f5a3e', 0, 0.18, 'terra'));
    out.push(F(poly(lon, lat, kx, ky, rect(0, 0, 0.26, 0.26, ang)), '#6b4a2f', 0, 2.5 * s, 'tronco'));
    out.push(F(poly(lon, lat, kx, ky, oct(1.55 * s, rot)), cols[0], 2.1 * s, 3.3 * s, 'copa'));
    out.push(F(poly(lon, lat, kx, ky, oct(2.05 * s, rot + 0.2)), cols[1], 3.1 * s, 4.7 * s, 'copa'));
    out.push(F(poly(lon, lat, kx, ky, oct(1.35 * s, rot + 0.4)), cols[2], 4.5 * s, 5.7 * s, 'copa'));
  }

  async function update() {
    if (!ready) return;
    const z = map.getZoom();
    const src = map.getSource('calcadas-obj'), luzSrc = map.getSource('calcadas-luz');
    if (z < MIN_Z_OBJ) {
      if (lastKey !== 'off') { src.setData({ type: 'FeatureCollection', features: [] }); luzSrc.setData({ type: 'FeatureCollection', features: [] }); lastKey = 'off'; window.__CALCADAS__.postes = []; }
      return;
    }
    const c = map.getCenter();
    const R = z >= 18 ? 380 : z >= 17 ? 620 : 900;   // raio (m) em volta do centro
    const MAXN = z >= 17 ? 3200 : 2200;               // máx. objetos (postes+árvores)
    const kx = 1 / (111320 * Math.cos(c.lat * Math.PI / 180)), ky = 1 / 110540;
    const key = [Math.round(c.lng / (R * kx * 0.3)), Math.round(c.lat / (R * ky * 0.3)), R].join(':');
    if (key === lastKey) return;
    const my = ++ver;
    const t0 = performance.now();
    const keys = [];
    for (let x = Math.floor((c.lng - R * kx) * 100); x <= Math.floor((c.lng + R * kx) * 100); x++)
      for (let y = Math.floor((c.lat - R * ky) * 100); y <= Math.floor((c.lat + R * ky) * 100); y++) {
        const k = x + ',' + y; if (!idx || idx.has(k)) keys.push(k);
      }
    const regs = [];
    for (const k of keys) {
      let r = cache.get(k);
      if (!r) { try { r = await gz(BASE + k + '.gz'); } catch (e) { r = { p: [], t: [] }; } cache.set(k, r); while (cache.size > 30) cache.delete(cache.keys().next().value); }
      regs.push(r);
    }
    if (my !== ver) return;
    const cand = [];
    const R2 = R * R;
    for (const r of regs) {
      for (const p of r.p) { const dx = (p[0] - c.lng) / kx, dy = (p[1] - c.lat) / ky, d = dx * dx + dy * dy; if (d < R2) cand.push([d, 0, p]); }
      for (const t of r.t) { const dx = (t[0] - c.lng) / kx, dy = (t[1] - c.lat) / ky, d = dx * dx + dy * dy; if (d < R2) cand.push([d, 1, t]); }
    }
    if (cand.length > MAXN) { cand.sort((a, b) => a[0] - b[0]); cand.length = MAXN; }
    const out = [], luz = [];
    const lum = lumColor(nightPhase());
    let np = 0, nt = 0;
    // com o rua-3d.js, os postes viram modelo 3D instanciado (lista entregue em __CALCADAS__.postes)
    const p3d = !!window.__RUA3D_POSTES__, postes = [];
    for (const [, kind, o] of cand) { if (kind === 0) { if (p3d) postes.push(o); else buildPost(out, luz, o, kx, ky, lum); np++; } else { buildTree(out, o, kx, ky); nt++; } }
    window.__CALCADAS__.postes = postes;
    if (p3d) window.dispatchEvent(new Event('calcadas-postes'));
    src.setData({ type: 'FeatureCollection', features: out });
    luzSrc.setData({ type: 'FeatureCollection', features: luz });
    lastKey = key;
    Object.assign(stats, { regions: regs.length, posts: np, trees: nt, polys: out.length, ms: Math.round(performance.now() - t0) });
  }
  function lumColor(p) { return p > 0.05 ? mix('#f7f5ea', '#fffef6', Math.min(1, p * 1.75)) : '#e9e6dc'; }
  function schedule() { clearTimeout(timer); timer = setTimeout(() => { update().catch((e) => console.warn('calcadas', e)); }, 200); }

  function applyNight() {
    const p = Math.round(nightPhase() * 20) / 20;
    if (p === lastNight) return;
    lastNight = p;
    Object.keys(CLS).forEach((cls) => {
      map.setPaintProperty('calcada-' + cls, 'line-color', mix(DAY.calc, NIGHT.calc, p));
      map.setPaintProperty('calcada-meiofio-' + cls, 'line-color', mix(DAY.curb, NIGHT.curb, p));
      map.setPaintProperty('calcada-borda-' + cls, 'line-color', mix(DAY.edge, NIGHT.edge, p));
    });
    const on = p > 0.05 ? 'visible' : 'none';
    map.setLayoutProperty('calcadas-luz-chao', 'visibility', on);
    map.setLayoutProperty('calcadas-luz-nucleo', 'visibility', on);
    map.setLayoutProperty('calcadas-lum-halo', 'visibility', on);
    map.setPaintProperty('calcadas-luz-chao', 'circle-opacity', Math.min(1, p * 1.55));
    map.setPaintProperty('calcadas-luz-nucleo', 'circle-opacity', Math.min(1, p * 1.55));
    map.setPaintProperty('calcadas-lum-halo', 'fill-extrusion-opacity', p > 0.05 ? 0.48 * Math.min(1, p * 1.4) : 0);
    map.setPaintProperty('calcadas-3d', 'fill-extrusion-color',
      ['case', ['==', ['get', 'k'], 'lum'], lumColor(p), p >= 0.4 ? ['get', 'n'] : ['get', 'c']]);
  }

  async function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && s.map.getLayer('road-asphalt-local'))) { setTimeout(boot, 120); return; }
    if (map) return;
    map = s.map;
    try {
      const u = await gz('data/urban.json.gz');
      mask = u.features && u.features[0] ? u.features[0].geometry : null;
    } catch (e) { mask = null; console.warn('calcadas: sem máscara urbana', e); }
    try { const r = await fetch(BASE + 'index.json'); if (r.ok) idx = new Set(await r.json()); } catch (e) { idx = null; }
    try { addSidewalks(); addObjectLayers(); } catch (e) { console.warn('calcadas setup', e); return; }
    ready = true;
    applyNight();
    map.on('moveend', schedule);
    setInterval(applyNight, 3000);
    update().catch((e) => console.warn('calcadas', e));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
