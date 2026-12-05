/* Marcos de Foz em modelo próprio (low-poly feito aqui no código, sem arquivo e sem licença de terceiros):
   - Marco das Três Fronteiras (obelisco verde e amarelo, na ponta do Brasil)
   - Mesquita Omar Ibn Al-Khattab (prédio branco, cúpula e minarete)
   - Templo Budista Chen Tien (salão com telhados em dois andares e o Buda dourado)
   - Parque das Aves (viveiro em cúpula de tela e a casa da entrada)
   Coordenadas do OpenStreetMap (© colaboradores do OpenStreetMap, ODbL). Tamanho um pouco exagerado, como o resto
   do mapa (árvores de 15 m), para aparecer de longe. Uma camada WebGL só, desenhada a partir do zoom 13,5 ou no voo,
   e só os marcos a menos de ~7 km do centro da vista. Nada a baixar (a malha é gerada na hora, ~40 KB de memória).
   Para desligar: ?marcosfoz=0 na URL. */
(function () {
  'use strict';
  if (/[?&]marcosfoz=0\b/.test(location.search)) return;
  const MIN_Z = 13.5, LONGE_M = 7000, DEG = Math.PI / 180;
  const S = { marcos: 0, vertices: 0, desenhados: 0 };
  window.__MARCOS_FOZ__ = S;
  let map = null;

  /* ---------- construtor de malha (flat shading): pos(3) normal(3) cor(3) emissivo(1) ---------- */
  function Malha() { this.v = []; }
  Malha.prototype.tri = function (a, b, c, cor, em) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) this.v.push(p[0], p[1], p[2], nx, ny, nz, cor[0], cor[1], cor[2], em || 0);
  };
  Malha.prototype.quad = function (a, b, c, d, cor, em) { this.tri(a, b, c, cor, em); this.tri(a, c, d, cor, em); };
  const rot = (x, y, ang) => [x * Math.cos(ang) - y * Math.sin(ang), x * Math.sin(ang) + y * Math.cos(ang)];
  // prisma de base retangular (pode afinar no topo: k = fator do topo)
  Malha.prototype.caixa = function (cx, cy, z0, w, d, h, cor, ang, k, corTopo) {
    ang = ang || 0; k = k == null ? 1 : k;
    const P = (sx, sy, z, f) => { const r = rot(sx * w / 2 * f, sy * d / 2 * f, ang); return [cx + r[0], cy + r[1], z]; };
    const b = [P(-1, -1, z0, 1), P(1, -1, z0, 1), P(1, 1, z0, 1), P(-1, 1, z0, 1)], t = [P(-1, -1, z0 + h, k), P(1, -1, z0 + h, k), P(1, 1, z0 + h, k), P(-1, 1, z0 + h, k)];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(b[i], b[j], t[j], t[i], cor); }
    this.quad(t[0], t[1], t[2], t[3], corTopo || cor);
  };
  // pirâmide de 4 lados
  Malha.prototype.piramide = function (cx, cy, z0, w, d, h, cor, ang) {
    const P = (sx, sy) => { const r = rot(sx * w / 2, sy * d / 2, ang || 0); return [cx + r[0], cy + r[1], z0]; };
    const b = [P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)], t = [cx, cy, z0 + h];
    for (let i = 0; i < 4; i++) this.tri(b[i], b[(i + 1) % 4], t, cor);
  };
  // cilindro / cone (r1 no topo), n lados
  Malha.prototype.cilindro = function (cx, cy, z0, r0, r1, h, n, cor, tampa) {
    for (let i = 0; i < n; i++) {
      const a0 = i / n * 2 * Math.PI, a1 = (i + 1) / n * 2 * Math.PI;
      const b0 = [cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0, z0], b1 = [cx + Math.cos(a1) * r0, cy + Math.sin(a1) * r0, z0];
      const t0 = [cx + Math.cos(a0) * r1, cy + Math.sin(a0) * r1, z0 + h], t1 = [cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1, z0 + h];
      if (r1 > 0.001) this.quad(b0, b1, t1, t0, cor); else this.tri(b0, b1, t0, cor);
      if (tampa && r1 > 0.001) this.tri(t0, t1, [cx, cy, z0 + h], tampa);
    }
  };
  // cúpula (meia esfera achatada por f), n lados x m anéis
  Malha.prototype.cupula = function (cx, cy, z0, r, f, n, m, cor, em) {
    const P = (i, j) => { const a = i / n * 2 * Math.PI, e = j / m * Math.PI / 2; return [cx + Math.cos(a) * Math.cos(e) * r, cy + Math.sin(a) * Math.cos(e) * r, z0 + Math.sin(e) * r * f]; };
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      if (j === m - 1) this.tri(P(i, j), P(i + 1, j), P(i, j + 1), cor, em);
      else this.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), cor, em);
    }
  };
  // telhado de quatro águas com beiral levantado nas pontas (estilo templo)
  Malha.prototype.telhadoTemplo = function (cx, cy, z0, w, d, h, cor, ang) {
    const lev = h * 0.35;
    const P = (x, y, z) => { const r = rot(x, y, ang || 0); return [cx + r[0], cy + r[1], z0 + z]; };
    const c = [P(-w / 2, -d / 2, lev), P(w / 2, -d / 2, lev), P(w / 2, d / 2, lev), P(-w / 2, d / 2, lev)];
    const m = [P(0, -d / 2, 0), P(w / 2, 0, 0), P(0, d / 2, 0), P(-w / 2, 0, 0)];   // meio dos lados mais baixo (curva)
    const r0 = P(-w * 0.22, 0, h), r1 = P(w * 0.22, 0, h);
    // cada lado: dois triângulos curvos (ponta levantada -> meio baixo -> cumeeira)
    this.tri(c[0], m[0], r0, cor); this.tri(m[0], c[1], r1, cor); this.tri(m[0], r1, r0, cor);
    this.tri(c[2], m[2], r1, cor); this.tri(m[2], c[3], r0, cor); this.tri(m[2], r0, r1, cor);
    this.tri(c[1], m[1], r1, cor); this.tri(m[1], c[2], r1, cor);
    this.tri(c[3], m[3], r0, cor); this.tri(m[3], c[0], r0, cor);
  };

  const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

  /* ---------- os marcos ---------- */
  function marcoTresFronteiras() {
    const g = new Malha(), verde = hex('#1f8a4c'), amarelo = hex('#f2cf2e'), pedra = hex('#c9c3b5'), piso = hex('#a59e8f');
    g.cilindro(0, 0, 0, 9, 9, 0.5, 20, piso, piso);                     // praça redonda
    g.caixa(0, 0, 0.5, 3.6, 3.6, 1.4, pedra);                           // base
    g.caixa(0, 0, 1.9, 2.4, 2.4, 4.2, verde, 0, 0.82);                  // obelisco: metade de baixo verde
    g.caixa(0, 0, 6.1, 2.4 * 0.82, 2.4 * 0.82, 4.2, amarelo, 0, 0.62);  // metade de cima amarela
    g.piramide(0, 0, 10.3, 2.4 * 0.82 * 0.62, 2.4 * 0.82 * 0.62, 1.6, amarelo);
    return g;
  }
  function mesquita() {
    const g = new Malha(), branco = hex('#f1efe8'), cinza = hex('#d9d6cc'), cup = hex('#e9eef0'), ouro = hex('#d9b13b'), janela = hex('#3f6f86');
    g.caixa(0, 0, 0, 30, 26, 9, branco, 0, 1, cinza);
    // janelas em arco (faixas escuras) nas fachadas maiores
    for (let i = -2; i <= 2; i++) { g.caixa(i * 5, -13.05, 2.5, 2.2, 0.2, 4.2, janela, 0, 1); g.caixa(i * 5, 13.05, 2.5, 2.2, 0.2, 4.2, janela, 0, 1); }
    g.cilindro(0, 0, 9, 8.5, 8.5, 3, 16, branco);                       // tambor
    g.cupula(0, 0, 12, 8.5, 1.0, 16, 6, cup);                            // cúpula
    g.cilindro(0, 0, 20.5, 0.35, 0.05, 3.2, 6, ouro);                    // ponteira
    g.cilindro(0, 0, 23.2, 0.6, 0.6, 0.15, 6, ouro);
    // minarete na quina
    g.cilindro(17, 15, 0, 2.2, 1.9, 30, 10, branco);
    g.cilindro(17, 15, 24, 3.1, 3.1, 1.2, 10, cinza, cinza);              // varanda
    g.cilindro(17, 15, 30, 2.0, 0.1, 5.5, 10, cup);                       // cone
    g.cilindro(17, 15, 35.3, 0.18, 0.05, 1.6, 5, ouro);
    return g;
  }
  function templo() {
    const g = new Malha(), parede = hex('#e7d8b8'), coluna = hex('#a8302a'), telha = hex('#c2552b'), telha2 = hex('#8f3b22'), ouro = hex('#e2b13c'), ouro2 = hex('#c18f22'), piso = hex('#bdb6a6');
    const a = 8 * DEG;
    g.caixa(0, 0, 0, 40, 30, 1.6, piso, a);                              // plataforma
    g.caixa(0, 0, 1.6, 30, 20, 8, parede, a);
    for (let i = -3; i <= 3; i++) { const p = rot(i * 4.6, -10.6, a); g.caixa(p[0], p[1], 1.6, 0.9, 0.9, 8, coluna, a); }
    g.telhadoTemplo(0, 0, 9.6, 36, 26, 5.5, telha, a);
    g.caixa(0, 0, 13.4, 18, 12, 3.2, parede, a);
    g.telhadoTemplo(0, 0, 16.6, 23, 17, 4.5, telha2, a);
    // Buda dourado sentado, à frente do salão
    const b = rot(0, -36, a), bx = b[0], by = b[1];
    g.caixa(bx, by, 0, 9, 9, 2.2, piso, a);                              // pedestal
    g.cilindro(bx, by, 2.2, 4.2, 3.6, 1.2, 12, ouro2, ouro2);              // flor de lótus (base)
    g.cupula(bx, by, 3.4, 3.8, 0.55, 12, 3, ouro);                        // pernas cruzadas
    g.cilindro(bx, by, 4.2, 2.5, 1.6, 4.4, 12, ouro);                     // corpo
    g.cupula(bx, by, 8.4, 1.75, 1.0, 12, 4, ouro);                        // cabeça
    g.cilindro(bx, by, 10.0, 0.6, 0.1, 1.0, 8, ouro2);                    // coque
    return g;
  }
  function parqueDasAves() {
    const g = new Malha(), tela = hex('#6f9f86'), aro = hex('#3d5a48'), madeira = hex('#8a6440'), teto = hex('#3f7a4a'), verde = hex('#4c8f3a');
    // viveiro: cúpula de tela (aros + painéis translúcidos marcados com emissivo<0 = transparência)
    g.cupula(0, 0, 0, 26, 0.62, 18, 5, tela, -0.55);
    g.cilindro(0, 0, 0, 26.4, 26.4, 1.2, 18, aro);                        // mureta
    for (let i = 0; i < 6; i++) { const r = rot(14, 0, i * 1.1); g.cilindro(r[0], r[1], 0, 0.6, 0.5, 6, 6, madeira); g.cupula(r[0], r[1], 5, 3.4, 0.8, 8, 2, verde); }   // árvores do viveiro
    // casa da entrada (telhado verde), a sudeste do viveiro
    g.caixa(44, -30, 0, 22, 12, 4.5, madeira, 20 * DEG);
    g.piramide(44, -30, 4.5, 25, 15, 4, teto, 20 * DEG);
    return g;
  }
  const MARCOS = [
    { nome: 'Marco das Três Fronteiras', ll: [-54.5902488, -25.5901531], ang: 0, esc: 1.6, fn: marcoTresFronteiras },
    { nome: 'Mesquita Omar Ibn Al-Khattab', ll: [-54.578628, -25.520605], ang: 0, fn: mesquita },
    { nome: 'Templo Budista Chen Tien', ll: [-54.598813, -25.474282], ang: 0, fn: templo },
    { nome: 'Parque das Aves', ll: [-54.483812, -25.614646], ang: 0, fn: parqueDasAves }
  ];

  const VS = '#version 300 es\nin vec3 a_p;in vec3 a_n;in vec3 a_c;in float a_e;uniform mat4 u_m;uniform float u_noite;out vec3 v_c;out float v_a;' +
    'void main(){vec3 L=normalize(vec3(-0.45,0.35,0.82));vec3 N=a_n.z<-0.05?-a_n:a_n;float d=max(dot(N,L),0.0);float amb=0.52+0.18*N.z;' +
    'vec3 dia=a_c*(amb+0.55*d);' +
    // à noite: cidade escura + iluminação de destaque de baixo para cima (holofotes quentes)
    'float hol=clamp(1.0-a_p.z/40.0,0.0,1.0);vec3 noi=a_c*(0.16+0.12*d)+a_c*vec3(1.0,0.8,0.55)*0.55*hol;' +
    'v_c=mix(dia,noi,u_noite);v_a=a_e<0.0?(1.0+a_e):1.0;gl_Position=u_m*vec4(a_p,1.0);}';
  const FS = '#version 300 es\nprecision mediump float;in vec3 v_c;in float v_a;out vec4 o;void main(){o=vec4(v_c*v_a,v_a);}';

  function camada() {
    let gl, prog, vao, buf, loc = {}, partes = [];
    const M = new Float32Array(16);
    return {
      id: 'marcos-foz', type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        gl = g;
        const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
        prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
        loc.m = gl.getUniformLocation(prog, 'u_m'); loc.n = gl.getUniformLocation(prog, 'u_noite');
        const tudo = []; let v0 = 0;
        for (const mk of MARCOS) {
          const malha = mk.fn(); const n = malha.v.length / 10;
          if (mk.esc) for (let i = 0; i < n; i++) { malha.v[i * 10] *= mk.esc; malha.v[i * 10 + 1] *= mk.esc; malha.v[i * 10 + 2] *= mk.esc; }
          // opacos primeiro, translúcidos (emissivo < 0) no fim de cada marco
          const op = [], tr = [];
          for (let i = 0; i < n; i += 3) { const e = malha.v[i * 10 + 9]; const tri = malha.v.slice(i * 10, (i + 3) * 10); (e < 0 ? tr : op).push(...tri); }
          tudo.push(...op, ...tr);
          const mc = window.maplibregl.MercatorCoordinate.fromLngLat(mk.ll, 0);
          partes.push({ mk, mc, u: mc.meterInMercatorCoordinateUnits(), v0, nOp: op.length / 10, nTr: tr.length / 10 });
          v0 += (op.length + tr.length) / 10;
        }
        S.marcos = partes.length; S.vertices = v0;
        vao = gl.createVertexArray(); gl.bindVertexArray(vao);
        buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(tudo), gl.STATIC_DRAW);
        const at = (nm, n, off) => { const l = gl.getAttribLocation(prog, nm); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 40, off); };
        at('a_p', 3, 0); at('a_n', 3, 12); at('a_c', 3, 24); at('a_e', 1, 36);
        gl.bindVertexArray(null);
      },
      render(g, mat) {
        const voo = !!(window.__VOO__ && window.__VOO__.ativo);
        if (!voo && map.getZoom() < MIN_Z) return;
        const c = map.getCenter(), mx = 111320 * Math.cos(c.lat * DEG);
        const nf = window.__FOZ_NIGHT__, noite = nf && typeof nf.phase === 'number' ? Math.max(0, Math.min(1, nf.phase)) : 0;
        gl.useProgram(prog); gl.bindVertexArray(vao); gl.uniform1f(loc.n, noite);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
        let n = 0;
        for (const p of partes) {
          if (Math.hypot((p.mk.ll[0] - c.lng) * mx, (p.mk.ll[1] - c.lat) * 110574) > LONGE_M) continue;
          // y local cresce para o norte: mercator y cresce para o sul, por isso o -u na segunda coluna
          for (let r = 0; r < 4; r++) { M[r] = mat[r] * p.u; M[4 + r] = -mat[4 + r] * p.u; M[8 + r] = mat[8 + r] * p.u; M[12 + r] = mat[r] * p.mc.x + mat[4 + r] * p.mc.y + mat[12 + r]; }
          gl.uniformMatrix4fv(loc.m, false, M);
          gl.disable(gl.BLEND); gl.depthMask(true);
          gl.drawArrays(gl.TRIANGLES, p.v0, p.nOp);
          if (p.nTr) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, p.v0 + p.nOp, p.nTr); gl.depthMask(true); gl.disable(gl.BLEND); }
          n++;
        }
        gl.bindVertexArray(null);
        S.desenhados = n;
      }
    };
  }
  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && window.maplibregl)) { setTimeout(boot, 300); return; }
    map = s.map;
    try {
      // antes dos rótulos (símbolos), junto com os outros 3D
      const L = map.getStyle().layers, sym = L.find((l) => l.type === 'symbol');
      map.addLayer(camada(), map.getLayer('arvores-3d') ? 'arvores-3d' : (sym ? sym.id : undefined));
    } catch (e) { console.warn('marcos-foz', e); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
