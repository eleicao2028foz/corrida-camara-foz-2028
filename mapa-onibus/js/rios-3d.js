/* Canal dos rios e córregos: margens (barrancos) em degraus de terra e grama, elevadas até 2,4 m ao redor da água.
   A água continua plana em z=0, então, olhando em perspectiva, ela fica ~2,4 m abaixo do barranco (um canal encaixado).
   Dados: data/rios/barrancos.json.gz (gerado por data/gen_barrancos.py). As margens são cortadas onde passa rua/ponte
   (ruas até 26 m da água), então a Ponte da Amizade, as pontes e a Perimetral continuam ligando as duas margens.
   Carrega só quando o zoom chega em 14,8 (arquivo ~0,5 MB) e desenha com fill-extrusion nativo (sem WebGL próprio).
   Para desligar: ?rios=0 na URL. */
(function () {
  'use strict';
  if (/[?&]rios=0\b/.test(location.search)) return;
  const URL_DADOS = 'data/rios/barrancos.json.gz', MIN_Z = 14.8;
  let map = null, pedido = false;
  window.__RIOS3D__ = { carregado: false };

  async function carrega() {
    pedido = true;
    try {
      const r = await fetch(URL_DADOS); if (!r.ok) throw new Error('rios ' + r.status);
      const fc = JSON.parse(new TextDecoder().decode(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()));
      map.addSource('barrancos', { type: 'geojson', data: fc, tolerance: 0.6, buffer: 16 });
      map.addLayer({
        id: 'barrancos-3d', type: 'fill-extrusion', source: 'barrancos', minzoom: MIN_Z,
        paint: { 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': 0, 'fill-extrusion-color': ['get', 'c'], 'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': true }
      }, map.getLayer('footprints-walls') ? 'footprints-walls' : undefined);
      window.__RIOS3D__.carregado = true; window.__RIOS3D__.poligonos = fc.features.length;
    } catch (e) { console.warn('rios-3d', e); pedido = false; window.__RIOS3D__.erro = String(e); }
  }
  function olha() { if (!pedido && map.getZoom() >= MIN_Z - 0.3) carrega(); }
  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && s.map.getLayer('footprints-walls'))) { setTimeout(boot, 200); return; }
    if (map) return;
    map = s.map; map.on('zoomend', olha); map.on('moveend', olha); olha();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
