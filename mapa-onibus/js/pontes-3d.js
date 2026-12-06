/* Pontes e roda-gigante de Foz em modelo próprio (low-poly gerado aqui no código, sem arquivo e sem licença de terceiros):
   - Ponte Internacional da Amizade: ponte em arco de concreto sobre o Rio Paraná (vão do arco ~290 m, 552 m de ponte)
   - Ponte da Integração Brasil-Paraguai (Jaime Lerner): estaiada, 760 m, vão central de 470 m, duas torres (190 m no lado
     brasileiro e 185 m no paraguaio) e 116 estais em dois planos
   - Yup Star: roda-gigante de 88 m e 36 cabines, que gira devagar quando está perto da vista
   Coordenadas do OpenStreetMap (© colaboradores do OpenStreetMap, ODbL): eixo das pontes = as vias "Ponte da Amizade" (way 276923865,
   26122712, 4019472) e "Ponte da Integração" (way 1460309924, 806542992); roda = nó YupStar (10580211137). Medidas: DNIT/DER-PR/Itaipu.
   Uma camada WebGL só, a malha é gerada na hora (~25 mil vértices, ~1 MB de memória, nada a baixar). As pontes aparecem a partir
   do zoom 12,5 (ou no voo) e só a menos de ~9 km do centro da vista; a roda a partir do zoom 14 e a menos de ~4 km.
   O tabuleiro sobe do chão até a altura da ponte perto da margem brasileira (o mapa não tem relevo).
   Para desligar: ?pontes=0 na URL. */
(function () {
  'use strict';
  if (/[?&]pontes=0\b/.test(location.search)) return;
  const MIN_Z = 12.5, DEG = Math.PI / 180;
  const S = { itens: 0, vertices: 0, desenhados: 0, roda: 0 };
  window.__PONTES_FOZ__ = S;
  let map = null;
  const PISTAS = [];

  /* ---------- malha (flat shading): pos(3) normal(3) cor(3) emissivo(1) ----------
     emissivo: 0 comum | 1 aceso com a própria cor à noite | 2 iluminado por baixo (holofote quente) | 3 estai (brilho azulado) | 4 luz vermelha */
  function Malha() { this.v = []; this.cen = [0, 0, 0]; }
  Malha.prototype.tri = function (a, b, c, cor, em) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    // normal sempre para fora do centro da peça
    const mx = (a[0] + b[0] + c[0]) / 3 - this.cen[0], my = (a[1] + b[1] + c[1]) / 3 - this.cen[1], mz = (a[2] + b[2] + c[2]) / 3 - this.cen[2];
    if (nx * mx + ny * my + nz * mz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    for (const p of [a, b, c]) this.v.push(p[0], p[1], p[2], nx, ny, nz, cor[0], cor[1], cor[2], em || 0);
  };
  Malha.prototype.quad = function (a, b, c, d, cor, em) { this.tri(a, b, c, cor, em); this.tri(a, c, d, cor, em); };
  const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  const mixc = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const sstep = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

  /* quadro de uma ponte: origem na cabeceira brasileira, s ao longo da ponte (rumo ao Paraguai), t para a esquerda, z para cima */
  function Quadro(ll0, ll1) {
    const mx = 111320 * Math.cos(ll0[1] * DEG);
    const dx = (ll1[0] - ll0[0]) * mx, dy = (ll1[1] - ll0[1]) * 110574, L = Math.hypot(dx, dy);
    this.ux = dx / L; this.uy = dy / L; this.L = L; this.ll = ll0; this.mx = mx;
  }
  // distância ao longo do eixo de um ponto lon/lat
  Quadro.prototype.sDe = function (lon, lat) { return ((lon - this.ll[0]) * this.mx) * this.ux + ((lat - this.ll[1]) * 110574) * this.uy; };
  Quadro.prototype.P = function (s, t, z) { return [s * this.ux - t * this.uy, s * this.uy + t * this.ux, z]; };

  function Cons(q) { this.g = new Malha(); this.q = q; }
  // caixa alinhada ao eixo (s,t,z)
  Cons.prototype.caixa = function (s0, s1, t0, t1, z0, z1, cor, em, corTopo) {
    const q = this.q, g = this.g; g.cen = q.P((s0 + s1) / 2, (t0 + t1) / 2, (z0 + z1) / 2);
    const b = [q.P(s0, t0, z0), q.P(s1, t0, z0), q.P(s1, t1, z0), q.P(s0, t1, z0)], t = [q.P(s0, t0, z1), q.P(s1, t0, z1), q.P(s1, t1, z1), q.P(s0, t1, z1)];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; g.quad(b[i], b[j], t[j], t[i], cor, em); }
    g.quad(t[0], t[1], t[2], t[3], corTopo || cor, em); g.quad(b[0], b[1], b[2], b[3], cor, em);
  };
  // tronco de pirâmide (aço ou concreto afinando para cima): centro (s,t), de z0 a z1, larguras (em s e t) na base e no topo
  Cons.prototype.tronco = function (s, t, z0, z1, ws0, wt0, ws1, wt1, cor, em, ds1, dt1) {
    const q = this.q, g = this.g; g.cen = q.P(s, t, (z0 + z1) / 2);
    ds1 = ds1 || 0; dt1 = dt1 || 0;
    const b = [q.P(s - ws0 / 2, t - wt0 / 2, z0), q.P(s + ws0 / 2, t - wt0 / 2, z0), q.P(s + ws0 / 2, t + wt0 / 2, z0), q.P(s - ws0 / 2, t + wt0 / 2, z0)];
    const T = [q.P(s + ds1 - ws1 / 2, t + dt1 - wt1 / 2, z1), q.P(s + ds1 + ws1 / 2, t + dt1 - wt1 / 2, z1), q.P(s + ds1 + ws1 / 2, t + dt1 + wt1 / 2, z1), q.P(s + ds1 - ws1 / 2, t + dt1 + wt1 / 2, z1)];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; g.quad(b[i], b[j], T[j], T[i], cor, em); }
    g.quad(T[0], T[1], T[2], T[3], cor, em);
  };
  // barra de secção w x h entre dois pontos (s,t,z)
  Cons.prototype.barra = function (A, B, w, h, cor, em) {
    const q = this.q, g = this.g;
    const a = q.P(A[0], A[1], A[2]), b = q.P(B[0], B[1], B[2]);
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    // lado = d x Z (se for vertical, usa o eixo s)
    let sx = dy, sy = -dx, sz = 0; let sl = Math.hypot(sx, sy);
    if (sl < 1e-3) { sx = q.ux; sy = q.uy; sl = 1; } sx /= sl; sy /= sl;
    // cima = lado x d
    let cx = sy * dz - sz * dy, cy = sz * dx - sx * dz, cz = sx * dy - sy * dx; const cl = Math.hypot(cx, cy, cz) || 1; cx /= cl; cy /= cl; cz /= cl;
    const off = (p, i, j) => [p[0] + sx * w / 2 * i + cx * h / 2 * j, p[1] + sy * w / 2 * i + cy * h / 2 * j, p[2] + sz * w / 2 * i + cz * h / 2 * j];
    g.cen = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; g.quad(off(a, c[i][0], c[i][1]), off(a, c[j][0], c[j][1]), off(b, c[j][0], c[j][1]), off(b, c[i][0], c[i][1]), cor, em); }
  };
  // fita varrida ao longo de s: amostras ss[i] com topo zt[i] e base zb[i], de t0 a t1
  Cons.prototype.fita = function (ss, t0, t1, zt, zb, cor, em, corTopo) {
    const q = this.q, g = this.g;
    for (let i = 0; i < ss.length - 1; i++) {
      const A = ss[i], B = ss[i + 1];
      g.cen = q.P((A + B) / 2, (t0 + t1) / 2, (zt[i] + zt[i + 1] + zb[i] + zb[i + 1]) / 4);
      g.quad(q.P(A, t0, zt[i]), q.P(B, t0, zt[i + 1]), q.P(B, t1, zt[i + 1]), q.P(A, t1, zt[i]), corTopo || cor, em);        // topo
      g.quad(q.P(A, t0, zb[i]), q.P(B, t0, zb[i + 1]), q.P(B, t1, zb[i + 1]), q.P(A, t1, zb[i]), cor, em);                 // base
      g.quad(q.P(A, t0, zb[i]), q.P(B, t0, zb[i + 1]), q.P(B, t0, zt[i + 1]), q.P(A, t0, zt[i]), cor, em);                 // lado direito
      g.quad(q.P(A, t1, zb[i]), q.P(B, t1, zb[i + 1]), q.P(B, t1, zt[i + 1]), q.P(A, t1, zt[i]), cor, em);                 // lado esquerdo
    }
  };

  /* ---------- cores ---------- */
  const C = {
    concreto: hex('#d9d4c7'), concretoSombra: hex('#bdb7a8'), arco: hex('#8f8676'), arcoSombra: hex('#6f675b'), asfalto: hex('#3b3e44'), calcada: hex('#cfcabd'),
    mureta: hex('#efeeea'), faixa: hex('#e9c94a'), poste: hex('#6c7078'), lampada: hex('#ffe9b0'),
    torre: hex('#e6e3da'), torreSombra: hex('#c9c5ba'), estai: hex('#f4efe0'), vermelho: hex('#ff2a1a'), aco: hex('#aeb3ba')
  };

  /* ---------- Ponte da Amizade (arco de concreto) ---------- */
  function ponteAmizade() {
    const q = new Quadro([-54.59815, -25.50949], [-54.60416, -25.50941]), k = new Cons(q), L = q.L;
    const H = 34, W = 14.5, esp = 2.3;                          // altura do tabuleiro, largura, espessura da viga
    const a0 = q.sDe(-54.60083, -25.50947), a1 = q.sDe(-54.60366, -25.50945), am = (a0 + a1) / 2;   // pés do arco (OSM)
    const zD = (s) => s < a0 ? H * sstep(s / a0) : H;           // chão -> altura da ponte até a margem; depois reto
    const ss = []; for (let s = 0; s <= L + 0.01; s += s < a0 ? 17 : 24) ss.push(Math.min(s, L)); if (ss[ss.length - 1] < L) ss.push(L);
    const zt = ss.map(zD), zb = zt.map((z, i) => Math.max(0.2, z - esp));
    // viga + pista + mureta + calçada
    k.fita(ss, -W / 2, W / 2, zt, zb, C.concreto, 2, C.concreto);
    const zt2 = zt.map((z) => z + 0.12), zb2 = zt;
    k.fita(ss, -5.2, 5.2, zt2, zb2, C.asfalto, 0, C.asfalto);
    k.fita(ss, -0.12, 0.12, zt.map((z) => z + 0.2), zt2, C.faixa, 0, C.faixa);
    for (const sg of [-1, 1]) {
      k.fita(ss, sg > 0 ? 5.2 : -W / 2 + 0.6, sg > 0 ? W / 2 - 0.6 : -5.2, zt.map((z) => z + 0.3), zt, C.calcada, 0, C.calcada);
      k.fita(ss, sg > 0 ? W / 2 - 0.6 : -W / 2, sg > 0 ? W / 2 : -W / 2 + 0.6, zt.map((z) => z + 1.25), zt, C.mureta, 0, C.mureta);
    }
    // arco: um só caixão de concreto (parábola), mais escuro e mais grosso que o tabuleiro, para o perfil aparecer de lado
    const rise = H - esp, n = 32, as = [], aTop = [], aBot = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n, s = a0 + (a1 - a0) * u, par = 1 - Math.pow(2 * u - 1, 2);
      const z = 0.4 + (rise - 0.4) * par, th = 2.6 + 5.5 * (1 - par);   // ~8 m nos pés, ~2,6 m no meio (encosta no tabuleiro)
      as.push(s); aBot.push(z); aTop.push(Math.min(z + th, H - esp + 0.02));
    }
    k.fita(as, -5.6, 5.6, aTop, aBot, C.arco, 2, C.arcoSombra);            // intradorso escuro, visível de baixo e de lado
    // pilares entre o arco e o tabuleiro + uma trava transversal a cada dois
    const zArco = (s) => { const u = (s - a0) / (a1 - a0), par = 1 - Math.pow(2 * u - 1, 2), z = 0.4 + (rise - 0.4) * par, th = 2.6 + 5.5 * (1 - par); return Math.min(z + th, H - esp); };
    const passo = (a1 - a0) / 14;
    for (let i = 1; i < 14; i++) {
      const s = a0 + passo * i, zb0 = zArco(s) - 0.15, zTop = H - esp + 0.1;
      if (zTop - zb0 < 1.2) continue;
      for (const t of [-3.6, 3.6]) k.caixa(s - 0.9, s + 0.9, t - 0.9, t + 0.9, zb0, zTop, C.arcoSombra, 2);
    }
    // encontros baixos nos pés (não tampam o arranque do arco)
    for (const s of [a0, a1]) k.caixa(s - 5, s + 5, -W / 2 - 0.4, W / 2 + 0.4, 0, 4.5, C.arcoSombra, 2, C.arco);
    // pilares da rampa (lado brasileiro) e do trecho final (lado paraguaio)
    const pilar = (s) => { const z = zD(s) - esp; if (z < 3) return; for (const t of [-4.2, 4.2]) k.caixa(s - 1.1, s + 1.1, t - 1.1, t + 1.1, 0, z, C.concreto, 2); k.caixa(s - 1.0, s + 1.0, -5.6, 5.6, z - 1.3, z, C.concretoSombra, 2); };
    for (let s = 36; s < a0 - 10; s += 30) pilar(s);
    k.caixa(L - 4, L, -W / 2, W / 2, 0, H - esp, C.concretoSombra, 2, C.concreto);   // fim da ponte do lado paraguaio
    pilar(a1 + 22);
    // postes de luz (aceso à noite)
    for (let s = 12; s < L - 6; s += 26) for (const sg of [-1, 1]) {
      const z = zD(s) + 1.25, t = sg * (W / 2 - 0.3);
      k.caixa(s - 0.18, s + 0.18, t - 0.18, t + 0.18, z, z + 7.5, C.poste, 0);
      k.caixa(s - 0.5, s + 0.5, t - sg * 1.6 - 0.3, t - sg * 1.6 + 0.3, z + 7.4, z + 7.75, C.lampada, 1);
      k.barra([s, t, z + 7.45], [s, t - sg * 1.4, z + 7.45], 0.2, 0.2, C.poste, 0);
    }
    return { g: k.g, ll: q.ll, mid: q.P(L / 2, 0, 0), q, pista: { q, L, W, zD } };
  }

  /* ---------- Ponte da Integração (estaiada) ---------- */
  function ponteIntegracao() {
    const q = new Quadro([-54.58994, -25.58862], [-54.59751, -25.58874]), k = new Cons(q), L = q.L;
    const H = 36, W = 17.8, esp = 2.6;
    const sB = 165, sP = sB + 470;                              // torres: vão central de 470 m
    const zD = (s) => s < sB ? H * sstep(s / sB) : H;
    const ss = []; for (let s = 0; s <= L + 0.01; s += s < sB ? 15 : 24) ss.push(Math.min(s, L)); if (ss[ss.length - 1] < L) ss.push(L);
    const zt = ss.map(zD), zb = zt.map((z) => Math.max(0.2, z - esp));
    k.fita(ss, -W / 2, W / 2, zt, zb, C.concreto, 2, C.concreto);
    const zt2 = zt.map((z) => z + 0.12);
    k.fita(ss, -6.6, 6.6, zt2, zt, C.asfalto, 0, C.asfalto);
    k.fita(ss, -0.12, 0.12, zt.map((z) => z + 0.2), zt2, C.faixa, 0, C.faixa);
    for (const sg of [-1, 1]) {
      k.fita(ss, sg > 0 ? 6.6 : -W / 2 + 0.4, sg > 0 ? W / 2 - 0.4 : -6.6, zt.map((z) => z + 0.25), zt, C.calcada, 0, C.calcada);
      k.fita(ss, sg > 0 ? W / 2 - 0.4 : -W / 2, sg > 0 ? W / 2 : -W / 2 + 0.4, zt.map((z) => z + 1.1), zt, C.mureta, 0, C.mureta);
    }
    // torres: duas pernas de concreto por torre (afinando para cima), travessas e luz de aeronave no topo
    const torres = [{ s: sB, top: 190 }, { s: sP, top: 185 }], TL = 11.2;
    for (const tw of torres) {
      for (const sg of [-1, 1]) {
        const t = sg * TL;
        k.tronco(tw.s, t, 0, 16, 9.5, 6.5, 8.2, 5.6, C.torreSombra, 2);                        // bloco de fundação
        k.tronco(tw.s, t, 16, tw.top, 8.2, 5.6, 3.8, 2.8, C.torre, 2, 0, -sg * 3.2);            // perna (inclina um pouco para dentro)
        k.caixa(tw.s - 0.5, tw.s + 0.5, t - sg * 3.2 - 0.5, t - sg * 3.2 + 0.5, tw.top, tw.top + 5, C.aco, 1);
        k.caixa(tw.s - 0.7, tw.s + 0.7, t - sg * 3.2 - 0.7, t - sg * 3.2 + 0.7, tw.top + 5, tw.top + 6.4, C.vermelho, 4);
      }
      const ti = TL - 3.2;                                                                       // t do topo da perna
      k.caixa(tw.s - 2.0, tw.s + 2.0, -ti, ti, tw.top - 14, tw.top - 8, C.torre, 2);                // travessa alta
      k.caixa(tw.s - 2.0, tw.s + 2.0, -(TL - 3.2 * ((H + 70 - 16) / (tw.top - 16))), TL - 3.2 * ((H + 70 - 16) / (tw.top - 16)), H + 70, H + 75, C.torre, 2);   // travessa do meio
      k.caixa(tw.s - 3.0, tw.s + 3.0, -TL - 2, TL + 2, H - esp - 6, H - esp - 2, C.torreSombra, 2);  // travessa sob o tabuleiro
    }
    // estais: 2 planos x 2 torres x (15 no vão central + 14 no vão lateral) = 116
    const N1 = 15, N2 = 14;
    for (const tw of torres) {
      const ladoBr = tw === torres[0], vaoLat = ladoBr ? sB : L - sP;
      for (const sg of [-1, 1]) {
        const tt = sg * (TL - 3.2 * ((tw.top - 16 - 20) / (tw.top - 16)));                      // t na altura de amarração
        for (let i = 0; i < N1; i++) {                                                          // vão central
          const sa = tw.s + (ladoBr ? 1 : -1) * (15 + i * 15.2), za = tw.top - 18 - (N1 - 1 - i) * 3.7;
          k.barra([tw.s + (ladoBr ? 1 : -1) * 1.3, tt, za], [sa, sg * (W / 2 - 0.8), zD(sa) + 0.8], 1.1, 1.1, C.estai, 3);
        }
        for (let i = 0; i < N2; i++) {                                                          // vão lateral
          const sa = tw.s + (ladoBr ? -1 : 1) * (10 + i * ((vaoLat - 14) / (N2 - 1))), za = tw.top - 18 - (N2 - 1 - i) * 3.9;
          k.barra([tw.s + (ladoBr ? -1 : 1) * 1.3, tt, za], [sa, sg * (W / 2 - 0.8), zD(sa) + 0.8], 1.1, 1.1, C.estai, 3);
        }
      }
    }
    // pilares sob o vão lateral brasileiro (rampa) e o paraguaio; fim da ponte do lado paraguaio
    const pilar = (s) => { const z = zD(s) - esp; if (z < 3) return; for (const t of [-4.6, 4.6]) k.caixa(s - 1.4, s + 1.4, t - 1.4, t + 1.4, 0, z, C.concreto, 2); k.caixa(s - 1.2, s + 1.2, -6.4, 6.4, z - 1.5, z, C.concretoSombra, 2); };
    for (let s = 30; s < sB - 14; s += 30) pilar(s);
    for (let s = sP + 40; s < L - 8; s += 40) pilar(s);
    k.caixa(L - 5, L, -W / 2, W / 2, 0, H - esp, C.concretoSombra, 2, C.concreto);
    // postes de luz
    for (let s = 14; s < L - 6; s += 30) for (const sg of [-1, 1]) {
      if (Math.abs(s - sB) < 8 || Math.abs(s - sP) < 8) continue;
      const z = zD(s) + 1.1, t = sg * (W / 2 - 0.3);
      k.caixa(s - 0.18, s + 0.18, t - 0.18, t + 0.18, z, z + 8, C.poste, 0);
      k.caixa(s - 0.5, s + 0.5, t - sg * 1.5 - 0.3, t - sg * 1.5 + 0.3, z + 7.9, z + 8.25, C.lampada, 1);
      k.barra([s, t, z + 7.95], [s, t - sg * 1.3, z + 7.95], 0.2, 0.2, C.poste, 0);
    }
    return { g: k.g, ll: q.ll, mid: q.P(L / 2, 0, 0), q, pista: { q, L, W, zD } };
  }

  /* ---------- Yup Star (roda-gigante) ---------- */
  const WHEEL = { ll: [-54.5881523, -25.5869544], rumo: 5 * DEG, R: 40, zH: 47.5, nCab: 36 };   // eixo da roda N-S-ish (disco paralelo à Perimetral)
  function rodaGigante() {
    const o = WHEEL, ll1 = [o.ll[0] + Math.cos(o.rumo) * 0.001, o.ll[1] + Math.sin(o.rumo) * 0.001 * 0.9];
    const q = new Quadro(o.ll, ll1);
    const fixo = new Cons(q), gir = new Cons(q), cab = [];
    const R = o.R, zH = o.zH, branco = hex('#f1f2f4'), cinza = hex('#b9bec6'), azul = hex('#2f6fd6');
    const cores = ['#ff4f6d', '#ffb02e', '#35c6b4', '#4f8cff', '#b86bff', '#ffe14a'].map(hex);
    // base: plataforma, vigas e pernas em A de cada lado do disco
    fixo.caixa(-34, 34, -9.5, 9.5, 0, 1.4, hex('#9a9da3'), 0, hex('#b4b7bc'));
    for (const sg of [-1, 1]) {
      const t = sg * 4.8;
      fixo.barra([-27, t, 1.4], [0, t, zH], 2.0, 1.7, branco, 2);
      fixo.barra([27, t, 1.4], [0, t, zH], 2.0, 1.7, branco, 2);
      fixo.barra([-27, t, 1.4], [27, t, 1.4], 1.8, 1.2, cinza, 0);
      fixo.barra([-14, t, 1.4 + (zH - 1.4) * 14 / 27 * 0.5 + 0], [14, t, 1.4 + (zH - 1.4) * 14 / 27 * 0.5], 1.0, 0.9, cinza, 0);
    }
    fixo.barra([-27, -4.8, 1.4], [-27, 4.8, 1.4], 1.4, 1.2, cinza, 0); fixo.barra([27, -4.8, 1.4], [27, 4.8, 1.4], 1.4, 1.2, cinza, 0);
    fixo.barra([-27, -4.8, 1.4], [27, 4.8, 1.4], 0.7, 0.7, cinza, 0); fixo.barra([27, -4.8, 1.4], [-27, 4.8, 1.4], 0.7, 0.7, cinza, 0);
    // cubo central
    fixo.barra([0, -6.6, zH], [0, 6.6, zH], 4.0, 4.0, hex('#d6d9de'), 2);
    // aros, raios e luzes (peças que giram)
    const N = o.nCab, aro = (a, rr) => [Math.cos(a) * rr, Math.sin(a) * rr];
    for (const tt of [-3.4, 3.4]) {
      for (let i = 0; i < N; i++) {
        const a0 = i / N * 2 * Math.PI, a1 = (i + 1) / N * 2 * Math.PI, p0 = aro(a0, R), p1 = aro(a1, R), p2 = aro(a0, R - 4.5), p3 = aro(a1, R - 4.5);
        gir.barra([p0[0], tt, zH + p0[1]], [p1[0], tt, zH + p1[1]], 1.3, 1.3, branco, 0);                       // aro externo
        gir.barra([p2[0], tt, zH + p2[1]], [p3[0], tt, zH + p3[1]], 0.5, 0.5, cinza, 0);                         // aro interno
        gir.barra([0, tt * 1.4, zH], [p0[0], tt, zH + p0[1]], 0.45, 0.45, cinza, 1);                              // raio
        const lc = cores[i % cores.length];
        gir.barra([p0[0], tt + (tt > 0 ? 0.75 : -0.75), zH + p0[1]], [p1[0], tt + (tt > 0 ? 0.75 : -0.75), zH + p1[1]], 0.45, 0.45, lc, 1);   // fita de LED
      }
    }
    for (let i = 0; i < N; i++) {                                                                               // travessas entre os aros
      const a = i / N * 2 * Math.PI, p = aro(a, R); gir.barra([p[0], -3.4, zH + p[1]], [p[0], 3.4, zH + p[1]], 0.6, 0.6, cinza, 0);
    }
    // cabines: cubinhos que ficam sempre de pé; guardam o ponto de giro (no aro)
    for (let i = 0; i < N; i++) {
      const a = i / N * 2 * Math.PI, p = aro(a, R), cg = new Cons(q), c = cores[i % cores.length];
      cg.caixa(p[0] - 1.9, p[0] + 1.9, -2.5, 2.5, zH + p[1] - 5.0, zH + p[1] - 1.6, c, 1, mixc(c, [1, 1, 1], 0.35));
      cg.caixa(p[0] - 2.1, p[0] + 2.1, -2.7, 2.7, zH + p[1] - 1.8, zH + p[1] - 1.5, branco, 0);
      cg.caixa(p[0] - 1.92, p[0] + 1.92, -2.52, 2.52, zH + p[1] - 3.9, zH + p[1] - 2.7, hex('#bfe6ff'), 1);       // janelas
      cab.push({ v: cg.g.v, piv: q.P(p[0], 0, zH + p[1]) });
    }
    return { fixo: fixo.g.v, gir: gir.g.v, cab, ll: o.ll, q };
  }

  /* ---------- lista para o botão de pontos turísticos / teleporte do avião ---------- */
  const PONTOS = [
    { id: 'ponte-amizade', nome: 'Ponte da Amizade', sub: 'Ponte em arco, Brasil e Paraguai', icon: '🌉', ll: [-54.60083, -25.50947],
      camera: { center: [-54.5985, -25.5108], zoom: 16.1, pitch: 62, bearing: -62 }, voo: { dist: 520, alt: 150 } },
    { id: 'ponte-integracao', nome: 'Ponte da Integração', sub: 'Ponte estaiada, Foz e Presidente Franco', icon: '🌉', ll: [-54.59358, -25.58868],
      camera: { center: [-54.5898, -25.5905], zoom: 15.6, pitch: 62, bearing: -60 }, voo: { dist: 900, alt: 260 } },
    { id: 'roda-gigante', nome: 'Yup Star', sub: 'Roda-gigante de 88 m', icon: '🎡', ll: [-54.5881523, -25.5869544],
      camera: { center: [-54.5877, -25.5882], zoom: 17.2, pitch: 64, bearing: 10 }, voo: { dist: 330, alt: 130 } }
  ];
  S.pontos = PONTOS;

  const VS = '#version 300 es\nin vec3 a_p;in vec3 a_n;in vec3 a_c;in float a_e;uniform mat4 u_m;uniform float u_noite;out vec3 v_c;' +
    'void main(){vec3 L=normalize(vec3(-0.45,0.35,0.82));vec3 N=a_n;float d=max(dot(N,L),0.0);float amb=0.55+0.18*N.z;' +
    'vec3 dia=a_c*(amb+0.55*d);' +
    'vec3 noi=a_c*(0.15+0.10*d);' +
    'if(a_e>0.5&&a_e<1.5)noi=a_c*1.5+vec3(0.12,0.10,0.05);' +                                     // aceso com a própria cor
    'else if(a_e>1.5&&a_e<2.5)noi+=a_c*vec3(1.0,0.78,0.5)*0.62*(0.55+0.45*max(N.z,0.0));' +      // concreto iluminado por holofotes quentes
    'else if(a_e>2.5&&a_e<3.5)noi=vec3(0.45,0.78,1.0)*0.95;' +                                    // estais com brilho azulado
    'else if(a_e>3.5)noi=vec3(1.0,0.16,0.1)*1.4;' +                                               // luz de aeronave
    'if(a_e>3.5)dia=vec3(0.75,0.12,0.08);' +
    'v_c=mix(dia,noi,u_noite);gl_Position=u_m*vec4(a_p,1.0);}';
  const FS = '#version 300 es\nprecision mediump float;in vec3 v_c;out vec4 o;void main(){o=vec4(v_c,1.0);}';

  function camada() {
    let gl, prog, vao, buf, loc = {}, itens = [], roda = null;
    const M = new Float32Array(16);
    let theta = 0, tAnt = 0, tUlt = 0;
    return {
      id: 'pontes-foz', type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        gl = g;
        const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
        prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
        loc.m = gl.getUniformLocation(prog, 'u_m'); loc.n = gl.getUniformLocation(prog, 'u_noite');
        const tudo = []; let v0 = 0;
        const Mc = window.maplibregl.MercatorCoordinate;
        for (const mk of [{ f: ponteAmizade, vis: 9000, z: MIN_Z }, { f: ponteIntegracao, vis: 9000, z: MIN_Z }]) {
          const r = mk.f(), n = r.g.v.length / 10, mc = Mc.fromLngLat(r.ll, 0); PISTAS.push(r.pista);
          for (let i = 0; i < r.g.v.length; i += 4096) tudo.push(...r.g.v.slice(i, i + 4096));
          itens.push({ mc, u: mc.meterInMercatorCoordinateUnits(), v0, n, vis: mk.vis, z: mk.z, mid: [r.ll[0] + r.mid[0] / (111320 * Math.cos(r.ll[1] * DEG)), r.ll[1] + r.mid[1] / 110574] });
          v0 += n;
        }
        // roda: parte fixa + parte que gira + cabines (as duas últimas são reescritas a cada quadro)
        const w = rodaGigante(), mcw = Mc.fromLngLat(w.ll, 0);
        const nFixo = w.fixo.length / 10, nGir = w.gir.length / 10;
        for (let i = 0; i < w.fixo.length; i += 4096) tudo.push(...w.fixo.slice(i, i + 4096));
        const vGir0 = v0 + nFixo; let nCab = 0; for (const c of w.cab) nCab += c.v.length / 10;
        roda = { mc: mcw, u: mcw.meterInMercatorCoordinateUnits(), vFixo: v0, nFixo, vGir: vGir0, nGir, nCab, q: w.q, base: new Float32Array(w.gir), cabBase: w.cab.map((c) => ({ v: new Float32Array(c.v), piv: c.piv })), zH: WHEEL.zH };
        roda.out = new Float32Array((nGir + nCab) * 10);
        for (let i = 0; i < roda.out.length; i++) tudo.push(0);
        S.itens = itens.length + 1; S.vertices = v0 + nFixo + nGir + nCab;
        vao = gl.createVertexArray(); gl.bindVertexArray(vao);
        buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(tudo), gl.DYNAMIC_DRAW);
        const at = (nm, n, off) => { const l = gl.getAttribLocation(prog, nm); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 40, off); };
        at('a_p', 3, 0); at('a_n', 3, 12); at('a_c', 3, 24); at('a_e', 1, 36);
        gl.bindVertexArray(null);
        roda.nBytes0 = (vGir0) * 40;
        girar(0);
      },
      render(g, mat) {
        const voo = !!(window.__VOO__ && window.__VOO__.ativo), z = map.getZoom();
        if (!voo && z < MIN_Z) return;
        const c = map.getCenter(), mx = 111320 * Math.cos(c.lat * DEG);
        const nf = window.__FOZ_NIGHT__, noite = nf && typeof nf.phase === 'number' ? Math.max(0, Math.min(1, nf.phase)) : 0;
        gl.useProgram(prog); gl.bindVertexArray(vao); gl.uniform1f(loc.n, noite);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.depthMask(true);
        const mat4 = (p) => { for (let r = 0; r < 4; r++) { M[r] = mat[r] * p.u; M[4 + r] = -mat[4 + r] * p.u; M[8 + r] = mat[8 + r] * p.u; M[12 + r] = mat[r] * p.mc.x + mat[4 + r] * p.mc.y + mat[12 + r]; } gl.uniformMatrix4fv(loc.m, false, M); };
        let n = 0;
        for (const p of itens) {
          if (!voo && z < p.z) continue;
          if (Math.hypot((p.mid[0] - c.lng) * mx, (p.mid[1] - c.lat) * 110574) > p.vis) continue;
          mat4(p); gl.drawArrays(gl.TRIANGLES, p.v0, p.n); n++;
        }
        // roda: só perto da vista; gira devagar (1 volta a cada ~75 s, mais rápido que a real para dar para ver)
        const dr = Math.hypot((WHEEL.ll[0] - c.lng) * mx, (WHEEL.ll[1] - c.lat) * 110574);
        S.roda = 0;
        if ((voo || z >= 14) && dr < 4000) {
          const agora = performance.now();
          if (agora - tUlt > 40) { theta += (agora - (tAnt || agora)) / 1000 * (2 * Math.PI / 75); tAnt = agora; tUlt = agora; girar(theta); } else if (!tAnt) tAnt = agora;
          mat4(roda); gl.drawArrays(gl.TRIANGLES, roda.vFixo, roda.nFixo + roda.nGir + roda.nCab); n++; S.roda = 1;
          map.triggerRepaint();
        } else tAnt = 0;
        gl.bindVertexArray(null);
        S.desenhados = n;
      }
    };
    function girar(th) {
      // reescreve a parte que gira (em torno do cubo) e as cabines (só acompanham o aro, sem girar)
      const q = roda.q, ux = q.ux, uy = q.uy, vx = -q.uy, vy = q.ux, zH = roda.zH, cs = Math.cos(th), sn = Math.sin(th), out = roda.out, b = roda.base;
      let o = 0;
      for (let i = 0; i < b.length; i += 10) {
        const pa = b[i] * ux + b[i + 1] * uy, pb = b[i] * vx + b[i + 1] * vy, pc = b[i + 2] - zH;
        const na = b[i + 3] * ux + b[i + 4] * uy, nb = b[i + 3] * vx + b[i + 4] * vy, nc = b[i + 5];
        const a2 = pa * cs - pc * sn, c2 = pa * sn + pc * cs, na2 = na * cs - nc * sn, nc2 = na * sn + nc * cs;
        out[o++] = a2 * ux + pb * vx; out[o++] = a2 * uy + pb * vy; out[o++] = zH + c2;
        out[o++] = na2 * ux + nb * vx; out[o++] = na2 * uy + nb * vy; out[o++] = nc2;
        out[o++] = b[i + 6]; out[o++] = b[i + 7]; out[o++] = b[i + 8]; out[o++] = b[i + 9];
      }
      for (const c of roda.cabBase) {
        const pa = c.piv[0] * ux + c.piv[1] * uy, pc = c.piv[2] - zH, a2 = pa * cs - pc * sn, c2 = pa * sn + pc * cs;
        const dx = (a2 * ux + (c.piv[0] * vx + c.piv[1] * vy) * vx) - c.piv[0], dy = (a2 * uy + (c.piv[0] * vx + c.piv[1] * vy) * vy) - c.piv[1], dz = (zH + c2) - c.piv[2];
        const v = c.v;
        for (let i = 0; i < v.length; i += 10) {
          out[o++] = v[i] + dx; out[o++] = v[i + 1] + dy; out[o++] = v[i + 2] + dz;
          out[o++] = v[i + 3]; out[o++] = v[i + 4]; out[o++] = v[i + 5]; out[o++] = v[i + 6]; out[o++] = v[i + 7]; out[o++] = v[i + 8]; out[o++] = v[i + 9];
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferSubData(gl.ARRAY_BUFFER, roda.nBytes0, out);
    }
  }
  // altura da pista para os veículos: o carro que atravessa a ponte sobe junto com o tabuleiro (usa o gancho da Perimetral, __FOZ_ESTRUTURAS__.altura)
  function alturaPontes(lng, lat, heading) {
    let best = 0;
    for (const p of PISTAS) {
      const q = p.q, e = (lng - q.ll[0]) * q.mx, n = (lat - q.ll[1]) * 110574;
      const s = e * q.ux + n * q.uy, t = -e * q.uy + n * q.ux;
      if (s < -2 || s > p.L + 2 || Math.abs(t) > p.W / 2 + 1) continue;
      if (heading != null && Math.abs(Math.sin(heading * DEG) * q.ux + Math.cos(heading * DEG) * q.uy) < 0.82) continue;   // via que cruza por baixo
      best = Math.max(best, p.zD(Math.max(0, Math.min(p.L, s))) + 0.15);
    }
    return best;
  }
  function ganchoAltura(tent) {
    const st = window.__FOZ_ESTRUTURAS__;
    if (st && typeof st.altura === 'function') { if (st.__pontes) return; const o = st.altura; st.altura = function (lng, lat, h) { const a = o.call(st, lng, lat, h), b = PISTAS.length ? alturaPontes(lng, lat, h) : 0; return a > b ? a : b; }; st.__pontes = true; return; }
    if (tent < 100) setTimeout(() => ganchoAltura(tent + 1), 300);
  }
  /* Esconde a faixa 2D de trânsito (glow, hatch, linha) no vão das pontes: ela é desenhada no chão/água e atravessa o rio por baixo do tabuleiro.
     Não mexe no transito.json. Combina o filtro com o que o transito.js já usa e reaplica se ele chamar setFilter de novo. */
  const TRAF_IDS = ['foz-transito-glow-pesado', 'foz-transito-glow-medio', 'foz-transito-linha', 'foz-transito-flow-pesado', 'foz-transito-flow-medio', 'foz-transito-hl'];
  const TRAF_FORA = ['!', ['any',
    ['==', ['get', 'id'], 'g-pesado-ponte-da-amizade'],
    ['in', ['get', 'rua'], ['literal', ['Ponte da Amizade', 'Ponte da Integração', 'Ponte da Integração Brasil-Paraguai', 'Puente de la Amistad', 'Puente de la Integración']]]
  ]];
  function comFora(f) {
    if (!f) return TRAF_FORA;
    const t = JSON.stringify(f);
    if (t.indexOf('g-pesado-ponte-da-amizade') >= 0 || t.indexOf('Ponte da Amizade') >= 0) return f;
    return ['all', f, TRAF_FORA];
  }
  function mascararTransito() {
    if (!map) return;
    if (!map.__pontesFiltro) {
      const origF = map.setFilter.bind(map), origA = map.addLayer.bind(map);
      map.setFilter = function (id, filter) {
        if (TRAF_IDS.indexOf(id) >= 0) filter = comFora(filter);
        return origF(id, filter);
      };
      map.addLayer = function (layer, before) {
        if (layer && layer.id && TRAF_IDS.indexOf(layer.id) >= 0) layer.filter = comFora(layer.filter);
        return origA(layer, before);
      };
      map.__pontesFiltro = true;
    }
    for (const id of TRAF_IDS) if (map.getLayer(id)) map.setFilter(id, map.getFilter(id));
  }
  function esperaTransito(tent) {
    mascararTransito();
    if (TRAF_IDS.some((id) => map.getLayer(id))) return;
    if (tent < 80) setTimeout(() => esperaTransito(tent + 1), 250);
  }
  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && window.maplibregl)) { setTimeout(boot, 300); return; }
    map = s.map; ganchoAltura(0); esperaTransito(0);
    try {
      const L = map.getStyle().layers, sym = L.find((l) => l.type === 'symbol');
      map.addLayer(camada(), map.getLayer('marcos-foz') ? 'marcos-foz' : (map.getLayer('arvores-3d') ? 'arvores-3d' : (sym ? sym.id : undefined)));
    } catch (e) { S.erro = String(e); console.warn('pontes-3d', e); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
