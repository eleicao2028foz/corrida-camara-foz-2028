/* Mercados 3D: lojas das redes de supermercado de Foz (Muffato, Superdia, Ítalo, Max, Atacadão, Assaí,
   Consalter, Portí...) e mercados de bairro, nos endereços e contornos reais.
   - Dados: data/mercados/mercados.json.gz (~5 KB, gerado por data/gen_mercados.py a partir da lista
     conferida em data/mercados/mercados_lista.csv e dos contornos em contornos.geojson).
   - Malhas desenhadas em código: caixa da loja no contorno real, faixa na cor da rede no alto das paredes,
     vidro e marquise na fachada (virada para a via principal), letreiro com o nome (texto desenhado num
     canvas, sem logo copiado), telhado de chapa com casas de máquina, estacionamento com vagas e totem.
     Mercado pequeno: fachada de loja com vitrine, toldo e letreiro.
   - Some o bloco extrudado genérico embaixo de cada loja (filtro por id do prédio), sem prédio dobrado.
   - Só baixa a partir do zoom 13,5; desenha a partir do 14. Uma chamada de desenho para tudo.
   Para desligar: ?mercados=0 na URL. */
(function () {
  'use strict';
  if (/[?&]mercados=0\b/.test(location.search)) return;
  const URL_DADOS = 'data/mercados/mercados.json.gz?v=mercados-v1', Z_LOAD = 13.5, Z_DRAW = 14, ID = 'mercados-3d';
  const S = { lojas: 0, tris: 0, escondidos: 0, erro: null }; window.__MERCADOS3D__ = S;
  let map = null, pedido = false, dados = null;

  /* ---------- cores das redes (aproximadas, só cor e nome) ---------- */
  const REDE = {
    muf: ['#d6141d', '#ffffff', '#ffcf00'], max: ['#f08a00', '#ffffff', '#1d3f8f'], sdia: ['#ffd200', '#cf1020', '#cf1020'],
    ita: ['#0a7a3c', '#ffffff', '#d81e2c'], cons: ['#1f4ea3', '#ffffff', '#f5c400'], atac: ['#e2001a', '#ffe600', '#ff7b00'],
    assai: ['#f47b20', '#ffffff', '#0b3f8c'], porti: ['#5b2a86', '#ffffff', '#f7b500'], destro: ['#c8102e', '#ffffff', '#1b365d'],
    amigao: ['#e30613', '#ffffff', '#004a99'] };
  const IND = [['#2e7d32', '#ffffff', '#ffd54f'], ['#1565c0', '#ffffff', '#ffca28'], ['#c62828', '#ffffff', '#ffffff'],
    ['#ef6c00', '#ffffff', '#4e342e'], ['#6a1b9a', '#ffffff', '#ffd54f'], ['#00838f', '#ffffff', '#ffffff']];
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const cores = (it) => REDE[it.r] || IND[hash(it.n) % IND.length];
  const C = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

  /* ---------- letreiros: atlas em canvas (células 512 x 64) ---------- */
  function atlas(itens) {
    const cel = new Map(); itens.forEach((it) => { const k = it.p + '|' + cores(it).join(); if (!cel.has(k)) cel.set(k, cel.size); it._cel = cel.get(k); });
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1024;
    const g = cv.getContext('2d');
    for (const [k, i] of cel) {
      const [txt, cs] = k.split('|'); const [bg, fg] = cs.split(',');
      const x = (i % 2) * 512, y = Math.floor(i / 2) * 64;
      g.fillStyle = bg; g.fillRect(x, y, 512, 64);
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      let fs = 46; g.font = '800 ' + fs + 'px "Nunito", "Arial Black", Arial, sans-serif';
      while (g.measureText(txt).width > 480 && fs > 18) { fs -= 2; g.font = '800 ' + fs + 'px "Nunito", "Arial Black", Arial, sans-serif'; }
      g.fillText(txt, x + 256, y + 34);
    }
    return cv;
  }
  const UV = (cel) => { const x = (cel % 2) * 0.5, y = Math.floor(cel / 2) * 64 / 1024; return [x, y, x + 0.5, y + 62 / 1024]; };

  /* ---------- malha: x leste, y norte, z cima (metros); mat: 0 parede 1 vidro 2 faixa 3 letreiro 4 telhado 5 estacionamento 6 liso ---------- */
  function Malha() { this.v = []; }
  Malha.prototype.tri = function (a, b, c, col, mat, ua, ub, uc) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const uvs = [ua || [0, 0], ub || [0, 0], uc || [0, 0]];
    [a, b, c].forEach((p, k) => this.v.push(p[0], p[1], p[2], nx, ny, nz, col[0], col[1], col[2], mat, uvs[k][0], uvs[k][1]));
  };
  Malha.prototype.quad = function (a, b, c, d, col, mat, uv) {   // uv: [u0,v0,u1,v1] (a=u0v1 b=u1v1 c=u1v0 d=u0v0)
    const q = uv || [0, 0, 0, 0];
    this.tri(a, b, c, col, mat, [q[0], q[3]], [q[2], q[3]], [q[2], q[1]]);
    this.tri(a, c, d, col, mat, [q[0], q[3]], [q[2], q[1]], [q[0], q[1]]);
  };
  // caixa orientada: centro (x,y), eixo e=(ex,ey) ao longo, largura w (ao longo), prof. d, z0..z1
  Malha.prototype.caixa = function (x, y, ex, ey, w, d, z0, z1, col, mat, uvFrente) {
    const nx = ey, ny = -ex, hw = w / 2, hd = d / 2;
    const P = (s, t, z) => [x + ex * s + nx * t, y + ey * s + ny * t, z];
    const a = P(-hw, hd, 0), b = P(hw, hd, 0), c = P(hw, -hd, 0), e = P(-hw, -hd, 0);
    const Z = (p, z) => [p[0], p[1], z];
    this.quad(Z(a, z0), Z(b, z0), Z(b, z1), Z(a, z1), col, uvFrente ? 3 : mat, uvFrente);     // frente (+n)
    this.quad(Z(c, z0), Z(e, z0), Z(e, z1), Z(c, z1), col, uvFrente ? 3 : mat, uvFrente);     // trás
    this.quad(Z(b, z0), Z(c, z0), Z(c, z1), Z(b, z1), col, mat);
    this.quad(Z(e, z0), Z(a, z0), Z(a, z1), Z(e, z1), col, mat);
    this.quad(Z(a, z1), Z(b, z1), Z(c, z1), Z(e, z1), col, mat);
  };

  const PAREDE = C('#ece7de'), PAREDE_P = C('#e2d6c4'), TELHADO = C('#c9ccce'), MAQ = C('#9ea4a8'), VIDRO = C('#5f7f8f'),
    ASFALTO = C('#4a4d52'), COLUNA = C('#f4f2ee'), CINZA = C('#7b7f84');

  function loja(M, it, ox, oy) {
    const [bgH, , secH] = cores(it); const BG = C(bgH), SEC = C(secH);
    const R = it.ring.map(([x, y]) => [ox + x, oy + y]), n = R.length, h = it.h, big = it.cl === 'g';
    const parede = big ? PAREDE : PAREDE_P;
    // paredes + faixa da rede no alto (platibanda)
    const fx0 = h - (big ? 2.2 : 1.1);
    for (let i = 0; i < n; i++) {
      const a = R[i], b = R[(i + 1) % n];
      M.quad([a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], fx0], [a[0], a[1], fx0], parede, 0);
      M.quad([a[0], a[1], fx0], [b[0], b[1], fx0], [b[0], b[1], h + 0.5], [a[0], a[1], h + 0.5], BG, 2);
    }
    // telhado (um pouco abaixo da platibanda) e topo da platibanda
    for (let t = 0; t + 2 < it.tri.length; t += 3) {
      const a = R[it.tri[t]], b = R[it.tri[t + 1]], c = R[it.tri[t + 2]];
      M.tri([a[0], a[1], h], [b[0], b[1], h], [c[0], c[1], h], TELHADO, 4);
    }
    // fachada
    const fa = R[it.f], fb = R[(it.f + 1) % n], L = Math.hypot(fb[0] - fa[0], fb[1] - fa[1]);
    const ex = (fb[0] - fa[0]) / L, ey = (fb[1] - fa[1]) / L, nx = ey, ny = -ex;
    const at = (s, t) => [fa[0] + ex * s + nx * t, fa[1] + ey * s + ny * t];
    const uv = UV(it._cel);
    if (big) {
      const s0 = L * 0.18, s1 = L * 0.82, o = 0.08;
      const g0 = at(s0, o), g1 = at(s1, o);
      M.quad([g0[0], g0[1], 0.25], [g1[0], g1[1], 0.25], [g1[0], g1[1], 4.1], [g0[0], g0[1], 4.1], VIDRO, 1);
      // marquise: laje de 5 m com borda na cor secundária e colunas
      const mw = s1 - s0 + 4, mc = at((s0 + s1) / 2, 2.6);
      M.caixa(mc[0], mc[1], ex, ey, mw, 5.2, 4.3, 4.85, COLUNA, 6);
      const bc = at((s0 + s1) / 2, 5.25); M.caixa(bc[0], bc[1], ex, ey, mw, 0.18, 4.25, 4.95, SEC, 6);
      for (let k = 0; k <= 3; k++) { const p = at(s0 - 1.5 + (mw - 1) * k / 3, 4.8); M.caixa(p[0], p[1], ex, ey, 0.35, 0.35, 0, 4.3, COLUNA, 6); }
      // letreiro saliente sobre a faixa
      const lw = Math.min(L * 0.62, 34), lh = Math.min(lw / 8, 3.4), lc = at(L / 2, 0.35);
      M.caixa(lc[0], lc[1], ex, ey, lw, 0.5, h - lh * 0.75, h - lh * 0.75 + lh, BG, 6, uv);
      // casas de máquina no telhado
      const sd = hash(it.n);
      for (let k = 0; k < 4; k++) {
        const t = it.tri.length / 3 | 0; if (!t) break;
        const j = ((sd >>> (k * 5)) % t) * 3, a = R[it.tri[j]], b = R[it.tri[j + 1]], c = R[it.tri[j + 2]];
        const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3;
        M.caixa(cx, cy, ex, ey, 3.2, 2.2, h, h + 1.4, MAQ, 6);
      }
      // estacionamento com vagas
      if (it.pk) {
        const P = it.pk.map(([x, y]) => [ox + x, oy + y, 0.14]);
        const pl = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]), pd = Math.hypot(P[3][0] - P[0][0], P[3][1] - P[0][1]);
        M.quad(P[0], P[1], P[2], P[3], ASFALTO, 5, [0, pd, pl, 0]);
      }
      // totem
      if (it.tot) {
        const tx = ox + it.tot[0], ty = oy + it.tot[1];
        M.caixa(tx, ty, ex, ey, 0.9, 0.7, 0, 7.2, CINZA, 6);
        M.caixa(tx, ty, ex, ey, 4.4, 0.7, 7.2, 7.2 + 4.4 / 8 * 2.2, BG, 6, uv);
        M.caixa(tx, ty, ex, ey, 4.4, 0.75, 6.6, 7.2, SEC, 6);
      }
    } else {
      const s0 = Math.min(1.0, L * 0.08), s1 = L - s0, o = 0.06;
      const g0 = at(s0, o), g1 = at(s1, o);
      M.quad([g0[0], g0[1], 0.2], [g1[0], g1[1], 0.2], [g1[0], g1[1], 2.6], [g0[0], g0[1], 2.6], VIDRO, 1);
      // toldo inclinado na cor da rede
      const t0 = at(s0, 0.1), t1 = at(s1, 0.1), t2 = at(s1, 1.7), t3 = at(s0, 1.7);
      M.quad([t0[0], t0[1], 3.0], [t1[0], t1[1], 3.0], [t2[0], t2[1], 2.55], [t3[0], t3[1], 2.55], SEC, 6);
      M.quad([t3[0], t3[1], 2.55], [t2[0], t2[1], 2.55], [t2[0], t2[1], 2.25], [t3[0], t3[1], 2.25], SEC, 6);
      // letreiro de fachada
      const lw = Math.min(L * 0.9, 12), lh = Math.max(0.7, Math.min(lw / 8, 1.5)), lc = at(L / 2, 0.2);
      M.caixa(lc[0], lc[1], ex, ey, lw, 0.3, 3.1, 3.1 + lh, BG, 6, uv);
    }
  }
  function totemShopping(M, it, ox, oy) {
    const BG = C(cores(it)[0]), SEC = C(cores(it)[2]), uv = UV(it._cel);
    M.caixa(ox, oy, 1, 0, 1.0, 0.8, 0, 8.5, CINZA, 6);
    M.caixa(ox, oy, 1, 0, 6.4, 0.8, 8.5, 8.5 + 6.4 / 8 * 2, BG, 6, uv);
    M.caixa(ox, oy, 0, 1, 6.4, 0.8, 8.5, 8.5 + 6.4 / 8 * 2, BG, 6, uv);
    M.caixa(ox, oy, 1, 0, 6.4, 0.9, 7.9, 8.5, SEC, 6);
  }

  /* ---------- shaders ---------- */
  const VS = 'precision highp float;attribute vec3 a_p;attribute vec3 a_n;attribute vec3 a_c;attribute float a_m;attribute vec2 a_u;' +
    'uniform mat4 u_m;varying vec3 v_c;varying float v_m;varying vec2 v_u;varying float v_l;varying vec3 v_p;varying float v_up;' +
    'void main(){v_c=a_c;v_m=a_m;v_u=a_u;v_p=a_p;v_up=a_n.z;' +
    'v_l=0.70+0.34*max(dot(a_n,normalize(vec3(-0.45,0.55,0.9))),0.0)-0.05*max(dot(a_n,normalize(vec3(0.5,-0.6,0.2))),0.0);' +
    'gl_Position=u_m*vec4(a_p.x,-a_p.y,a_p.z,1.0);}';
  const FS = 'precision mediump float;uniform sampler2D u_t;uniform float u_n;' +
    'varying vec3 v_c;varying float v_m;varying vec2 v_u;varying float v_l;varying vec3 v_p;varying float v_up;' +
    'void main(){vec3 c=v_c;float em=0.0;' +
    'if(v_m>0.5&&v_m<1.5){float m=fract((v_p.x+v_p.y)/2.4);c=mix(c*0.55,mix(c,vec3(0.78,0.86,0.9),smoothstep(0.3,4.0,v_p.z)),step(0.06,m));em=0.85*step(0.06,m);}' +
    'else if(v_m>1.5&&v_m<2.5){c*=0.94+0.06*step(0.5,fract(v_p.z*0.9));em=0.35;}' +
    'else if(v_m>2.5&&v_m<3.5){c=texture2D(u_t,v_u).rgb;em=0.9;}' +
    'else if(v_m>3.5&&v_m<4.5){c*=0.93+0.07*step(0.5,fract((v_p.x*0.37+v_p.y*0.93)*1.25));}' +
    'else if(v_m>4.5&&v_m<5.5){float s=fract(v_u.x/2.6),r=v_u.y;bool lin=(s<0.06)&&(mod(r,16.0)>1.0&&mod(r,16.0)<6.0||mod(r,16.0)>10.0&&mod(r,16.0)<15.0);' +
    'if(lin)c=vec3(0.92);if(abs(mod(r,16.0)-8.0)<0.12)c=vec3(0.92);}' +
    'else if(v_m<0.5){c*=mix(0.78,1.0,smoothstep(0.0,1.2,v_p.z));}' +
    'vec3 d=c*(v_m>2.5&&v_m<3.5?max(v_l,0.97):v_l);vec3 col=mix(d,d*vec3(0.34,0.37,0.5),u_n);' +
    'if(em>0.0){vec3 glow=v_m>0.5&&v_m<1.5?vec3(1.0,0.9,0.66):c*1.25;col=mix(col,glow,u_n*em);}' +
    'gl_FragColor=vec4(col,1.0);}';

  function camada(itens) {
    let gl, prog, vbo, tex, nv = 0, origem, u; const L = {};
    return {
      id: ID, type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        try {
          gl = g;
          const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
          prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
          if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog));
          ['a_p', 'a_n', 'a_c', 'a_m', 'a_u'].forEach((k) => { L[k] = gl.getAttribLocation(prog, k); });
          ['u_m', 'u_t', 'u_n'].forEach((k) => { L[k] = gl.getUniformLocation(prog, k); });
          origem = window.maplibregl.MercatorCoordinate.fromLngLat([-54.58, -25.53]); u = origem.meterInMercatorCoordinateUnits();
          const MC = window.maplibregl.MercatorCoordinate, M = new Malha(), cv = atlas(itens);
          for (const it of itens) {
            const p = MC.fromLngLat(it.c), ox = (p.x - origem.x) / u, oy = -(p.y - origem.y) / u;
            if (it.cl === 's') totemShopping(M, it, ox, oy); else loja(M, it, ox, oy);
          }
          const vd = new Float32Array(M.v); nv = vd.length / 12; S.tris = nv / 3;
          vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, vd, gl.STATIC_DRAW);
          tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        } catch (e) { S.erro = String(e); console.warn('mercados-3d', e); nv = 0; }
      },
      render(g, matrix) {
        if (!nv) return;
        const V = window.__VOO__; if (map.getZoom() < Z_DRAW && !(V && V.ativo)) return;
        const P = new Float32Array(16);
        for (let r = 0; r < 4; r++) { P[r] = matrix[r] * u; P[4 + r] = matrix[4 + r] * u; P[8 + r] = matrix[8 + r] * u; P[12 + r] = matrix[r] * origem.x + matrix[4 + r] * origem.y + matrix[12 + r]; }
        const nf = window.__FOZ_NIGHT__, fase = nf && typeof nf.phase === 'number' ? Math.max(0, Math.min(1, nf.phase)) : 0;
        if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) gl.bindVertexArray(null);
        gl.useProgram(prog); gl.uniformMatrix4fv(L.u_m, false, P); gl.uniform1f(L.u_n, fase);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(L.u_t, 0);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        [['a_p', 3, 0], ['a_n', 3, 12], ['a_c', 3, 24], ['a_m', 1, 36], ['a_u', 2, 40]].forEach(([k, n, o]) => {
          if (L[k] < 0) return; gl.enableVertexAttribArray(L[k]); gl.vertexAttribPointer(L[k], n, gl.FLOAT, false, 48, o);
          if (gl.vertexAttribDivisor) gl.vertexAttribDivisor(L[k], 0); });
        gl.drawArrays(gl.TRIANGLES, 0, nv);
        ['a_p', 'a_n', 'a_c', 'a_m', 'a_u'].forEach((k) => { if (L[k] >= 0) gl.disableVertexAttribArray(L[k]); });
      },
      onRemove() { if (gl) { gl.deleteBuffer(vbo); gl.deleteTexture(tex); gl.deleteProgram(prog); } }
    };
  }

  /* ---------- tira o bloco genérico embaixo das lojas (por id), mesmo se outro módulo trocar o filtro ---------- */
  const CAMADAS_PREDIO = ['footprints-walls', 'footprints-roofs'];
  function instalaFiltro(ids) {
    const EXCL = ['!', ['in', ['id'], ['literal', ids]]], MARCA = JSON.stringify(EXCL);
    const orig = map.setFilter.bind(map);
    const junta = (f) => (!f ? EXCL : JSON.stringify(f).indexOf(MARCA) >= 0 ? f : ['all', f, EXCL]);
    map.setFilter = function (id, f, o) { return orig(id, CAMADAS_PREDIO.indexOf(id) >= 0 ? junta(f) : f, o); };
    for (const id of CAMADAS_PREDIO) if (map.getLayer(id)) orig(id, junta(map.getFilter(id)));
    S.escondidos = ids.length;
  }

  async function carrega() {
    pedido = true;
    try {
      const r = await fetch(URL_DADOS); if (!r.ok) throw new Error('mercados ' + r.status);
      const txt = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text();
      dados = JSON.parse(txt);
      instalaFiltro(dados.esconder);
      const antes = map.getLayer('veg-trees') ? 'veg-trees' : undefined;
      map.addLayer(camada(dados.itens), antes);
      S.lojas = dados.itens.length;
    } catch (e) { pedido = false; S.erro = String(e); console.warn('mercados-3d', e); }
  }
  function olha() { const V = window.__VOO__; if (!pedido && (map.getZoom() >= Z_LOAD || (V && V.ativo))) carrega(); }
  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && window.maplibregl)) { setTimeout(boot, 250); return; }
    if (map) return;
    map = s.map; map.on('moveend', olha); olha();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
