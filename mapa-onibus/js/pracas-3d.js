/* Praças: bancos, postes (com luz no chão à noite), canteiros floridos, fonte, parquinho, lixeiras e caminhos.
   Os objetos são desenhados em código (low-poly, cores chapadas no estilo do mapa): nenhum arquivo de modelo,
   nenhuma licença de terceiros. Posições: data/pracas/itens.bin.gz (~19 KB, gerado por data/gen_pracas.py),
   caminhos: data/pracas/caminhos.json.gz (~2 KB). Só baixa a partir do zoom 15,3. Uma chamada de desenho por tipo.
   Para desligar: ?pracas=0 na URL. */
(function () {
  'use strict';
  if (/[?&]pracas=0\b/.test(location.search)) return;
  const BASE = 'data/pracas/', Z_LOAD = 15.3, Z_DRAW = 15.6, ID = 'pracas-3d';
  const S = { itens: 0, erro: null }; window.__PRACAS3D__ = S;
  let map = null, pedido = false;

  /* ---------- malhas (metros; x = ao longo, y = para frente, z = para cima) ---------- */
  function Malha() { this.v = []; }
  Malha.prototype.tri = function (a, b, c, col, e) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) this.v.push(p[0], p[1], p[2], nx, ny, nz, col[0], col[1], col[2], e || 0);
  };
  Malha.prototype.quad = function (a, b, c, d, col, e) { this.tri(a, b, c, col, e); this.tri(a, c, d, col, e); };
  Malha.prototype.caixa = function (cx, cy, z0, sx, sy, sz, col, e) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z1 = z0 + sz;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col, e);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col, e);
    this.quad([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], col, e);
    this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], col, e);
    this.quad([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], col, e);
  };
  Malha.prototype.cilindro = function (cx, cy, z0, z1, r, seg, col, tampa, e) {
    for (let i = 0; i < seg; i++) {
      const a = i / seg * Math.PI * 2, b = (i + 1) / seg * Math.PI * 2;
      const p = [cx + Math.cos(a) * r, cy + Math.sin(a) * r], q = [cx + Math.cos(b) * r, cy + Math.sin(b) * r];
      this.quad([p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1], col, e);
      if (tampa) this.tri([cx, cy, z1], [p[0], p[1], z1], [q[0], q[1], z1], tampa, e);
    }
  };
  Malha.prototype.barra = function (a, b, r, col) {   // barra fina entre dois pontos (caixa alongada)
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1;
    const d = [dx / L, dy / L, dz / L]; let s = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    let p = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]]; const lp = Math.hypot(...p); p = p.map((v) => v / lp * r);
    const q = [d[1] * p[2] - d[2] * p[1], d[2] * p[0] - d[0] * p[2], d[0] * p[1] - d[1] * p[0]];
    const c = (o, k) => [o[0] + p[0] * k[0] + q[0] * k[1], o[1] + p[1] * k[0] + q[1] * k[1], o[2] + p[2] * k[0] + q[2] * k[1]];
    const K = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) { const k0 = K[i], k1 = K[(i + 1) % 4]; this.quad(c(a, k0), c(a, k1), c(b, k1), c(b, k0), col); }
  };
  const C = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  const MAD = C('#8a5a32'), CONC = C('#bdb8ae'), FERRO = C('#3b4744'), TERRA = C('#5a4030'), FOLHA = C('#3f7a3a');
  function malhas() {
    const m = [];
    // 0 banco de praça: assento e encosto de ripas, pés de concreto
    let b = new Malha();
    b.caixa(-0.75, 0, 0, 0.12, 0.42, 0.42, CONC); b.caixa(0.75, 0, 0, 0.12, 0.42, 0.42, CONC);
    for (let i = 0; i < 3; i++) b.caixa(0, -0.15 + i * 0.15, 0.42, 1.8, 0.11, 0.05, MAD);
    b.caixa(0, -0.24, 0.5, 1.8, 0.05, 0.12, MAD); b.caixa(0, -0.24, 0.68, 1.8, 0.05, 0.12, MAD);
    m.push(b);
    // 1 poste: haste escura, braço e luminária (emissiva à noite)
    b = new Malha();
    b.cilindro(0, 0, 0, 0.35, 0.16, 6, CONC, CONC); b.cilindro(0, 0, 0.35, 4.3, 0.07, 6, FERRO);
    b.caixa(0.35, 0, 4.25, 0.8, 0.08, 0.06, FERRO); b.caixa(0.7, 0, 4.0, 0.36, 0.36, 0.26, C('#fff2c4'), 1);
    m.push(b);
    // 2 canteiro redondo com flores
    b = new Malha();
    b.cilindro(0, 0, 0, 0.38, 1.6, 12, CONC, null); b.cilindro(0, 0, 0.3, 0.33, 1.52, 12, TERRA, TERRA);
    const FL = [C('#d8434b'), C('#f2c53d'), C('#e889b8'), C('#f4f1ea'), C('#9b59c9')];
    for (let i = 0; i < 14; i++) { const a = i * 2.4, r = 0.25 + (i * 0.37) % 1.1; b.caixa(Math.cos(a) * r, Math.sin(a) * r, 0.33, 0.32, 0.32, 0.22, i % 3 ? FL[i % 5] : FOLHA); }
    b.caixa(0, 0, 0.33, 0.5, 0.5, 0.55, FOLHA);
    m.push(b);
    // 3 fonte: tanque, água, coluna e taça
    b = new Malha();
    b.cilindro(0, 0, 0, 0.55, 3.0, 16, CONC, null); b.cilindro(0, 0, 0, 0.55, 2.78, 16, CONC, null);
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, c = (i + 1) / 16 * Math.PI * 2; b.quad([Math.cos(a) * 2.78, Math.sin(a) * 2.78, 0.55], [Math.cos(c) * 2.78, Math.sin(c) * 2.78, 0.55], [Math.cos(c) * 3, Math.sin(c) * 3, 0.55], [Math.cos(a) * 3, Math.sin(a) * 3, 0.55], CONC); }
    b.cilindro(0, 0, 0, 0.42, 2.78, 16, C('#5fa8c8'), C('#6fb8d6'));
    b.cilindro(0, 0, 0.42, 1.5, 0.28, 8, CONC, CONC); b.cilindro(0, 0, 1.5, 1.75, 0.95, 12, CONC, C('#7cc4e0'));
    b.cilindro(0, 0, 1.75, 2.2, 0.08, 6, C('#cfeaf5'), C('#e8f6fb'));
    m.push(b);
    // 4 parquinho: areia, balanço (A + travessa + 2 assentos), escorregador
    b = new Malha();
    b.caixa(0, 0, 0, 8, 7, 0.06, C('#d9c08a'));
    const RED = C('#c8463c'), YEL = C('#e7b93a'), BLU = C('#3d76b8');
    for (const x of [-1.8, 1.8]) { b.barra([x, -1, 0.06], [x, 0, 2.4], 0.06, RED); b.barra([x, 1, 0.06], [x, 0, 2.4], 0.06, RED); }
    b.barra([-1.8, 0, 2.4], [1.8, 0, 2.4], 0.06, YEL);
    for (const x of [-0.8, 0.8]) { b.barra([x - 0.2, 0, 2.4], [x - 0.2, 0, 0.55], 0.015, FERRO); b.barra([x + 0.2, 0, 2.4], [x + 0.2, 0, 0.55], 0.015, FERRO); b.caixa(x, 0, 0.5, 0.5, 0.22, 0.05, BLU); }
    b.caixa(-1.8, 2.6, 0.06, 0.1, 0.1, 1.6, BLU); b.caixa(-1.0, 2.6, 0.06, 0.1, 0.1, 1.6, BLU); b.caixa(-1.4, 2.6, 1.6, 0.9, 0.9, 0.08, YEL);
    b.quad([-1.0, 2.3, 1.66], [-1.0, 2.9, 1.66], [1.9, 2.9, 0.2], [1.9, 2.3, 0.2], RED);
    m.push(b);
    // 5 lixeira
    b = new Malha(); b.cilindro(0, 0, 0, 0.8, 0.24, 8, C('#2f7a4a'), C('#264f36')); b.barra([0, 0, 0], [0, 0, 0.2], 0.04, FERRO);
    m.push(b);
    return m;
  }

  const VS = 'precision highp float;attribute vec3 a_p;attribute vec3 a_n;attribute vec3 a_c;attribute float a_e;attribute vec4 a_i;' +
    'uniform mat4 u_m;varying vec3 v_c;varying float v_l;varying float v_e;' +
    'void main(){vec2 r=vec2(a_i.z,a_i.w);vec2 e=vec2(a_p.x*r.x-a_p.y*r.y,a_p.x*r.y+a_p.y*r.x);' +
    'vec2 n=vec2(a_n.x*r.x-a_n.y*r.y,a_n.x*r.y+a_n.y*r.x);vec3 N=normalize(vec3(n,a_n.z));' +
    'v_l=0.62+0.42*max(dot(N,normalize(vec3(-0.45,0.55,0.9))),0.0);v_c=a_c;v_e=a_e;' +
    'gl_Position=u_m*vec4(a_i.x+e.x,a_i.y-e.y,a_p.z,1.0);}';
  const FS = 'precision mediump float;varying vec3 v_c;varying float v_l;varying float v_e;uniform float u_n;' +
    'void main(){vec3 d=v_c*v_l;vec3 c=mix(d,d*vec3(0.34,0.37,0.5),u_n);if(v_e>0.5)c=mix(c,vec3(1.0,0.9,0.62)*1.15,u_n);gl_FragColor=vec4(c,1.0);}';
  // luz no chão dos postes à noite (disco suave, aditivo)
  const VSG = 'precision highp float;attribute vec2 a_q;attribute vec4 a_i;uniform mat4 u_m;varying vec2 v_q;' +
    'void main(){v_q=a_q;vec2 o=vec2(0.7*a_i.z,-0.7*a_i.w);gl_Position=u_m*vec4(a_i.x+o.x+a_q.x*7.0,a_i.y+o.y+a_q.y*7.0,0.06,1.0);}';
  const FSG = 'precision mediump float;varying vec2 v_q;uniform float u_n;void main(){float d=length(v_q);if(d>1.0)discard;' +
    'float a=(1.0-smoothstep(0.0,1.0,d));a*=a*0.55*u_n;gl_FragColor=vec4(vec3(1.0,0.82,0.5)*a,a*0.25);}';

  function camada(itens) {
    let gl, prog, progG, vbo, ibo, qbo, origem, u; const L = {}, LG = {}; let grupos = [];
    return {
      id: ID, type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        gl = g;
        if (!gl.drawArraysInstanced) { S.erro = 'sem WebGL2'; return; }
        const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
        const pr = (vs, fs, locs, uns) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)); const o = {}; locs.forEach((k) => { o[k] = gl.getAttribLocation(p, k); }); uns.forEach((k) => { o[k] = gl.getUniformLocation(p, k); }); return [p, o]; };
        let o; [prog, o] = pr(VS, FS, ['a_p', 'a_n', 'a_c', 'a_e', 'a_i'], ['u_m', 'u_n']); Object.assign(L, o);
        [progG, o] = pr(VSG, FSG, ['a_q', 'a_i'], ['u_m', 'u_n']); Object.assign(LG, o);
        const ms = malhas(); let tot = 0; const first = [];
        ms.forEach((x) => { first.push(tot); tot += x.v.length / 10; });
        const vd = new Float32Array(tot * 10); ms.forEach((x, i) => vd.set(x.v, first[i] * 10));
        vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, vd, gl.STATIC_DRAW);
        origem = window.maplibregl.MercatorCoordinate.fromLngLat([-54.58, -25.53]); u = origem.meterInMercatorCoordinateUnits();
        const MC = window.maplibregl.MercatorCoordinate, porTipo = ms.map(() => []);
        for (const it of itens) { const p = MC.fromLngLat([it[0], it[1]]); if (porTipo[it[2]]) porTipo[it[2]].push((p.x - origem.x) / u, (p.y - origem.y) / u, Math.cos(it[3]), Math.sin(it[3])); }
        const id = []; grupos = [];
        porTipo.forEach((arr, t) => { grupos.push({ t, first: first[t], count: ms[t].v.length / 10, i0: id.length / 4, n: arr.length / 4 }); for (const v of arr) id.push(v); });
        ibo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ibo); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(id), gl.STATIC_DRAW);
        qbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qbo); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
      },
      render(g, matrix) {
        if (map.getZoom() < Z_DRAW || !grupos.length) return;
        const P = new Float32Array(16);
        for (let r = 0; r < 4; r++) { P[r] = matrix[r] * u; P[4 + r] = matrix[4 + r] * u; P[8 + r] = matrix[8 + r] * u; P[12 + r] = matrix[r] * origem.x + matrix[4 + r] * origem.y + matrix[12 + r]; }
        const nf = window.__FOZ_NIGHT__, fase = nf && typeof nf.phase === 'number' ? Math.max(0, Math.min(1, nf.phase)) : 0;
        if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) gl.bindVertexArray(null);
        const div = (l, d) => gl.vertexAttribDivisor ? gl.vertexAttribDivisor(l, d) : null;
        gl.useProgram(prog); gl.uniformMatrix4fv(L.u_m, false, P); gl.uniform1f(L.u_n, fase);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        [['a_p', 3, 0], ['a_n', 3, 12], ['a_c', 3, 24], ['a_e', 1, 36]].forEach(([k, n, o]) => { gl.enableVertexAttribArray(L[k]); gl.vertexAttribPointer(L[k], n, gl.FLOAT, false, 40, o); div(L[k], 0); });
        gl.bindBuffer(gl.ARRAY_BUFFER, ibo); gl.enableVertexAttribArray(L.a_i); div(L.a_i, 1);
        for (const gr of grupos) { if (!gr.n) continue; gl.vertexAttribPointer(L.a_i, 4, gl.FLOAT, false, 16, gr.i0 * 16); gl.drawArraysInstanced(gl.TRIANGLES, gr.first, gr.count, gr.n); }
        div(L.a_i, 0); ['a_p', 'a_n', 'a_c', 'a_e', 'a_i'].forEach((k) => gl.disableVertexAttribArray(L[k]));
        const pg = grupos[1];
        if (fase > 0.05 && pg && pg.n) {
          gl.useProgram(progG); gl.uniformMatrix4fv(LG.u_m, false, P); gl.uniform1f(LG.u_n, fase);
          gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
          gl.bindBuffer(gl.ARRAY_BUFFER, qbo); gl.enableVertexAttribArray(LG.a_q); gl.vertexAttribPointer(LG.a_q, 2, gl.FLOAT, false, 8, 0); div(LG.a_q, 0);
          gl.bindBuffer(gl.ARRAY_BUFFER, ibo); gl.enableVertexAttribArray(LG.a_i); gl.vertexAttribPointer(LG.a_i, 4, gl.FLOAT, false, 16, pg.i0 * 16); div(LG.a_i, 1);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, pg.n);
          div(LG.a_i, 0); gl.disableVertexAttribArray(LG.a_i); gl.disableVertexAttribArray(LG.a_q);
          gl.depthMask(true); gl.disable(gl.BLEND);
        }
      },
      onRemove() { if (gl) { gl.deleteBuffer(vbo); gl.deleteBuffer(ibo); gl.deleteBuffer(qbo); gl.deleteProgram(prog); gl.deleteProgram(progG); } }
    };
  }

  async function gz(url) {
    const r = await fetch(url); if (!r.ok) throw new Error('pracas ' + url + ' ' + r.status);
    return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  async function carrega() {
    pedido = true;
    try {
      const [buf, cam] = await Promise.all([gz(BASE + 'itens.bin.gz?v=pracas-v2'), gz(BASE + 'caminhos.json.gz?v=pracas-v2').then((b) => JSON.parse(new TextDecoder().decode(b)))]);
      const dv = new DataView(buf), n = dv.getUint32(0, true), itens = [];
      for (let i = 0; i < n; i++) { const o = 4 + i * 10; itens.push([dv.getInt32(o, true) / 1e6, dv.getInt32(o + 4, true) / 1e6, dv.getUint8(o + 8), dv.getUint8(o + 9) / 256 * Math.PI * 2]); }
      const antes = map.getLayer('footprints-flat') ? 'footprints-flat' : undefined;
      map.addSource('praca-caminhos', { type: 'geojson', data: cam });
      map.addLayer({ id: 'praca-caminhos', type: 'line', source: 'praca-caminhos', minzoom: 15, layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ddd2bb', 'line-opacity': 0.95, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 15, 0.7, 18, 5.2, 21, 42] } }, antes);
      map.addLayer(camada(itens), map.getLayer('veg-trees') ? 'veg-trees' : undefined);
      S.itens = n;
    } catch (e) { pedido = false; S.erro = String(e); console.warn('pracas-3d', e); }
  }
  function olha() { if (!pedido && map.getZoom() >= Z_LOAD) carrega(); }
  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && window.maplibregl)) { setTimeout(boot, 250); return; }
    if (map) return;
    map = s.map; map.on('moveend', olha); olha();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
