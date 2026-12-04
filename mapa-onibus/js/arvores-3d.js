/* Árvores 3D com profundidade de verdade (camada custom do MapLibre).
   Antes: a camada de símbolos "veg-trees" desenhava as árvores como adesivos por cima de TUDO
   (símbolo não usa o buffer de profundidade), então a copa aparecia na frente de prédios,
   passava por cima de fachadas e boiava no céu. Agora cada árvore é um cartaz vertical no espaço 3D,
   testado contra o depth buffer dos prédios (fill-extrusion e modelos 3D): fica atrás do prédio
   quando está atrás, e na frente quando está na frente.
   - Mesmos dados (fonte "vegetation"), mesmos sprites (retro-tree-N), mesmo filtro civico (within).
   - Uma chamada instanciada (16 bytes por árvore). Sem tarefa por quadro além do desenho.
   - A camada de símbolos "veg-trees" continua no estilo (âncora de ordem, filtros do civic e opacidade
     da noite), só não é mais desenhada: o zoom dela vai para 24 e o worker nem monta os símbolos.
   - Respeita o liga/desliga do modo (visibilidade de "veg-trees"), que o voo também usa. */
(function () {
  'use strict';
  const ID = 'arvores-3d';
  const ALTURA_M = 15;               // altura média de uma árvore (x escala do dado, ~0,85 a 1,3): parecida com o tamanho que o adesivo tinha em zoom 17
  const COLS = 8, CW = 96, CH = 128; // célula do atlas = tamanho do sprite (48x64 @2x)
  const ANCORA = [-54.55, -25.52];   // origem local (precisão de float32)
  const DEG = Math.PI / 180;
  const S = { arvores: 0, ms: 0, atlas: 0, civic: 0 };
  window.__ARVORES3D__ = S;
  let map = null;

  /* ---- filtro civico: pontos dentro de polígonos "within" do filtro de veg-trees ---- */
  function achaWithin(f, out) {
    if (!Array.isArray(f)) return;
    if (f[0] === 'within' && f[1] && f[1].coordinates) {
      const c = f[1].type === 'Polygon' ? [f[1].coordinates] : f[1].coordinates;
      c.forEach((poly) => out.push(poly));
      return;
    }
    f.forEach((x) => achaWithin(x, out));
  }
  function dentroDoAnel(x, y, ring) {
    let d = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) d = !d;
    }
    return d;
  }
  function criaExclusao() {
    const polys = [];
    try { achaWithin(map.getFilter('veg-trees'), polys); } catch (e) { /* sem filtro */ }
    const box = polys.map((p) => {
      let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
      p[0].forEach((q) => { if (q[0] < a) a = q[0]; if (q[0] > c) c = q[0]; if (q[1] < b) b = q[1]; if (q[1] > d) d = q[1]; });
      return [a, b, c, d];
    });
    S.civic = polys.length;
    return (x, y) => {
      for (let i = 0; i < polys.length; i++) {
        const b = box[i];
        if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
        if (dentroDoAnel(x, y, polys[i][0]) && !polys[i].slice(1).some((r) => dentroDoAnel(x, y, r))) return true;
      }
      return false;
    };
  }

  function camada() {
    let gl, prog1, prog2, vao, bufQ, bufI, tex, origem = null;
    let dadosRef = null, nInst = 0, nomes = [], atlasN = -1, ultimaTentativa = 0, filtroTxt = null, ultimoFiltro = 0, rows = 3;
    const loc1 = {}, loc2 = {};

    const VS = 'attribute vec2 a_q;attribute vec4 a_i;uniform mat4 u_matrix;uniform vec2 u_dir;uniform float u_rows;varying vec2 v_uv;' +
      'void main(){float h=a_i.z,w=h*0.75;vec3 p=vec3(a_i.x+u_dir.x*a_q.x*w,a_i.y+u_dir.y*a_q.x*w,a_q.y*h);' +
      'vec2 l=vec2(a_q.x+0.5,1.0-a_q.y);l=mix(vec2(0.5/' + CW + '.0,0.5/' + CH + '.0),vec2(1.0-0.5/' + CW + '.0,1.0-0.5/' + CH + '.0),l);' +
      'float c=mod(a_i.w,' + COLS + '.0),r=floor(a_i.w/' + COLS + '.0);v_uv=vec2(c+l.x,r+l.y)/vec2(' + COLS + '.0,u_rows);' +
      'gl_Position=u_matrix*vec4(p,1.0);}';
    // passo 1: miolo opaco, escreve profundidade. passo 2: borda suave, mistura sem escrever profundidade.
    const FS1 = 'precision mediump float;varying vec2 v_uv;uniform sampler2D u_tex;uniform float u_luz;' +
      'void main(){vec4 c=texture2D(u_tex,v_uv);if(c.a<0.8)discard;gl_FragColor=vec4(c.rgb/c.a*u_luz,1.0);}';
    const FS2 = 'precision mediump float;varying vec2 v_uv;uniform sampler2D u_tex;uniform float u_luz;' +
      'void main(){vec4 c=texture2D(u_tex,v_uv);if(c.a>=0.8||c.a<0.03)discard;gl_FragColor=vec4(c.rgb*u_luz,c.a);}';

    function programa(fs, loc) {
      const sh = (t, src) => { const o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      gl.bindAttribLocation(p, 0, 'a_q'); gl.bindAttribLocation(p, 1, 'a_i');
      gl.linkProgram(p);
      ['u_matrix', 'u_dir', 'u_rows', 'u_tex', 'u_luz'].forEach((k) => { loc[k] = gl.getUniformLocation(p, k); });
      return p;
    }

    function montaAtlas() {
      const achados = [];
      for (let i = 0; i < 64; i++) { const nm = 'retro-tree-' + i; if (map.style.getImage(nm)) achados.push(nm); }
      if (!achados.length) return false;
      nomes = achados; rows = Math.ceil(nomes.length / COLS);
      const W = COLS * CW, px = new Uint8Array(W * rows * CH * 4);
      nomes.forEach((nm, i) => {
        const d = map.style.getImage(nm).data, cx = (i % COLS) * CW, cy = Math.floor(i / COLS) * CH, w = Math.min(CW, d.width), h = Math.min(CH, d.height);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const a = (y * d.width + x) * 4, b = ((cy + y) * W + cx + x) * 4, al = d.data[a + 3] / 255;
          px[b] = d.data[a] * al; px[b + 1] = d.data[a + 1] * al; px[b + 2] = d.data[a + 2] * al; px[b + 3] = d.data[a + 3];   // pré-multiplicado
        }
      });
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, rows * CH, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.generateMipmap(gl.TEXTURE_2D);   // as células (96x128) alinham até o nível 5: sem vazar entre sprites
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      atlasN = nomes.length; S.atlas = atlasN;
      return true;
    }

    function reconstroi(d) {
      const t0 = performance.now();
      const excl = criaExclusao();
      const idxOf = {}; nomes.forEach((n, i) => { idxOf[n] = i; });
      const mc0 = window.maplibregl.MercatorCoordinate.fromLngLat(ANCORA, 0), u = mc0.meterInMercatorCoordinateUnits();
      origem = mc0;
      const fs = (d && d.features) || [], tmp = new Float32Array(fs.length * 4);
      let n = 0;
      const MC = window.maplibregl.MercatorCoordinate;
      for (const f of fs) {
        const p = f.properties; if (!p || p.kind !== 'tree' || !f.geometry) continue;
        const k = idxOf[p.icon]; if (k === undefined) continue;
        const c = f.geometry.coordinates; if (excl(c[0], c[1])) continue;
        const m = MC.fromLngLat([c[0], c[1]], 0), b = n * 4;
        tmp[b] = (m.x - origem.x) / u; tmp[b + 1] = (m.y - origem.y) / u; tmp[b + 2] = ALTURA_M * (p.scale || 1); tmp[b + 3] = k;
        n++;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, bufI); gl.bufferData(gl.ARRAY_BUFFER, tmp.subarray(0, n * 4), gl.DYNAMIC_DRAW);
      nInst = n; S.arvores = n; S.ms = Math.round((performance.now() - t0) * 10) / 10;
    }

    function atualizaFiltro() {
      // refaz se o filtro civico mudou (o civic.js aplica depois que o mapa abre)
      const agora = performance.now(); if (agora - ultimoFiltro < 1500) return;
      ultimoFiltro = agora;
      let txt = ''; try { txt = JSON.stringify(map.getFilter('veg-trees')); } catch (e) { /* ignora */ }
      if (filtroTxt !== null && txt !== filtroTxt) dadosRef = null;
      filtroTxt = txt;
    }

    return {
      id: ID, type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        gl = g;
        prog1 = programa(FS1, loc1); prog2 = programa(FS2, loc2);
        vao = gl.createVertexArray(); gl.bindVertexArray(vao);
        bufQ = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufQ);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-.5, 0, .5, 0, .5, 1, -.5, 0, .5, 1, -.5, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0); gl.vertexAttribDivisor(0, 0);
        bufI = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufI);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(1, 1);
        gl.bindVertexArray(null);
        tex = gl.createTexture();
      },
      render(g, matrix) {
        if (map.getLayoutProperty('veg-trees', 'visibility') === 'none') return;
        const v = map.getSource('vegetation'); const d = v && v._data;
        if (!d || !d.features || !d.features.length) return;
        const agora = performance.now();
        if (atlasN < 0 && agora - ultimaTentativa > 700) { ultimaTentativa = agora; if (montaAtlas()) dadosRef = null; }
        if (atlasN < 0) { map.triggerRepaint(); return; }
        atualizaFiltro();
        if (d !== dadosRef) { dadosRef = d; reconstroi(d); }
        if (!nInst) return;
        const u = origem.meterInMercatorCoordinateUnits(), P = new Float32Array(16);
        for (let r = 0; r < 4; r++) { P[r] = matrix[r] * u; P[4 + r] = matrix[4 + r] * u; P[8 + r] = matrix[8 + r] * u; P[12 + r] = matrix[r] * origem.x + matrix[4 + r] * origem.y + matrix[12 + r]; }
        const b = map.getBearing() * DEG, n = window.__FOZ_NIGHT__, fase = n && typeof n.phase === 'number' ? Math.max(0, Math.min(1, n.phase)) : 0;
        gl.bindVertexArray(vao);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
        const uni = (p, L) => { gl.useProgram(p); gl.uniformMatrix4fv(L.u_matrix, false, P); gl.uniform2f(L.u_dir, Math.cos(b), Math.sin(b)); gl.uniform1f(L.u_rows, rows); gl.uniform1i(L.u_tex, 0); gl.uniform1f(L.u_luz, 1 - 0.5 * fase); };
        gl.disable(gl.BLEND); gl.depthMask(true); uni(prog1, loc1);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, nInst);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); uni(prog2, loc2);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, nInst);
        gl.depthMask(true); gl.disable(gl.BLEND);
        gl.bindVertexArray(null);
      },
      onRemove() { gl.deleteBuffer(bufQ); gl.deleteBuffer(bufI); gl.deleteTexture(tex); gl.deleteProgram(prog1); gl.deleteProgram(prog2); gl.deleteVertexArray(vao); },
      refazer() { dadosRef = null; filtroTxt = null; }
    };
  }

  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && s.map.getLayer('veg-trees') && window.maplibregl)) { setTimeout(boot, 200); return; }
    if (map) return;
    map = s.map;
    try {
      const c = camada();
      map.addLayer(c, 'veg-trees');
      // a camada de símbolos deixa de ser desenhada (zoom fora do alcance: o worker nem monta os símbolos)
      map.setLayerZoomRange('veg-trees', 24, 24);
      S.camada = c;
    } catch (e) { console.warn('arvores-3d', e); map = null; }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
