/* Fachadas comerciais com letreiro na Av. Brasil e na Av. Juscelino Kubitschek (Foz do Iguaçu).
   - Dados: data/fachadas/fachadas.json.gz (~4 KB, gerado por data/gen_fachadas.py a partir dos prédios do mapa e do OSM).
   - Só troca o visual da frente dos prédios comerciais virados para essas duas avenidas: uma pele fina rente à parede
     (no máximo ~0,2 m para fora), com térreo de vitrine/porta de enrolar, toldo, letreiro acima do térreo e janelas
     nos pavimentos de cima. O volume e o contorno do prédio continuam os mesmos.
   - Letreiros: nome real do OSM; sem nome, placa genérica pela categoria (LOJA, PADARIA...). Texto num atlas em canvas.
   - À noite os letreiros e as vitrines acendem (mesmo esquema de noite das farmácias).
   - Carrega só quando a vista chega perto das duas avenidas (zoom >= 14,5); desenha a partir do zoom 15,2 e só os blocos perto.
   Para desligar: ?fachadas=0 na URL. */
(function () {
  'use strict';
  if (/[?&]fachadas=0\b/.test(location.search) || window.__FACHADAS_3D__) return;
  const URL_D = 'data/fachadas/fachadas.json.gz?v=fachadas-v1', Z_LOAD = 14.5, Z_DRAW = 15.2, ID = 'fachadas-3d';
  const PERTO_AV = 2600, BLOCO = 600, LONGE = 1500;
  const S = { fachadas: 0, letreiros: 0, reais: 0, genericos: 0, lados: 0, tris: 0, blocos: 0, desenhados: 0, carregado: false, erro: null };
  window.__FACHADAS_3D__ = S;
  let map = null, pedido = false;

  const C = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

  /* ---------- atlas de letreiros: células 512 x 128, 2 por linha (v2: resolução maior) ---------- */
  const AW = 1024, CW = 512, CH = 128, COLS = 2;
  function atlas(cel) {
    const linhas = Math.max(1, Math.ceil(cel.size / COLS)), AH = Math.max(128, Math.pow(2, Math.ceil(Math.log2(linhas * CH))));
    const cv = document.createElement('canvas'); cv.width = AW; cv.height = AH;
    const g = cv.getContext('2d');
    g.fillStyle = '#444'; g.fillRect(0, 0, AW, AH);
    for (const [k, i] of cel) {
      const [txt, bg, fg] = k.split('|');
      const x = (i % COLS) * CW, y = Math.floor(i / COLS) * CH;
      g.fillStyle = bg; g.fillRect(x, y, CW, CH);
      // moldura fina na cor do texto
      g.fillStyle = fg; g.globalAlpha = 0.85; const b = 5;
      g.fillRect(x + 10, y + 9, CW - 20, b); g.fillRect(x + 10, y + CH - 9 - b, CW - 20, b);
      g.fillRect(x + 10, y + 9, b, CH - 18); g.fillRect(x + CW - 10 - b, y + 9, b, CH - 18); g.globalAlpha = 1;
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      let fs = 96; const fonte = (z) => 'bold ' + z + 'px "Arial Black", Arial, Helvetica, sans-serif';
      g.font = fonte(fs);
      while (g.measureText(txt).width > CW - 56 && fs > 24) { fs -= 2; g.font = fonte(fs); }
      g.fillText(txt, x + CW / 2, y + CH / 2 + 4);
    }
    return { cv, AH };
  }

  /* ---------- malha: x leste, y norte, z cima; mat 0 parede 1 vidro 2 faixa 3 letreiro 6 liso 7 luz ---------- */
  function Malha() { this.v = []; }
  Malha.prototype.tri = function (a, b, c, col, mat, ua, ub, uc) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const uvs = [ua || [0, 0], ub || [0, 0], uc || [0, 0]];
    [a, b, c].forEach((p, k) => this.v.push(p[0], p[1], p[2], nx, ny, nz, col[0], col[1], col[2], mat, uvs[k][0], uvs[k][1]));
  };
  Malha.prototype.quad = function (a, b, c, d, col, mat, uv) {
    const q = uv || [0, 0, 0, 0];
    // UV do letreiro: u cresce com s
    this.tri(a, b, c, col, mat, [q[0], q[3]], [q[2], q[3]], [q[2], q[1]]);
    this.tri(a, c, d, col, mat, [q[0], q[3]], [q[2], q[1]], [q[0], q[1]]);
  };

  const VIDRO = C('#2aa7e0'), VIDRO_ESC = C('#1d6f9c'), PORTA = C('#9aa3a8'), MOLDURA = C('#fbf8f0'), BASE = C('#3f4347'),
    JAN = C('#3f86ad'), BRANCO = C('#f4f2ec');
  const PAREDES = ['#efe6d2', '#f3f1ea', '#e8dcc8', '#dfe6ea', '#f0e2cf', '#e6e8df', '#efe9df'].map(C);
  const TOLDOS = [['#e8231a', '#fff6e6'], ['#0a9a45', '#fff6e6'], ['#1456d6', '#fff6e6'], ['#ff9a00', '#fff6e6'], ['#d4145a', '#fff6e6'], ['#00a0b0', '#fff6e6']];

  function fachada(M, f, lados, texto, bg, fg, uv) {
    const h = f[1], hs = hash(texto + f[0]);
    const parede = PAREDES[hs % PAREDES.length];
    for (const ld of lados) {
      const [x0, y0, ex, ey, L, dv] = ld;
      const nx = ey, ny = -ex;
      // letreiro: quando a aresta corre para o sul (lados virados para oeste), s cresce para a esquerda de quem olha -> espelha u
      const uvl = uv;   // sem espelhamento condicional: u cresce com s, que é a direita de quem olha da rua
      const P = (s, t, z) => [x0 + ex * s + nx * t, y0 + ey * s + ny * t, z];
      // painel vertical na frente: de s0 a s1, profundidade t0..t1, altura z0..z1; a face da frente leva textura se uv
      const placa = (s0, s1, t0, t1, z0, z1, col, mat, uvc) => {
        const a = P(s0, t1, z0), b = P(s1, t1, z0), c = P(s1, t1, z1), d = P(s0, t1, z1);
        M.quad(a, b, c, d, col, uvc ? 3 : mat, uvc);
        const e = P(s1, t0, z0), g = P(s0, t0, z0);
        M.quad(b, e, P(s1, t0, z1), c, col, mat);
        M.quad(g, a, d, P(s0, t0, z1), col, mat);
        M.quad(d, c, P(s1, t0, z1), P(s0, t0, z1), col, mat);
        M.quad(g, e, b, a, col, mat);
        // verso do letreiro: face lisa na cor de fundo (mat 2), sem texto; cobre o verso do quad do texto,
        // que, sem backface culling, apareceria espelhado quando visto por trás
        if (uvc) M.quad(e, g, P(s0, t0, z1), P(s1, t0, z1), col, 2);
      };
      const plano = (s0, s1, t, z0, z1, col, mat) => {   // retângulo na frente, virado para a rua
        M.quad(P(s0, t, z0), P(s1, t, z0), P(s1, t, z1), P(s0, t, z1), col, mat);
      };
      const H = Math.max(3.2, h);
      const terreo = Math.min(3.6, H * 0.62);
      const topo = H - 0.15;
      // pele da parede
      plano(0.05, L - 0.05, 0.06, 0, topo, parede, 0);
      // térreo: base, vitrines e porta
      plano(0.05, L - 0.05, 0.09, 0, 0.35, BASE, 6);
      const margem = 0.45, util = L - 2 * margem;
      const nMod = Math.max(1, Math.round(util / 3.2));
      const passo = util / nMod, porta = Math.min(nMod - 1, Math.floor(nMod / 2));
      const enrolar = hs % 3 === 0;
      for (let k = 0; k < nMod; k++) {
        const s0 = margem + k * passo + 0.18, s1 = margem + (k + 1) * passo - 0.18;
        if (s1 - s0 < 0.6) continue;
        if (k === porta) {
          plano(s0, s1, 0.11, 0.35, terreo - 0.55, enrolar ? PORTA : VIDRO_ESC, enrolar ? 6 : 1);
          if (enrolar) for (let z = 0.6; z < terreo - 0.6; z += 0.28) plano(s0, s1, 0.125, z, z + 0.05, C('#6f767b'), 6);
        } else plano(s0, s1, 0.11, 0.45, terreo - 0.55, VIDRO, 1);
        // moldura fina
        plano(s0 - 0.08, s0, 0.1, 0.35, terreo - 0.5, MOLDURA, 6);
      }
      // letreiro v2: faixa grande (1,8-2,5 m) logo acima do térreo/toldo, largura toda da frente, com o texto
      const bgc = C(bg);
      const zf0 = terreo + 0.05;
      let altL = Math.min(2.3, Math.max(1.8, (topo - zf0) * 0.42));
      altL = Math.min(altL, topo - zf0 - 0.05);
      const zf1 = zf0 + altL;
      if (altL > 0.6) {
        placa(0.04, L - 0.04, 0.06, 0.22, zf0, zf1, bgc, 2, uvl);
        S.letreiros++;
      }
      // toldo (só se houver espaço até a pista/calçada)
      if (dv >= 1.0 && L > 4) {
        const proj = Math.min(0.9, dv - 0.3), [c1, c2] = TOLDOS[hs % TOLDOS.length];
        const zt = terreo - 0.25, n = Math.max(2, Math.round((L - 0.6) / 0.7)), w = (L - 0.6) / n;
        for (let k = 0; k < n; k++) {
          const s0 = 0.3 + k * w, s1 = s0 + w, col = C(k % 2 ? c2 : c1);
          M.quad(P(s0, 0.12, zt + 0.35), P(s1, 0.12, zt + 0.35), P(s1, 0.12 + proj, zt - 0.25), P(s0, 0.12 + proj, zt - 0.25), col, 6);
          M.quad(P(s0, 0.12 + proj, zt - 0.25), P(s1, 0.12 + proj, zt - 0.25), P(s1, 0.12 + proj, zt - 0.5), P(s0, 0.12 + proj, zt - 0.5), col, 6);
        }
      }
      // pavimentos de cima: janelas
      const z0u = zf1 + 0.45;
      if (topo - z0u > 1.8) {
        const andares = Math.max(1, Math.round((topo - z0u) / 3.0)), ha = (topo - z0u) / andares;
        const nj = Math.max(1, Math.floor((L - 1.0) / 2.6)), wj = Math.min(1.4, (L - 1.0) / nj * 0.55);
        for (let a = 0; a < andares; a++) {
          const zb = z0u + a * ha + ha * 0.25, zt2 = Math.min(zb + 1.45, z0u + (a + 1) * ha - 0.3);
          if (zt2 - zb < 0.6) continue;
          for (let j = 0; j < nj; j++) {
            const sc = 0.5 + (L - 1.0) * (j + 0.5) / nj;
            plano(sc - wj / 2 - 0.08, sc + wj / 2 + 0.08, 0.08, zb - 0.08, zt2 + 0.08, MOLDURA, 6);
            plano(sc - wj / 2, sc + wj / 2, 0.1, zb, zt2, JAN, 1);
          }
        }
      }
      // platibanda
      placa(0, L, 0.02, 0.16, topo, Math.min(H + 0.25, topo + 0.4), C('#d8d4cb'), 6);
      S.lados++;
    }
  }

  const VS = 'precision highp float;attribute vec3 a_p;attribute vec3 a_n;attribute vec3 a_c;attribute float a_m;attribute vec2 a_u;' +
    'uniform mat4 u_m;varying vec3 v_c;varying float v_m;varying vec2 v_u;varying float v_l;varying vec3 v_p;' +
    'void main(){v_c=a_c;v_m=a_m;v_u=a_u;v_p=a_p;' +
    'v_l=0.70+0.34*max(dot(a_n,normalize(vec3(-0.45,0.55,0.9))),0.0)-0.05*max(dot(a_n,normalize(vec3(0.5,-0.6,0.2))),0.0);' +
    'gl_Position=u_m*vec4(a_p.x,-a_p.y,a_p.z,1.0);}';
  const FS = 'precision mediump float;uniform sampler2D u_t;uniform float u_n;' +
    'varying vec3 v_c;varying float v_m;varying vec2 v_u;varying float v_l;varying vec3 v_p;' +
    'void main(){vec3 c=v_c;float em=0.0;' +
    'if(v_m>0.5&&v_m<1.5){em=0.55;}' +
    'else if(v_m>1.5&&v_m<2.5){em=0.35;}' +
    'else if(v_m>2.5&&v_m<3.5){c=texture2D(u_t,v_u).rgb;em=0.9;}' +
    'else if(v_m>6.5){em=1.0;}' +
    'bool let=v_m>2.5&&v_m<3.5;' +
    'vec3 d=c*(let?max(v_l,0.97):v_l);vec3 col=mix(d,d*vec3(0.34,0.37,0.5),u_n);' +
    'if(em>0.0){vec3 glow=v_m>0.5&&v_m<1.5?vec3(1.0,0.9,0.66):c*1.25;col=mix(col,glow,u_n*em);}' +
    'if(let){float lum=dot(c,vec3(0.3,0.59,0.11));vec3 vivo=mix(vec3(lum),c,1.45);vivo=vivo*(1.15+0.35*(1.0-lum))+0.06;col=mix(col,min(vivo,vec3(1.0)),u_n);}' +
    'gl_FragColor=vec4(col,1.0);}';

  function camada(dados) {
    let gl, prog, vbo, tex, origem, u; const L = {}, blocos = [];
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
          const MC = window.maplibregl.MercatorCoordinate;
          origem = MC.fromLngLat(dados.o); u = origem.meterInMercatorCoordinateUnits();
          const cel = new Map(), uvs = [];
          for (const f of dados.f) {
            const k = [dados.nomes[f[2]], f[4], f[5]].join('|');
            if (!cel.has(k)) cel.set(k, cel.size);
          }
          const { cv, AH } = atlas(cel);
          const porBloco = new Map();
          for (const f of dados.f) {
            const k = [dados.nomes[f[2]], f[4], f[5]].join('|'), i = cel.get(k);
            const x = (i % COLS) * CW, y = Math.floor(i / COLS) * CH;
            const uv = [(x + 2) / AW, (y + 2) / AH, (x + CW - 2) / AW, (y + CH - 2) / AH];
            const ld = f[8], cx = ld[0][0], cy = ld[0][1];
            const bk = Math.floor(cx / BLOCO) + ',' + Math.floor(cy / BLOCO);
            if (!porBloco.has(bk)) porBloco.set(bk, { M: new Malha(), x: (Math.floor(cx / BLOCO) + 0.5) * BLOCO, y: (Math.floor(cy / BLOCO) + 0.5) * BLOCO });
            fachada(porBloco.get(bk).M, f, ld, dados.nomes[f[2]], f[4], f[5], uv);
            S.fachadas++; if (f[6]) S.reais++; else S.genericos++;
          }
          let tot = 0; const partes = [];
          for (const b of porBloco.values()) { blocos.push({ x: b.x, y: b.y, v0: tot / 12, n: b.M.v.length / 12 }); tot += b.M.v.length; partes.push(b.M.v); }
          const vd = new Float32Array(tot); let o = 0; for (const p of partes) { vd.set(p, o); o += p.length; }
          S.tris = tot / 36; S.blocos = blocos.length;
          vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, vd, gl.STATIC_DRAW);
          tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          const an = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
          if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        } catch (e) { S.erro = String(e); console.warn('fachadas-3d', e); blocos.length = 0; }
      },
      render(g, matrix) {
        if (!blocos.length) return;
        const V = window.__VOO__, voo = !!(V && V.ativo); if (map.getZoom() < Z_DRAW && !voo) return;
        const P = new Float32Array(16);
        for (let r = 0; r < 4; r++) { P[r] = matrix[r] * u; P[4 + r] = matrix[4 + r] * u; P[8 + r] = matrix[8 + r] * u; P[12 + r] = matrix[r] * origem.x + matrix[4 + r] * origem.y + matrix[12 + r]; }
        const cc = window.maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()), cx = (cc.x - origem.x) / u, cy = -(cc.y - origem.y) / u;
        const nf = window.__FOZ_NIGHT__, fase = nf && typeof nf.phase === 'number' ? Math.max(0, Math.min(1, nf.phase)) : 0;
        if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) gl.bindVertexArray(null);
        gl.useProgram(prog); gl.uniformMatrix4fv(L.u_m, false, P); gl.uniform1f(L.u_n, fase);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(L.u_t, 0);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        [['a_p', 3, 0], ['a_n', 3, 12], ['a_c', 3, 24], ['a_m', 1, 36], ['a_u', 2, 40]].forEach(([k, n, o]) => {
          if (L[k] < 0) return; gl.enableVertexAttribArray(L[k]); gl.vertexAttribPointer(L[k], n, gl.FLOAT, false, 48, o);
          if (gl.vertexAttribDivisor) gl.vertexAttribDivisor(L[k], 0); });
        let n = 0;
        for (const b of blocos) {
          if (Math.max(Math.abs(b.x - cx), Math.abs(b.y - cy)) > LONGE + BLOCO / 2) continue;
          gl.drawArrays(gl.TRIANGLES, b.v0, b.n); n++;
        }
        S.desenhados = n;
        ['a_p', 'a_n', 'a_c', 'a_m', 'a_u'].forEach((k) => { if (L[k] >= 0) gl.disableVertexAttribArray(L[k]); });
      },
      onRemove() { if (gl) { gl.deleteBuffer(vbo); gl.deleteTexture(tex); gl.deleteProgram(prog); } }
    };
  }

  async function carrega() {
    pedido = true;
    try {
      const r = await fetch(URL_D); if (!r.ok) throw new Error('fachadas ' + r.status);
      const dados = JSON.parse(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text());
      const antes = map.getLayer('veg-trees') ? 'veg-trees' : undefined;
      map.addLayer(camada(dados), antes);
      S.carregado = true;
    } catch (e) { pedido = false; S.erro = String(e); console.warn('fachadas-3d', e); }
  }
  function olha() {
    if (pedido || !map) return;
    const V = window.__VOO__; if (V && V.ativo) { carrega(); return; }
    if (map.getZoom() < Z_LOAD) return;
    const c = map.getCenter(), mx = 111320 * Math.cos(c.lat * Math.PI / 180);
    // as duas avenidas ficam entre a Vila Portes/centro e o norte da JK
    const d = Math.hypot((c.lng + 54.5865) * mx, (c.lat + 25.530) * 110574);
    if (d < PERTO_AV) carrega();
  }
  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && window.maplibregl)) { setTimeout(boot, 250); return; }
    if (map) return;
    map = s.map; map.on('moveend', olha); olha();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
