/* Asfalto molhado na chuva: quando o clima está em "chuva" ou "tempestade", as pistas ficam mais escuras e
   com brilho de água (faixa clara borrada no meio da pista) e, à noite, reflexos quentes das luzes em poças.
   Só camadas de linha nativas copiadas das road-asphalt-* (mesmo filtro e largura), escondidas fora da chuva.
   Nada a baixar (0 KB). Para desligar: ?molhado=0 na URL. */
(function () {
  'use strict';
  if (/[?&]molhado=0\b/.test(location.search)) return;
  const CLS = ['local', 'binario', 'coletora', 'conectora', 'especial', 'arterial', 'estrutural'];
  let map = null, criado = false, ultimo = '';
  const ids = [];
  window.__MOLHADO__ = { ativo: false };

  function noite() { const n = window.__FOZ_NIGHT__; return n && typeof n.phase === 'number' ? Math.max(0, Math.min(1, n.phase)) : 0; }
  function chovendo() { const c = window.__FOZ_CLIMA__; return !!(c && (c.mode === 'chuva' || c.mode === 'tempestade')); }

  // largura da base (interpolate por zoom) x fator: escala cada parada (não dá para multiplicar uma expressão de zoom)
  function escala(w, k) {
    if (typeof w === 'number') return w * k;
    if (Array.isArray(w) && w[0] === 'interpolate') return w.map((v, i) => (i >= 4 && i % 2 === 0 && typeof v === 'number' ? v * k : v));
    return 3;
  }
  function cria() {
    const layers = map.getStyle().layers;
    const base = CLS.map((c) => layers.find((l) => l.id === 'road-asphalt-' + c)).filter(Boolean);
    if (!base.length) return false;
    // logo acima da última road-asphalt (as faixas tracejadas do centro continuam por cima)
    const ultimo = base[base.length - 1].id, i = layers.findIndex((l) => l.id === ultimo);
    const antes = layers[i + 1] ? layers[i + 1].id : undefined;
    for (const b of base) {
      const w = b.paint && b.paint['line-width'];
      const comum = { type: 'line', source: b.source, 'source-layer': b['source-layer'], minzoom: Math.max(13, b.minzoom || 0), layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'none' } };
      if (b.filter) comum.filter = b.filter;
      const id1 = 'molhado-' + b.id, id2 = 'molhado-brilho-' + b.id;
      map.addLayer(Object.assign({ id: id1, paint: { 'line-color': '#1d2a36', 'line-opacity': 0.34, 'line-width': w || 6 } }, comum), antes);
      // brilho: faixa clara e borrada no meio da pista (céu refletido / luzes à noite)
      map.addLayer(Object.assign({ id: id2, paint: { 'line-color': '#9fb4c8', 'line-opacity': 0.22, 'line-blur': ['interpolate', ['linear'], ['zoom'], 14, 1, 18, 6], 'line-width': escala(w, 0.45) } }, comum), antes);
      ids.push([id1, id2]);
    }
    return true;
  }
  function aplica() {
    const on = chovendo(), f = noite(), chave = on + ':' + Math.round(f * 10);
    if (chave === ultimo) return;
    ultimo = chave;
    window.__MOLHADO__.ativo = on;
    for (const [a, b] of ids) {
      map.setLayoutProperty(a, 'visibility', on ? 'visible' : 'none');
      map.setLayoutProperty(b, 'visibility', on ? 'visible' : 'none');
      if (!on) continue;
      // de dia: pista escura com brilho azulado do céu. À noite: brilho amarelado (luz dos postes refletida)
      map.setPaintProperty(a, 'line-opacity', 0.3 + 0.12 * f);
      map.setPaintProperty(b, 'line-color', f > 0.5 ? '#f3c27a' : '#a9bdd0');
      map.setPaintProperty(b, 'line-opacity', 0.2 + 0.12 * f);
    }
  }
  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && s.map.getLayer('road-asphalt-local'))) { setTimeout(boot, 300); return; }
    map = s.map;
    try { criado = cria(); } catch (e) { console.warn('asfalto-molhado', e); }
    if (!criado) return;
    aplica(); setInterval(aplica, 1500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
