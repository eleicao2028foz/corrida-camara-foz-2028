/* Marcos de Foz em modelo próprio (low-poly feito aqui no código, sem arquivo e sem licença de terceiros):
   - Marco das Três Fronteiras (obelisco verde e amarelo, na ponta do Brasil)
   - Mesquita Omar Ibn Al-Khattab (prédio branco, cúpula e minarete)
   O Templo Budista Chen Tien e o Parque das Aves têm modelo detalhado próprio em js/parque-templo-3d.js, que este arquivo só
   baixa quando a vista chega a ~6 km de um deles (zoom 13,5 ou no voo); ?parquetemplo=0 desliga.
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
  /* Marco das Três Fronteiras, complexo inteiro (Foz do Iguaçu, concessão do Grupo Cataratas), em metros a partir do obelisco
     (x leste, y norte). Posições a partir do OpenStreetMap (obelisco, mirante, restaurante Cabeza de Vaca, Vila Cenográfica,
     caminho de entrada, Espaço das Américas) e de fotos reais. Tudo dentro desta função (malha única, ~10 mil vértices):
     praça de arenito, obelisco verde/amarelo/azul sobre base branca com espelho d'água e jatos coloridos, canteiros e
     caminhos, mirante com guarda-corpo, placa de direções, fachada e arcadas de missão jesuítica (vila cenográfica),
     Portal do Sino, palco do show com arquibancada e treliça de luz, praça gastronômica com ombrelones, Mirante da Paz
     (deck em treliça, rampa, elevador de vidro, mapa dos rios com os três marcos) e o Espaço das Américas (tambor de
     concreto, colunas de eucalipto e telhado vermelho). À noite: lâmpadas, jatos, janelas, obelisco e treliça acesos (emissivo). */
  function marcoTresFronteiras() {
    const g = new Malha(), TAU = Math.PI * 2;
    const K = {
      verde: hex('#1f8a4c'), amarelo: hex('#f2cf2e'), azul: hex('#2a5ca8'), branco: hex('#f2f0ea'), pedra: hex('#d9cdb6'),
      pav: hex('#a98a72'), pavC: hex('#d4bda3'), caminho: hex('#e3d6c0'), arenito: hex('#c98f5a'), arenito2: hex('#a8693a'),
      telha: hex('#b4532f'), madeira: hex('#7a5233'), madeiraC: hex('#946b43'), sebe: hex('#2f7a3a'), sebe2: hex('#438f48'),
      agua: hex('#3aa6d8'), aco: hex('#8a9096'), escuro: hex('#34373c'), concreto: hex('#7d7a74'), concretoC: hex('#a29f97'),
      vidro: hex('#8fd3e6'), lamp: hex('#ffe3a0'), jan: hex('#7d4d22'), ouro: hex('#d9b13b'), vermelho: hex('#c2342b')
    };
    // ---------- ferramentas locais (não mexem nas do restante do arquivo) ----------
    const area2 = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s; };
    const ccw = (p) => area2(p) < 0 ? p.slice().reverse() : p;
    const poligono = (pts, z, cor, em) => {                          // laje horizontal (polígono estrelado)
      pts = ccw(pts); let cx = 0, cy = 0; for (const p of pts) { cx += p[0]; cy += p[1]; } cx /= pts.length; cy /= pts.length;
      for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; g.tri([cx, cy, z], [a[0], a[1], z], [b[0], b[1], z], cor, em); }
    };
    const prisma = (pts, z0, h, cor, topo, em) => {
      pts = ccw(pts);
      for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; g.quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z0 + h], [a[0], a[1], z0 + h], cor, em); }
      poligono(pts, z0 + h, topo || cor, em);
    };
    const caixaE = (cx, cy, z0, w, d, h, cor, ang, k, topo, em) => {   // caixa com emissivo (e afinamento k)
      ang = ang || 0; k = k == null ? 1 : k;
      const P = (sx, sy, z, f) => { const r = rot(sx * w / 2 * f, sy * d / 2 * f, ang); return [cx + r[0], cy + r[1], z]; };
      const b = [P(-1, -1, z0, 1), P(1, -1, z0, 1), P(1, 1, z0, 1), P(-1, 1, z0, 1)], t = [P(-1, -1, z0 + h, k), P(1, -1, z0 + h, k), P(1, 1, z0 + h, k), P(-1, 1, z0 + h, k)];
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; g.quad(b[i], b[j], t[j], t[i], cor, em); }
      g.quad(t[0], t[1], t[2], t[3], topo || cor, em);
    };
    const setor = (cx, cy, r0, r1, a0, a1, n, z0, h, cor, topo, em) => {   // faixa de anel (ou anel inteiro) com altura
      const P = (r, t, z) => [cx + Math.cos(t) * r, cy + Math.sin(t) * r, z];
      for (let i = 0; i < n; i++) {
        const t0 = a0 + (a1 - a0) * i / n, t1 = a0 + (a1 - a0) * (i + 1) / n;
        g.quad(P(r0, t0, z0 + h), P(r1, t0, z0 + h), P(r1, t1, z0 + h), P(r0, t1, z0 + h), topo || cor, em);
        g.quad(P(r1, t0, z0), P(r1, t1, z0), P(r1, t1, z0 + h), P(r1, t0, z0 + h), cor, em);
        if (r0 > 0.01) g.quad(P(r0, t1, z0), P(r0, t0, z0), P(r0, t0, z0 + h), P(r0, t1, z0 + h), cor, em);
      }
    };
    const barra = (a, b, w, cor, em) => {                           // barra de seção quadrada entre dois pontos 3D
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], up = Math.abs(d[2]) > 0.95 * Math.hypot(d[0], d[1], d[2]) ? [1, 0, 0] : [0, 0, 1];
      const cr = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const nz = (u, s) => { const l = Math.hypot(u[0], u[1], u[2]) || 1; return [u[0] / l * s, u[1] / l * s, u[2] / l * s]; };
      const s = nz(cr(d, up), w / 2), u = nz(cr(s, d), w / 2);
      const c = (p, sx, sy) => [p[0] + s[0] * sx + u[0] * sy, p[1] + s[1] * sx + u[1] * sy, p[2] + s[2] * sx + u[2] * sy];
      const A = [c(a, -1, -1), c(a, 1, -1), c(a, 1, 1), c(a, -1, 1)], B = [c(b, -1, -1), c(b, 1, -1), c(b, 1, 1), c(b, -1, 1)];
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; g.quad(A[i], A[j], B[j], B[i], cor, em); }
      g.quad(B[0], B[1], B[2], B[3], cor, em);
    };
    // parede com arcos e topo em degraus (fachada de missão). u ao longo da parede, frente voltada para -y local.
    const parede = (cx, cy, ang, W, T, topoFn, arcos, cor, topoCor, quebras) => {
      const P = (u, t, z) => { const r = rot(u, t, ang); return [cx + r[0], cy + r[1], z]; };
      const base = (u) => { for (const c of arcos) { const d = (u - c.u) / c.hw; if (Math.abs(d) <= 1.0000001) return c.mola + c.alt * Math.sqrt(Math.max(0, 1 - d * d)); } return 0; };
      const dentro = (u) => arcos.some((c) => Math.abs(u - c.u) < c.hw - 1e-6);
      let us = [-W / 2, W / 2].concat(quebras || []);
      for (const c of arcos) for (let i = 0; i <= 6; i++) us.push(c.u - c.hw + 2 * c.hw * i / 6);
      us = [...new Set(us.map((x) => Math.round(x * 1000) / 1000))].filter((u) => u >= -W / 2 - 1e-6 && u <= W / 2 + 1e-6).sort((a, b) => a - b);
      const f = -T / 2, k = T / 2, esc = cor.map((x) => x * 0.55);
      const lado = (u, z0, z1, dir) => { if (z1 - z0 < 1e-4) return; if (dir > 0) g.quad(P(u, f, z0), P(u, k, z0), P(u, k, z1), P(u, f, z1), cor); else g.quad(P(u, k, z0), P(u, f, z0), P(u, f, z1), P(u, k, z1), cor); };
      const iv = [];
      for (let i = 0; i + 1 < us.length; i++) {
        const u0 = us[i], u1 = us[i + 1], um = (u0 + u1) / 2, top = topoFn(um), ar = dentro(um), b0 = ar ? base(u0) : 0, b1 = ar ? base(u1) : 0;
        iv.push({ u0, u1, top, b0, b1 });
        g.quad(P(u0, f, b0), P(u1, f, b1), P(u1, f, top), P(u0, f, top), cor);
        g.quad(P(u1, k, b1), P(u0, k, b0), P(u0, k, top), P(u1, k, top), cor);
        if (b0 > 0 || b1 > 0) g.quad(P(u0, f, b0), P(u0, k, b0), P(u1, k, b1), P(u1, f, b1), esc);
        g.quad(P(u0, f, top), P(u1, f, top), P(u1, k, top), P(u0, k, top), topoCor || cor);
      }
      lado(us[0], iv[0].b0, iv[0].top, -1); lado(us[us.length - 1], iv[iv.length - 1].b1, iv[iv.length - 1].top, 1);
      for (let i = 0; i + 1 < iv.length; i++) {
        const A = iv[i], B = iv[i + 1], u = A.u1;
        if (A.top > B.top) lado(u, B.top, A.top, 1); else if (A.top < B.top) lado(u, A.top, B.top, -1);
        if (A.b1 < B.b0) lado(u, A.b1, B.b0, 1); else if (A.b1 > B.b0) lado(u, B.b0, A.b1, -1);
      }
      return P;
    };
    const cilE = (cx, cy, z0, r0, r1, h, n, cor, tampa, em) => {       // cilindro/cone com emissivo
      for (let i = 0; i < n; i++) {
        const a0 = i / n * TAU, a1 = (i + 1) / n * TAU, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const b0 = [cx + c0 * r0, cy + s0 * r0, z0], b1 = [cx + c1 * r0, cy + s1 * r0, z0], t0 = [cx + c0 * r1, cy + s0 * r1, z0 + h], t1 = [cx + c1 * r1, cy + s1 * r1, z0 + h];
        if (r1 > 0.001) g.quad(b0, b1, t1, t0, cor, em); else g.tri(b0, b1, t0, cor, em);
        if (tampa && r1 > 0.001) g.tri(t0, t1, [cx, cy, z0 + h], tampa, em);
      }
    };
    const polar = (cx, cy, r, t) => [cx + Math.cos(t) * r, cy + Math.sin(t) * r];
        const lampada = (x, y, h) => { cilE(x, y, 0, 0.14, 0.1, h, 4, K.escuro); cilE(x, y, h, 0.38, 0.3, 0.42, 5, K.lamp, K.lamp, 1.3); };

    /* 1. Praça de arenito (clareira do OSM: cerca de 100 x 70 m) + faixa mais clara em volta da fonte + caminhos radiais */
    prisma([[-38, -12], [-30, -24], [-5, -30], [25, -30], [50, -26], [75, -16], [92, 0], [80, 10], [60, 14], [56, 26], [30, 34], [0, 38], [-24, 34], [-38, 20]], 0, 0.12, K.pav, K.pav);
    const borda = [[-38, -12], [-30, -24], [-5, -30], [25, -30], [50, -26], [75, -16], [92, 0], [80, 10], [60, 14], [56, 26], [30, 34], [0, 38], [-24, 34], [-38, 20]];
    for (let i = 0; i < borda.length; i++) { const a = borda[i], b = borda[(i + 1) % borda.length]; barra([a[0], a[1], 0.3], [b[0], b[1], 0.3], 0.5, K.pedra); }
    setor(0, 0, 11, 21, 0, TAU, 24, 0.12, 0.04, K.pavC, K.pavC);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a), L = 14; caixaE(c * (21 + L / 2), s * (21 + L / 2), 0.12, L, 1.6, 0.04, K.caminho, a); }
    // caminho de entrada (vem do estacionamento a nordeste pelo Portal do Sino) e do mirante
    caixaE(46, 29, 0.12, 36, 3.2, 0.04, K.caminho, -0.13);
    caixaE(-11, -10, 0.12, 20, 2.4, 0.04, K.caminho, -0.62);

    /* 2. Fonte com espelho d'água, jatos coloridos e obelisco (conjunto exagerado ~1,5x na largura e ~1,9x na altura, como o resto do mapa) */
    const WS = 1.5, HS = 1.9, RB = 8.2 * 1.35;
    setor(0, 0, RB, RB + 1.0, 0, TAU, 24, 0, 0.8, K.pedra, K.pedra);
    cilE(0, 0, 0.5, RB, RB, 0.02, 24, K.agua, K.agua);
    for (let i = 0; i < 24; i += 2) { const p = polar(0, 0, RB + 0.5, i / 24 * TAU); cilE(p[0], p[1], 0.8, 0.36, 0.28, 0.3, 5, K.lamp, K.lamp, 1.3); }
    for (let i = 0; i < 12; i++) {                                 // jatos grandes
      const a = i / 12 * TAU, p = polar(0, 0, 8.6, a), h = (2.6 + (i % 3) * 1.1) * 1.5, cor = [hex('#eaf7ff'), hex('#cdeeff'), hex('#f6fcff')][i % 3];
      cilE(p[0], p[1], 0.52, 0.28, 0.04, h, 4, cor, null, 1); g.tri([p[0], p[1], 0.52 + h], [p[0] + 0.28, p[1], 0.52 + h - 0.7], [p[0], p[1] + 0.28, 0.52 + h - 0.7], cor, 1);
    }
    for (let i = 0; i < 18; i++) { const a = (i + 0.5) / 18 * TAU, p = polar(0, 0, 10.6, a); cilE(p[0], p[1], 0.52, 0.17, 0.03, 1.6 + (i % 2) * 0.9, 3, hex('#d4f1ff'), null, 1); }
    const AO = 0.2;                                                // obelisco levemente girado
    const ob = (z0, w, h, cor, k, topo, em) => caixaE(0, 0, z0 * HS, w * WS, w * WS, h * HS, cor, AO, k, topo, em);
    ob(0.47, 6.4, 1.0, K.branco, 0.68, null, 0.2);                 // base branca facetada
    ob(1.47, 3.5, 0.5, K.azul, 1, null, 0.3);                      // faixa azul
    ob(1.97, 2.9, 6.0, K.amarelo, 0.72, K.amarelo, 0.55);
    for (let i = 1; i <= 5; i++) { const w = 2.9 * (1 - 0.28 * i / 6) + 0.1; caixaE(0, 0, (1.97 + i) * HS - 0.04, w * WS, w * WS, 0.1, hex('#d1ad1c'), AO, 1, null, 0.4); }   // fiadas de pedra
    ob(7.97, 2.09, 4.2, K.verde, 0.78, K.verde, 0.5);
    for (let i = 1; i <= 3; i++) { const w = 2.09 * (1 - 0.22 * i / 4) + 0.1; caixaE(0, 0, (7.97 + i * 1.05) * HS - 0.04, w * WS, w * WS, 0.1, hex('#176a39'), AO, 1, null, 0.4); }
    g.piramide(0, 0, 12.17 * HS, 2.09 * 0.78 * WS, 2.09 * 0.78 * WS, 1.7 * HS, K.verde, AO);

    /* 3. Canteiros com sebe de buxinho e flores nos quatro quadrantes + postes de luz */
    for (let q = 0; q < 4; q++) {
      const a0 = q * Math.PI / 2 + 0.22, a1 = a0 + Math.PI / 2 - 0.44;
      setor(0, 0, 22.4, 23.8, a0, a1, 6, 0.1, 0.9, K.sebe, K.sebe2);
      for (let j = 0; j < 4; j++) { const p = polar(0, 0, 25.4 + (j % 2), a0 + (j + 0.5) / 4 * (a1 - a0)); cilE(p[0], p[1], 0.1, 0.65, 0.55, 0.55, 5, [K.vermelho, K.amarelo, hex('#f08ac0'), K.branco][(q + j) % 4]); }
      const pl = polar(0, 0, 28, (a0 + a1) / 2); lampada(pl[0], pl[1], 4.2);
    }

    for (let i = 0; i < 8; i++) { const q = polar(0, 0, 33, i * Math.PI / 4 + Math.PI / 8); lampada(q[0], q[1], 4.6); }
    for (const [x, y] of [[40, 24], [24, 33], [-12, 31], [-34, 17], [-33, -14], [28, -27], [60, -14], [74, 8]]) lampada(x, y, 4.4);

    /* 4. Mirante das Três Fronteiras (borda sudoeste, sobre o encontro dos rios): deck em arco com guarda-corpo + placa de direções */
    const mx0 = -16, my0 = -12;
    for (let i = 0; i < 12; i++) {
      const t0 = Math.PI * 0.75 + i / 12 * Math.PI, t1 = Math.PI * 0.75 + (i + 1) / 12 * Math.PI;
      g.tri([mx0, my0, 0.5], [...polar(mx0, my0, 13, t0), 0.5], [...polar(mx0, my0, 13, t1), 0.5], K.pavC);
      const p0 = polar(mx0, my0, 13, t0), p1 = polar(mx0, my0, 13, t1);
      g.quad([p0[0], p0[1], 0.12], [p1[0], p1[1], 0.12], [p1[0], p1[1], 0.5], [p0[0], p0[1], 0.5], K.pedra);
      barra([p0[0], p0[1], 1.45], [p1[0], p1[1], 1.45], 0.14, K.aco);
      barra([p0[0], p0[1], 0.9], [p1[0], p1[1], 0.9], 0.08, K.aco);
      barra([p0[0], p0[1], 0.5], [p0[0], p0[1], 1.45], 0.14, K.aco);
    }
    cilE(mx0 - 7, my0 - 7, 0.5, 0.5, 0.5, 1.5, 6, K.escuro);          // luneta
    const pa = [-8, -18];                                           // placa colorida de direções
    cilE(pa[0], pa[1], 0, 0.14, 0.1, 6.0, 5, K.escuro);
    [K.amarelo, hex('#3a7fc4'), hex('#e0682e'), K.verde, K.vermelho, hex('#8a4fb0'), hex('#2fa7a0'), hex('#d93f7a')].forEach((c, i) => {
      const r = rot(1.3, 0, i * 0.85 + 0.3); caixaE(pa[0] + r[0] * 0.5, pa[1] + r[1] * 0.5, 1.4 + i * 0.58, 2.7, 0.12, 0.36, c, i * 0.85 + 0.3);
    });

    /* 5. Vila cenográfica das Missões: fachada de igreja jesuítica com torres sineiras + arcadas de arenito */
    const FX = -2, FY = 38, igr = (u) => Math.abs(u) < 2.0 ? 14.8 : Math.abs(u) < 3.6 ? 12.6 : Math.abs(u) < 5.6 ? 10.4 : 8.6;
    const Pf = parede(FX, FY, 0, 14, 1.5, igr, [{ u: 0, hw: 1.9, mola: 3.1, alt: 1.7 }, { u: -4.6, hw: 0.95, mola: 2.2, alt: 0.9 }, { u: 4.6, hw: 0.95, mola: 2.2, alt: 0.9 }], K.arenito, K.arenito2, [-5.6, -3.6, -2, 2, 3.6, 5.6]);
    caixaE(FX, FY - 0.2, 6.6, 14.4, 1.9, 0.38, K.pedra, 0);          // cornija
    caixaE(FX, FY - 0.78, 9.1, 3.4, 0.2, 2.8, K.arenito2, 0);        // painel entalhado
    caixaE(FX, FY - 0.85, 10.0, 1.7, 0.25, 1.7, K.jan, 0, 1, null, 1);   // rosácea (acesa à noite)
    for (const u of [-4.6, 4.6]) caixaE(FX + u, FY - 0.82, 5.2, 0.9, 0.2, 1.6, K.jan, 0, 1, null, 1);
    g.caixa(FX, FY - 0.9, 14.8, 1.3, 0.5, 0.55, K.arenito2); g.caixa(FX, FY - 0.9, 15.35, 0.3, 0.3, 1.5, K.arenito2);   // cruz
    g.caixa(FX, FY - 0.9, 16.2, 1.1, 0.3, 0.3, K.arenito2);
    for (const sx of [-1, 1]) {                                     // torres sineiras
      const tx = FX + sx * 8.5;
      g.caixa(tx, FY, 0, 3.4, 3.0, 13.4, K.arenito); caixaE(tx, FY, 13.4, 3.7, 3.3, 0.35, K.pedra);
      caixaE(tx, FY - 1.55, 9.0, 1.1, 0.2, 2.2, K.jan, 0, 1, null, 1);
      g.piramide(tx, FY, 13.75, 3.5, 3.1, 3.4, K.telha); cilE(tx, FY, 17.15, 0.1, 0.05, 1.3, 4, K.ouro);
    }
    parede(-23, 26, 0, 22, 1.2, () => 5.8, [-8, -4, 0, 4, 8].map((u) => ({ u, hw: 1.5, mola: 2.2, alt: 1.3 })), K.arenito, K.arenito2);
    parede(21, 31, 0.05, 16, 1.2, () => 5.4, [-4.5, 0, 4.5].map((u) => ({ u, hw: 1.5, mola: 2.1, alt: 1.2 })), K.arenito, K.arenito2);
    for (const [ax, ay, w] of [[-23, 26, 22], [21, 31, 16]]) { caixaE(ax, ay - 0.05, 5.8, w + 0.3, 1.5, 0.3, K.pedra, ax > 0 ? 0.05 : 0); g.caixa(ax, ay + 0.9, 5.2, w + 0.4, 1.2, 0.5, K.telha, 0); }

    /* 6. Portal do Sino (entrada da praça, sobre o caminho vindo do estacionamento) */
    const PX = 62, PY = 31;
    parede(PX, PY, Math.PI / 2 - 0.13, 9, 3.2, (u) => Math.abs(u) < 1.7 ? 7.6 : 7.0, [{ u: 0, hw: 2.6, mola: 2.9, alt: 1.9 }], K.arenito, K.arenito2, [-1.7, 1.7]);
    caixaE(PX, PY, 7.0, 4.0, 3.6, 3.0, K.arenito, -0.13);
    for (const s of [-1, 1]) caixaE(PX + s * 0, PY + s * 1.0, 8.2, 1.4, 1.4, 1.5, K.jan, -0.13 + Math.PI / 2, 1, null, 1);
    g.cupula(PX, PY, 8.4, 0.9, 1.1, 8, 3, K.ouro);               // o sino
    g.piramide(PX, PY, 10.0, 4.4, 4.0, 3.2, K.telha, -0.13); cilE(PX, PY, 13.2, 0.1, 0.05, 1.2, 4, K.ouro);
    lampada(PX - 4.8, PY + 2.6, 4.0); lampada(PX + 3.6, PY - 3.2, 4.0);

    /* 7. Palco do show (Lenda das Cataratas / Minueto / Três Países) com arquibancada em arco e treliça de luz */
    const SX = 70, SY = -6, SA = -Math.PI / 2;
    caixaE(SX, SY, 0.12, 12.5, 8, 1.1, K.madeiraC, SA, 1, K.madeira);
    parede(SX + 3.6, SY, SA, 12.5, 0.9, (u) => Math.abs(u) < 2.2 ? 9.2 : Math.abs(u) < 4.4 ? 7.8 : 6.4, [{ u: 0, hw: 1.9, mola: 3.0, alt: 1.6 }], K.arenito, K.arenito2, [-4.4, -2.2, 2.2, 4.4]);
    for (const [u, c] of [[-4.5, K.verde], [4.5, K.azul], [-2.6, K.amarelo], [2.6, K.amarelo]]) { const r = rot(-0.5, u, SA); caixaE(SX + 3.6 + r[0] + 0.0, SY + r[1], 3.5, 1.3, 0.12, 2.6, c, SA, 1, null, 0.5); }
    for (const s of [-1, 1]) { const r = rot(-3.4, s * 6.5, SA); cilE(SX + r[0] + 1.2, SY + r[1] * 0.0 + s * 6.0, 1.2, 0.18, 0.18, 6.2, 5, K.aco); }
    barra([SX - 2.2, SY - 6.0, 7.4], [SX - 2.2, SY + 6.0, 7.4], 0.35, K.aco); barra([SX - 2.2, SY - 6.0, 6.8], [SX - 2.2, SY + 6.0, 6.8], 0.3, K.aco);
    for (let i = 0; i < 7; i++) cilE(SX - 2.2, SY - 5.4 + i * 1.8, 6.1, 0.3, 0.2, 0.55, 5, hex('#fff2c0'), hex('#fff2c0'), 1.4);
    for (let t = 0; t < 4; t++) setor(SX, SY, 12 + t * 2.0, 14 + t * 2.0, Math.PI - 0.62, Math.PI + 0.62, 8, 0.12, 0.35 + t * 0.4, K.concretoC, K.pedra);

    /* 8. Praça gastronômica: mesas com ombrelones coloridos (ao lado do restaurante Cabeza de Vaca) */
    [[30, 14, K.vermelho], [37, 19, K.amarelo], [44, 16, K.azul], [26, 22, K.verde], [52, 20, hex('#e0682e')], [34, 9, hex('#f08ac0')], [48, 24, K.vermelho]].forEach(([x, y, c]) => {
      cilE(x, y, 0.12, 0.09, 0.09, 2.6, 4, K.madeira); cilE(x, y, 2.5, 1.9, 0.06, 0.7, 8, c); cilE(x, y, 0.12, 0.8, 0.8, 0.7, 6, K.madeiraC, K.madeira);
      for (let k = 0; k < 3; k++) { const p = polar(x, y, 1.45, k * 2.1 + x); cilE(p[0], p[1], 0.12, 0.28, 0.28, 0.45, 5, K.madeira); }
    });

    /* 9. Mirante da Paz (novo, Espaço das Américas): deck circular em treliça, rampa, elevador de vidro e mapa dos rios com os três marcos */
    const DX = -32, DY = -58, DZ = 3.6;
    cilE(DX, DY, DZ - 0.45, 11.2, 11.2, 0.45, 16, K.concreto, K.concretoC);
    for (let i = 0; i < 8; i++) {                                 // pernas em V da treliça
      const a = i / 8 * TAU, p = polar(DX, DY, 9.4, a), q = polar(DX, DY, 11.8, a + 0.39);
      barra([p[0], p[1], DZ - 0.45], [q[0], q[1], 0], 0.36, K.aco); barra([p[0], p[1], DZ - 0.45], [polar(DX, DY, 11.8, a - 0.39)[0], polar(DX, DY, 11.8, a - 0.39)[1], 0], 0.36, K.aco);
    }
    setor(DX, DY, 10.4, 11.2, 0, TAU, 16, DZ, 0.1, K.aco, K.aco);
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, p = polar(DX, DY, 11.0, a), q = polar(DX, DY, 11.0, a + TAU / 16); barra([p[0], p[1], DZ + 1.15], [q[0], q[1], DZ + 1.15], 0.1, K.aco); barra([p[0], p[1], DZ], [p[0], p[1], DZ + 1.15], 0.1, K.aco); if (i % 2 === 0) cilE(p[0], p[1], DZ - 0.45, 0.28, 0.28, 0.14, 5, hex('#46f070'), hex('#46f070'), 1.6); }
    // mapa do encontro dos rios no piso (Iguaçu marrom, Paraná mais azulado) e os três marcos em miniatura
    for (const [a, w, c] of [[2.2, 2.2, hex('#a98458')], [0.9, 3.2, hex('#7fa9bd')]]) { const r = rot(4.5, 0, a); caixaE(DX + r[0] * 0.55, DY + r[1] * 0.55 + 0.0, DZ + 0.02, 9.5, w, 0.06, c, a); }
    [[-3.5, 1.5, K.verde, K.amarelo], [-0.8, -3.6, hex('#5fa2dd'), K.branco], [3.4, 2.8, K.vermelho, K.branco]].forEach(([x, y, c1, c2]) => { caixaE(DX + x, DY + y, DZ, 0.9, 0.9, 1.0, c2, 0, 0.7); g.piramide(DX + x, DY + y, DZ + 1.0, 0.63, 0.63, 0.8, c1); });
    // rampa de acessibilidade ligando a praça ao deck
    const R0 = [-24, -28], R1 = [-30, -49], rd = [R1[0] - R0[0], R1[1] - R0[1]], rl = Math.hypot(rd[0], rd[1]), rn = [-rd[1] / rl * 1.9, rd[0] / rl * 1.9];
    g.quad([R0[0] - rn[0], R0[1] - rn[1], 0.12], [R0[0] + rn[0], R0[1] + rn[1], 0.12], [R1[0] + rn[0], R1[1] + rn[1], DZ], [R1[0] - rn[0], R1[1] - rn[1], DZ], K.concretoC);
    for (const s of [-1, 1]) { barra([R0[0] + rn[0] * s, R0[1] + rn[1] * s, 1.1], [R1[0] + rn[0] * s, R1[1] + rn[1] * s, DZ + 1.0], 0.1, K.aco); barra([R0[0] + rn[0] * s, R0[1] + rn[1] * s, 0.12], [R1[0] + rn[0] * s, R1[1] + rn[1] * s, DZ], 0.28, K.concreto); }
    // elevador panorâmico de vidro
    caixaE(-25, -66, 0, 3.8, 3.8, 15.2, K.vidro, 0.3, 1, K.aco, 0.35);
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const r = rot(sx * 1.9, sy * 1.9, 0.3); barra([-25 + r[0], -66 + r[1], 0], [-25 + r[0], -66 + r[1], 15.2], 0.28, K.aco); }
    caixaE(-25, -66, 15.2, 4.4, 4.4, 0.4, K.aco, 0.3);

    /* 10. Espaço das Américas (anfiteatro de 1997): tambor de concreto escuro, colunas de eucalipto e telhado vermelho sobre o pavilhão */
    const EX = -43, EY = -106;
    setor(EX, EY, 0, 18, 0, TAU, 18, 0, 6.5, hex('#4a4743'), hex('#63605a'));
    for (let i = 0; i < 18; i++) { const a = i / 18 * TAU, p = polar(EX, EY, 15.5, a), p2 = polar(EX, EY, 20.5, a); if (i % 2) cilE(p2[0], p2[1], 0, 0.55, 0.45, 6.3, 5, hex('#8f9a96')); cilE(p[0], p[1], 6.5, 0.32, 0.32, 5.2, 5, K.madeira); }
    setor(EX, EY, 0, 17.5, 0, TAU, 18, 11.7, 0.5, hex('#5c3b2a'), hex('#5c3b2a'));
    cilE(EX, EY, 12.2, 19.5, 0.2, 5.0, 18, hex('#a23d2a'));    // telhado vermelho cônico
    setor(EX, EY, 0, 20.5, 0, TAU, 18, 6.5, 0.28, K.madeiraC, K.madeiraC);
    for (let i = 0; i < 18; i++) { const a = i / 18 * TAU, p = polar(EX, EY, 20.0, a), q = polar(EX, EY, 20.0, a + TAU / 18); barra([p[0], p[1], 7.5], [q[0], q[1], 7.5], 0.1, K.madeira); }
    for (let t = 0; t < 3; t++) setor(EX + 10, EY + 28, 8 + t * 2.2, 10.2 + t * 2.2, 0.15, Math.PI - 0.15, 14, 0, 0.5 + t * 0.5, K.concreto, K.concretoC);   // arquibancada em arco (lado norte)
    for (let i = 0; i < 14; i++) { const a = 0.4 + i / 13 * (Math.PI - 0.8), p = polar(EX, EY, 19.3, a); cilE(p[0], p[1], 6.5, 0.1, 0.1, 0.35, 4, K.lamp, K.lamp, 1.4); }
    /* Amplia o complexo inteiro (mesma aparência, só o tamanho), para o Marco se destacar de longe e do avião.
       Fatores: obelisco+fonte 3,0x no plano e 3,3x na altura; praça, fachada, portal e palco 2,3x / 2,7x;
       Mirante da Paz 2,0x / 2,6x; Espaço das Américas 2,2x no próprio centro / 2,6x na altura, deslocado 14 m a leste
       e 4 m ao norte para não invadir o rio. */
    const SXY_OBE = 3.0, SZ_OBE = 3.3, SXY_MAIN = 2.3, SZ_MAIN = 2.7, SXY_PAZ = 2.0, SZ_PAZ = 2.6, SXY_ESP = 2.2, SZ_ESP = 2.6;
    const vv = g.v;
    for (let i = 0; i < vv.length; i += 10) {
      let x = vv[i], y = vv[i + 1], z = vv[i + 2];
      const noElevador = Math.hypot(x + 25, y + 66) <= 6, noPaz = Math.hypot(x + 32, y + 58) <= 14;
      if (!noElevador && !noPaz && (y < -70 || Math.hypot(x - (EX + 10), y - (EY + 28)) <= 16)) {  // Espaço das Américas (tambor, telhado, arquibancada)
        x = EX + (x - EX) * SXY_ESP + 14; y = EY + (y - EY) * SXY_ESP + 4; z *= SZ_ESP;
      } else if (y < -26 && x < 10) {                           // Mirante da Paz, rampa e elevador
        x = -28 + (x + 28) * SXY_PAZ + 6; y = -52 + (y + 52) * SXY_PAZ + 4; z *= SZ_PAZ;
      } else if (Math.hypot(x, y) <= 15) {                      // fonte e obelisco (o destaque)
        x *= SXY_OBE; y *= SXY_OBE; z *= SZ_OBE;
      } else {                                                  // praça, vila, portal, palco, mirante da borda
        x *= SXY_MAIN; y *= SXY_MAIN; z *= SZ_MAIN;
      }
      vv[i] = x; vv[i + 1] = y; vv[i + 2] = z;
    }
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
  const MARCOS = [
    { nome: 'Marco das Três Fronteiras', ll: [-54.5902488, -25.5901531], ang: 0, fn: marcoTresFronteiras },
    { nome: 'Mesquita Omar Ibn Al-Khattab', ll: [-54.578628, -25.520605], ang: 0, fn: mesquita }
  ];

  const VS = '#version 300 es\nin vec3 a_p;in vec3 a_n;in vec3 a_c;in float a_e;uniform mat4 u_m;uniform float u_noite;out vec3 v_c;out float v_a;' +
    'void main(){vec3 L=normalize(vec3(-0.45,0.35,0.82));vec3 N=a_n.z<-0.05?-a_n:a_n;float d=max(dot(N,L),0.0);float amb=0.52+0.18*N.z;' +
    'vec3 dia=a_c*(amb+0.55*d);' +
    // à noite: cidade escura + iluminação de destaque de baixo para cima (holofotes quentes)
    'float hol=clamp(1.0-a_p.z/40.0,0.0,1.0);vec3 noi=a_c*(0.16+0.12*d)+a_c*vec3(1.0,0.8,0.55)*0.55*hol+a_c*max(a_e,0.0)*1.6;' +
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
          for (let i = 0; i < op.length; i++) tudo.push(op[i]); for (let i = 0; i < tr.length; i++) tudo.push(tr[i]);   // sem spread: malhas grandes estouram a pilha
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
  /* carregador do Parque das Aves e do Templo Budista (js/parque-templo-3d.js, ~17 KB com gzip): só quando a vista chega perto */
  function carregaParqueTemplo() {
    if (carregaParqueTemplo.feito || !map || /[?&]parquetemplo=0\b/.test(location.search)) return;
    const V = window.__VOO__, voo = !!(V && V.ativo);
    if (!voo && map.getZoom() < MIN_Z) return;
    const c = map.getCenter(), mx = 111320 * Math.cos(c.lat * DEG);
    if (![[-54.4838, -25.6146], [-54.5988, -25.4743]].some((a) => Math.hypot((a[0] - c.lng) * mx, (a[1] - c.lat) * 110574) < 6000)) return;
    carregaParqueTemplo.feito = true; clearInterval(carregaParqueTemplo.t);
    const sc = document.createElement('script'); sc.src = 'js/parque-templo-3d.js?v=parque-templo-v2'; sc.async = true; document.head.appendChild(sc);
  }
  /* carregador dos grandes hotéis (js/hoteis-3d.js): só quando a vista chega perto de algum deles */
  function carregaHoteis() {
    if (carregaHoteis.feito || !map || /[?&]hoteis=0\b/.test(location.search)) return;
    const V = window.__VOO__, voo = !!(V && V.ativo);
    if (!voo && map.getZoom() < MIN_Z) return;
    const c = map.getCenter(), mx = 111320 * Math.cos(c.lat * DEG);
    if (![[-54.5545, -25.5672], [-54.5612, -25.5605], [-54.4385, -25.684], [-54.5197, -25.5805], [-54.5484, -25.5118], [-54.529, -25.5824], [-54.539, -25.5015], [-54.5813, -25.5346], [-54.5892, -25.5386], [-54.586, -25.5473]].some((a) => Math.hypot((a[0] - c.lng) * mx, (a[1] - c.lat) * 110574) < 5000)) return;
    carregaHoteis.feito = true; clearInterval(carregaHoteis.t);
    const sc = document.createElement('script'); sc.src = 'js/hoteis-3d.js?v=hoteis-v2'; sc.async = true; document.head.appendChild(sc);
  }
  /* carregador de shoppings, estádio, igrejas, Câmara e condomínios fechados (js/cidade-3d.js): só quando a vista chega perto */
  function carregaCidade() {
    if (carregaCidade.feito || !map || /[?&]cidade=0\b/.test(location.search)) return;
    const V = window.__VOO__, voo = !!(V && V.ativo);
    if (!voo && map.getZoom() < MIN_Z) return;
    const c = map.getCenter(), mx = 111320 * Math.cos(c.lat * DEG);
    if (![[-54.5583, -25.5689], [-54.5752, -25.5331], [-54.5688, -25.5331], [-54.5871, -25.544], [-54.5734, -25.4974], [-54.577, -25.5362], [-54.5696, -25.4812], [-54.5527, -25.491], [-54.5558, -25.4915], [-54.5689, -25.5679], [-54.5602, -25.568], [-54.555, -25.5636], [-54.5258, -25.5595], [-54.526, -25.5628], [-54.5497, -25.5829], [-54.4957, -25.608], [-54.5654, -25.4591], [-54.5202, -25.4744], [-54.5739, -25.5189], [-54.5814, -25.5114]].some((a) => Math.hypot((a[0] - c.lng) * mx, (a[1] - c.lat) * 110574) < 4000)) return;
    carregaCidade.feito = true; clearInterval(carregaCidade.t);
    const sc = document.createElement('script'); sc.src = 'js/cidade-3d.js?v=cidade-v2'; sc.async = true; document.head.appendChild(sc);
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
    map.on('moveend', carregaParqueTemplo); carregaParqueTemplo.t = setInterval(carregaParqueTemplo, 4000); carregaParqueTemplo();
    map.on('moveend', carregaHoteis); carregaHoteis.t = setInterval(carregaHoteis, 4000); carregaHoteis();
    map.on('moveend', carregaCidade); carregaCidade.t = setInterval(carregaCidade, 4000); carregaCidade();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
