/* Grama mais viva, sem textura de terceiros: um tile 512x512 (repete sem emenda) gerado uma vez no navegador (~20 ms).
   Três escalas de variação de tom (manchas de sol e sombra, tufos, fio de grama) em volta de um verde natural, um pouco
   mais saturado que o antigo (#91aa5d). Troca o padrão "retro-grass" por "retro-grass-2" nas camadas de grama,
   inclusive quando o modo de visual é reaplicado. Nada novo para baixar. Desligar: ?grama=0 */
(function () {
  'use strict';
  if (/[?&]grama=0\b/.test(location.search)) return;
  const N = 512, ID = 'retro-grass-2', CAMADAS = ['urban-grass', 'municipal-green', 'squares'];
  function hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
  function ruido(cel, seed) {                    // ruído de valor periódico: 'cel' células ao longo do tile
    const g = new Float32Array(cel * cel);
    for (let y = 0; y < cel; y++) for (let x = 0; x < cel; x++) g[y * cel + x] = hash(x, y, seed);
    const out = new Float32Array(N * N), k = cel / N;
    for (let y = 0; y < N; y++) {
      const fy = y * k, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), y1 = (y0 + 1) % cel;
      for (let x = 0; x < N; x++) {
        const fx = x * k, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % cel;
        const a = g[y0 * cel + x0], b = g[y0 * cel + x1], c = g[y1 * cel + x0], d = g[y1 * cel + x1];
        out[y * N + x] = (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
      }
    }
    return out;
  }
  function gera() {
    const larga = ruido(5, 1), media = ruido(24, 2), fina = ruido(128, 3), fio = ruido(256, 4);
    const px = new Uint8ClampedArray(N * N * 4);
    const base = [124, 170, 74], claro = [152, 192, 96], escuro = [92, 142, 56];
    for (let i = 0; i < N * N; i++) {
      // tom em -1..1
      let t = (larga[i] - 0.5) * 1.1 + (media[i] - 0.5) * 0.9 + (fina[i] - 0.5) * 0.55 + (fio[i] - 0.5) * 0.35;
      t = Math.max(-1, Math.min(1, t * 1.15));
      const o = t > 0 ? claro : escuro, k = Math.abs(t);
      px[i * 4] = base[0] + (o[0] - base[0]) * k + (larga[i] - 0.5) * 6;
      px[i * 4 + 1] = base[1] + (o[1] - base[1]) * k;
      px[i * 4 + 2] = base[2] + (o[2] - base[2]) * k - (larga[i] - 0.5) * 5;
      px[i * 4 + 3] = 255;
    }
    return { width: N, height: N, data: new Uint8Array(px.buffer) };
  }
  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && s.map.getLayer('urban-grass'))) { setTimeout(boot, 200); return; }
    const map = s.map; if (map.hasImage(ID)) return;
    try { map.addImage(ID, gera(), { pixelRatio: 2 }); } catch (e) { console.warn('grama', e); return; }
    // o app reaplica 'retro-grass' ao trocar de modo: redireciona para o padrão novo
    const orig = map.setPaintProperty.bind(map);
    map.setPaintProperty = function (id, prop, val, opt) { return orig(id, prop, (prop === 'fill-pattern' && val === 'retro-grass') ? ID : val, opt); };
    CAMADAS.forEach((id) => { if (map.getLayer(id) && map.getPaintProperty(id, 'fill-pattern') === 'retro-grass') orig(id, 'fill-pattern', ID); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
