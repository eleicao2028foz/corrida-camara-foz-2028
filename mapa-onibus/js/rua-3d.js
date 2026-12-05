/* Rua em 3D: postes de luz, faixas de pedestre e semáforos (uma camada WebGL, instanciada).
   - Peças: data/faixas/pecas.bin.gz (~3 KB) = semáforo e poste curvo do Kenney City Kit (Roads), CC0 1.0,
     convertidos offline (data/faixas/gen_pecas.py) para um binário próprio; o navegador não usa GLTF.
   - Faixas e semáforos: data/faixas/faixas.json.gz (~9 KB), do OpenStreetMap (© colaboradores do OSM, ODbL),
     gerado por data/faixas/gen_faixas.py. Faixa = zebra pintada no asfalto; semáforo = poste na borda direita,
     virado para quem chega, com ciclo verde/amarelo/vermelho próprio de cada cruzamento.
   - Postes: os mesmos pontos de data/calcadas/ (o calcadas.js entrega a lista em __CALCADAS__.postes e deixa
     de montar as caixas). À noite: lâmpada acesa, brilho na luminária e mancha de luz no asfalto (aditiva,
     respeita a profundidade: não atravessa prédio).
   - Tudo só a partir do zoom 15,9 e perto do centro; nada é baixado antes disso. Desligar: ?rua3d=0. */
(function () {
  'use strict';
  if (/[?&]rua3d=0\b/.test(location.search)) return;
  window.__RUA3D_POSTES__ = true;          // calcadas.js: entregar a lista de postes em vez de montar caixas
  const MIN_Z = 15.9, R_M = 1400, ANCORA = [-54.57, -25.53];
  const S = { postes: 0, faixas: 0, semaforos: 0, erro: null };
  window.__RUA3D__ = S;
  let map = null, pecas = null, pecasP = null, dados = null, dadosP = null, layer = null, timer = 0;

  async function gz(url) {
    const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
    return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  function carregaPecas() {
    return pecasP || (pecasP = gz('data/faixas/pecas.bin.gz?v=rua-v2').then((b) => {
      const n = new DataView(b).getUint32(0, true);
      const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n)));
      pecas = { meta, vbuf: b.slice(4 + n) };
    }));
  }
  function carregaDados() {
    return dadosP || (dadosP = gz('data/faixas/faixas.json.gz?v=rua-v1').then((b) => { dados = JSON.parse(new TextDecoder().decode(b)); }));
  }
  function nightPhase() { const n = window.__FOZ_NIGHT__; return n && typeof n.phase === 'number' && n.phase > 0 ? Math.min(1, n.phase) : 0; }

  const VSP = `precision highp float;
    attribute vec3 a_pos; attribute vec3 a_nrm; attribute vec4 a_cf; attribute vec4 a_i;
    uniform mat4 u_matrix; uniform float u_t;
    varying vec3 v_cor; varying float v_luz; varying float v_flag; varying float v_ciclo;
    void main(){
      vec3 p = a_pos * 0.01 * a_i.w;
      float c = cos(a_i.z), s = sin(a_i.z);
      vec2 w = vec2(p.x * c + p.y * s, -p.x * s + p.y * c);
      vec3 n = a_nrm / 127.0; vec2 nn = vec2(n.x * c + n.y * s, -n.x * s + n.y * c);
      v_luz = 0.70 + 0.35 * max(dot(normalize(vec3(nn, n.z)), normalize(vec3(-0.45, 0.55, 0.9))), 0.0);
      v_cor = a_cf.rgb; v_flag = a_cf.a * 255.0;
      v_ciclo = fract(u_t / 30.0 + fract(sin(dot(a_i.xy, vec2(12.9898, 78.233))) * 43758.5453));
      gl_Position = u_matrix * vec4(a_i.x + w.x, -(a_i.y + w.y), p.z, 1.0);
    }`;
  const FSP = `precision mediump float;
    uniform float u_noite;
    varying vec3 v_cor; varying float v_luz; varying float v_flag; varying float v_ciclo;
    void main(){
      vec3 c = v_cor * v_luz * mix(1.0, 0.38, u_noite);
      float f = floor(v_flag + 0.5);
      if (f == 1.0) c = mix(v_cor * v_luz, vec3(1.0, 0.93, 0.72) * 1.25, u_noite);
      if (f >= 2.0) {
        // verde 0-0,45 | amarelo 0,45-0,55 | vermelho 0,55-1
        float on = f == 4.0 ? step(v_ciclo, 0.45) : f == 3.0 ? step(0.45, v_ciclo) * step(v_ciclo, 0.55) : step(0.55, v_ciclo);
        vec3 lc = f == 4.0 ? vec3(0.25, 1.0, 0.45) : f == 3.0 ? vec3(1.0, 0.78, 0.15) : vec3(1.0, 0.18, 0.12);
        c = mix(lc * 0.16, lc * 1.3, on);
      }
      gl_FragColor = vec4(c, 1.0);
    }`;
  // chão: zebra (tipo 0) e mancha de luz (tipo 1); a_q = canto do quadrado (-1..1)
  const VSC = `precision highp float;
    attribute vec2 a_q; attribute vec4 a_i; attribute vec2 a_j;
    uniform mat4 u_matrix;
    varying vec2 v_q; varying vec2 v_m; varying float v_tipo;
    void main(){
      float c = cos(a_i.z), s = sin(a_i.z);
      vec2 m = a_q * a_j * 0.5;                 // metros: x ao longo da largura, y ao longo do rumo
      vec2 w = vec2(m.x * c + m.y * s, -m.x * s + m.y * c);
      v_q = a_q; v_m = m; v_tipo = a_i.w;
      gl_Position = u_matrix * vec4(a_i.x + w.x, -(a_i.y + w.y), a_i.w > 0.5 ? 0.08 : 0.04, 1.0);
    }`;
  const FSC = `precision mediump float;
    uniform float u_noite; uniform float u_passo;
    varying vec2 v_q; varying vec2 v_m; varying float v_tipo;
    void main(){
      if (v_tipo < 0.5) {
        if (u_passo > 0.5) discard;
        // listras paralelas ao rumo da via, 0,5 m pintado / 0,5 m de asfalto; borda gasta
        float faixa = step(0.5, fract(v_m.x / 1.0 + 0.25));
        float borda = smoothstep(1.0, 0.92, abs(v_q.y)) * smoothstep(1.0, 0.96, abs(v_q.x));
        float gasto = 0.82 + 0.18 * fract(sin(dot(floor(v_m * 3.0), vec2(12.9, 78.2))) * 43758.5);
        float a = faixa * borda * gasto * 0.92;
        if (a < 0.01) discard;
        vec3 c = vec3(0.95, 0.95, 0.92) * mix(1.0, 0.42, u_noite);
        gl_FragColor = vec4(c * a, a);
      } else {
        if (u_passo < 0.5) discard;
        float d = length(v_q); if (d > 1.0) discard;
        float a = pow(1.0 - d * d, 1.6) * u_noite * 0.9;   // mancha forte como os círculos de antes, mas com borda suave
        gl_FragColor = vec4(vec3(1.0, 0.80, 0.48) * a, 0.0);   // aditiva
      }
    }`;

  function makeLayer() {
    let gl, pP, pC, vP, iP, qC, iC, origem, u;
    const lp = {}, lc = {};
    let nPost = 0, nSem = 0, nCh = 0, nLuz = 0, t0 = performance.now();
    function prog(vs, fs, attrs, unis, L) {
      const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
      const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
      unis.forEach((k) => { L[k] = gl.getUniformLocation(p, k); });
      return p;
    }
    return {
      id: 'rua-3d', type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        gl = g;
        if (!(typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext)) { S.erro = 'sem webgl2'; gl = null; return; }
        pP = prog(VSP, FSP, ['a_pos', 'a_nrm', 'a_cf', 'a_i'], ['u_matrix', 'u_t', 'u_noite'], lp);
        pC = prog(VSC, FSC, ['a_q', 'a_i', 'a_j'], ['u_matrix', 'u_noite', 'u_passo'], lc);
        vP = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vP); gl.bufferData(gl.ARRAY_BUFFER, pecas.vbuf, gl.STATIC_DRAW);
        iP = gl.createBuffer(); iC = gl.createBuffer();
        qC = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qC); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
        origem = window.maplibregl.MercatorCoordinate.fromLngLat(ANCORA, 0); u = origem.meterInMercatorCoordinateUnits();
      },
      local(lon, lat) { const m = window.maplibregl.MercatorCoordinate.fromLngLat([lon, lat], 0); return [(m.x - origem.x) / u, -(m.y - origem.y) / u]; },
      // postes, semáforos e chão (faixas + manchas de luz)
      setInst(postes, sems, chao, nl) {
        if (!gl) return;
        const a = new Float32Array((postes.length + sems.length) * 4);
        let k = 0;
        for (const p of postes) { a.set(p, k); k += 4; }
        for (const p of sems) { a.set(p, k); k += 4; }
        gl.bindBuffer(gl.ARRAY_BUFFER, iP); gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_DRAW);
        nPost = postes.length; nSem = sems.length;
        const b = new Float32Array(chao.length * 6); chao.forEach((c, i) => b.set(c, i * 6));
        gl.bindBuffer(gl.ARRAY_BUFFER, iC); gl.bufferData(gl.ARRAY_BUFFER, b, gl.DYNAMIC_DRAW);
        nCh = chao.length; nLuz = nl;
        map.triggerRepaint();
      },
      render(g, matrix) {
        if (!gl || map.getZoom() < MIN_Z - 0.3 || !(nPost + nSem + nCh)) return;
        const P = new Float32Array(16);
        for (let r = 0; r < 4; r++) { P[r] = matrix[r] * u; P[4 + r] = matrix[4 + r] * u; P[8 + r] = matrix[8 + r] * u; P[12 + r] = matrix[r] * origem.x + matrix[4 + r] * origem.y + matrix[12 + r]; }
        // P usa y para baixo (mercator); os vértices já mandam -y, então só a escala e a origem mudam
        const noite = nightPhase(), t = (performance.now() - t0) / 1000;
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
        // 1) chão: faixas (mistura normal) e depois as manchas de luz (aditivas), sem escrever profundidade
        if (nCh) {
          gl.useProgram(pC); gl.uniformMatrix4fv(lc.u_matrix, false, P); gl.uniform1f(lc.u_noite, noite);
          gl.bindBuffer(gl.ARRAY_BUFFER, qC); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0); gl.vertexAttribDivisor(0, 0);
          gl.bindBuffer(gl.ARRAY_BUFFER, iC);
          gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 0); gl.vertexAttribDivisor(1, 1);
          gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 24, 16); gl.vertexAttribDivisor(2, 1);
          gl.depthMask(false); gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.uniform1f(lc.u_passo, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, nCh - nLuz);
          if (noite > 0.05 && nLuz) { gl.blendFunc(gl.ONE, gl.ONE); gl.uniform1f(lc.u_passo, 1); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, nCh); }
          gl.disable(gl.BLEND); gl.depthMask(true);
          gl.vertexAttribDivisor(1, 0); gl.vertexAttribDivisor(2, 0); gl.disableVertexAttribArray(2);
        }
        // 2) peças 3D
        if (nPost + nSem) {
          gl.useProgram(pP); gl.uniformMatrix4fv(lp.u_matrix, false, P); gl.uniform1f(lp.u_t, t); gl.uniform1f(lp.u_noite, noite);
          gl.bindBuffer(gl.ARRAY_BUFFER, vP);
          gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, false, 16, 0); gl.vertexAttribDivisor(0, 0);
          gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.BYTE, false, 16, 6); gl.vertexAttribDivisor(1, 0);
          gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 16, 9); gl.vertexAttribDivisor(2, 0);
          gl.bindBuffer(gl.ARRAY_BUFFER, iP);
          gl.enableVertexAttribArray(3); gl.vertexAttribDivisor(3, 1);
          const pm = pecas.meta.pecas;
          if (nPost) { gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 16, 0); gl.drawArraysInstanced(gl.TRIANGLES, pm.poste[0], pm.poste[1], nPost); }
          if (nSem) { gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 16, nPost * 16); gl.drawArraysInstanced(gl.TRIANGLES, pm.semaforo[0], pm.semaforo[1], nSem); }
          gl.vertexAttribDivisor(3, 0); gl.disableVertexAttribArray(3); gl.disableVertexAttribArray(2); gl.disableVertexAttribArray(1);
        }
        if (nSem) setTimeout(() => map.triggerRepaint(), 500);   // ciclo dos semáforos (2 quadros/s basta)
      }
    };
  }

  async function update() {
    if (!map || map.getZoom() < MIN_Z) return;
    await Promise.all([carregaPecas(), carregaDados()]);
    if (!layer) {
      layer = makeLayer();
      const antes = map.getLayer('arvores-3d') ? 'arvores-3d' : map.getLayer('veg-trees') ? 'veg-trees' : undefined;
      map.addLayer(layer, antes);
    }
    const c = map.getCenter(), kx = 111320 * Math.cos(c.lat * Math.PI / 180), ky = 110574, R2 = R_M * R_M;
    const perto = (lon, lat) => { const dx = (lon - c.lng) * kx, dy = (lat - c.lat) * ky; return dx * dx + dy * dy < R2; };
    const DEG = Math.PI / 180;
    const postes = [], sems = [], chao = [], luz = [];
    for (const p of ((window.__CALCADAS__ && window.__CALCADAS__.postes) || [])) {
      const [x, y] = layer.local(p[0], p[1]);
      // poste: braço do modelo aponta para o norte; gira para o rumo "ang" (para a rua)
      postes.push([x, y, p[2] * DEG, 1]);
      const bx = x + 2.6 * Math.sin(p[2] * DEG), by = y + 2.6 * Math.cos(p[2] * DEG);
      luz.push([bx, by, 0, 1, 20, 20]);
    }
    for (const z of dados.z) {
      if (!perto(z[0], z[1])) continue;
      const [x, y] = layer.local(z[0], z[1]);
      chao.push([x, y, z[2] * DEG, 0, Math.max(5, z[3]), 3.6]);
    }
    for (const s of dados.s) {
      if (!perto(s[0], s[1])) continue;
      const [x, y] = layer.local(s[0], s[1]);
      sems.push([x, y, (s[2] - 90) * DEG, 1]);
    }
    layer.setInst(postes, sems, chao.concat(luz), luz.length);
    Object.assign(S, { postes: postes.length, faixas: chao.length, semaforos: sems.length });
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(() => update().catch((e) => { S.erro = String(e); console.warn('rua-3d', e); }), 220); }

  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map)) { setTimeout(boot, 200); return; }
    if (map) return;
    map = s.map;
    map.on('moveend', schedule);
    window.addEventListener('calcadas-postes', schedule);
    schedule();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
