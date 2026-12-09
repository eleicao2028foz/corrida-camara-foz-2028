/* Postos de combustível 3D: os postos de Foz do OpenStreetMap (amenity=fuel, lado brasileiro; lista em data/postos/postos_lista.csv).
   - Dados: data/postos/postos.json.gz (~1 KB, gerado por data/gen_postos.py): lote alinhado com a rua, frente virada para a via.
   - Cada posto: cobertura sobre pilares com faixa na cor da bandeira (Petrobras, Ipiranga, Shell, Ale ou bandeira branca), bombas em
     duas ilhas, loja de conveniência nos fundos e totem alto de preços com o nome na cor da bandeira. Só nome e cor, sem logo copiado.
     À noite acendem as faixas, os letreiros, as luminárias sob a cobertura e os preços do totem.
   - Quando o lote cai dentro de prédio grande ou mercado: só o totem. Prédios genéricos embaixo do lote somem (por id).
   - Malhas desenhadas em código, letreiros num canvas; uma camada WebGL, um buffer, desenhada por blocos de 1,5 km perto do centro
     da tela. Só baixa a partir do zoom 13,5 (ou no voo); desenha a partir do 14.
   Para desligar: ?postos=0 na URL. */
(function () {
  'use strict';
  if (/[?&]postos=0\b/.test(location.search)) return;
  const URL_DADOS = 'data/postos/postos.json.gz?v=postos-v1', Z_LOAD = 13.5, Z_DRAW = 14, ID = 'postos-3d';
  const BLOCO = 1500, LONGE = 4000;
  const S = { postos: 0, totens: 0, tris: 0, blocos: 0, desenhados: 0, escondidos: 0, erro: null }; window.__POSTOS3D__ = S;
  let map = null, pedido = false;

  // bandeira: [nome do letreiro, faixa da cobertura, filete, fundo do totem, letra do totem]
  const REDE = { p: ['PETROBRAS', '#00843d', '#ffd100', '#00843d', '#ffd100'], i: ['IPIRANGA', '#ffcc00', '#003a8c', '#003a8c', '#ffcc00'],
    s: ['SHELL', '#fbce07', '#dd1d21', '#fbce07', '#dd1d21'], a: ['ALE', '#0057b8', '#e31e24', '#0057b8', '#ffffff'] };
  const IND = ['#1b6f8a', '#2e7d32', '#b23a2e', '#37474f', '#6a3d9a', '#c2780c'];
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const C = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  function sinal(nome, rede) {   // -> { top, txt, fx (faixa), fi (filete), bg, fg }
    const R = REDE[rede]; if (R) return { top: '', txt: R[0], fx: R[1], fi: R[2], bg: R[3], fg: R[4] };
    let s = nome.replace(/\s+[-–]\s+.*$/, '').trim().toUpperCase(); if (!s) s = 'POSTO';
    const c = IND[hash(nome) % IND.length];
    return { top: s === 'POSTO' ? '' : 'POSTO', txt: s.length > 18 ? s.slice(0, 17) + '…' : s, fx: c, fi: '#ffffff', bg: c, fg: '#ffffff' };
  }

  /* ---------- atlas 1024 x 1024: letreiros 256 x 56 (4 por linha) ---------- */
  const AW = 1024, AH = 1024, CW = 256, CH = 56, CAP = Math.floor(AH / CH) * 4;
  const F = (px) => '800 ' + px + 'px "Nunito", "Arial Black", Arial, sans-serif';
  function atlas(cels) {
    const cv = document.createElement('canvas'); cv.width = AW; cv.height = AH;
    const g = cv.getContext('2d');
    for (const [k, i] of cels) {
      const [top, txt, bg, fg] = k.split('|');
      const x = (i % 4) * CW, y = Math.floor(i / 4) * CH;
      g.fillStyle = bg; g.fillRect(x, y, CW, CH);
      g.fillStyle = fg; g.globalAlpha = 0.85; g.fillRect(x + 8, y + CH - 7, CW - 16, 3); g.globalAlpha = 1;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const mw = CW - 20;
      if (top) {
        g.font = F(12); g.fillText(top, x + CW / 2, y + 12);
        let fs = 28; g.font = F(fs); while (g.measureText(txt).width > mw && fs > 11) { fs -= 1; g.font = F(fs); }
        g.fillText(txt, x + CW / 2, y + 33);
      } else {
        let fs = 34; g.font = F(fs); while (g.measureText(txt).width > mw && fs > 11) { fs -= 1; g.font = F(fs); }
        g.fillText(txt, x + CW / 2, y + 27);
      }
    }
    return cv;
  }
  const UV = (i) => { const x = (i % 4) * CW, y = Math.floor(i / 4) * CH; return [(x + 1) / AW, (y + 1) / AH, (x + CW - 1) / AW, (y + CH - 1) / AH]; };

  /* ---------- malha: x leste, y norte, z cima (metros); mat: 0 parede 1 vidro 2 faixa 3 letreiro 4 telhado 6 liso 7 luz ---------- */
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
    this.tri(a, b, c, col, mat, [q[0], q[3]], [q[2], q[3]], [q[2], q[1]]);
    this.tri(a, c, d, col, mat, [q[0], q[3]], [q[2], q[1]], [q[0], q[1]]);
  };
  // caixa orientada: centro (x,y), eixo (ex,ey) ao longo (largura w), frente para (ey,-ex) (prof. d), z0..z1; uv nas faces da frente e de trás
  Malha.prototype.caixa = function (x, y, ex, ey, w, d, z0, z1, col, mat, uv) {
    const nx = ey, ny = -ex, hw = w / 2, hd = d / 2;
    const P = (s, t) => [x + ex * s + nx * t, y + ey * s + ny * t];
    const a = P(-hw, hd), b = P(hw, hd), c = P(hw, -hd), e = P(-hw, -hd);
    const Z = (p, z) => [p[0], p[1], z];
    this.quad(Z(a, z0), Z(b, z0), Z(b, z1), Z(a, z1), col, uv ? 3 : mat, uv);
    this.quad(Z(c, z0), Z(e, z0), Z(e, z1), Z(c, z1), col, uv ? 3 : mat, uv);
    this.quad(Z(b, z0), Z(c, z0), Z(c, z1), Z(b, z1), col, mat);
    this.quad(Z(e, z0), Z(a, z0), Z(a, z1), Z(e, z1), col, mat);
    this.quad(Z(a, z1), Z(b, z1), Z(c, z1), Z(e, z1), col, mat === 0 ? 4 : mat);
  };
  function Ref(x0, y0, ex, ey) { const nx = ey, ny = -ex; return { ex, ey, nx, ny, at: (s, t) => [x0 + ex * s + nx * t, y0 + ey * s + ny * t] }; }
  const deFrente = (ang) => { const a = ang * Math.PI / 180, nx = Math.cos(a), ny = Math.sin(a); return [-ny, nx]; };

  const BRANCO = C('#f3f4f2'), TELHADO = C('#c4c8cb'), MAQ = C('#9ea4a8'), VIDRO = C('#5f7f8f'), ACO = C('#5c6166'), LUZ = C('#fff3c4'),
    PISO = C('#a9aaa4'), CONCRETO = C('#d9d8d2'), BOMBA = C('#e8e8e4'), ESCURO = C('#1d2026'), AMBAR = C('#ffb000');
  const PAREDES = ['#f1ebdd', '#f5f5f2', '#e6e2da', '#f3e7c9', '#e9eef0'].map(C);

  // totem alto: poste, letreiro da bandeira (duas faces) e quadro de preços escuro com 3 linhas acesas
  function totem(M, x, y, ex, ey, uv, sg, alto) {
    const lw = 4.2, lh = lw * CH / CW, top = alto, bg = C(sg.bg);
    M.caixa(x, y, ex, ey, 0.5, 0.5, 0, top - lh - 2.6, ACO, 6);
    M.caixa(x, y, ex, ey, lw + 0.16, 0.5, top - lh - 0.08, top + 0.08, bg, 6);
    M.caixa(x, y, ex, ey, lw, 0.56, top - lh, top, bg, 6, uv);
    M.caixa(x, y, ex, ey, lw, 0.5, top - lh - 2.5, top - lh - 0.1, ESCURO, 6);
    for (let k = 0; k < 3; k++) {
      const z = top - lh - 0.55 - k * 0.72;
      for (const f of [1, -1]) { const p = [x + ey * 0.27 * f, y - ex * 0.27 * f]; M.caixa(p[0], p[1], ex, ey, lw * 0.76, 0.06, z - 0.22, z + 0.22, AMBAR, 7); }
    }
  }

  function posto(M, s, ox, oy, sg, uv) {
    const [, , ang, W, D, , , modo] = s;
    const [ex, ey] = deFrente(ang), R = Ref(ox, oy, ex, ey);
    const fx = C(sg.fx), fi = C(sg.fi), hs = hash(sg.txt + ox.toFixed(0));
    const tp = R.at(W / 2 - 2.6, D / 2 - 1.6);
    totem(M, tp[0], tp[1], ex, ey, uv, sg, 11.5);
    if (modo === 1) return 1;
    const pz = R.at(0, 0); M.caixa(pz[0], pz[1], ex, ey, W - 1, D - 1, 0.02, 0.1, PISO, 6);
    // cobertura
    const cw = Math.min(W * 0.62, 24), cd = Math.min(D * 0.46, 12, D - 8.4), cs = -W * 0.07, ct = D / 2 - cd / 2 - 2.4;
    const cc = R.at(cs, ct), HZ = 5.3;
    M.caixa(cc[0], cc[1], ex, ey, cw, cd, HZ, HZ + 0.18, BRANCO, 6);
    M.caixa(cc[0], cc[1], ex, ey, cw + 0.3, cd + 0.3, HZ + 0.18, HZ + 1.5, fx, 2);   // faixa na cor da bandeira
    M.caixa(cc[0], cc[1], ex, ey, cw + 0.34, cd + 0.34, HZ - 0.12, HZ + 0.2, fi, 7);    // filete aceso à noite
    const lw = 5.8, lh = lw * CH / CW, sc = R.at(cs, ct + 0.1);
    M.caixa(sc[0], sc[1], ex, ey, lw, cd + 0.42, HZ + 0.12, HZ + 0.12 + lh, fx, 6, uv);  // letreiro nas duas pontas
    const nc = Math.round(cw / 7) + 1;
    for (let i = 0; i < nc; i++) for (const j of [-1, 1]) {
      const p = R.at(cs + (i / (nc - 1) - 0.5) * (cw - 4), ct + j * cd * 0.22);
      M.caixa(p[0], p[1], ex, ey, 1.2, 0.5, HZ - 0.08, HZ, LUZ, 7);   // luminárias sob a cobertura
    }
    for (const i of [-1, 1]) for (const j of [-1, 1]) {   // pilares
      const p = R.at(cs + i * (cw / 2 - 1.8), ct + j * (cd / 2 - 1.3)); M.caixa(p[0], p[1], ex, ey, 0.6, 0.6, 0, HZ, BRANCO, 6);
      M.caixa(p[0], p[1], ex, ey, 0.66, 0.66, 0.0, 0.5, fx, 2);
    }
    // ilhas e bombas
    for (const j of [-1, 1]) {
      const q = R.at(cs, ct + j * cd * 0.2); M.caixa(q[0], q[1], ex, ey, cw * 0.62, 1.2, 0.1, 0.3, CONCRETO, 6);
      const nb = cw > 16 ? 3 : 2;
      for (let i = 0; i < nb; i++) {
        const b = R.at(cs + (i - (nb - 1) / 2) * (cw * 0.62 / nb), ct + j * cd * 0.2);
        M.caixa(b[0], b[1], ex, ey, 0.9, 0.6, 0.3, 1.9, BOMBA, 6); M.caixa(b[0], b[1], ex, ey, 0.92, 0.62, 1.5, 1.85, fx, 2);
      }
    }
    // loja de conveniência nos fundos
    const fundo = -D / 2 + 0.6, frente = ct - cd / 2 - 1.2, sd = Math.max(4, frente - fundo), sw = Math.min(W * 0.46, 15);
    const ss = -W / 2 + sw / 2 + 1.5 + (hs % 3), sp = R.at(ss, fundo + sd / 2), H = 4.2, pc = PAREDES[hs % PAREDES.length];
    M.caixa(sp[0], sp[1], ex, ey, sw, sd, 0, H, pc, 0);
    M.caixa(sp[0], sp[1], ex, ey, sw - 0.6, sd - 0.6, H, H + 0.08, TELHADO, 4);
    M.caixa(sp[0], sp[1], ex, ey, sw + 0.2, sd + 0.2, H - 1.0, H - 0.04, fx, 2);   // faixa da loja (o telhado fica por cima)
    const v0 = R.at(ss - sw / 2 + 0.7, fundo + sd + 0.04), v1 = R.at(ss + sw / 2 - 0.7, fundo + sd + 0.04);
    M.quad([v0[0], v0[1], 0.3], [v1[0], v1[1], 0.3], [v1[0], v1[1], 2.7], [v0[0], v0[1], 2.7], VIDRO, 1);
    const mq = R.at(ss - sw * 0.2, fundo + sd * 0.4); M.caixa(mq[0], mq[1], ex, ey, 1.6, 1.1, H + 0.08, H + 0.9, MAQ, 6);
    return 0;
  }

  /* ---------- shaders (mesmos do farmacias-3d.js) ---------- */
  const VS = 'precision highp float;attribute vec3 a_p;attribute vec3 a_n;attribute vec3 a_c;attribute float a_m;attribute vec2 a_u;' +
    'uniform mat4 u_m;varying vec3 v_c;varying float v_m;varying vec2 v_u;varying float v_l;varying vec3 v_p;' +
    'void main(){v_c=a_c;v_m=a_m;v_u=a_u;v_p=a_p;' +
    'v_l=0.70+0.34*max(dot(a_n,normalize(vec3(-0.45,0.55,0.9))),0.0)-0.05*max(dot(a_n,normalize(vec3(0.5,-0.6,0.2))),0.0);' +
    'gl_Position=u_m*vec4(a_p.x,-a_p.y,a_p.z,1.0);}';
  const FS = 'precision mediump float;uniform sampler2D u_t;uniform float u_n;' +
    'varying vec3 v_c;varying float v_m;varying vec2 v_u;varying float v_l;varying vec3 v_p;' +
    'void main(){vec3 c=v_c;float em=0.0;' +
    'if(v_m>0.5&&v_m<1.5){float m=fract((v_p.x+v_p.y)/1.8);c=mix(c*0.55,mix(c,vec3(0.78,0.86,0.9),smoothstep(0.3,3.0,v_p.z)),step(0.07,m));em=0.85*step(0.07,m);}' +
    'else if(v_m>1.5&&v_m<2.5){em=0.4;}' +
    'else if(v_m>2.5&&v_m<3.5){c=texture2D(u_t,v_u).rgb;em=0.9;}' +
    'else if(v_m>3.5&&v_m<4.5){c*=0.93+0.07*step(0.5,fract((v_p.x*0.37+v_p.y*0.93)*1.25));}' +
    'else if(v_m>6.5){em=1.0;}' +
    'else if(v_m<0.5){c*=mix(0.8,1.0,smoothstep(0.0,1.2,v_p.z));}' +
    'vec3 d=c*(v_m>2.5&&v_m<3.5||v_m>6.5?max(v_l,0.97):v_l);vec3 col=mix(d,d*vec3(0.34,0.37,0.5),u_n);' +
    'if(em>0.0){vec3 glow=v_m>0.5&&v_m<1.5?vec3(1.0,0.9,0.66):c*1.3;col=mix(col,glow,u_n*em);}' +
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
          origem = MC.fromLngLat([-54.58, -25.53]); u = origem.meterInMercatorCoordinateUnits();
          const oxy = (ll) => { const p = MC.fromLngLat(ll); return [(p.x - origem.x) / u, -(p.y - origem.y) / u]; };
          const cel = new Map(), sinais = dados.s.map((s) => {
            const sg = sinal(dados.nomes[s[5]] || '', s[6]), k = [sg.top, sg.txt, sg.bg, sg.fg].join('|');
            if (!cel.has(k) && cel.size < CAP) cel.set(k, cel.size);
            return { sg, cel: cel.has(k) ? cel.get(k) : 0 };
          });
          const cv = atlas(cel);
          const porBloco = new Map(), bloco = (x, y) => {
            const k = Math.floor(x / BLOCO) + ',' + Math.floor(y / BLOCO);
            if (!porBloco.has(k)) porBloco.set(k, { M: new Malha(), x: (Math.floor(x / BLOCO) + 0.5) * BLOCO, y: (Math.floor(y / BLOCO) + 0.5) * BLOCO });
            return porBloco.get(k).M;
          };
          dados.s.forEach((s, i) => { const [ox, oy] = oxy([s[0], s[1]]); S.totens += posto(bloco(ox, oy), s, ox, oy, sinais[i].sg, UV(sinais[i].cel)); });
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
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        } catch (e) { S.erro = String(e); console.warn('postos-3d', e); blocos.length = 0; }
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

  /* ---------- tira o bloco genérico e as árvores embaixo dos postos; convive com os filtros do mercados-3d.js e do farmacias-3d.js ---------- */
  const CAMADAS_PREDIO = ['footprints-walls', 'footprints-roofs'], MX = 111320 * Math.cos(25.53 * Math.PI / 180), MY = 110574;
  function lotes(dados) {   // polígonos (lon/lat) dos lotes completos, 1 m de folga, para o filtro "within" das árvores
    return dados.s.filter((s) => s[7] === 0).map((s) => {
      const a = s[2] * Math.PI / 180, nx = Math.cos(a), ny = Math.sin(a), ex = -ny, ey = nx, hw = s[3] / 2 + 1, hd = s[4] / 2 + 1;
      const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([i, j]) => [+(s[0] + (ex * i * hw + nx * j * hd) / MX).toFixed(6), +(s[1] + (ey * i * hw + ny * j * hd) / MY).toFixed(6)]);
      return [ring];
    });
  }
  function instalaFiltro(ids, polys) {
    const EXCL = ids.length ? ['!', ['in', ['id'], ['literal', ids]]] : null, MARCA = EXCL && JSON.stringify(EXCL);
    const ARV = polys.length ? ['!', ['within', { type: 'MultiPolygon', coordinates: polys }]] : null, MARCA2 = ARV && JSON.stringify(ARV);
    const junta = (f, E, M) => (!E ? f : !f ? E : JSON.stringify(f).indexOf(M) >= 0 ? f : ['all', f, E]);
    const orig = map.setFilter.bind(map);
    map.setFilter = function (id, f, o) {
      if (CAMADAS_PREDIO.indexOf(id) >= 0) f = junta(f, EXCL, MARCA); else if (id === 'veg-trees') f = junta(f, ARV, MARCA2);
      return orig(id, f, o);
    };
    for (const id of CAMADAS_PREDIO) if (map.getLayer(id) && EXCL) orig(id, junta(map.getFilter(id), EXCL, MARCA));
    if (ARV && map.getLayer('veg-trees')) orig('veg-trees', junta(map.getFilter('veg-trees'), ARV, MARCA2));
    S.escondidos = ids.length; S.lotes = polys.length;
  }

  async function carrega() {
    pedido = true;
    try {
      const r = await fetch(URL_DADOS); if (!r.ok) throw new Error('postos ' + r.status);
      const txt = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text();
      const dados = JSON.parse(txt);
      instalaFiltro(dados.esconder, lotes(dados));
      const antes = map.getLayer('veg-trees') ? 'veg-trees' : undefined;
      map.addLayer(camada(dados), antes);
      S.postos = dados.s.length;
    } catch (e) { pedido = false; S.erro = String(e); console.warn('postos-3d', e); }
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
