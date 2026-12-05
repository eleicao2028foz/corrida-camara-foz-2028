/* Canal dos rios e córregos: margens (barrancos) em degraus de terra e grama, elevadas até 2,4 m ao redor da água.
   A água continua plana em z=0, então, olhando em perspectiva, ela fica ~2,4 m abaixo do barranco (um canal encaixado).
   Dados: data/rios/barrancos/ (binário quantizado por célula de 0,02°, gerado por data/gen_barrancos.py +
   data/gen_barrancos_bin.py). Só baixa as células perto da vista, a partir do zoom 14,5, e desenha com
   fill-extrusion nativo (sem WebGL próprio). As margens são cortadas onde passa rua/ponte.
   Para desligar: ?rios=0 na URL. */
(function () {
  'use strict';
  if (/[?&]rios=0\b/.test(location.search)) return;
  const BASE = 'data/rios/barrancos/', MIN_Z = 14.8, MARGEM = 0.012;
  let map = null, ind = null, indP = null, fonte = false;
  const feitas = new Set(), feats = [];
  window.__RIOS3D__ = { carregado: false, celulas: 0, poligonos: 0 };

  function decodifica(buf, cores) {
    const dv = new DataView(buf); let o = 0;
    const n = dv.getUint16(o, true); o += 2;
    const out = [];
    for (let i = 0; i < n; i++) {
      const c = cores[dv.getUint8(o)], h = dv.getUint8(o + 1) / 10, nr = dv.getUint16(o + 2, true); o += 4;
      const rings = [];
      for (let r = 0; r < nr; r++) {
        const np = dv.getUint16(o, true); let x = dv.getInt32(o + 2, true), y = dv.getInt32(o + 6, true); o += 10;
        const ring = [[x / 1e5, y / 1e5]];
        for (let k = 1; k < np; k++) { x += dv.getInt16(o, true); y += dv.getInt16(o + 2, true); o += 4; ring.push([x / 1e5, y / 1e5]); }
        rings.push(ring);
      }
      out.push({ type: 'Feature', properties: { h, c }, geometry: { type: 'Polygon', coordinates: rings } });
    }
    return out;
  }
  async function gz(url) {
    const r = await fetch(url); if (!r.ok) throw new Error('rios ' + url + ' ' + r.status);
    return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  function garanteFonte() {
    if (fonte) return; fonte = true;
    map.addSource('barrancos', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, tolerance: 0.6, buffer: 16 });
    map.addLayer({
      id: 'barrancos-3d', type: 'fill-extrusion', source: 'barrancos', minzoom: MIN_Z,
      paint: { 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': 0, 'fill-extrusion-color': ['get', 'c'], 'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': true }
    }, map.getLayer('footprints-walls') ? 'footprints-walls' : undefined);
  }
  async function olha() {
    if (map.getZoom() < MIN_Z - 0.3) return;
    try {
      if (!ind) { indP = indP || fetch(BASE + 'indice.json').then((r) => r.json()); ind = await indP; }
      const b = map.getBounds(), w = b.getWest() - MARGEM, e = b.getEast() + MARGEM, s = b.getSouth() - MARGEM, n = b.getNorth() + MARGEM;
      const novas = Object.keys(ind.celulas).filter((k) => { const bb = ind.celulas[k]; return !feitas.has(k) && bb[2] > w && bb[0] < e && bb[3] > s && bb[1] < n; });
      if (!novas.length) return;
      novas.forEach((k) => feitas.add(k));
      const partes = await Promise.all(novas.map((k) => gz(BASE + k + '.bin.gz').then((bf) => decodifica(bf, ind.cores), (er) => { feitas.delete(k); console.warn(er); return []; })));
      for (const p of partes) for (const f of p) feats.push(f);
      garanteFonte();
      map.getSource('barrancos').setData({ type: 'FeatureCollection', features: feats });
      Object.assign(window.__RIOS3D__, { carregado: true, celulas: feitas.size, poligonos: feats.length });
    } catch (er) { console.warn('rios-3d', er); window.__RIOS3D__.erro = String(er); }
  }
  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && s.map.getLayer('footprints-walls'))) { setTimeout(boot, 200); return; }
    if (map) return;
    map = s.map; map.on('moveend', olha); olha();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
