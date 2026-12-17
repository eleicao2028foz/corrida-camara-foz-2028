/* Lazer 3D: campos de futebol e quadras dos bairros, clubes de tênis e quadras de areia, ICLI (Iate Clube Lago de Itaipu),
   cemitérios, canteiros centrais das avenidas duplas e ciclovias — tudo do OpenStreetMap (data/lazer/lazer.json.gz, gerado por
   data/gen_lazer.py). Objetos desenhados em código (low-poly, cores chapadas no estilo do mapa), geometria juntada por célula de
   400 m: uma chamada de desenho por célula. Dados só baixam a partir do zoom 14,6; só desenha do zoom 15 para cima, até 1,7 km do
   centro da vista; a mais de 750 m entra a versão leve (sem alambrado, traves, árvores e túmulos detalhados).
   - Campos: gramado listrado com linhas e traves (campo grande), society com grama sintética e alambrado, quadras poliesportivas
     com piso colorido, linhas, traves de futsal, tabelas de basquete e alambrado baixo; tênis de saibro com rede e alambrado alto;
     quadras de areia (vôlei de praia / beach tennis) com fitas e rede; pista de skate.
   - Cemitérios: muro branco com portão, alamedas, fileiras de túmulos e jazigos (lápides, cruzes, capelinhas), ciprestes e árvores.
   - Canteiros centrais: meio-fio, grama, palmeiras, árvores e arbustos. Ciclovias: faixa vermelha com bordas brancas e eixo tracejado.
   - ICLI: gramado, molhe, píer e trapiches, marina com barcos e veleiros, piscinas, quadra de areia, campo e mastros.
   À noite, piscinas acendem. Para desligar: ?lazer=0 na URL. */
(function () {
  'use strict';
  if (/[?&]lazer=0\b/.test(location.search) || window.__LAZER_3D__) return;
  const URL_D = 'data/lazer/lazer.json.gz?v=lazer-v4', Z_LOAD = 14.6, MIN_Z = 15, LONGE_M = 1700, PERTO_M = 750, CEL = 400, DEG = Math.PI / 180, MY = 110574;
  const S = { celulas: 0, montadas: 0, tris: 0, desenhadas: 0, ms: 0, erro: null, campos: 0, cemiterios: 0, canteiros: 0, ciclovias: 0, tumulos: 0 };
  window.__LAZER_3D__ = S;
  let map = null, D = null, pedido = false;

  /* ---------- malha: x leste, y norte, z para cima (metros); 10 floats por vértice: posição, normal, cor, brilho ---------- */
  function Malha() { this.v = []; }
  const P = Malha.prototype;
  P.tri = function (a, b, c, col, e) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l; const E = e || 0;
    for (const p of [a, b, c]) this.v.push(p[0], p[1], p[2], nx, ny, nz, col[0], col[1], col[2], E);
  };
  P.quad = function (a, b, c, d, col, e) { this.tri(a, b, c, col, e); this.tri(a, c, d, col, e); };
  P.caixa = function (cx, cy, z0, sx, sy, sz, col, e) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z1 = z0 + sz;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col, e);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col, e);
    this.quad([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], col, e);
    this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], col, e);
    this.quad([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], col, e);
  };
  P.plano = function (x0, y0, x1, y1, z, col, e) { this.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], col, e); };
  P.cilindro = function (cx, cy, z0, z1, r0, r1, seg, col, tampa, e) {
    for (let i = 0; i < seg; i++) {
      const a = i / seg * Math.PI * 2, b = (i + 1) / seg * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      if (r1 > 0.001) this.quad([cx + ca * r0, cy + sa * r0, z0], [cx + cb * r0, cy + sb * r0, z0], [cx + cb * r1, cy + sb * r1, z1], [cx + ca * r1, cy + sa * r1, z1], col, e);
      else this.tri([cx + ca * r0, cy + sa * r0, z0], [cx + cb * r0, cy + sb * r0, z0], [cx, cy, z1], col, e);
      if (tampa && r1 > 0.001) this.tri([cx, cy, z1], [cx + ca * r1, cy + sa * r1, z1], [cx + cb * r1, cy + sb * r1, z1], tampa, e);
    }
  };
  P.barra = function (a, b, r, col, e) {   // barra fina entre dois pontos (4 faces)
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1;
    const d = [dx / L, dy / L, dz / L]; const s = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    let p = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]]; const lp = Math.hypot(p[0], p[1], p[2]); p = p.map((v) => v / lp * r);
    const q = [d[1] * p[2] - d[2] * p[1], d[2] * p[0] - d[0] * p[2], d[0] * p[1] - d[1] * p[0]];
    const c = (o, k) => [o[0] + p[0] * k[0] + q[0] * k[1], o[1] + p[1] * k[0] + q[1] * k[1], o[2] + p[2] * k[0] + q[2] * k[1]];
    const K = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) { const k0 = K[i], k1 = K[(i + 1) % 4]; this.quad(c(a, k0), c(a, k1), c(b, k1), c(b, k0), col, e); }
  };
  P.copa = function (cx, cy, z, r, h, col) {   // copa low-poly (duas pirâmides hexagonais)
    const n = 6, m = z + h * 0.45;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + 0.3, b = (i + 1) / n * Math.PI * 2 + 0.3;
      const pa = [cx + Math.cos(a) * r, cy + Math.sin(a) * r, m], pb = [cx + Math.cos(b) * r, cy + Math.sin(b) * r, m];
      this.tri(pa, pb, [cx, cy, z + h], col); this.tri(pb, pa, [cx, cy, z], col);
    }
  };
  // junta outra malha girada (graus) e transladada
  P.junta = function (o, cx, cy, ang, z0) {
    const c = Math.cos(ang * DEG), s = Math.sin(ang * DEG), v = o.v, dz = z0 || 0;
    for (let i = 0; i < v.length; i += 10) {
      const x = v[i], y = v[i + 1], nx = v[i + 3], ny = v[i + 4];
      this.v.push(cx + x * c - y * s, cy + x * s + y * c, v[i + 2] + dz, nx * c - ny * s, nx * s + ny * c, v[i + 5], v[i + 6], v[i + 7], v[i + 8], v[i + 9]);
    }
  };
  // fita ao longo de uma poligonal (pontos [x,y]), largura w, deslocada 'off' para a esquerda
  P.fita = function (pts, w, z, col, off, e) {
    const n = pts.length; if (n < 2) return; const o = off || 0, L = [], R = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      let k = 1;
      if (i > 0 && i < n - 1) { const d1 = norm(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); k = 1 / Math.max(0.5, d1[0] * dx + d1[1] * dy); }
      const nx = -dy * k, ny = dx * k, p = pts[i];
      L.push([p[0] + nx * (o + w / 2), p[1] + ny * (o + w / 2), z]); R.push([p[0] + nx * (o - w / 2), p[1] + ny * (o - w / 2), z]);
    }
    for (let i = 0; i < n - 1; i++) this.quad(R[i], R[i + 1], L[i + 1], L[i], col, e);
  };
  P.tracejado = function (pts, w, z, col, traco, vao) {
    let resto = 0, on = true;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (L < 0.01) continue;
      let t = 0;
      while (t < L) {
        const passo = Math.min((on ? traco : vao) - resto, L - t);
        if (on) { const p0 = [a[0] + dx * t / L, a[1] + dy * t / L], p1 = [a[0] + dx * (t + passo) / L, a[1] + dy * (t + passo) / L]; this.fita([p0, p1], w, z, col); }
        t += passo; resto += passo;
        if (resto >= (on ? traco : vao) - 1e-6) { resto = 0; on = !on; }
      }
    }
  };
  // caixa girada: centro, comprimento (ao longo de ang), largura, altura
  P.caixaR = function (cx, cy, z0, sx, sy, sz, ang, col, e) { const t = new Malha(); t.caixa(0, 0, z0, sx, sy, sz, col, e); this.junta(t, cx, cy, ang); };
  P.muro = function (a, b, z0, h, esp, col) { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (L < 0.05) return; this.caixaR((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z0, L, esp, h, Math.atan2(dy, dx) / DEG, col); };
  // polígono triangulado (gerador): v = [x,y,...] já no sistema local, i = índices
  P.chao = function (v, idx, z, col, e) { for (let k = 0; k < idx.length; k += 3) { const a = idx[k] * 2, b = idx[k + 1] * 2, c = idx[k + 2] * 2; this.tri([v[a], v[a + 1], z], [v[b], v[b + 1], z], [v[c], v[c + 1], z], col, e); } };
  function norm(x, y) { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; }
  const C = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  function hash(x, y) { let h = Math.imul(Math.round(x * 10) | 0, 73856093) ^ Math.imul(Math.round(y * 10) | 0, 19349663); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }

  const BR = C('#f4f4ef'), GRAMA = C('#4f9a3e'), GRAMA2 = C('#5aa749'), SINT = C('#3f9c4e'), SINT2 = C('#48a858'), FERRO = C('#3a4442'),
    ALAMB = C('#2d4a3c'), REDE = C('#d9dcd8'), REDE_E = C('#26302c'), SAIBRO = C('#bd6139'), SAIBRO2 = C('#a8532f'), AREIA = C('#dcc48e'),
    FITA = C('#2f6fc0'), MADEIRA = C('#8a6440'), CONC = C('#b9b6ad'), LARANJA = C('#e0722c'), MURO = C('#ebe7dd'), CAPA = C('#b7b0a1'),
    CHAO_CEM = C('#a9ad8c'), ALAMEDA = C('#cfc8b6'), FOLHA = C('#3d7a38'), FOLHA2 = C('#4f8c3e'), CIPRESTE = C('#2c5532'), TRONCO = C('#6e5640'),
    PALMEIRA = C('#8d806c'), MEIOFIO = C('#d3cec3'), GRAMA_C = C('#6aa84f'), GRAMA_C2 = C('#73b056'), ARBUSTO = C('#4c8a3c'),
    CICLO = C('#c4392e'), AMARELO = C('#f0c419'), AGUA = C('#3fb3d9'), DECK = C('#ece8dc'), PEDRA = C('#77736b'), CASCO = C('#f3f3f0');
  const PISOS = [[C('#2f6db0'), C('#3f8a5a')], [C('#3a8f57'), C('#b85a3c')], [C('#b85a3c'), C('#3f8a5a')], [C('#2f6db0'), C('#c9c3b3')], [C('#3d7f9f'), C('#2e6a4a')]];
  const TUM = [C('#ece9e2'), C('#e2ddd2'), C('#8a8a88'), C('#3a3a3c'), C('#d8ccb4'), C('#bfb8ab')];

  /* ---------- peças ---------- */
  function alambrado(m, L, W, h, passo) {   // retângulo centrado, tela translúcida + postes
    const cs = [[-L / 2, -W / 2], [L / 2, -W / 2], [L / 2, W / 2], [-L / 2, W / 2]];
    for (let i = 0; i < 4; i++) {
      const a = cs[i], b = cs[(i + 1) % 4], Ls = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(Ls / passo));
      m.quad([a[0], a[1], 0.05], [b[0], b[1], 0.05], [b[0], b[1], h], [a[0], a[1], h], ALAMB, -0.62);
      for (let k = 0; k < n; k++) { const t = k / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; m.barra([x, y, 0], [x, y, h + 0.05], 0.04, FERRO); }
      m.barra([a[0], a[1], h], [b[0], b[1], h], 0.03, FERRO);
    }
  }
  function linha(m, x0, y0, x1, y1, z, w, col) { m.fita([[x0, y0], [x1, y1]], w || 0.12, z, col || BR); }
  function retLinhas(m, L, W, z, w, col) { const a = L / 2, b = W / 2; linha(m, -a, -b, a, -b, z, w, col); linha(m, a, -b, a, b, z, w, col); linha(m, a, b, -a, b, z, w, col); linha(m, -a, b, -a, -b, z, w, col); }
  function arco(m, cx, cy, r, a0, a1, z, w, col, seg) {
    const n = seg || 20, pts = [];
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
    m.fita(pts, w || 0.12, z, col || BR);
  }
  function trave(m, x, s, larg, alt, rede) {   // gol em x (s = +1/-1 para fora)
    const y = larg / 2, r = 0.06;
    m.barra([x, -y, 0], [x, -y, alt], r, BR); m.barra([x, y, 0], [x, y, alt], r, BR); m.barra([x, -y, alt], [x, y, alt], r, BR);
    if (rede) {
      const xb = x + s * Math.min(1.4, alt * 0.6);
      m.quad([xb, -y, 0], [xb, y, 0], [xb, y, alt * 0.75], [xb, -y, alt * 0.75], REDE, -0.72);
      m.quad([x, -y, alt], [x, y, alt], [xb, y, alt * 0.75], [xb, -y, alt * 0.75], REDE, -0.72);
      m.quad([x, -y, 0], [xb, -y, 0], [xb, -y, alt * 0.75], [x, -y, alt], REDE, -0.72);
      m.quad([x, y, 0], [xb, y, 0], [xb, y, alt * 0.75], [x, y, alt], REDE, -0.72);
    }
  }
  function tabela(m, x, s) {   // tabela de basquete na linha de fundo x, virada para dentro (s = +1 lado positivo)
    const xp = x + s * 1.0, xt = x - s * 0.2;
    m.barra([xp, 0, 0], [xp, 0, 3.4], 0.07, FERRO); m.barra([xp, 0, 3.3], [xt, 0, 3.3], 0.05, FERRO);
    m.caixaR(xt, 0, 2.9, 0.06, 1.8, 1.05, 0, BR);
    const xr = xt - s * 0.4; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, b = (i + 1) / 8 * Math.PI * 2; m.barra([xr + Math.cos(a) * 0.23, Math.sin(a) * 0.23, 3.05], [xr + Math.cos(b) * 0.23, Math.sin(b) * 0.23, 3.05], 0.015, LARANJA); }
  }
  function redeMeio(m, W, z0, z1, poste) {   // rede no meio (x=0), de -W/2 a W/2
    const y = W / 2;
    m.quad([0, -y, z0], [0, y, z0], [0, y, z1 - 0.07], [0, -y, z1 - 0.07], REDE_E, -0.55);
    m.quad([0, -y, z1 - 0.07], [0, y, z1 - 0.07], [0, y, z1], [0, -y, z1], BR);
    m.barra([0, -y - 0.1, 0], [0, -y - 0.1, poste], 0.045, FERRO); m.barra([0, y + 0.1, 0], [0, y + 0.1, poste], 0.045, FERRO);
  }

  // campo/quadra em coordenadas próprias: x ao longo (L), y através (W)
  function campo(L, W, k, sd, leve) {
    const m = new Malha();
    if (k === 0 || k === 1) {   // futebol: grande (0) ou society (1)
      const g1 = k ? SINT : GRAMA, g2 = k ? SINT2 : GRAMA2;
      m.plano(-L / 2, -W / 2, L / 2, W / 2, 0.04, g1);
      const nb = Math.max(6, Math.round(L / 9)) | 0; for (let i = 0; i < nb; i += 2) m.plano(-L / 2 + L * i / nb, -W / 2, -L / 2 + L * (i + 1) / nb, W / 2, 0.045, g2);
      const Lf = L - (k ? 1.2 : 3), Wf = W - (k ? 1.2 : 3), z = 0.055;
      retLinhas(m, Lf, Wf, z); linha(m, 0, -Wf / 2, 0, Wf / 2, z);
      const rc = Math.min(9.15, Wf * 0.13); arco(m, 0, 0, rc, 0, Math.PI * 2, z, 0.12, BR, 24);
      const pd = Math.min(16.5, Lf * 0.157), pw = Math.min(40.3, Wf * 0.59), gd = Math.min(5.5, Lf * 0.052), gw = Math.min(18.3, Wf * 0.27);
      for (const s of [-1, 1]) {
        const x = s * Lf / 2;
        linha(m, x, -pw / 2, x - s * pd, -pw / 2, z); linha(m, x - s * pd, -pw / 2, x - s * pd, pw / 2, z); linha(m, x - s * pd, pw / 2, x, pw / 2, z);
        linha(m, x, -gw / 2, x - s * gd, -gw / 2, z); linha(m, x - s * gd, -gw / 2, x - s * gd, gw / 2, z); linha(m, x - s * gd, gw / 2, x, gw / 2, z);
        if (!leve) trave(m, x, s, k ? Math.min(5, Wf * 0.16) : Math.min(7.32, Wf * 0.11), k ? 2.0 : Math.min(2.44, 1.2 + L / 80), true);
      }
      if (k === 1 && !leve) alambrado(m, L, W, 4.2, 3);
      return m;
    }
    if (k === 7) {   // pista de skate: piso de concreto, 2 rampas e um caixote
      m.plano(-L / 2, -W / 2, L / 2, W / 2, 0.05, C('#a9aaa5'));
      for (const s of [-1, 1]) { const x0 = s * L / 2, x1 = s * (L / 2 - Math.min(5, L * 0.2)); m.quad([x1, -W / 3, 0.05], [x1, W / 3, 0.05], [x0, W / 3, 1.6], [x0, -W / 3, 1.6], CONC); m.quad([x0, -W / 3, 0.05], [x0, W / 3, 0.05], [x0, W / 3, 1.6], [x0, -W / 3, 1.6], C('#8f908b')); }
      m.caixa(0, 0, 0.05, Math.min(6, L * 0.25), 1.6, 0.45, C('#8f908b'));
      return m;
    }
    if (k === 6) {   // areia: vôlei de praia / beach tennis
      m.caixa(0, 0, 0, L, W, 0.12, AREIA);
      if (!leve) for (const s of [-1, 1]) { m.caixa(0, s * (W / 2 - 0.1), 0, L, 0.2, 0.25, MADEIRA); m.caixa(s * (L / 2 - 0.1), 0, 0, 0.2, W, 0.25, MADEIRA); }
      const sc = Math.min(1, (L - 2) / 16, (W - 1) / 8), cl = 16 * sc, cw = 8 * sc;
      retLinhas(m, cl, cw, 0.13, 0.07, FITA);
      if (!leve) redeMeio(m, cw + 0.6, 0.95, 1.75, 1.8);
      return m;
    }
    if (k === 5 || k === 8) {   // tênis: saibro (5) ou piso duro (8); polígono grande vira várias quadras lado a lado
      const fundo = k === 5 ? SAIBRO2 : C('#3c7a52'), piso = k === 5 ? SAIBRO : C('#3f7fa8');
      m.plano(-L / 2, -W / 2, L / 2, W / 2, 0.04, fundo);
      const nW = Math.max(1, Math.min(6, Math.floor(W / 15.5))), nL = Math.max(1, Math.min(3, Math.floor(L / 34))), Ls = L / nL, Ws = W / nW;
      const s = Math.min(1, (Ls - 3) / 23.77, (Ws - 1.5) / 10.97), cl = 23.77 * s, cw = 10.97 * s, sw = 8.23 * s, sv = 6.4 * s, z = 0.055;
      for (let a = 0; a < nL; a++) for (let b = 0; b < nW; b++) {
        const t = new Malha();
        t.plano(-cl / 2 - 2 * s, -cw / 2 - 1 * s, cl / 2 + 2 * s, cw / 2 + 1 * s, 0.045, piso);
        retLinhas(t, cl, cw, z, 0.08); linha(t, -cl / 2, -sw / 2, cl / 2, -sw / 2, z, 0.06); linha(t, -cl / 2, sw / 2, cl / 2, sw / 2, z, 0.06);
        linha(t, -sv, -sw / 2, -sv, sw / 2, z, 0.06); linha(t, sv, -sw / 2, sv, sw / 2, z, 0.06); linha(t, -sv, 0, sv, 0, z, 0.06);
        if (!leve) redeMeio(t, cw + 1.6 * s, 0.05, 0.97, 1.07);
        m.junta(t, -L / 2 + Ls * (a + 0.5), -W / 2 + Ws * (b + 0.5), 0);
      }
      if (!leve) alambrado(m, L, W, 3.6, 3.2);
      return m;
    }
    // quadras de concreto: 2 poliesportiva/futsal, 3 basquete, 4 vôlei
    const pi = PISOS[Math.floor(sd * PISOS.length) % PISOS.length];
    m.plano(-L / 2, -W / 2, L / 2, W / 2, 0.04, pi[1]);
    const Lq = Math.min(L - 1.6, 40), Wq = Math.min(W - 1.6, 20), z = 0.055;
    m.plano(-Lq / 2, -Wq / 2, Lq / 2, Wq / 2, 0.045, pi[0]);
    retLinhas(m, Lq, Wq, z, 0.09);
    if (k === 4) { redeMeio(m, Wq + 1, 1.45, 2.43, 2.5); linha(m, -3, -Wq / 2, -3, Wq / 2, z, 0.08); linha(m, 3, -Wq / 2, 3, Wq / 2, z, 0.08); }
    else {
      linha(m, 0, -Wq / 2, 0, Wq / 2, z, 0.09); arco(m, 0, 0, Math.min(3, Wq * 0.15), 0, Math.PI * 2, z, 0.09, BR, 20);
      for (const s of [-1, 1]) {
        const x = s * Lq / 2;
        if (k === 2) arco(m, x, 0, Math.min(6, Wq * 0.3), s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? Math.PI * 1.5 : Math.PI / 2, z, 0.09, AMARELO, 16);
        if (k === 3 || k === 2) { const kd = Math.min(5.8, Lq * 0.2); linha(m, x - s * kd, -2.45, x - s * kd, 2.45, z, 0.08); linha(m, x, -2.45, x - s * kd, -2.45, z, 0.08); linha(m, x, 2.45, x - s * kd, 2.45, z, 0.08); }
        if (!leve) { if (k === 2) trave(m, x, s, 3, 2, true); tabela(m, x, s); }
      }
    }
    if (!leve) alambrado(m, L, W, 1.3, 3);
    return m;
  }

  /* ---------- árvores ---------- */
  function palmeira(m, x, y, h) {
    m.cilindro(x, y, 0, h, 0.24, 0.17, 5, PALMEIRA);
    m.cilindro(x, y, h - 0.6, h + 0.5, 0.32, 0.0, 5, C('#5a8c3a'));
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2 + h, c = Math.cos(a), s = Math.sin(a), px = -s * 0.45, py = c * 0.45;
      const tip = [x + c * 3.1, y + s * 3.1, h - 1.3], mid = [x + c * 1.6, y + s * 1.6, h + 0.25];
      m.quad([x + px * 0.3, y + py * 0.3, h + 0.1], [x - px * 0.3, y - py * 0.3, h + 0.1], [mid[0] - px, mid[1] - py, mid[2]], [mid[0] + px, mid[1] + py, mid[2]], FOLHA);
      m.tri([mid[0] + px, mid[1] + py, mid[2]], [mid[0] - px, mid[1] - py, mid[2]], tip, FOLHA2);
    }
  }
  function arvore(m, x, y, h, col) { m.cilindro(x, y, 0, h * 0.42, 0.18, 0.13, 5, TRONCO); m.copa(x, y, h * 0.32, h * 0.36, h * 0.68, col || FOLHA); }
  function cipreste(m, x, y, h) { m.cilindro(x, y, 0, 0.6, 0.15, 0.12, 5, TRONCO); m.cilindro(x, y, 0.5, h, 0.75, 0.0, 6, CIPRESTE); }

  /* ---------- montagem de uma célula ---------- */
  function montaCelula(cel, leve) {
    const m = new Malha(), k = cel.k, cx = cel.cx, cy = cel.cy;
    const T = (x, y) => [(x - cx) * k, y - cy];
    for (const p of cel.p) { const q = T(p[0], p[1]); m.junta(campo(p[2], p[3], p[5], hash(p[0], p[1]), leve), q[0], q[1], p[4]); }
    for (const c of cel.can) {   // canteiro: grama a 0,2 m e meio-fio
      const v = c.v.slice(); for (let i = 0; i < v.length; i += 2) { const q = T(v[i], v[i + 1]); v[i] = q[0]; v[i + 1] = q[1]; }
      m.chao(v, c.i, 0.2, hash(v[0], v[1]) < 0.5 ? GRAMA_C : GRAMA_C2);
      let o = 0;
      for (const n of c.r) { for (let i = 0; i < n; i++) { const a = o + i, b = o + (i + 1) % n; m.quad([v[a * 2], v[a * 2 + 1], 0], [v[b * 2], v[b * 2 + 1], 0], [v[b * 2], v[b * 2 + 1], 0.2], [v[a * 2], v[a * 2 + 1], 0.2], MEIOFIO); } o += n; }
    }
    if (!leve) for (const a of cel.arv) {   // árvores dos canteiros (em cima do canteiro)
      const q = T(a[0], a[1]), h = hash(a[0], a[1]), t = new Malha();
      if (a[2] === 0) palmeira(t, 0, 0, 7 + h * 3); else if (a[2] === 1) arvore(t, 0, 0, 5 + h * 2.5, h < 0.5 ? FOLHA : FOLHA2); else t.copa(0, 0, 0, 0.8 + h * 0.4, 1.1, ARBUSTO);
      m.junta(t, q[0], q[1], 0, 0.2);
    }
    for (const c of cel.cic) {   // ciclovia: faixa vermelha, bordas brancas, eixo tracejado amarelo
      const pts = c.map((p) => T(p[0], p[1]));
      m.fita(pts, 2.4, 0.09, CICLO); m.fita(pts, 0.12, 0.1, BR, 1.14); m.fita(pts, 0.12, 0.1, BR, -1.14);
      if (!leve) m.tracejado(pts, 0.1, 0.1, AMARELO, 1.6, 2.4);
    }
    for (const c of cel.cem) cemiterio(m, c, T, leve);
    if (cel.icli) icli(m, T, leve);
    return m;
  }

  function cemiterio(m, c, T, leve) {
    const v = c.m.v.slice(); for (let i = 0; i < v.length; i += 2) { const q = T(v[i], v[i + 1]); v[i] = q[0]; v[i + 1] = q[1]; }
    m.chao(v, c.m.i, 0.04, CHAO_CEM);
    for (const s of c.al) { const a = T(s[0], s[1]), b = T(s[2], s[3]); m.fita([a, b], 5.6, 0.06, ALAMEDA); }
    // muro com vão do portão
    const R = c.r.map((p) => T(p[0], p[1])), g = T(c.g[0], c.g[1]), n = R.length, VAO = 3.4;
    for (let i = 0; i < n; i++) {
      const a = R[i], b = R[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
      const t = ((g[0] - a[0]) * dx + (g[1] - a[1]) * dy) / L, d = Math.abs((g[0] - a[0]) * dy - (g[1] - a[1]) * dx) / L;
      const partes = d < 1.5 && t > -VAO && t < L + VAO ? [[0, Math.max(0, t - VAO)], [Math.min(L, t + VAO), L]] : [[0, L]];
      for (const [t0, t1] of partes) {
        if (t1 - t0 < 0.1) continue;
        const p0 = [a[0] + dx * t0 / L, a[1] + dy * t0 / L], p1 = [a[0] + dx * t1 / L, a[1] + dy * t1 / L];
        m.muro(p0, p1, 0, 2.4, 0.3, MURO); m.muro(p0, p1, 2.4, 0.12, 0.45, CAPA);
      }
    }
    // portão: pilares, viga com placa e folhas de grade
    const ga = c.g[2] * DEG, ux = Math.cos(ga), uy = Math.sin(ga), di = c.g[3] * DEG, dx = Math.cos(di), dy = Math.sin(di);
    for (const s of [-1, 1]) m.caixa(g[0] + ux * s * VAO, g[1] + uy * s * VAO, 0, 0.8, 0.8, 3.2, C('#e1dccf'));
    m.caixaR(g[0], g[1], 3.0, VAO * 2 + 0.8, 0.5, 0.45, c.g[2], C('#e1dccf'));
    m.caixaR(g[0] - dx * 0.27, g[1] - dy * 0.27, 3.02, VAO * 1.4, 0.04, 0.4, c.g[2], C('#2b2b2b'));
    if (!leve) for (const s of [-1, 1]) {   // folhas abertas para dentro
      const h0 = [g[0] + ux * s * VAO, g[1] + uy * s * VAO], a2 = ga + Math.PI / 2 * 0.0, fx = h0[0] - ux * s * VAO * 0.7 + dx * VAO * 0.7, fy = h0[1] - uy * s * VAO * 0.7 + dy * VAO * 0.7;
      m.quad([h0[0], h0[1], 0.05], [fx, fy, 0.05], [fx, fy, 2.2], [h0[0], h0[1], 2.2], C('#1f2422'), -0.45); void a2;
    }
    // túmulos
    const ta = c.a * DEG, cu = Math.cos(ta), su = Math.sin(ta);
    const lt = (x, y, sx, sy, z0, sz, col) => { m.caixaR(x, y, z0, sx, sy, sz, c.a, col); };
    for (const t of c.t) {
      const q = T(t[0], t[1]), h = hash(t[0], t[1]), col = TUM[Math.floor(h * 97) % TUM.length];
      if (leve) { const hx = 0.55, hy = 1.15; m.quad([q[0] - cu * hx + su * hy, q[1] - su * hx - cu * hy, 0.6], [q[0] + cu * hx + su * hy, q[1] + su * hx - cu * hy, 0.6], [q[0] + cu * hx - su * hy, q[1] + su * hx + cu * hy, 0.6], [q[0] - cu * hx - su * hy, q[1] - su * hx + cu * hy, 0.6], col); continue; }
      if (h < 0.035) {   // jazigo-capela
        lt(q[0], q[1], 1.5, 2.5, 0, 2.5, col);
        const t2 = new Malha(), r = C('#6f6a62'); t2.quad([-0.85, -1.35, 2.5], [0.85, -1.35, 2.5], [0.85, 0, 3.2], [-0.85, 0, 3.2], r); t2.quad([0.85, 1.35, 2.5], [-0.85, 1.35, 2.5], [-0.85, 0, 3.2], [0.85, 0, 3.2], r);
        t2.tri([-0.85, -1.35, 2.5], [-0.85, 0, 3.2], [-0.85, 1.35, 2.5], col); t2.tri([0.85, 1.35, 2.5], [0.85, 0, 3.2], [0.85, -1.35, 2.5], col);
        m.junta(t2, q[0], q[1], c.a - 90 + 90);
        continue;
      }
      const ht = 0.4 + (h * 13 % 1) * 0.45;
      lt(q[0], q[1], 1.05, 2.25, 0, ht, col);
      const hx = -su * 1.0, hy = cu * 1.0;   // cabeceira (lado +v)
      if (h < 0.6) m.caixaR(q[0] + hx, q[1] + hy, ht, 0.95, 0.14, 0.5 + (h * 7 % 1) * 0.4, c.a, TUM[(Math.floor(h * 31) + 2) % TUM.length]);
      if (h > 0.86) { m.caixaR(q[0] + hx * 0.9, q[1] + hy * 0.9, ht, 0.1, 0.1, 1.0, c.a, C('#d9d4c8')); m.caixaR(q[0] + hx * 0.9, q[1] + hy * 0.9, ht + 0.62, 0.55, 0.1, 0.1, c.a, C('#d9d4c8')); }
    }
    if (!leve) for (const a of c.arv) { const q = T(a[0], a[1]), h = hash(a[0], a[1]); if (h < 0.6) cipreste(m, q[0], q[1], 6 + h * 4); else arvore(m, q[0], q[1], 6 + h * 3, FOLHA2); }
  }

  /* ---------- ICLI v2: iate clube "fantasia" (posições em m, x leste / y norte a partir de -54.5118, -25.4400) ----------
     Sede neoclássica com colunas e cúpula, piscina com deque e guarda-sóis, quadra de areia e campo society arrumados,
     hangar náutico (no lugar do galpão de telhado cinza quadriculado, escondido pelo id 53381), galpão seco com lanchas,
     rampa de barcos, marina com píer de acesso, passarelas flutuantes, fingers e vagas em espinha, ~50 embarcações
     (iates a motor, veleiros, lanchas, jet skis), veleiros fundeados, farol no molhe, mastros de bandeiras, palmeiras,
     coqueiros, jardins e caminhos. Tudo conferido contra as ruas internas (OSM) e os prédios do mapa. */
  function icli(m, T0, leve) {
    const I = D.icli, T = (x, y) => T0(I.c[0] + x, I.c[1] + y);
    const J = (t, x, y, a, z) => { const q = T(x, y); m.junta(t, q[0], q[1], a || 0, z || 0); };
    const M_ = { BR: C('#f6f4ee'), CREME: C('#efe6d2'), AZUL: C('#1d3f73'), AZUL2: C('#2b5a9a'), VIDRO: C('#2c4a66'), TELHA: C('#b5563a'),
      TELHA2: C('#9d4630'), COBRE: C('#3f8f86'), DECKM: C('#b98a55'), DECKM2: C('#a87a48'), FLOT: C('#c9a06a'), FLOT2: C('#b58c58'),
      PISO: C('#e6dcc6'), CAMINHO: C('#d9cdb2'), GRAMA: C('#5fa64a'), AREIAP: C('#e8d6a2'), VERM: C('#c8352b'), AMAR: C('#f2c230'),
      LAR: C('#ef7f2a'), CINZA: C('#8d9096'), METAL: C('#d5d8dc'), OURO: C('#d9b24a'), MADEIRA_E: C('#6d4f33'), HANG: C('#e9e6dc'),
      TELHANG: C('#3d6f9e'), TELHANG2: C('#345f8a'), PORTA: C('#4a5560') };
    // gramado do clube (polígono do OSM)
    const v = []; for (let i = 0; i < I.m.v.length; i += 2) { const q = T(I.m.v[i], I.m.v[i + 1]); v.push(q[0], q[1]); }
    m.chao(v, I.m.i, 0.03, M_.GRAMA);
    // praia de areia clara entre o gramado e a água na orla norte
    { const t = new Malha(); const pts = [[-150, 50], [-72, 122], [-58, 125], [63, 132], [79, 132], [94, 130], [150, 110]];
      const out = [[-160, 62], [-120, 100], [-78, 140], [-60, 158], [40, 164], [100, 150], [160, 122]];
      const P = pts.map((p) => T(p[0], p[1])), Q = out.map((p) => T(p[0], p[1]));
      for (let i = 0; i < P.length - 1; i++) t.quad([P[i][0], P[i][1], 0.035], [P[i + 1][0], P[i + 1][1], 0.035], [Q[i + 1][0], Q[i + 1][1], 0.02], [Q[i][0], Q[i][1], 0.02], M_.AREIAP);
      m.junta(t, 0, 0, 0); }

    /* ---- peças ---- */
    function deck(t, cx, cy, L, W, z, ang, cor) {   // deque de madeira com tábuas
      t.caixaR(cx, cy, z, L, W, 0.25, ang || 0, cor || M_.DECKM);
      if (leve) return;
      const c = Math.cos((ang || 0) * DEG), s = Math.sin((ang || 0) * DEG), n = Math.floor(L / 1.6);
      for (let i = 1; i < n; i++) { const x = -L / 2 + i * 1.6; t.fita([[cx + x * c - (-W / 2) * s, cy + x * s + (-W / 2) * c], [cx + x * c - (W / 2) * s, cy + x * s + (W / 2) * c]], 0.06, z + 0.255, M_.DECKM2); }
    }
    function casco(t, L, W, h, cor, faixa) {   // casco com proa pontuda (proa em +x)
      const a = L / 2, b = W / 2, pp = a - L * 0.28;
      const P = [[-a, -b * 0.85], [pp, -b], [a, 0], [pp, b], [-a, b * 0.85]];
      for (let i = 1; i < P.length - 1; i++) t.tri([0, 0, h], [P[i][0], P[i][1], h], [P[i + 1][0], P[i + 1][1], h], C('#e8e2d4'));
      t.tri([0, 0, h], [P[0][0], P[0][1], h], [P[1][0], P[1][1], h], C('#e8e2d4')); t.tri([0, 0, h], [P[P.length - 1][0], P[P.length - 1][1], h], [P[0][0], P[0][1], h], C('#e8e2d4'));
      for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length];
        t.quad([p[0], p[1], 0], [q[0], q[1], 0], [q[0], q[1], h], [p[0], p[1], h], cor);
        if (faixa) t.quad([p[0], p[1], h * 0.45], [q[0], q[1], h * 0.45], [q[0], q[1], h * 0.62], [p[0], p[1], h * 0.62], faixa); }
      t.quad([-a, -b * 0.85, 0], [-a, b * 0.85, 0], [-a, b * 0.85, h], [-a, -b * 0.85, h], cor);
    }
    const VELAS = [C('#fbfbf6'), C('#fbfbf6'), C('#f6efe0'), C('#f3f6fb')];
    function veleiro(L, cor, idx, semMastro) {
      const t = new Malha(), W = L * 0.32, h = L * 0.13;
      casco(t, L, W, h, cor, M_.AZUL);
      t.caixa(-L * 0.08, 0, h, L * 0.34, W * 0.62, L * 0.07, C('#f1f3f5'));
      t.caixaR(-L * 0.08, 0, h + L * 0.02, L * 0.3, W * 0.64, L * 0.03, 0, M_.VIDRO, 0.3);
      if (!semMastro) {
        const hm = L * 1.25, xm = L * 0.12;
        t.barra([xm, 0, h], [xm, 0, h + hm], 0.07, M_.METAL);
        t.barra([xm, 0, h + hm * 0.22], [-L * 0.42, 0, h + hm * 0.22], 0.04, M_.METAL);
        const vc = VELAS[idx % VELAS.length];
        t.tri([xm - 0.1, 0, h + hm * 0.2], [xm - 0.1, 0, h + hm * 0.96], [-L * 0.44, 0, h + hm * 0.22], vc, 0.7);
        t.tri([xm + 0.1, 0, h + hm * 0.18], [xm + 0.1, 0, h + hm * 0.9], [L * 0.47, 0, h * 1.3], idx % 3 === 0 ? C('#f7f1dc') : vc, 0.7);
        t.tri([xm, 0, h + hm], [xm, 0, h + hm * 0.9], [xm - L * 0.08, 0, h + hm * 0.93], M_.AZUL2);
      }
      return t;
    }
    function iate(L, cor, faixa) {   // iate a motor: casco, convés, cabine com vidros, flybridge
      const t = new Malha(), W = L * 0.3, h = L * 0.16;
      casco(t, L, W, h, cor, faixa || M_.AZUL);
      t.caixa(-L * 0.06, 0, h, L * 0.62, W * 0.8, L * 0.13, C('#f4f5f6'));
      t.caixaR(-L * 0.02, 0, h + L * 0.04, L * 0.5, W * 0.82, L * 0.06, 0, M_.VIDRO, 0.35);
      t.caixa(-L * 0.1, 0, h + L * 0.13, L * 0.42, W * 0.7, 0.12, C('#fbfbf8'));
      if (!leve) {
        t.caixa(-L * 0.12, 0, h + L * 0.13 + 0.12, L * 0.2, W * 0.5, L * 0.06, C('#e6ebef'));
        t.barra([-L * 0.2, 0, h + L * 0.2], [-L * 0.26, 0, h + L * 0.42], 0.04, M_.METAL);
        t.caixaR(-L * 0.4, 0, h + 0.05, L * 0.14, W * 0.7, 0.06, 0, M_.DECKM);
      }
      return t;
    }
    function lancha(L, cor) {
      const t = new Malha(), W = L * 0.36, h = L * 0.18;
      casco(t, L, W, h, cor, C('#f4f4f0'));
      t.caixaR(L * 0.08, 0, h, 0.08, W * 0.7, L * 0.1, 0, M_.VIDRO, 0.4);
      t.caixa(-L * 0.18, 0, h, L * 0.3, W * 0.6, L * 0.06, C('#efe9dc'));
      return t;
    }
    function jetski(cor) {
      const t = new Malha();
      casco(t, 3.1, 1.2, 0.45, C('#f4f4f0'), cor);
      t.caixa(-0.3, 0, 0.45, 1.3, 0.5, 0.35, cor); t.caixa(0.7, 0, 0.45, 0.5, 0.6, 0.45, cor);
      return t;
    }
    function guardasol(t, x, y, z, cor) {
      t.barra([x, y, z], [x, y, z + 2.5], 0.04, M_.MADEIRA_E);
      t.cilindro(x, y, z + 1.8, z + 2.6, 1.5, 0.05, 8, cor, null);
    }
    function espreguicadeira(t, x, y, z, a) { const e = new Malha(); e.caixaR(0, 0, 0, 1.9, 0.65, 0.35, 0, C('#f7f7f4')); e.caixaR(-0.75, 0, 0.35, 0.5, 0.65, 0.45, 0, C('#f7f7f4')); t.junta(e, x, y, a, z); }
    function caminho(pts, w) { const P = pts.map((p) => T(p[0], p[1])); m.fita(P, w, 0.045, M_.CAMINHO); }
    function posteLuz(x, y, z) { const p = T(x, y); m.barra([p[0], p[1], z], [p[0], p[1], z + 3.2], 0.06, C('#2f3a3a')); m.cilindro(p[0], p[1], z + 3.0, z + 3.4, 0.22, 0.12, 6, C('#ffe6a0'), C('#ffe6a0'), 1.0); }

    /* ---- píer do OSM (deck de madeira sobre estacas) ---- */
    const pr = I.pier.map((p) => T(p[0], p[1])), pv = []; pr.forEach((p) => pv.push(p[0], p[1]));
    m.chao(pv, [0, 1, 2, 0, 2, 3].filter((i) => i < pr.length), 0.7, M_.DECKM);
    for (let i = 0; i < pr.length; i++) { const a = pr[i], b = pr[(i + 1) % pr.length]; m.quad([a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], 0.7], [a[0], a[1], 0.7], M_.MADEIRA_E); }
    const caixa = (x, y, z0, sx, sy, sz, ang, col, e) => { const q = T(x, y); m.caixaR(q[0], q[1], z0, sx, sy, sz, ang, col, e); };
    const seg = (a, b, w, h, col) => { const p = T(a[0], a[1]), q = T(b[0], b[1]); m.muro(p, q, 0, h, w, col); };
    seg([-160, 96], [-196, 152], 7, 0.8, CONC);          // aterro/caminho até o molhe
    seg([-196, 153], [-104, 190], 8, 1.1, PEDRA);         // molhe de pedras
    seg([-227, 184], [-206, 149], 4, 0.7, CONC);          // trapiche oeste

    /* ---- sede do clube ---- */
    {
      const t = new Malha(), A = 0;
      t.caixa(0, 0, 0, 52, 34, 0.6, M_.PISO);                      // embasamento
      t.caixa(0, 1, 0.6, 44, 24, 8.4, M_.BR);                      // corpo principal
      t.caixa(-17, -12.5, 0.6, 10, 7, 6.2, M_.CREME); t.caixa(17, -12.5, 0.6, 10, 7, 6.2, M_.CREME);   // alas laterais
      // telhado de quatro águas (terracota)
      const rx = 23.5, ry = 13.5, zt = 9.0, zr = 13.2, ix = 12;
      t.quad([-rx, -ry, zt], [rx, -ry, zt], [ix, 0, zr], [-ix, 0, zr], M_.TELHA);
      t.quad([rx, ry, zt], [-rx, ry, zt], [-ix, 0, zr], [ix, 0, zr], M_.TELHA2);
      t.tri([rx, -ry, zt], [rx, ry, zt], [ix, 0, zr], M_.TELHA); t.tri([-rx, ry, zt], [-rx, -ry, zt], [-ix, 0, zr], M_.TELHA2);
      t.caixa(0, 0, zt - 0.1, 47.6, 27.6, 0.5, M_.BR);             // cornija
      // cúpula central com lanternim
      t.cilindro(0, 0, zr - 0.4, zr + 1.4, 4.2, 4.2, 12, M_.BR, null);
      t.cilindro(0, 0, zr + 1.4, zr + 4.6, 4.4, 0.4, 12, M_.COBRE, M_.COBRE);
      t.barra([0, 0, zr + 4.6], [0, 0, zr + 7.2], 0.06, M_.METAL);
      t.quad([0, 0, zr + 5.8], [1.8, 0, zr + 5.8], [1.8, 0, zr + 7.0], [0, 0, zr + 7.0], M_.AZUL2);
      // pórtico com colunas na frente (lado sul, y negativo) e escadaria
      t.caixa(0, -15.5, 8.2, 16, 7, 0.8, M_.BR);
      t.tri([-8.6, -19.1, 9.0], [8.6, -19.1, 9.0], [0, -19.1, 11.4], M_.BR);
      t.quad([-8.6, -19.1, 9.0], [0, -19.1, 11.4], [0, -12, 11.4], [-8.6, -12, 9.0], M_.TELHA);
      t.quad([8.6, -19.1, 9.0], [0, -19.1, 11.4], [0, -12, 11.4], [8.6, -12, 9.0], M_.TELHA2);
      for (const x of [-6.5, -2.2, 2.2, 6.5]) t.cilindro(x, -18, 0.6, 8.2, 0.55, 0.5, 8, M_.BR, M_.BR);
      for (let i = 0; i < 3; i++) t.caixa(0, -18.2 - i * 0.9, 0, 14 - i * 0.0, 0.9, 0.6 - i * 0.2, M_.PISO);
      // janelas e portas (frente, fundos e laterais)
      for (const x of [-18, -13, 13, 18]) { t.caixaR(x, -11.05, 1.4, 2.2, 0.15, 5.6, 0, M_.VIDRO, 0.45); t.caixaR(x, -11.1, 1.4, 2.6, 0.1, 0.3, 0, M_.BR); }
      for (const x of [-17, 17]) t.caixaR(x, -16.05, 1.2, 2.0, 0.15, 3.8, 0, M_.VIDRO, 0.45);
      for (let x = -19; x <= 19; x += 4.75) t.caixaR(x, 13.05, 1.6, 2.2, 0.15, 4.8, 0, M_.VIDRO, 0.45);
      for (const s of [-1, 1]) for (const y of [-6, 0, 6]) t.caixaR(s * 22.05, y + 1, 1.6, 0.15, 2.2, 4.8, 0, M_.VIDRO, 0.45);
      t.caixaR(0, -11.1, 0.6, 3.2, 0.2, 4.2, 0, M_.MADEIRA_E);
      // faixa azul e brasão na fachada
      t.caixaR(0, -11.08, 7.3, 43.8, 0.12, 0.5, 0, M_.AZUL2);
      J(t, -5, 45, A);
      // terraço dos fundos (lado do lago) com guarda-sóis e mesas
      const d = new Malha(); deck(d, 0, 0, 50, 12, 0.03, 0, M_.PISO);
      if (!leve) { const cores = [M_.AZUL2, M_.BR, M_.VERM, M_.BR, M_.AZUL2, M_.AMAR];
        for (let i = 0; i < 6; i++) { const x = -20 + i * 8; guardasol(d, x, 1.5, 0.28, cores[i]); d.cilindro(x, 1.5, 0.28, 1.0, 0.55, 0.55, 8, M_.BR, M_.BR); }
        for (const x of [-24, 24]) { d.cilindro(x, -4, 0.28, 1.2, 0.9, 0.7, 6, C('#9c5a34')); d.copa(x, -4, 1.0, 1.1, 1.4, ARBUSTO); } }
      J(d, -5, 64, 0);
      // caminho da sede até a marina e até o hangar
      caminho([[-5, 70], [-5, 84], [-5, 100], [-4, 122], [-4, 134]], 4);
      caminho([[-27, 40], [-45, 38], [-60, 40]], 3.5);
      caminho([[17, 38], [40, 32], [70, 22], [100, 8]], 3.5);
    }

    /* ---- hangar náutico (substitui o galpão cinza quadriculado) ---- */
    if (I.hang) {
      const H = I.hang, c = Math.cos(H.a * DEG), s = Math.sin(H.a * DEG), L = H.L, W = H.W, e = 1.0;
      const loc = (x, y) => T(H.c[0] + x * c - y * s, H.c[1] + x * s + y * c);
      const t = new Malha();
      t.caixa(0, 0, 0, L, W, 7.5, M_.HANG);
      // telhado de duas águas metálico azul, com cumeeira
      const zr = 11.2;
      t.quad([-L / 2 - e, -W / 2 - e, 7.5], [L / 2 + e, -W / 2 - e, 7.5], [L / 2 + e, 0, zr], [-L / 2 - e, 0, zr], M_.TELHANG);
      t.quad([L / 2 + e, W / 2 + e, 7.5], [-L / 2 - e, W / 2 + e, 7.5], [-L / 2 - e, 0, zr], [L / 2 + e, 0, zr], M_.TELHANG2);
      for (const sx of [-1, 1]) { const x = sx * (L / 2 + e); t.tri([x, -W / 2 - e, 7.5], [x, W / 2 + e, 7.5], [x, 0, zr], M_.HANG); }
      t.quad([-L / 2 - e, -W / 2 - e, 7.2], [L / 2 + e, -W / 2 - e, 7.2], [L / 2 + e, -W / 2 - e, 7.6], [-L / 2 - e, -W / 2 - e, 7.6], M_.BR);
      t.quad([L / 2 + e, W / 2 + e, 7.2], [-L / 2 - e, W / 2 + e, 7.2], [-L / 2 - e, W / 2 + e, 7.6], [L / 2 + e, W / 2 + e, 7.6], M_.BR);
      // portões grandes nas duas pontas e faixa azul nas paredes
      for (const sx of [-1, 1]) { t.caixaR(sx * (L / 2 + 0.05), 0, 0, 0.15, W * 0.62, 6.0, 0, M_.PORTA); }
      for (const sy of [-1, 1]) t.caixaR(0, sy * (W / 2 + 0.05), 5.6, L, 0.1, 0.9, 0, M_.AZUL2);
      if (!leve) for (const sy of [-1, 1]) for (let x = -L / 2 + 6; x < L / 2 - 4; x += 9) t.caixaR(x, sy * (W / 2 + 0.06), 2.2, 4, 0.1, 1.6, 0, M_.VIDRO, 0.3);
      const q = T(H.c[0], H.c[1]); m.junta(t, q[0], q[1], H.a);
    }

    /* ---- galpão seco (dry stack) com lanchas guardadas e rampa ---- */
    {
      const t = new Malha();
      t.caixa(0, 0, 0, 34, 16, 6.5, C('#f1efe8'));
      t.quad([-18, -9, 6.5], [18, -9, 6.5], [18, 0, 9.0], [-18, 0, 9.0], C('#4d7fae'));
      t.quad([18, 9, 6.5], [-18, 9, 6.5], [-18, 0, 9.0], [18, 0, 9.0], C('#436f9a'));
      t.tri([18, -9, 6.5], [18, 9, 6.5], [18, 0, 9.0], C('#f1efe8')); t.tri([-18, 9, 6.5], [-18, -9, 6.5], [-18, 0, 9.0], C('#f1efe8'));
      t.caixaR(0, -8.05, 0, 30, 0.1, 5.4, 0, C('#3d4650'));
      if (!leve) {   // lanchas nas prateleiras (3 x 2)
        const cores = [M_.BR, M_.AZUL2, M_.VERM, M_.AMAR, M_.BR, C('#3aa6a0')];
        for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) { const x = -10 + i * 10, z = 0.3 + k * 2.6; t.caixaR(x, -8.1, z - 0.1, 8.6, 0.2, 0.12, 0, M_.CINZA);
          const b = lancha(7.2, cores[i * 2 + k]); t.junta(b, x, -8.6, 0, z); }
      }
      J(t, -192, 26, 72);
      // pátio de concreto na frente e rampa descendo para a água (lado oeste)
      const p = new Malha(); p.plano(-14, -24, 14, -8, 0.05, C('#c9c6bd')); J(p, -192, 26, 72);
    }
    { // rampa: faixa de concreto da margem até a água, a oeste do galpão seco
      const t = new Malha(); t.caixaR(0, 0, 0.04, 9, 26, 0.12, 0, C('#bfbcb3'));
      for (const sx of [-1, 1]) t.caixaR(sx * 4.6, 0, 0.16, 0.3, 32, 0.25, 0, M_.AZUL2);
      J(t, -201, 62, -20);
      if (!leve) { const b = lancha(6.5, M_.BR); J(b, -199, 82, 70, 0.05); const c = new Malha(); c.caixa(0, 0, 0.3, 2.2, 5.5, 0.25, M_.CINZA); c.caixaR(-1.3, 0, 0, 0.3, 0.3, 0.9, 0, C('#222')); c.caixaR(1.3, 0, 0, 0.3, 0.3, 0.9, 0, C('#222')); J(c, -196, 46, -20); }
    }

    /* ---- piscina com deque, guarda-sóis, espreguiçadeiras e quiosque ---- */
    {
      const t = new Malha();
      deck(t, 0, 0, 52, 36, 0.03, 0, M_.PISO);
      t.caixaR(-7, 0, 0.28, 24, 14, 0.05, 0, C('#f8f8f4'));
      t.caixaR(-7, 0, 0.3, 23, 13, 0.04, 0, AGUA, 3.3);
      t.caixaR(13, 6, 0.28, 10, 10, 0.05, 0, C('#f8f8f4')); t.cilindro(13, 6, 0.3, 0.34, 4.6, 4.6, 16, AGUA, AGUA, 3.3);
      if (!leve) {
        const cores = [M_.AZUL2, M_.BR, M_.VERM, M_.AMAR, M_.AZUL2, M_.BR];
        for (let i = 0; i < 6; i++) { const x = -22 + i * 8; guardasol(t, x, -12.5, 0.28, cores[i]); espreguicadeira(t, x - 1.6, -12.5, 0.28, 90); espreguicadeira(t, x + 1.6, -12.5, 0.28, 90); }
        for (let i = 0; i < 3; i++) { guardasol(t, -23, -6 + i * 6, 0.28, cores[i + 2]); espreguicadeira(t, -23, -4.4 + i * 6, 0.28, 0); }
        // quiosque bar
        t.caixa(17, -9, 0.28, 8, 6, 3.2, M_.CREME); t.quad([12.4, -12.6, 3.5], [21.6, -12.6, 3.5], [21.6, -9, 5.0], [12.4, -9, 5.0], M_.TELHA);
        t.quad([21.6, -5.4, 3.5], [12.4, -5.4, 3.5], [12.4, -9, 5.0], [21.6, -9, 5.0], M_.TELHA2);
        t.tri([21.6, -12.6, 3.5], [21.6, -5.4, 3.5], [21.6, -9, 5.0], M_.CREME); t.tri([12.4, -5.4, 3.5], [12.4, -12.6, 3.5], [12.4, -9, 5.0], M_.CREME);
        t.caixaR(17, -12.05, 1.2, 6, 0.1, 1.2, 0, M_.MADEIRA_E);
      }
      J(t, 232, -72, -8);
    }

    /* ---- quadra de areia e campo society (arrumados) ---- */
    { const q = T(120, -20);
      const t = new Malha(); t.plano(-18, -13, 18, 13, 0.035, C('#d8cfae')); m.junta(t, q[0], q[1], 82);
      m.junta(campo(28, 18, 6, 0.3, leve), q[0], q[1], 82, 0.0); }
    { const q = T(165, -60); m.junta(campo(52, 34, 1, 0.6, leve), q[0], q[1], 82); }

    /* ---- marina ---- */
    const DK = 0.45;
    function flut(a, b, w) {   // passarela flutuante de a até b
      const p = T(a[0], a[1]), q = T(b[0], b[1]), L = Math.hypot(q[0] - p[0], q[1] - p[1]), an = Math.atan2(q[1] - p[1], q[0] - p[0]) / DEG;
      m.caixaR((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0.05, L, w, DK - 0.05, an, M_.MADEIRA_E);
      m.caixaR((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, DK - 0.06, L, w, 0.06, an, M_.FLOT);
      if (!leve) { const n = Math.floor(L / 8); for (let i = 0; i <= n; i++) { const tt = n ? i / n : 0, x = p[0] + (q[0] - p[0]) * tt, y = p[1] + (q[1] - p[1]) * tt;
        for (const s of [-1, 1]) { const nx = -Math.sin(an * DEG) * s * (w / 2 - 0.2), ny = Math.cos(an * DEG) * s * (w / 2 - 0.2); m.cilindro(x + nx, y + ny, DK, DK + 0.35, 0.14, 0.12, 5, C('#3b3f45')); } } }
    }
    // píer de acesso da orla até a marina
    flut([-4, 134], [-4, 190], 4);
    // passarela principal leste-oeste
    flut([-64, 190], [172, 190], 3.6);
    // passarela norte (segunda fileira)
    flut([-4, 190], [-4, 236], 3.2);
    flut([-50, 236], [44, 236], 3.2);

    const barcos = [];   // [tipo, x, y, ang, tam, cor, faixa]
    const CORES_C = [M_.BR, M_.BR, C('#f3efe4'), M_.BR, C('#e9eef3')];
    const FAIXAS = [M_.AZUL, M_.AZUL2, M_.VERM, C('#1f6f8b'), M_.AZUL];
    // vagas em espinha ao longo da passarela principal (lado sul e lado norte)
    let k = 0;
    for (let x = -58; x <= 166; x += 12) {
      if (Math.abs(x + 4) < 7) continue;
      const tp = k % 5 === 3 ? 'v' : k % 5 === 4 ? 'l' : 'i', tam = tp === 'i' ? 11 + (k % 3) * 1.5 : tp === 'v' ? 9.5 : 7;
      barcos.push([tp, x + 4.2, 190 - 9.5, 62, tam, CORES_C[k % 5], FAIXAS[k % 5]]); k++;
    }
    for (let x = -58; x <= 166; x += 12) {
      if (Math.abs(x + 4) < 7 || (x > -54 && x < 48)) continue;
      const tp = k % 4 === 2 ? 'v' : 'i', tam = tp === 'i' ? 12 + (k % 3) : 10;
      barcos.push([tp, x + 4.2, 190 + 9.5, -62, tam, CORES_C[k % 5], FAIXAS[(k + 2) % 5]]); k++;
    }
    // fingers entre as vagas da passarela principal
    for (let x = -58; x <= 166; x += 12) {
      if (Math.abs(x + 4) < 7 || Math.abs(x + 4 - 12) < 7) continue;
      flut([x, 190], [x - 4.2, 190 - 8.0], 1.1);
      if (!(x > -54 && x < 48) && !(x - 12 > -54 && x - 12 < 48)) flut([x, 190], [x - 4.2, 190 + 8.0], 1.1);
    }
    // fingers e vagas da segunda fileira (norte)
    for (let x = -46; x <= 40; x += 14) {
      if (Math.abs(x + 4) < 6) continue;
      flut([x, 236], [x, 250], 1.4);
      barcos.push([k % 3 === 0 ? 'v' : 'i', x + 4.4, 243, 90, k % 3 === 0 ? 10 : 12.5, CORES_C[k % 5], FAIXAS[k % 5]]);
      barcos.push(['l', x - 4.2, 243, 90, 7, CORES_C[(k + 1) % 5], FAIXAS[k % 5]]); k++;
    }
    // píer do OSM: veleiros atracados dos dois lados
    for (let i = 0; i < 6; i++) { const y = 150 + i * 7.5, x = -76 - (y - 122) * 15.5 / 66.9; barcos.push(['v', x - 8.5, y, 76, 8 + (i % 3), i % 2 ? C('#f3efe4') : M_.BR, i % 3 === 0 ? M_.VERM : M_.AZUL]); }
    // jet skis num flutuante próprio, a leste
    flut([172, 190], [172, 210], 2.6);
    for (let i = 0; i < 5; i++) barcos.push(['j', 176.5, 193 + i * 3.8, 0, 3, [M_.VERM, M_.AMAR, C('#3aa6a0'), M_.LAR, M_.AZUL2][i]]);
    for (let i = 0; i < 4; i++) barcos.push(['j', 167.5, 195 + i * 3.8, 180, 3, [M_.AZUL2, M_.LAR, M_.VERM, C('#3aa6a0')][i]]);
    // veleiros e lanchas fundeados no lago
    const fund = [['v', -40, 262, 20, 10], ['v', 10, 276, -35, 11], ['v', 70, 258, 60, 9.5], ['v', 120, 284, 10, 12], ['i', 150, 268, -20, 15], ['v', -120, 250, 80, 10], ['v', -150, 214, 30, 9], ['i', -96, 262, 140, 13], ['v', 36, 300, 100, 10], ['l', -30, 262, 45, 7]];
    for (const f of fund) barcos.push([f[0], f[1], f[2], f[3], f[4], M_.BR, M_.AZUL]);
    let bi = 0;
    for (const [tp, x, y, a, tam, cor, fx] of barcos) {
      let t;
      if (tp === 'v') t = veleiro(tam, cor, bi, leve);
      else if (tp === 'i') t = iate(tam, cor, fx);
      else if (tp === 'l') t = lancha(tam, bi % 3 === 0 ? M_.BR : cor);
      else t = jetski(cor);
      J(t, x, y, a, 0.05); bi++;
      if (tp === 'v' && !leve && fund.some((f) => f[1] === x && f[2] === y)) { const p = T(x + 6, y + 2); m.cilindro(p[0], p[1], 0, 0.5, 0.35, 0.3, 6, M_.LAR, M_.BR); }   // boia de ancoragem
    }
    S.barcos = barcos.length;

    /* ---- farol no fim do molhe, mastros de bandeiras ---- */
    {
      const t = new Malha();
      t.cilindro(0, 0, 0, 1.2, 4.2, 4.0, 10, PEDRA, PEDRA);
      t.cilindro(0, 0, 1.2, 12, 2.6, 2.0, 12, M_.BR, null);
      t.cilindro(0, 0, 4.4, 6.2, 2.45, 2.3, 12, M_.VERM, null);
      t.cilindro(0, 0, 8.4, 10.0, 2.25, 2.12, 12, M_.VERM, null);
      t.cilindro(0, 0, 12, 12.4, 2.8, 2.8, 12, C('#3b3f45'), C('#3b3f45'));
      t.cilindro(0, 0, 12.4, 14.6, 1.6, 1.6, 8, C('#fff1b8'), null, 1.0);
      t.cilindro(0, 0, 14.6, 16.6, 2.0, 0.1, 8, M_.VERM, M_.VERM);
      J(t, -104, 190, 0, 1.0);
    }
    {
      const band = [[C('#1f8f3a'), C('#f2c81d')], [C('#2a6db5'), C('#f4f4f4')], [C('#18355f'), C('#f4f4f4')], [M_.BR, M_.AZUL2]];
      band.forEach((b, i) => { const p = T(-17 + i * 4, 78); m.cilindro(p[0], p[1], 0, 0.3, 0.5, 0.5, 6, M_.PISO);
        m.barra([p[0], p[1], 0], [p[0], p[1], 11], 0.07, M_.METAL); m.quad([p[0], p[1], 9.0], [p[0] + 2.8, p[1] + 0.3, 9.2], [p[0] + 2.8, p[1] + 0.3, 10.8], [p[0], p[1], 10.8], b[0]);
        m.quad([p[0] + 0.8, p[1] + 0.1, 9.5], [p[0] + 2.0, p[1] + 0.2, 9.6], [p[0] + 2.0, p[1] + 0.2, 10.2], [p[0] + 0.8, p[1] + 0.1, 10.2], b[1], 0.2); });
    }

    if (leve) return;
    /* ---- paisagismo: palmeiras, coqueiros, jardins ---- */
    const pal = [[-33, 73], [-34, 62], [-34, 40], [-34, 28], [23, 73], [24, 62], [24, 40], [-20, 24], [10, 24], [-44, 60], [34, 62],
      [-60, 100], [-45, 108], [-30, 114], [-16, 118], [10, 120], [26, 118], [42, 116], [60, 116], [80, 112], [100, 106], [120, 98], [140, 90], [160, 80],
      [-120, 80], [-135, 74], [180, 60], [200, 40], [215, 20], [235, -20], [245, -40],
      [100, -30], [96, -8], [140, -28], [142, -12], [190, -30], [200, -80], [215, -100], [255, -52], [120, -50], [150, -92], [185, -95]];
    pal.forEach((p, i) => { const q = T(p[0], p[1]); palmeira(m, q[0], q[1], 8 + (i % 4) * 0.8); });
    // coqueiros inclinados na praia
    for (let i = 0; i < 9; i++) { const x = -40 + i * 22, y = 140 + (i % 3) * 3 - (x > 90 ? (x - 90) * 0.35 : 0); const q = T(x, y);
      m.barra([q[0], q[1], 0], [q[0] + 1.6, q[1] + 0.8, 6.5], 0.2, PALMEIRA);       const c = new Malha(); for (let j = 0; j < 7; j++) { const a = j / 7 * Math.PI * 2, cc = Math.cos(a), ss = Math.sin(a); c.tri([0, 0, 0.2], [cc * 3.2 - ss * 0.4, ss * 3.2 + cc * 0.4, -1.2], [cc * 3.2 + ss * 0.4, ss * 3.2 - cc * 0.4, -1.2], j % 2 ? FOLHA : FOLHA2); }
      m.junta(c, q[0] + 1.6, q[1] + 0.8, 0, 6.5); }
    // canteiros floridos e arbustos ao redor da sede
    const flores = [C('#d9457a'), C('#e0556b'), C('#e8b43a'), C('#c65ad0'), C('#f1f1ea')];
    for (let i = 0; i < 16; i++) { const x = -32 + i * 3.6; if (x > -11 && x < 1) continue; for (const y of [27]) { const q = T(x, y); m.copa(q[0], q[1], 0, 0.9, 1.0, ARBUSTO); m.copa(q[0] + 0.5, q[1] + 0.3, 0.5, 0.4, 0.5, flores[i % flores.length]); } }
    for (let i = 0; i < 10; i++) { const y = 32 + i * 4; for (const x of [-34, 24]) { if (y > 68) continue; const q = T(x, y); m.copa(q[0], q[1], 0, 0.9, 1.0, ARBUSTO); } }
    // árvores no gramado (bosque ao sul e a leste, longe das ruas e dos prédios)
    const arv = [[-20, -30], [-5, -40], [20, -30], [40, -20], [60, -40], [80, -60], [50, -60], [0, -60], [90, -90], [110, -100], 
      [200, -20], [250, 10], [270, -30], [290, -100], [260, -130], [230, -140], [200, -120], [300, -160], [250, -200], [290, -230]];
    arv.forEach((p, i) => { const q = T(p[0], p[1]); arvore(m, q[0], q[1], 7 + (i % 3), i % 2 ? FOLHA : FOLHA2); });
    // postes de luz na orla e no caminho da marina
    for (const p of [[-30, 112], [-16, 116], [12, 117], [28, 115], [60, 113], [90, 106], [-12, 90], [4, 90], [-24, 70], [14, 70]]) posteLuz(p[0], p[1], 0);
    for (let x = -56; x <= 164; x += 22) { const q = T(x, 190); m.barra([q[0], q[1], DK], [q[0], q[1], DK + 2.6], 0.05, C('#2f3a3a')); m.cilindro(q[0], q[1], DK + 2.5, DK + 2.85, 0.18, 0.1, 6, C('#ffe6a0'), C('#ffe6a0'), 1.0); }
  }

  /* ---------- shader (o mesmo de cidade-3d.js): a_e 0..1 brilho; 3..4 água de piscina; <0 translúcido ---------- */
  const VS = '#version 300 es\nin vec3 a_p;in vec3 a_n;in vec3 a_c;in float a_e;uniform mat4 u_m;uniform float u_noite;out vec3 v_c;out float v_a;' +
    'void main(){vec3 p=a_p;vec3 n=a_n;float e=a_e;' +
    'vec3 L=normalize(vec3(-0.45,0.35,0.82));vec3 N=n.z<-0.05?-n:n;float d=max(dot(N,L),0.0);float amb=0.52+0.18*N.z;' +
    'float pis=step(2.999,e);float em=pis>0.5?0.0:max(e,0.0);' +
    'vec3 dia=a_c*(amb+0.55*d)+a_c*em*0.3+pis*vec3(0.08,0.12,0.14);' +
    'float az=clamp(e-3.0,0.0,1.0)*pis;' +
    'vec3 noi=a_c*(0.2+0.12*d)+a_c*em*1.8+vec3(0.15,0.55,1.0)*az*0.95;' +
    'v_c=mix(dia,noi,u_noite);v_a=e<0.0?(1.0+e):1.0;gl_Position=u_m*vec4(p,1.0);}';
  const FS = '#version 300 es\nprecision mediump float;in vec3 v_c;in float v_a;out vec4 o;void main(){o=vec4(v_c*v_a,v_a);}';

  /* ---------- células ---------- */
  function preparaCelulas() {
    const O = D.o, MXO = D.mxo, cels = {};
    const pega = (x, y) => {
      const i = Math.floor(x / CEL), j = Math.floor(y / CEL), key = i + ',' + j;
      if (!cels[key]) {
        const cx = (i + 0.5) * CEL, cy = (j + 0.5) * CEL, ll = [O[0] + cx / MXO, O[1] + cy / MY];
        cels[key] = { cx, cy, ll, k: Math.cos(ll[1] * DEG) / Math.cos(O[1] * DEG), p: [], can: [], arv: [], cic: [], cem: [], icli: false };
      }
      return cels[key];
    };
    for (const p of D.p) pega(p[0], p[1]).p.push(p);
    for (const c of D.can) { let sx = 0, sy = 0; const n = c.v.length / 2; for (let i = 0; i < c.v.length; i += 2) { sx += c.v[i]; sy += c.v[i + 1]; } pega(sx / n, sy / n).can.push(c); }
    for (const a of D.arvc) pega(a[0], a[1]).arv.push(a);
    for (const c of D.cic) {   // pedaços de até ~300 m
      let atual = [[c[0], c[1]]], L = 0;
      for (let i = 2; i < c.length; i += 2) {
        const p = [c[i], c[i + 1]], q = atual[atual.length - 1]; L += Math.hypot(p[0] - q[0], p[1] - q[1]); atual.push(p);
        if (L > 300 && i < c.length - 2) { const mid = atual[atual.length >> 1]; pega(mid[0], mid[1]).cic.push(atual); atual = [p]; L = 0; }
      }
      if (atual.length > 1) { const mid = atual[atual.length >> 1]; pega(mid[0], mid[1]).cic.push(atual); }
    }
    for (const c of D.cem) { let sx = 0, sy = 0; for (const p of c.r) { sx += p[0]; sy += p[1]; } pega(sx / c.r.length, sy / c.r.length).cem.push(c); S.tumulos += c.t.length; }
    pega(D.icli.c[0], D.icli.c[1]).icli = true;
    S.campos = D.p.length; S.cemiterios = D.cem.length; S.canteiros = D.can.length; S.ciclovias = D.cic.length;
    return Object.values(cels);
  }

  function camada(cels) {
    let gl, prog; const loc = {}, MM = new Float32Array(16);
    const partes = cels.map((c) => ({ c, mc: null, u: 0, F: { buf: null, n: 0, nOp: 0 }, L: { buf: null, n: 0, nOp: 0 } }));
    S.celulas = partes.length;
    function monta(p, v) {
      const t = performance.now(), vv = montaCelula(p.c, v === 'L').v, n = vv.length / 10, b = p[v];
      const op = [], tr = [];
      for (let i = 0; i < n; i += 3) (vv[i * 10 + 9] < 0 ? tr : op).push(i);
      const out = new Float32Array(n * 10); let o = 0;
      for (const lista of [op, tr]) for (const i of lista) { for (let k = 0; k < 30; k++) out[o + k] = vv[i * 10 + k]; o += 30; }
      b.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b.buf); gl.bufferData(gl.ARRAY_BUFFER, out, gl.STATIC_DRAW);
      b.nOp = op.length * 3; b.n = n;
      S.montadas++; S.tris += n / 3; S.ms = Math.round(performance.now() - t);
    }
    function liga(buf) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      const at = (nm, k, off) => { const l = loc[nm]; if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, 40, off); if (gl.vertexAttribDivisor) gl.vertexAttribDivisor(l, 0); };
      at('a_p', 3, 0); at('a_n', 3, 12); at('a_c', 3, 24); at('a_e', 1, 36);
    }
    return {
      id: 'lazer-3d', type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        gl = g;
        const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
        prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog));
        for (const k of ['a_p', 'a_n', 'a_c', 'a_e']) loc[k] = gl.getAttribLocation(prog, k);
        loc.m = gl.getUniformLocation(prog, 'u_m'); loc.n = gl.getUniformLocation(prog, 'u_noite');
        for (const p of partes) { p.mc = window.maplibregl.MercatorCoordinate.fromLngLat(p.c.ll, 0); p.u = p.mc.meterInMercatorCoordinateUnits(); }
      },
      render(g, mat) {
        const voo = !!(window.__VOO__ && window.__VOO__.ativo);
        if (!voo && map.getZoom() < MIN_Z) return;
        const c = map.getCenter(), mx = 111320 * Math.cos(c.lat * DEG);
        const nf = window.__FOZ_NIGHT__, noite = nf && typeof nf.phase === 'number' ? Math.max(0, Math.min(1, nf.phase)) : 0;
        if (gl.bindVertexArray) gl.bindVertexArray(null);
        gl.useProgram(prog); gl.uniform1f(loc.n, noite);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
        let n = 0, novas = 0, falta = false; const trans = [];
        for (const p of partes) {
          const dist = Math.hypot((p.c.ll[0] - c.lng) * mx, (p.c.ll[1] - c.lat) * MY) - CEL * 0.7;
          if (dist > LONGE_M) continue;
          const v = dist > PERTO_M ? 'L' : 'F', b = p[v];
          if (!b.buf) {
            if (novas >= 3) { falta = true; continue; }
            try { monta(p, v); } catch (e) { S.erro = String(e); console.warn('lazer-3d', e); b.buf = -1; }
            novas++;
          }
          if (b.buf === -1 || !b.n) continue;
          for (let r = 0; r < 4; r++) { MM[r] = mat[r] * p.u; MM[4 + r] = -mat[4 + r] * p.u; MM[8 + r] = mat[8 + r] * p.u; MM[12 + r] = mat[r] * p.mc.x + mat[4 + r] * p.mc.y + mat[12 + r]; }
          gl.uniformMatrix4fv(loc.m, false, MM);
          gl.disable(gl.BLEND); gl.depthMask(true);
          liga(b.buf); gl.drawArrays(gl.TRIANGLES, 0, b.nOp);
          if (b.n > b.nOp) trans.push([b, MM.slice()]);
          n++;
        }
        if (trans.length) {   // telas, redes e grades por último (translúcidas)
          gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
          for (const [b, M] of trans) { gl.uniformMatrix4fv(loc.m, false, M); liga(b.buf); gl.drawArrays(gl.TRIANGLES, b.nOp, b.n - b.nOp); }
          gl.depthMask(true); gl.disable(gl.BLEND);
        }
        for (const k of ['a_p', 'a_n', 'a_c', 'a_e']) if (loc[k] >= 0) gl.disableVertexAttribArray(loc[k]);
        S.desenhadas = n;
        if (falta) map.triggerRepaint();
      }
    };
  }

  /* ---------- tira as árvores ilustrativas de dentro dos campos/cemitérios e os "prédios" falsos sobre as quadras ---------- */
  function instalaFiltro(ids, polys) {
    const CAMADAS_PREDIO = ['footprints-walls', 'footprints-roofs'];
    const EXCL = ids.length ? ['!', ['in', ['id'], ['literal', ids]]] : null, MARCA = EXCL && JSON.stringify(EXCL);
    const ARV = polys.length ? ['!', ['within', { type: 'MultiPolygon', coordinates: polys }]] : null, MARCA2 = ARV && JSON.stringify(ARV);
    const junta = (f, E, Mk) => (!E ? f : !f ? E : JSON.stringify(f).indexOf(Mk) >= 0 ? f : ['all', f, E]);
    const orig = map.setFilter.bind(map);
    map.setFilter = function (id, f, o) {
      if (CAMADAS_PREDIO.indexOf(id) >= 0) f = junta(f, EXCL, MARCA); else if (id === 'veg-trees') f = junta(f, ARV, MARCA2);
      return orig(id, f, o);
    };
    for (const id of CAMADAS_PREDIO) if (map.getLayer(id) && EXCL) orig(id, junta(map.getFilter(id), EXCL, MARCA));
    if (ARV && map.getLayer('veg-trees')) orig('veg-trees', junta(map.getFilter('veg-trees'), ARV, MARCA2));
  }

  async function carrega() {
    if (pedido || !map) return;
    const voo = !!(window.__VOO__ && window.__VOO__.ativo);
    if (!voo && map.getZoom() < Z_LOAD) return;
    pedido = true;
    try {
      const r = await fetch(URL_D); if (!r.ok) throw new Error('lazer ' + r.status);
      const buf = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      D = JSON.parse(new TextDecoder().decode(buf));
      const cels = preparaCelulas();
      instalaFiltro(D.esc || [], D.excl || []);
      const L = map.getStyle().layers, sym = L.find((l) => l.type === 'symbol');
      map.addLayer(camada(cels), map.getLayer('arvores-3d') ? 'arvores-3d' : (sym ? sym.id : undefined));
      map.triggerRepaint();
    } catch (e) { S.erro = String(e); console.warn('lazer-3d', e); }
  }
  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && window.maplibregl)) { setTimeout(boot, 400); return; }
    map = s.map;
    map.on('moveend', carrega); carrega();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
