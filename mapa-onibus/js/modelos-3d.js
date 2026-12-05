/* Modelos 3D de prédios (casas, sobrados, edifícios, comércios e galpões industriais).
   - Pacote de geometrias: data/modelos/modelos.bin.gz + modelos.json.gz (275 modelos low-poly, 3 cores cada).
   - Instâncias por célula de 0,01°: data/modelos/celulas/<lon*100>,<lat*100>.bin.gz (20 bytes por prédio).
   - A partir do zoom 16, os blocos extrudados dos prédios com modelo saem (filtro por área 'a')
     e esta camada desenha os modelos; longe do centro da tela usa caixas simples (LOD).
   - À noite as paredes escurecem e parte das janelas acende em amarelo quente.
   Para desligar: ?modelos=0 na URL. */
(function () {
  'use strict';
  const BASE = 'data/modelos/';
  const ZT = 16;               // zoom em que os modelos substituem os blocos
  const R_CEL_M = 2600;        // raio (m) das células carregadas em volta do centro
  const R_DET_M = 950;         // raio (m) com modelo detalhado; fora disso, caixa
  const MAX_DET = 14000;       // limite de instâncias detalhadas
  const MAX_CEL = 40;
  const R_PRE_M = 4200;        // voo: raio (m) de pré-carga das células (só baixa, não desenha)
  const VOO_TICK_MS = 250, VOO_MOVE_M = 60;
  if (/[?&]modelos=0\b/.test(location.search)) return;
  let map, idx = null, pack = null, packP = null, layerReady = false, ruleOn = false;
  const cache = new Map(), pending = new Map();
  let timer = 0, buildVer = 0, sujo = false, ultFoco = null, emVoo = false, ocupado = false;
  const S = { celulas: 0, detalhados: 0, caixas: 0, draws: 0, ms: 0, erro: null };
  window.__MODELOS_3D__ = { stats: S };

  async function gzBuf(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error('modelos ' + url + ' ' + r.status);
    return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  async function gzJson(url) { return JSON.parse(new TextDecoder().decode(await gzBuf(url))); }

  function nightPhase() {
    const n = window.__FOZ_NIGHT__;
    return n && typeof n.phase === 'number' && n.phase > 0 ? Math.min(1, n.phase) : 0;
  }

  /* ---------- geometria: int16 cm + material -> + normal de face ---------- */
  function buildGeometry(bin, meta) {
    const src = new Int16Array(bin);
    const nV = src.length / 4;
    // caixa (LOD): 10 triângulos, paredes + telhado, unidade 1 x 1 x 1, base y=0
    const box = [];
    const P = (x, y, z, m) => box.push(x, y, z, m);
    const quad = (a, b, c, d, m) => { P(...a, m); P(...b, m); P(...c, m); P(...a, m); P(...c, m); P(...d, m); };
    const h = 0.5;
    quad([-h, 0, h], [h, 0, h], [h, 1, h], [-h, 1, h], 0);
    quad([h, 0, -h], [-h, 0, -h], [-h, 1, -h], [h, 1, -h], 0);
    quad([h, 0, h], [h, 0, -h], [h, 1, -h], [h, 1, h], 0);
    quad([-h, 0, -h], [-h, 0, h], [-h, 1, h], [-h, 1, -h], 0);
    quad([-h, 1, h], [h, 1, h], [h, 1, -h], [-h, 1, -h], 1);
    const nBox = box.length / 4;
    // caixa de casa (LOD de longe): paredes até 0,72 e telhado de quatro águas com beiral (cumeeira no eixo x)
    const yb = 0.72, ov = 0.06, H = h + ov;
    quad([-h, 0, h], [h, 0, h], [h, yb, h], [-h, yb, h], 0);
    quad([h, 0, -h], [-h, 0, -h], [-h, yb, -h], [h, yb, -h], 0);
    quad([h, 0, h], [h, 0, -h], [h, yb, -h], [h, yb, h], 0);
    quad([-h, 0, -h], [-h, 0, h], [-h, yb, h], [-h, yb, -h], 0);
    const ra = [-0.2, 1, 0], rb = [0.2, 1, 0];
    quad([-H, yb, H], [H, yb, H], rb, ra, 1);
    quad([H, yb, -H], [-H, yb, -H], ra, rb, 1);
    P(H, yb, H, 1); P(H, yb, -H, 1); P(...rb, 1);
    P(-H, yb, -H, 1); P(-H, yb, H, 1); P(...ra, 1);
    const nCasa = box.length / 4 - nBox;
    const out = new ArrayBuffer((nV + nBox + nCasa) * 12);
    const i16 = new Int16Array(out), u8 = new Uint8Array(out), i8 = new Int8Array(out);
    const put = (v, x, y, z, m, nx, ny, nz) => {
      i16[v * 6] = x; i16[v * 6 + 1] = y; i16[v * 6 + 2] = z;
      u8[v * 12 + 6] = m; i8[v * 12 + 8] = nx; i8[v * 12 + 9] = ny; i8[v * 12 + 10] = nz;
    };
    const tri = (get, n, scale) => {
      for (let t = 0; t < n; t += 3) {
        const a = get(t), b = get(t + 1), c = get(t + 2);
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1; nx = Math.round(nx / l * 127); ny = Math.round(ny / l * 127); nz = Math.round(nz / l * 127);
        for (const [k, p] of [[t, a], [t + 1, b], [t + 2, c]]) put(scale.off + k, Math.round(p[0] * scale.s), Math.round(p[1] * scale.s), Math.round(p[2] * scale.s), p[3], nx, ny, nz);
      }
    };
    tri((k) => [src[k * 4], src[k * 4 + 1], src[k * 4 + 2], src[k * 4 + 3] & 255], nV, { off: 0, s: 1 });
    tri((k) => [box[k * 4], box[k * 4 + 1], box[k * 4 + 2], box[k * 4 + 3]], nBox + nCasa, { off: nV, s: 1000 }); // caixa em "mm"
    // quem tem telhado inclinado (casas e os telhados assados) vira "caixa de casa" de longe
    const iT = meta.mats.indexOf('telhado');
    for (const m of meta.models) {
      let incl = false;
      for (let t = m.v0; t < m.v0 + m.vn && !incl; t += 3) {
        if ((src[t * 4 + 3] & 255) !== iT) continue;
        const ax = src[t * 4], ay = src[t * 4 + 1], az = src[t * 4 + 2];
        const ux = src[t * 4 + 4] - ax, uy = src[t * 4 + 5] - ay, uz = src[t * 4 + 6] - az;
        const vx = src[t * 4 + 8] - ax, vy = src[t * 4 + 9] - ay, vz = src[t * 4 + 10] - az;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const c = Math.abs(ny) / (Math.hypot(nx, ny, nz) || 1);
        if (c > 0.2 && c < 0.97) incl = true;
      }
      m.tl = incl && m.f <= 2;
    }
    return { data: out, nV, boxStart: nV, nBox, casaStart: nV + nBox, nCasa };
  }

  /* ---------- regra: quais prédios têm modelo (mesma regra do gerador) ---------- */
  function rule() {
    const a = ['to-number', ['get', 'a'], 0];
    return ['any', ['all', ['>=', a, idx.aMin], ['<=', a, idx.aMax]], ['in', a, ['literal', idx.grandesIndustriais]]];
  }
  /* O ['zoom'] de um filtro vale para o zoom do TILE (com overzoom), não o do mapa. Com a câmera
     inclinada/voando, os tiles de longe vêm em z12-14 e os de perto em z17: a regra "zoom < 16 mostra o
     bloco antigo" valia só para os de longe, e os prédios antigos apareciam atrás dos modelos. No voo
     a regra troca para uma versão sem zoom: o bloco de quem tem modelo some em TODAS as distâncias. */
  const baseFiltros = {};
  function aplicaFiltros(voo) {
    const hide = voo ? ['!', rule()] : ['any', ['<', ['zoom'], ZT], ['!', rule()]];
    for (const id of ['footprints-walls', 'footprints-roofs']) {
      if (!map.getLayer(id)) continue;
      if (!(id in baseFiltros)) baseFiltros[id] = map.getFilter(id) || null;
      const prior = baseFiltros[id];
      map.setFilter(id, prior ? ['all', prior, hide] : hide);
    }
    if (map.getLayer('retro-architecture')) {
      if (!('retro-architecture' in baseFiltros)) baseFiltros['retro-architecture'] = map.getFilter('retro-architecture') || null;
      const prior = baseFiltros['retro-architecture'];
      const z = voo ? ['==', ['to-number', ['get', 'top'], 0], -1e9] : ['<', ['zoom'], ZT];   // voo: nunca desenha
      map.setFilter('retro-architecture', prior ? ['all', prior, z] : z);
    }
  }
  function applyRule() {
    if (ruleOn) return;
    aplicaFiltros(vooAtivo());
    ruleOn = true;
  }

  /* ---------- voo: o foco é o avião (e um pouco à frente), não o centro do mapa ---------- */
  function vooAtivo() { const V = window.__VOO__; return !!(V && V.ativo); }
  function foco() {
    const V = window.__VOO__;
    if (V && V.ativo) {
      const st = typeof V.estado === 'function' ? V.estado() : V.estado;
      if (st && isFinite(st.lon) && isFinite(st.lat)) {
        const h = (st.rumo || 0) * Math.PI / 180, ahead = 500;    // 500 m na frente do nariz
        return { lng: st.lon + Math.sin(h) * ahead / (111320 * Math.cos(st.lat * Math.PI / 180)), lat: st.lat + Math.cos(h) * ahead / 110574 };
      }
    }
    return map.getCenter();
  }

  /* ---------- camada WebGL ---------- */
  const VS = `
    precision highp float;
    attribute vec3 a_pos; attribute vec2 a_mat; attribute vec3 a_nrm;
    attribute vec4 a_i0; attribute vec4 a_i1; attribute float a_i2;
    uniform mat4 u_matrix; uniform float u_unit; uniform float u_posScale; uniform float u_box;
    varying vec3 v_local; varying float v_light; varying vec2 v_uv; varying float v_seed; varying float v_mat; varying float v_up;
    uniform float u_rows;
    void main(){
      vec3 p = a_pos * u_posScale;
      vec3 s = vec3(a_i1.x, a_i1.y, a_i1.z);
      vec3 q = p * s;
      v_local = u_box > 0.5 ? q : p;
      vec2 f = a_i0.zw; vec2 ex = vec2(-f.y, f.x);
      vec2 en = ex * q.x + f * q.z;
      vec3 n = a_nrm / 127.0;
      vec2 nn = ex * (n.x / s.x) + f * (n.z / s.z);
      vec3 N = normalize(vec3(nn, n.y / s.y));
      v_up = N.z;
      v_light = 0.74 + 0.31 * max(dot(N, normalize(vec3(-0.45, 0.55, 0.9))), 0.0) - 0.06 * max(dot(N, normalize(vec3(0.5, -0.6, 0.2))), 0.0);
      v_mat = a_mat.x;
      v_uv = vec2((a_mat.x + 0.5) / 16.0, (a_i1.w + 0.5) / u_rows);
      v_seed = a_i2;
      vec2 w = a_i0.xy + en;
      gl_Position = u_matrix * vec4(w.x, -w.y, q.y, 1.0);
    }`;
  const FS = `
    precision mediump float;
    uniform sampler2D u_pal; uniform float u_night; uniform float u_boxF;
    varying vec3 v_local; varying float v_light; varying vec2 v_uv; varying float v_seed; varying float v_mat; varying float v_up;
    float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
    void main(){
      vec3 c = texture2D(u_pal, v_uv).rgb;
      c = mix(c, vec3(1.0), 0.025);
      // Detalhe procedural (custo de alguns ALU por pixel, sem textura nem geometria):
      // 1) cada prédio ganha um tom próprio (um pouco mais claro/escuro e quente/frio), pela semente;
      // 2) paredes escurecem perto do chão (oclusão de ambiente barata) e ganham faixa fina a cada andar;
      // 3) painéis (andar x vão) variam ~3% entre si; telhados também variam por prédio.
      float tb = fract(v_seed * 0.6180339);
      c *= (0.93 + 0.14 * tb) * vec3(1.0 + 0.035 * (tb - 0.5), 1.0, 1.0 - 0.035 * (tb - 0.5));
      if (v_up < 0.5) {
        c *= mix(0.74, 1.0, smoothstep(0.0, 2.4, v_local.y));
        float fl = fract(v_local.y / 3.0);
        c *= 1.0 - 0.10 * (1.0 - smoothstep(0.0, 0.07, fl)) * step(2.0, v_local.y);
        c *= 0.97 + 0.06 * hash(vec3(floor(v_local.y / 3.0), floor((v_local.x + v_local.z) / 2.4), v_seed));
      } else {
        c *= 0.96 + 0.08 * fract(v_seed * 0.3819);
      }
      // Tipo do prédio vem no alfa da paleta (linha do modelo): 1 = casa/galpão, ~0,78 = comércio, ~0,59 = prédio residencial.
      float kind = texture2D(u_pal, vec2(0.5 / 16.0, v_uv.y)).a;
      bool comercio = kind > 0.7 && kind < 0.9;
      bool predio = kind > 0.5 && kind < 0.7;
      float sd = fract(v_seed * 0.0731);
      bool loja = comercio || (predio && sd < 0.45);             // térreo comercial: todo comércio e ~45% dos prédios
      bool fachada = v_up < 0.5 && v_mat < 4.5;                  // parede, telhado de lado, janela, porta, moldura
      float along = v_local.x + v_local.z;
      vec3 vitrine = vec3(0.0); float vit = 0.0, luzLoja = 0.0;
      if (loja && fachada && v_local.y < 3.2) {
        float mul = fract(along / 2.3);
        vec3 toldo = mix(mix(vec3(0.70, 0.20, 0.16), vec3(0.93, 0.70, 0.18), step(0.33, sd)), mix(vec3(0.16, 0.44, 0.30), vec3(0.18, 0.34, 0.62), step(0.8, fract(sd * 7.0))), step(0.6, fract(sd * 3.0)));
        if (v_local.y < 0.22) { c *= 0.62; }
        else if (v_local.y < 2.45) {
          float vidro = step(0.05, mul) * step(mul, 0.95);
          vec3 g = mix(vec3(0.36, 0.45, 0.50), vec3(0.66, 0.76, 0.80), smoothstep(0.2, 2.4, v_local.y));
          g = mix(g, vec3(0.80, 0.72, 0.55), 0.18 * step(0.5, fract(along / 4.6 + sd)));   // mercadoria/luz quente atrás do vidro
          c = mix(c * 0.7, g, vidro); vit = vidro; luzLoja = vidro;
        } else if (v_local.y < 2.95) { c = toldo * (0.9 + 0.1 * step(0.5, fract(along * 1.6))); }
      }
      // Varandas dos prédios: laje saliente clara + guarda-corpo de vidro em colunas de varandas
      if (predio && fachada && v_local.y > 3.2) {
        float fy = fract(v_local.y / 3.0);
        float baia = floor(along / 3.2);
        if (hash(vec3(baia, 7.0, v_seed)) > 0.42) {
          if (fy < 0.09) c = mix(c, vec3(0.95, 0.94, 0.91), 0.9);                       // borda da laje da varanda
          else if (fy < 0.11) c *= 0.55;                                                   // sombra embaixo da laje
          else if (fy < 0.38) c = mix(c, vec3(0.50, 0.64, 0.68), 0.6);                     // guarda-corpo de vidro
          if (fy >= 0.09 && fy < 0.38 && fract(along / 3.2) < 0.04) c *= 0.6;              // montante
        }
      }
      vec3 day = c * v_light;
      vec3 night = c * v_light * vec3(0.34, 0.37, 0.50);
      vec3 col = mix(day, night, u_night);
      if (luzLoja > 0.0 && u_night > 0.05 && hash(vec3(floor(along / 4.6), 3.0, v_seed)) < 0.8) {
        vec3 lw = mix(vec3(1.0, 0.86, 0.60), vec3(0.92, 0.96, 1.0), step(0.55, sd));
        col = mix(col, lw * (0.85 + 0.15 * smoothstep(0.3, 2.3, v_local.y)), u_night * 0.9);
      }
      bool win = v_mat > 1.5 && v_mat < 2.5 && vit == 0.0;
      if (u_boxF > 0.5 && v_mat < 0.5 && v_up < 0.5) {
        float fy = fract(v_local.y / 3.0), fx = fract((v_local.x + v_local.z) / 2.6);
        if (v_local.y > 1.2 && fy > 0.32 && fy < 0.78 && fx > 0.22 && fx < 0.78) { win = true; col = mix(vec3(0.49, 0.61, 0.69) * v_light, vec3(0.06, 0.08, 0.13), u_night); }
      }
      if (win && u_night > 0.05) {
        vec3 cell = vec3(floor(v_local.y / 2.9), floor((v_local.x + v_local.z) / 2.4), v_seed);
        float frac = 0.35 + 0.4 * fract(v_seed * 0.0137);
        if (hash(cell) < frac && v_up < 0.5) {
          float hc = hash(cell + 3.1);
          vec3 warm = hc < 0.72 ? mix(vec3(1.0, 0.78, 0.44), vec3(1.0, 0.91, 0.68), hc / 0.72) : (hc < 0.93 ? vec3(0.86, 0.93, 1.0) : vec3(0.55, 0.70, 1.0));
          col = mix(col, warm, u_night * 0.95);
        }
      }
      gl_FragColor = vec4(col, 1.0);
    }`;

  function makeLayer() {
    let gl, prog, vbuf, ibuf, tex, ext = null, is2 = false;
    const L = {};
    const mat = new Float32Array(16);
    let anchor, unit;
    let draws = [];   // {first, count, inst0, instN}
    const layer = {
      id: 'modelos-3d', type: 'custom', renderingMode: '3d',
      onAdd(m, g) { try { this._onAdd(m, g); } catch (e) { S.erro = String(e); console.warn('modelos-3d', e); } },
      _onAdd(m, g) {
        gl = g; is2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
        if (!is2) { ext = gl.getExtension('ANGLE_instanced_arrays'); if (!ext) { S.erro = 'sem instancing'; return; } }
        const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
        prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog));
        for (const n of ['a_pos', 'a_mat', 'a_nrm', 'a_i0', 'a_i1', 'a_i2']) L[n] = gl.getAttribLocation(prog, n);
        for (const n of ['u_matrix', 'u_pal', 'u_night', 'u_rows', 'u_posScale', 'u_box', 'u_boxF']) L[n] = gl.getUniformLocation(prog, n);
        vbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbuf); gl.bufferData(gl.ARRAY_BUFFER, pack.geom.data, gl.STATIC_DRAW);
        ibuf = gl.createBuffer();
        tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 16, pack.rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, pack.pal);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        const mc = window.maplibregl.MercatorCoordinate.fromLngLat(pack.anchor);
        anchor = mc; unit = mc.meterInMercatorCoordinateUnits();
        layerReady = true;
        applyRule();
      },
      setInstances(buf, list) {
        if (!gl || !layerReady) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, ibuf); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.DYNAMIC_DRAW); draws = list;
        map.triggerRepaint();
      },
      render(g, m) {
        if (!layerReady || !draws.length || (map.getZoom() < ZT - 0.001 && !vooAtivo())) return;
        for (let r = 0; r < 4; r++) {
          mat[r] = m[r] * unit; mat[4 + r] = m[4 + r] * unit; mat[8 + r] = m[8 + r] * unit;
          mat[12 + r] = m[r] * anchor.x + m[4 + r] * anchor.y + m[12 + r];
        }
        gl.useProgram(prog);
        gl.uniformMatrix4fv(L.u_matrix, false, mat);
        gl.uniform1f(L.u_night, nightPhase());
        gl.uniform1f(L.u_rows, pack.rows);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(L.u_pal, 0);
        if (is2) gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbuf);
        gl.enableVertexAttribArray(L.a_pos); gl.vertexAttribPointer(L.a_pos, 3, gl.SHORT, false, 12, 0);
        gl.enableVertexAttribArray(L.a_mat); gl.vertexAttribPointer(L.a_mat, 2, gl.UNSIGNED_BYTE, false, 12, 6);
        gl.enableVertexAttribArray(L.a_nrm); gl.vertexAttribPointer(L.a_nrm, 3, gl.BYTE, false, 12, 8);
        const div = (loc, d) => is2 ? gl.vertexAttribDivisor(loc, d) : ext.vertexAttribDivisorANGLE(loc, d);
        gl.bindBuffer(gl.ARRAY_BUFFER, ibuf);
        for (const n of ['a_i0', 'a_i1', 'a_i2']) { gl.enableVertexAttribArray(L[n]); div(L[n], 1); }
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
        gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
        let nd = 0;
        for (const d of draws) {
          const o = d.inst0 * 40;
          gl.vertexAttribPointer(L.a_i0, 4, gl.FLOAT, false, 40, o);
          gl.vertexAttribPointer(L.a_i1, 4, gl.FLOAT, false, 40, o + 16);
          gl.vertexAttribPointer(L.a_i2, 1, gl.FLOAT, false, 40, o + 32);
          gl.uniform1f(L.u_posScale, d.box ? 0.001 : 0.01); gl.uniform1f(L.u_box, d.box ? 1 : 0); gl.uniform1f(L.u_boxF, d.box ? 1 : 0);
          if (is2) gl.drawArraysInstanced(gl.TRIANGLES, d.first, d.count, d.instN);
          else ext.drawArraysInstancedANGLE(gl.TRIANGLES, d.first, d.count, d.instN);
          nd++;
        }
        for (const n of ['a_i0', 'a_i1', 'a_i2']) { div(L[n], 0); gl.disableVertexAttribArray(L[n]); }
        S.draws = nd;
      },
      onRemove() { if (gl) { gl.deleteBuffer(vbuf); gl.deleteBuffer(ibuf); gl.deleteTexture(tex); gl.deleteProgram(prog); } }
    };
    return layer;
  }
  let layer = null;

  /* ---------- carregamento por célula ---------- */
  async function loadPack() {
    const [meta, bin] = await Promise.all([gzJson(BASE + 'modelos.json.gz?v=telhados1'), gzBuf(BASE + 'modelos.bin.gz?v=telhados1')]);
    const rows = meta.models.length * 3;
    const pal = new Uint8Array(16 * rows * 4);
    // Paredes e telhados puxados para a paleta quente do mapa (estilo retrô); demais materiais do modelo.
    const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    // Paleta viva, um pouco mais escura que o pastel anterior, no espírito do retrô do mapa.
    // Branco quente só em 1 de 12 em cada grupo.
    // Paleta realista de Foz: tintas de casa brasileiras, claridade no meio-termo.
    // Casas: maioria branco/off-white/bege/areia/cinza-claro; alguns amarelo, verde, azul desbotado, pêssego.
    const WALLS_CASA = [
      '#f2efe8', '#ebe6dc', '#e4d9c6', '#d8cbb3', '#cfc9bf', // branco gelo, off-white, bege, areia, cinza-claro
      '#efe8d8', '#e6dfd2', '#d4c4a8', '#c8c4be',             // off-white quente, linho, areia média, cinza
      '#e8d9a8', '#c5d0b8', '#b8c6d0', '#e8c8b0'              // amarelo-claro, verde-claro, azul desbotado, pêssego
    ].map(hex);
    // Prédios: concreto, cinza-claro, bege, branco; alguns pastilha terracota ou cinza-azulado.
    const WALLS_PREDIO = [
      '#d8d5d0', '#c8c5c0', '#e8e4dc', '#d4c8b4', '#b8b6b2',
      '#cfc8bc', '#e4e0d8', '#c2b8a8', '#c4a090', '#8fa0aa',
      '#d0cec8', '#b6b0a6'
    ].map(hex);
    // Comércio: fachadas um pouco mais coloridas, ainda realistas.
    const WALLS_COMERCIO = [
      '#e8d9c0', '#d4c4a4', '#c8a888', '#e0c8b0', '#b8c4c8',
      '#c0b090', '#d8c8a8', '#a8b8a0', '#c09080', '#9aa8b4',
      '#e4dcc8', '#b8a090'
    ].map(hex);
    // Galpões: cinza-metálico e branco, telhado de zinco claro.
    const WALLS_IND = ['#c8ccd0', '#d8dce0', '#b8bec4', '#eceeef', '#c0c4c8', '#aeb4ba'].map(hex);
    const ROOF_ZINCO = ['#c5cacd', '#d2d6d8', '#b8bec2', '#c8c4bc', '#d8dce0', '#b0b6ba'].map(hex);
    // Telha cerâmica laranja-avermelhada natural (~#b5603e) e fibrocimento/cinza (~30%).
    const ROOF_TELHA = ['#b5603e', '#c06a46', '#a85838', '#bc6642', '#ae5c3a', '#c4724c'].map(hex);
    const ROOF_FIBRO = ['#9aa0a4', '#a8adb0', '#8e9498'].map(hex);
    const ROOF_LAJE = ['#9aa0a4', '#8e9498', '#a6aaae', '#868c90', '#9a9894', '#8a9094'].map(hex);
    const JAN = ['#6a8494', '#5e7888', '#738b98'].map(hex);
    const iJ = meta.mats.indexOf('janela'), iP = meta.mats.indexOf('parede'), iT = meta.mats.indexOf('telhado');
    const iD = meta.mats.indexOf('destaque'), iM = meta.mats.indexOf('moldura');
    meta.palette.forEach((vars, mi) => vars.forEach((cols, vi) => cols.forEach((c, k) => {
      const row = mi * 3 + vi, m = meta.models[mi];
      const casa = m.k === 'r' && m.f <= 2;
      const walls = m.k === 'i' ? WALLS_IND : m.k === 'c' ? WALLS_COMERCIO : casa ? WALLS_CASA : WALLS_PREDIO;
      if (k === iP) c = walls[(row * 7 + 3) % walls.length];
      else if (k === iT) {
        if (m.k === 'i') c = ROOF_ZINCO[(row * 5 + 1) % ROOF_ZINCO.length];
        else if (casa) { const kRoof = row * 5 + 1; c = (kRoof % 10 < 7 ? ROOF_TELHA[kRoof % 6] : ROOF_FIBRO[kRoof % 3]); }
        else c = ROOF_LAJE[(row * 5 + 1) % 6];
      }
      else if (k === iJ) c = JAN[row % 3];
      else if (k === iD) { const w = walls[(row * 7 + 8) % walls.length]; c = [w[0] * 0.86, w[1] * 0.84, w[2] * 0.80]; }
      else if (k === iM) { const w = walls[(row * 7 + 3) % walls.length]; c = [Math.min(255, w[0] * 1.04), Math.min(255, w[1] * 1.02), Math.min(255, w[2] * 0.96)]; }
      const o = (row * 16 + k) * 4; pal[o] = c[0]; pal[o + 1] = c[1]; pal[o + 2] = c[2];
      pal[o + 3] = m.k === 'c' ? 200 : (m.k === 'r' && m.f >= 3 ? 150 : 255);   // tipo do prédio para o shader (vitrine/varanda)
    })));
    pack = { meta, geom: buildGeometry(bin, meta), pal, rows, anchor: idx.anchor };
  }
  function cellKey(lon, lat) { return Math.floor(lon * 100) + ',' + Math.floor(lat * 100); }
  function loadCell(k) {
    if (cache.has(k) || !idx.set.has(k)) return Promise.resolve();
    if (pending.has(k)) return pending.get(k);
    // com o worker de fundo (js/decod.js), a célula é baixada e descompactada lá e fica guardada lá
    const D = window.__DECOD__;
    const p = (D ? D.pede({ tipo: 'cel', k, url: new URL(BASE + 'celulas/' + k + '.bin.gz', location.href).href }).then((ok) => (ok ? true : null))
                 : gzBuf(BASE + 'celulas/' + k + '.bin.gz'))
      .then((b) => { cache.set(k, b); }, (e) => { cache.set(k, null); console.warn(e); })
      .finally(() => pending.delete(k));
    pending.set(k, p);
    return p;
  }

  // Máscara das pistas extras (Perimetral OSM, viadutos) — segurança em tempo de
  // execução, para um modelo não voltar a aparecer se entrar uma via nova.
  const CLS_W = { local: 7, binario: 10, coletora: 10, conectora: 12, especial: 14, arterial: 16, estrutural: 20 };
  let pistaGrid = null, pistaCell = 8;
  function toLocalLL(lng, lat, anchor, unit) {
    const m = window.maplibregl.MercatorCoordinate.fromLngLat([lng, lat]);
    const a = window.maplibregl.MercatorCoordinate.fromLngLat(anchor);
    return [(m.x - a.x) / unit, -(m.y - a.y) / unit];
  }
  async function loadPistaMask(anchor) {
    const unit = window.maplibregl.MercatorCoordinate.fromLngLat(anchor).meterInMercatorCoordinateUnits();
    const grid = new Map();
    const put = (x, y, hw) => {
      const r = hw + 0.5, c = pistaCell;
      const i0 = Math.floor((x - r) / c), i1 = Math.floor((x + r) / c);
      const j0 = Math.floor((y - r) / c), j1 = Math.floor((y + r) / c);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) grid.set(i + ',' + j, 1);
    };
    const addLine = (coords, hw) => {
      for (let i = 0; i < coords.length - 1; i++) {
        const a = toLocalLL(coords[i][0], coords[i][1], anchor, unit);
        const b = toLocalLL(coords[i + 1][0], coords[i + 1][1], anchor, unit);
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const n = Math.max(1, Math.ceil(L / 4));
        for (let k = 0; k <= n; k++) put(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, hw);
      }
    };
    const urls = ['data/perimetral/vias-extra.geojson'];   // extras.geojson nunca existiu (404 a cada carga)
    for (const url of urls) {
      try {
        const fc = await ((window.__jsonMemo = window.__jsonMemo || {})[url] = (window.__jsonMemo[url] || fetch(url).then((r) => { if (!r.ok) throw new Error(url); return r.json(); })));
        for (const f of (fc.features || [])) {
          if (f.properties && f.properties.k && f.properties.k !== 'via' && f.properties.k !== 'sob') continue;
          const hw = CLS_W[f.properties && f.properties.cls] || 10;
          const g = f.geometry; if (!g) continue;
          const lines = g.type === 'LineString' ? [g.coordinates] : (g.type === 'MultiLineString' ? g.coordinates : []);
          for (const c of lines) addLine(c, hw / 2);
        }
      } catch (e) { /* arquivo opcional */ }
    }
    try {
      {
        const E = await ((window.__jsonMemo = window.__jsonMemo || {})['data/perimetral/estruturas.json'] = (window.__jsonMemo['data/perimetral/estruturas.json'] || fetch('data/perimetral/estruturas.json').then((r) => { if (!r.ok) throw new Error('est'); return r.json(); })));
        for (const s of (E.estruturas || [])) {
          const hw = (s.largura || 13) / 2;
          const pts = s.pts || [];
          for (const p of pts) put(p[0], p[1], hw);
        }
      }
    } catch (e) { /* sem viadutos */ }
    pistaGrid = grid;
    if (window.__DECOD__) window.__DECOD__.manda({ tipo: 'cfg', modelos: workerModelos(), pista: [...grid.keys()], pistaCell });
  }
  function workerModelos() { return pack ? pack.meta.models.map((m) => ({ tl: m.tl ? 1 : 0, w: m.w, h: m.h, d: m.d, v0: m.v0, vn: m.vn })) : []; }
  let workerPronto = false;
  function onPista(x, y) {
    if (!pistaGrid) return false;
    return pistaGrid.has(Math.floor(x / pistaCell) + ',' + Math.floor(y / pistaCell));
  }

  let ultZ16 = '';
  function chaveZ16(st) { return [...st].sort().join('|'); }
  function tilesZ16() {
    const out = new Set();
    try {
      const sc = map.style.sourceCaches.municipal;
      for (const id of sc.getRenderableIds()) {
        const t = sc._tiles[id].tileID;
        if (t.overscaledZ < ZT || t.canonical.z !== 15) continue;
        out.add(t.canonical.x + ',' + t.canonical.y);
      }
    } catch (e) { return null; }
    return out;
  }
  function wantedCells(raio) {
    const c = foco(), R = raio || R_CEL_M;
    const dLat = R / 111320, dLon = R / (111320 * Math.cos(c.lat * Math.PI / 180));
    const out = [];
    for (let x = Math.floor((c.lng - dLon) * 100); x <= Math.floor((c.lng + dLon) * 100); x++)
      for (let y = Math.floor((c.lat - dLat) * 100); y <= Math.floor((c.lat + dLat) * 100); y++) {
        const k = x + ',' + y;
        if (!idx.set.has(k)) continue;
        const cx = (x + 0.5) / 100, cy = (y + 0.5) / 100;
        const d = Math.hypot((cx - c.lng) * 111320 * Math.cos(c.lat * Math.PI / 180), (cy - c.lat) * 111320);
        out.push([d, k]);
      }
    out.sort((a, b) => a[0] - b[0]);
    return out.slice(0, raio ? 80 : MAX_CEL).map((v) => v[1]);
  }

  async function update() {
    const voo = vooAtivo();
    if (!map || (!voo && map.getZoom() < ZT - 0.6)) return;
    const t0 = performance.now();
    const ver = ++buildVer;
    if (!packP) packP = loadPack().then(() => { layer = makeLayer(); map.addLayer(layer, beforeId()); });
    await packP;
    const fc = foco();
    const keys = wantedCells();
    if (voo) {
      // voo: não espera a rede. Monta com o que já está em cache e refaz quando chegar o resto;
      // e já puxa o anel seguinte (pré-carga) para o avião não "ver" célula vazia.
      const falta = keys.filter((k) => !cache.has(k));
      if (falta.length) Promise.all(falta.map(loadCell)).then(() => { sujo = true; });
      wantedCells(R_PRE_M).forEach((k) => { if (!cache.has(k) && !pending.has(k)) loadCell(k); });
    } else {
      await Promise.all(keys.map(loadCell));
    }
    if (ver !== buildVer) return;
    ultFoco = [fc.lng, fc.lat];
    // centro em coordenadas locais (mesma âncora do gerador)
    const c = window.maplibregl.MercatorCoordinate.fromLngLat(fc);
    const a = window.maplibregl.MercatorCoordinate.fromLngLat(pack.anchor);
    const u = a.meterInMercatorCoordinateUnits();
    const cx = (c.x - a.x) / u, cy = -(c.y - a.y) / u;
    const models = pack.meta.models, nM = models.length;
    const D = window.__DECOD__;
    if (D) {
      // montagem no worker: a thread principal só recebe o buffer pronto (menos engasgo no voo)
      if (!workerPronto) { D.manda({ tipo: 'cfg', modelos: workerModelos(), pista: pistaGrid ? [...pistaGrid.keys()] : null, pistaCell }); workerPronto = true; }
      const z16w = voo ? null : (tilesZ16() || new Set());
      if (z16w) ultZ16 = chaveZ16(z16w);
      const r = await D.pede({ tipo: 'monta', cx, cy, rCel: R_CEL_M, rDet: R_DET_M, maxDet: MAX_DET, keys: keys.filter((k) => cache.get(k)),
        z16: z16w ? [...z16w] : null, ax: a.x, ay: a.y, a2: 32768 * u });
      if (ver !== buildVer) return;
      const list = r.list.map((g) => (g.box === 'caixa' ? { box: true, first: pack.geom.boxStart, count: pack.geom.nBox, inst0: g.inst0, instN: g.instN }
        : g.box === 'casa' ? { box: true, first: pack.geom.casaStart, count: pack.geom.nCasa, inst0: g.inst0, instN: g.instN } : g));
      layer.setInstances(r.inst, list);
      S.celulas = keys.length; S.detalhados = r.det; S.caixas = r.far; S.ms = Math.round(performance.now() - t0); S.worker = true;
      return;
    }
    const per = Array.from({ length: nM + 1 }, () => []);
    // Fora do voo, o bloco antigo some só nos tiles desenhados em zoom >= 16 (o filtro usa o zoom do tile).
    // Longe, com a câmera inclinada, os tiles vêm em z12-15 e o bloco continua lá: desenhar a caixa do
    // modelo por cima duplicava o prédio. Aqui só entra modelo/caixa onde o tile do lugar está em z >= 16.
    const z16 = voo ? null : (tilesZ16() || new Set());
    if (z16) ultZ16 = chaveZ16(z16);
    const a2 = 32768 * u;   // metros locais -> índice de tile z15 (coordenada mercator * 2^15)
    const far = [];
    let total = 0;
    for (const k of keys) {
      const buf = cache.get(k); if (!buf) continue;
      const dv = new DataView(buf), n = buf.byteLength / 20;
      for (let i = 0; i < n; i++) {
        const o = i * 20, x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true);
        if (onPista(x, y)) continue;
        const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (d2 > R_CEL_M * R_CEL_M) continue;
        if (z16 && !z16.has(Math.floor(a.x * 32768 + x * a2) + ',' + Math.floor(a.y * 32768 - y * a2))) continue;
        total++;
        const rec = [o, dv, d2];
        if (d2 < R_DET_M * R_DET_M) per[dv.getUint16(o + 16, true)].push(rec); else far.push(rec);
      }
    }
    // limite de detalhados: os mais distantes viram caixa
    let det = per.reduce((s, l) => s + l.length, 0);
    if (det > MAX_DET) {
      const all = []; per.forEach((l) => l.forEach((r) => all.push(r[2])));
      all.sort((p, q) => p - q); const lim = all[MAX_DET];
      per.forEach((l, mi) => { per[mi] = l.filter((r) => { if (r[2] >= lim) { far.push(r); return false; } return true; }); });
      det = MAX_DET;
    }
    const inst = new Float32Array(total * 10);
    const list = []; let w = 0;
    const put = (r, box) => {
      const [o, dv] = r;
      const ang = dv.getInt16(o + 8, true) / 10000;
      let sx = dv.getUint16(o + 10, true) / 1000, sy = dv.getUint16(o + 12, true) / 1000, sz = dv.getUint16(o + 14, true) / 1000;
      const mi = dv.getUint16(o + 16, true), vi = dv.getUint8(o + 18), lit = dv.getUint8(o + 19);
      if (box) { const m = models[mi]; sx *= m.w; sy *= m.h * 0.92; sz *= m.d * 0.9; }
      const b = w * 10;
      inst[b] = dv.getFloat32(o, true); inst[b + 1] = dv.getFloat32(o + 4, true); inst[b + 2] = Math.cos(ang); inst[b + 3] = Math.sin(ang);
      inst[b + 4] = sx; inst[b + 5] = sy; inst[b + 6] = sz; inst[b + 7] = mi * 3 + vi; inst[b + 8] = lit; inst[b + 9] = 0;
      w++;
    };
    per.forEach((l, mi) => {
      if (!l.length) return;
      const s = w; l.forEach((r) => put(r, false));
      list.push({ first: models[mi].v0, count: models[mi].vn, inst0: s, instN: w - s });
    });
    if (far.length) {
      const casas = [], caixas = [];
      for (const r of far) (models[r[1].getUint16(r[0] + 16, true)].tl ? casas : caixas).push(r);
      if (caixas.length) { const s = w; caixas.forEach((r) => put(r, true)); list.push({ box: true, first: pack.geom.boxStart, count: pack.geom.nBox, inst0: s, instN: w - s }); }
      if (casas.length) { const s = w; casas.forEach((r) => put(r, true)); list.push({ box: true, first: pack.geom.casaStart, count: pack.geom.nCasa, inst0: s, instN: w - s }); }
    }
    layer.setInstances(inst.subarray(0, w * 10), list);
    S.celulas = keys.length; S.detalhados = det; S.caixas = far.length; S.ms = Math.round(performance.now() - t0);
  }
  function beforeId() { return map.getLayer('veg-trees') ? 'veg-trees' : undefined; }
  /* Relógio do voo: o 'moveend' do debounce quase nunca dispara com a câmera sempre em movimento
     (cada quadro reinicia os 180 ms). Aqui o avião manda: a cada 250 ms, se andou mais de 60 m
     (ou chegou célula nova), refaz as instâncias. Um de cada vez, sem empilhar. */
  function tickVoo() {
    const v = vooAtivo();
    if (v !== emVoo) {
      emVoo = v;
      if (ruleOn) aplicaFiltros(v);
      sujo = true;
      if (!v) schedule();
    }
    if (!v || ocupado || !idx) return;
    const f = foco();
    const mexeu = !ultFoco || Math.hypot((f.lng - ultFoco[0]) * 111320 * Math.cos(f.lat * Math.PI / 180), (f.lat - ultFoco[1]) * 110574) > VOO_MOVE_M;
    if (!mexeu && !sujo) return;
    sujo = false; ocupado = true;
    update().catch((e) => { S.erro = String(e); console.warn('modelos-3d', e); }).finally(() => { ocupado = false; });
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(() => update().catch((e) => { S.erro = String(e); console.warn('modelos-3d', e); }), 180); }

  async function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && s.map.getLayer('footprints-walls'))) { setTimeout(boot, 150); return; }
    if (map) return;
    map = s.map;
    try {
      const r = await fetch(BASE + 'indice.json'); idx = await r.json(); idx.set = new Set(idx.celulas);
    } catch (e) { S.erro = 'sem índice'; console.warn('modelos-3d', e); return; }
    loadPistaMask(idx.anchor).catch((e) => console.warn('modelos-3d pista', e)).then(schedule);
    map.on('moveend', schedule);
    // tiles z16 que terminaram de carregar depois do moveend: refaz só se o conjunto mudou
    // (não dá para esperar o 'idle': céu/água/pássaros redesenham sempre e o mapa nunca fica ocioso)
    setInterval(() => { if (!document.hidden && !vooAtivo() && map.getZoom() >= ZT - 0.6 && pack) { const z = tilesZ16(); if (z && chaveZ16(z) !== ultZ16) schedule(); } }, 700);
    setInterval(tickVoo, VOO_TICK_MS);
    schedule();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
