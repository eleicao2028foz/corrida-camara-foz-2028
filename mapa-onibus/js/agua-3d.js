/* Água animada no lago de Itaipu, no Paraná, no Iguaçu e nos rios da cidade (código próprio, 0 KB de textura).
   A camada "water" do estilo (polígonos dos tiles) passa a usar um padrão de 128x128 px desenhado aqui e
   atualizado ~6 vezes por segundo com map.updateImage: ondas (soma de senos que fecha a emenda do ladrilho),
   reflexo do céu (cor do momento: dia, entardecer, noite) e brilhos do sol; à noite, poucas luzes quentes
   refletidas. Sem geometria nova, sem Three.js: só a cor da água muda.
   - Só anima com zoom >= 11, aba visível e água na tela (amostra a cada 2 s); senão fica parado.
   - Desligar: ?agua=0. */
(function () {
  'use strict';
  if (/[?&]agua=0\b/.test(location.search)) return;
  const N = 128, ID = 'agua-anim', FPS_MS = 165;
  let map = null, ctx = null, img = null, timer = 0, visivel = true, temAgua = true, ultimaChecagem = 0;
  const S = { quadros: 0, ativo: false };
  window.__AGUA3D__ = S;

  // ondas: (kx, ky) inteiros fecham o ladrilho; velocidade e fase próprias
  const ONDAS = [[1, 2, 1.1, 0.0, 0.5], [3, -1, 1.7, 1.3, 0.32], [-2, 3, 2.3, 2.1, 0.22], [5, 2, 2.9, 0.7, 0.14], [-4, -5, 3.7, 4.0, 0.1], [7, -3, 4.3, 5.2, 0.07]];
  const fasePx = ONDAS.map(([kx, ky]) => { const a = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) a[y * N + x] = 2 * Math.PI * (kx * x + ky * y) / N; return a; });
  // brilhos: posições fixas que piscam (hash estável)
  const BRILHO = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) { const h = Math.abs(Math.sin(i * 12.9898 + 78.233) * 43758.5453) % 1; BRILHO[i] = h > 0.985 ? h : 0; }

  function hex(c) { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; }
  function mix(a, b, t) { return a.map((v, i) => v + (b[i] - v) * t); }
  const PAL = {
    dia: { fundo: hex('#4394c6'), claro: hex('#62acd6'), brilho: hex('#f2fbff') },
    ent: { fundo: hex('#40729a'), claro: hex('#7f93aa'), brilho: hex('#ffd59a') },
    noi: { fundo: hex('#0f1d36'), claro: hex('#1e3354'), brilho: hex('#ffd88a') }
  };
  function fase() { const n = window.__FOZ_NIGHT__; return n && typeof n.phase === 'number' && n.phase > 0 ? Math.min(1, n.phase) : 0; }
  function paleta() {
    const p = fase(), m = (window.__FOZ_CLIMA__ && window.__FOZ_CLIMA__.mode) || 'sol';
    let r;
    if (p < 0.4) { const t = p / 0.4; r = { fundo: mix(PAL.dia.fundo, PAL.ent.fundo, t), claro: mix(PAL.dia.claro, PAL.ent.claro, t), brilho: mix(PAL.dia.brilho, PAL.ent.brilho, t) }; }
    else { const t = Math.min(1, (p - 0.4) / 0.6); r = { fundo: mix(PAL.ent.fundo, PAL.noi.fundo, t), claro: mix(PAL.ent.claro, PAL.noi.claro, t), brilho: mix(PAL.ent.brilho, PAL.noi.brilho, t) }; }
    const fechado = m === 'chuva' || m === 'tempestade' ? 0.5 : m === 'nublado' || m === 'neblina' ? 0.3 : 0;
    if (fechado) { const g = hex('#6f7f8c'); r.claro = mix(r.claro, mix(g, r.fundo, p), fechado); r.brilho = mix(r.brilho, r.claro, fechado * 1.4); }
    r.p = p; r.agito = m === 'tempestade' ? 1.6 : m === 'chuva' ? 1.3 : 1;
    return r;
  }

  function desenha(t) {
    const P = paleta(), d = img.data, ag = P.agito;
    const sn = ONDAS.map((o) => [o[2] * t * 0.55 * ag + o[3], o[4]]);
    const limBrilho = P.p > 0.6 ? 0.9955 : 0.986;
    for (let i = 0, j = 0; i < N * N; i++, j += 4) {
      let v = 0;
      for (let k = 0; k < 6; k++) v += Math.sin(fasePx[k][i] + sn[k][0]) * sn[k][1];
      v = v * 0.75 + 0.5;                                // ~0..1
      const c = v < 0 ? 0 : v > 1 ? 1 : v;
      const s = c * c * (3 - 2 * c) * 0.75;   // contraste suave: ondulação sem virar "escama"
      let r = P.fundo[0] + (P.claro[0] - P.fundo[0]) * s, g = P.fundo[1] + (P.claro[1] - P.fundo[1]) * s, b = P.fundo[2] + (P.claro[2] - P.fundo[2]) * s;
      const bq = BRILHO[i];
      if (bq > limBrilho && v > 0.78) {
        const pisca = 0.5 + 0.5 * Math.sin(t * 3.1 + bq * 900);
        const a = Math.min(1, (v - 0.78) * 4) * pisca;
        r += (P.brilho[0] - r) * a; g += (P.brilho[1] - g) * a; b += (P.brilho[2] - b) * a;
      }
      d[j] = r; d[j + 1] = g; d[j + 2] = b; d[j + 3] = 255;
    }
  }

  function aguaNaTela() {
    const agora = performance.now();
    if (agora - ultimaChecagem < 2000) return temAgua;
    ultimaChecagem = agora;
    try {
      const c = map.getCanvas(), w = c.clientWidth, h = c.clientHeight, pts = [];
      for (let i = 1; i <= 3; i++) for (let j = 1; j <= 3; j++) pts.push([w * i / 4, h * (0.35 + j * 0.16)]);
      temAgua = pts.some((p) => map.queryRenderedFeatures(p, { layers: ['water'] }).length > 0);
    } catch (e) { temAgua = true; }
    return temAgua;
  }

  function quadro() {
    timer = 0;
    const ok = visivel && map.getZoom() >= 11 && map.getLayoutProperty('water', 'visibility') !== 'none' && aguaNaTela();
    S.ativo = ok;
    if (ok) {
      desenha(performance.now() / 1000);
      try { map.updateImage(ID, img); S.quadros++; } catch (e) { /* estilo recarregando */ }
    }
    timer = setTimeout(quadro, ok ? FPS_MS : 900);
  }

  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && s.map.getLayer('water'))) { setTimeout(boot, 200); return; }
    if (map) return;
    map = s.map;
    const cv = document.createElement('canvas'); cv.width = N; cv.height = N; ctx = cv.getContext('2d');
    img = ctx.createImageData(N, N);
    desenha(0);
    try {
      map.addImage(ID, { width: N, height: N, data: new Uint8Array(img.data.buffer) }, { pixelRatio: 2 });
      img = { width: N, height: N, data: new Uint8Array(N * N * 4) };
      desenha(0);
      map.setPaintProperty('water', 'fill-pattern', ID);
    } catch (e) { console.warn('agua-3d', e); return; }
    document.addEventListener('visibilitychange', () => { visivel = !document.hidden; });
    map.on('moveend', () => { ultimaChecagem = 0; });
    quadro();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
