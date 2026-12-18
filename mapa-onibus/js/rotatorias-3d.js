/* Rotatórias principais de Foz do Iguaçu em 3D leve.
   - Dados: data/rotatorias/rotatorias.json.gz (~5 KB, gerado por data/gen_rotatorias.py a partir dos anéis
     junction=roundabout do OpenStreetMap). Cada ilha segue o polígono real dentro do anel, recuado até a borda
     interna do asfalto desenhado, então o meio-fio nunca cai sobre a pista.
   - Ilha: meio-fio claro elevado (0,24 m), grama, anel externo de arbustos baixos, canteiro de flores em anel
     e, nas ilhas maiores, palmeiras ou arbustos. Nas 6 rotatórias mais importantes, uma peça central leve:
     chafariz, trio de mastros, portal ou obelisco geométrico (sem letreiros).
   - À noite as peças centrais e pequenas luminárias do meio-fio ganham luz quente (emissivo).
   - Dados só baixam a partir do zoom 14,5; só desenha do zoom 15 para cima, até 1,8 km do centro da vista.
   Para desligar: ?rotatorias=0 na URL. */
(function () {
  'use strict';
  if (/[?&]rotatorias=0\b/.test(location.search) || window.__ROTATORIAS_3D__) return;
  const URL_D = 'data/rotatorias/rotatorias.json.gz?v=rotatorias-v1', Z_LOAD = 14.5, Z_DRAW = 15, LONGE = 1800, ID = 'rotatorias-3d';
  const S = { rotatorias: 0, pecas: 0, tris: 0, desenhadas: 0, carregado: false, erro: null };
  window.__ROTATORIAS_3D__ = S;
  let map = null, pedido = false;

  const C = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  function hash(x, y) { let h = Math.imul(Math.round(x * 10) | 0, 73856093) ^ Math.imul(Math.round(y * 10) | 0, 19349663); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }

  function Malha() { this.v = []; }
  const P = Malha.prototype;
  P.tri = function (a, b, c, col, e) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l; const E = e || 0;
    for (const p of [a, b, c]) this.v.push(p[0], p[1], p[2], nx, ny, nz, col[0], col[1], col[2], E);
  };
  P.quad = function (a, b, c, d, col, e) { this.tri(a, b, c, col, e); this.tri(a, c, d, col, e); };
  P.cilindro = function (cx, cy, z0, z1, r0, r1, seg, col, tampa, e) {
    for (let i = 0; i < seg; i++) {
      const a = i / seg * Math.PI * 2, b = (i + 1) / seg * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      if (r1 > 0.001) this.quad([cx + ca * r0, cy + sa * r0, z0], [cx + cb * r0, cy + sb * r0, z0], [cx + cb * r1, cy + sb * r1, z1], [cx + ca * r1, cy + sa * r1, z1], col, e);
      else this.tri([cx + ca * r0, cy + sa * r0, z0], [cx + cb * r0, cy + sb * r0, z0], [cx, cy, z1], col, e);
      if (tampa && r1 > 0.001) this.tri([cx, cy, z1], [cx + ca * r1, cy + sa * r1, z1], [cx + cb * r1, cy + sb * r1, z1], tampa, e);
    }
  };
  P.cone = function (cx, cy, z0, z1, r, seg, col) { this.cilindro(cx, cy, z0, z1, r, 0, seg, col); };
  P.caixa = function (cx, cy, z0, sx, sy, sz, col, e, ang) {
    const c = Math.cos(ang || 0), s = Math.sin(ang || 0), z1 = z0 + sz;
    const q = (x, y, z) => [cx + x * c - y * s, cy + x * s + y * c, z];
    const x0 = -sx / 2, x1 = sx / 2, y0 = -sy / 2, y1 = sy / 2;
    this.quad(q(x0, y0, z1), q(x1, y0, z1), q(x1, y1, z1), q(x0, y1, z1), col, e);
    this.quad(q(x0, y0, z0), q(x1, y0, z0), q(x1, y0, z1), q(x0, y0, z1), col, e);
    this.quad(q(x1, y1, z0), q(x0, y1, z0), q(x0, y1, z1), q(x1, y1, z1), col, e);
    this.quad(q(x1, y0, z0), q(x1, y1, z0), q(x1, y1, z1), q(x1, y0, z1), col, e);
    this.quad(q(x0, y1, z0), q(x0, y0, z0), q(x0, y0, z1), q(x0, y1, z1), col, e);
  };
  P.copa = function (cx, cy, z, r, h, col) {
    const n = 6, m = z + h * 0.45;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + 0.3, b = (i + 1) / n * Math.PI * 2 + 0.3;
      const pa = [cx + Math.cos(a) * r, cy + Math.sin(a) * r, m], pb = [cx + Math.cos(b) * r, cy + Math.sin(b) * r, m];
      this.tri(pa, pb, [cx, cy, z + h], col); this.tri(pb, pa, [cx, cy, z], col);
    }
  };

  const MEIOFIO = C('#e6e1d4'), GRAMA = C('#5aa749'), GRAMA2 = C('#4f9a3e'), ARBUSTO = C('#2f6b34'), ARBUSTO2 = C('#3d7a38'),
    FOLHA = C('#3d7a38'), FOLHA2 = C('#4f8c3e'), PALMEIRA = C('#8a6a45'), TRONCO = C('#6e5640'), CONC = C('#c9c4b8'), CONC2 = C('#b3aea3'),
    AGUA = C('#5fa8c8'), AGUA2 = C('#7cc4e0'), JATO = C('#d6eff8'), BRANCO = C('#f2f0ea'), METAL = C('#cfd3d6'), LUZ = C('#ffe6a8'),
    FLOR = [C('#e0464f'), C('#f2c53d'), C('#e889b8'), C('#f6f3ea'), C('#9b59c9'), C('#f08a24')];
  const VERDE = C('#1f8a4c'), AMARELO = C('#f2c230'), AZUL = C('#1f5fbf');

  const pts = (a) => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; };
  // distância com sinal até a borda (positiva dentro), aproximada pelo anel
  function dentro(R, x, y) {
    let d = Infinity, inside = false;
    for (let i = 0, j = R.length - 1; i < R.length; j = i++) {
      const a = R[i], b = R[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
      const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
      let t = ((x - a[0]) * dx + (y - a[1]) * dy) / L2; t = Math.max(0, Math.min(1, t));
      d = Math.min(d, Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t));
    }
    return inside ? d : -d;
  }
  // passeio pelo anel: pontos a cada 'passo' metros, com normal para dentro
  function ao_longo(R, passo) {
    const out = []; let resto = 0;
    for (let i = 0; i < R.length; i++) {
      const a = R[i], b = R[(i + 1) % R.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let s = resto; s < L; s += passo) {
        const x = a[0] + (b[0] - a[0]) * s / L, y = a[1] + (b[1] - a[1]) * s / L;
        let nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
        if (dentro(R, x + nx * 0.5, y + ny * 0.5) < dentro(R, x - nx * 0.5, y - ny * 0.5)) { nx = -nx; ny = -ny; }
        out.push([x, y, nx, ny]);
      }
      resto = (resto - L) % passo; if (resto < 0) resto += passo;
    }
    return out;
  }

  function palmeira(m, x, y, z, h) {
    m.cilindro(x, y, z, z + h, 0.24, 0.17, 5, PALMEIRA);
    m.cilindro(x, y, z + h - 0.6, z + h + 0.5, 0.32, 0.0, 5, C('#5a8c3a'));
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2 + h, c = Math.cos(a), s = Math.sin(a), px = -s * 0.45, py = c * 0.45;
      const tip = [x + c * 3.1, y + s * 3.1, z + h - 1.3], mid = [x + c * 1.6, y + s * 1.6, z + h + 0.25];
      m.quad([x + px * 0.3, y + py * 0.3, z + h + 0.1], [x - px * 0.3, y - py * 0.3, z + h + 0.1], [mid[0] - px, mid[1] - py, mid[2]], [mid[0] + px, mid[1] + py, mid[2]], FOLHA);
      m.tri([mid[0] + px, mid[1] + py, mid[2]], [mid[0] - px, mid[1] - py, mid[2]], tip, FOLHA2);
    }
  }

  function chafariz(m, x, y, z, r) {
    const R = Math.max(2.6, Math.min(6.5, r * 0.42)), seg = 16;
    m.cilindro(x, y, z - 0.05, z + 0.55, R, R, seg, CONC);
    for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2, b = (i + 1) / seg * Math.PI * 2; m.quad([x + Math.cos(a) * (R - 0.35), y + Math.sin(a) * (R - 0.35), z + 0.55], [x + Math.cos(b) * (R - 0.35), y + Math.sin(b) * (R - 0.35), z + 0.55], [x + Math.cos(b) * R, y + Math.sin(b) * R, z + 0.55], [x + Math.cos(a) * R, y + Math.sin(a) * R, z + 0.55], CONC2); }
    m.cilindro(x, y, z, z + 0.42, R - 0.35, R - 0.35, seg, AGUA, AGUA2, 0.55);
    const hc = Math.max(1.6, R * 0.42);
    m.cilindro(x, y, z + 0.3, z + 0.3 + hc, 0.32, 0.24, 8, CONC, CONC);
    m.cilindro(x, y, z + 0.3 + hc, z + 0.55 + hc, R * 0.32, R * 0.36, 12, CONC, AGUA2, 0.55);
    m.cone(x, y, z + 0.5 + hc, z + 1.6 + hc, 0.16, 6, JATO);
    // jatos laterais inclinados (finos)
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; m.cone(x + Math.cos(a) * R * 0.62, y + Math.sin(a) * R * 0.62, z + 0.42, z + 1.5, 0.07, 4, JATO); }
    // luz quente na borda do tanque
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.2; m.caixa(x + Math.cos(a) * (R - 0.17), y + Math.sin(a) * (R - 0.17), z + 0.55, 0.22, 0.22, 0.08, LUZ, 1, a); }
  }
  function mastros(m, x, y, z, r) {
    const sep = Math.max(2.2, Math.min(4.5, r * 0.35)), H = [11, 13, 11];
    m.cilindro(x, y, z - 0.05, z + 0.35, sep + 1.6, sep + 1.4, 16, CONC, C('#d8d3c6'));
    for (let k = -1; k <= 1; k++) {
      const px = x + k * sep, h = H[k + 1];
      m.cilindro(px, y, z + 0.35, z + h, 0.13, 0.08, 6, BRANCO);
      m.cilindro(px, y, z + h, z + h + 0.25, 0.12, 0.0, 6, AMARELO);
      const fw = Math.min(3.2, h * 0.26), fh = fw * 0.66, top = z + h - 0.4;
      const cor = k === 0 ? null : (k < 0 ? VERDE : AZUL);
      if (cor) { m.quad([px + 0.1, y, top - fh], [px + 0.1 + fw, y, top - fh], [px + 0.1 + fw, y, top], [px + 0.1, y, top], cor); m.quad([px + 0.1, y - 0.03, top - fh], [px + 0.1, y - 0.03, top], [px + 0.1 + fw, y - 0.03, top], [px + 0.1 + fw, y - 0.03, top - fh], cor); }
      else {   // bandeira do Brasil simplificada: verde, losango amarelo, círculo azul
        m.quad([px + 0.1, y, top - fh], [px + 0.1 + fw, y, top - fh], [px + 0.1 + fw, y, top], [px + 0.1, y, top], VERDE);
        m.quad([px + 0.1, y - 0.03, top - fh], [px + 0.1, y - 0.03, top], [px + 0.1 + fw, y - 0.03, top], [px + 0.1 + fw, y - 0.03, top - fh], VERDE);
        const mx = px + 0.1 + fw / 2, mz = top - fh / 2, dx = fw * 0.42, dz = fh * 0.4;
        for (const yy of [y + 0.01, y - 0.04]) { m.quad([mx - dx, yy, mz], [mx, yy, mz - dz], [mx + dx, yy, mz], [mx, yy, mz + dz], AMARELO); }
        m.cilindro(mx, y + 0.02, mz - fh * 0.2, mz + fh * 0.2, fh * 0.2, fh * 0.2, 8, AZUL);
      }
      m.cilindro(px, y, z + 0.35, z + 0.6, 0.3, 0.26, 6, LUZ, LUZ, 1);
    }
  }
  function portal(m, x, y, z, r) {
    const W = Math.max(6, Math.min(11, r * 0.75)), H = Math.max(6, Math.min(9, r * 0.6)), ang = Math.PI / 4;
    const c = Math.cos(ang), s = Math.sin(ang);
    for (const k of [-1, 1]) m.caixa(x + c * k * W / 2, y + s * k * W / 2, z - 0.05, 1.0, 1.0, H, BRANCO, 0, ang);
    m.caixa(x, y, z + H - 1.1, W + 1.6, 1.3, 1.1, BRANCO, 0, ang);
    m.caixa(x, y, z + H - 1.25, W + 1.7, 1.36, 0.18, LUZ, 1, ang);
    // painéis coloridos sob a viga (verde, amarelo, azul), sem texto
    const cores = [VERDE, AMARELO, AZUL];
    for (let i = 0; i < 3; i++) { const t = (i - 1) * W / 4; m.caixa(x + c * t, y + s * t, z + H - 2.6, W / 4 - 0.3, 0.25, 1.4, cores[i], 0.35, ang); }
    m.cilindro(x, y, z - 0.05, z + 0.3, W * 0.62, W * 0.58, 16, CONC, C('#d8d3c6'));
  }
  function obelisco(m, x, y, z, r) {
    const H = Math.max(6, Math.min(10, r * 1.1)), b = Math.max(0.7, Math.min(1.2, r * 0.16));
    m.cilindro(x, y, z - 0.05, z + 0.3, b * 3.2, b * 3.0, 12, CONC, C('#d8d3c6'));
    m.cilindro(x, y, z + 0.3, z + 1.1, b * 1.9, b * 1.7, 4, CONC2, CONC);
    m.cilindro(x, y, z + 1.1, z + H, b, b * 0.55, 4, BRANCO);
    m.cone(x, y, z + H, z + H + b * 1.1, b * 0.55, 4, AMARELO);
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + Math.PI / 4; m.caixa(x + Math.cos(a) * b * 2.5, y + Math.sin(a) * b * 2.5, z + 0.3, 0.26, 0.26, 0.12, LUZ, 1); }
  }

  function rotatoria(m, R) {
    const I = pts(R.ilha), [cx, cy] = R.c, r = R.r, z = 0.24;
    // meio-fio: faixa externa de 0,35 m com parede e topo
    const E = I;
    const n = E.length, In = [];
    for (let i = 0; i < n; i++) {
      const a = E[(i + n - 1) % n], b = E[i], c = E[(i + 1) % n];
      let n1 = [-(b[1] - a[1]), b[0] - a[0]], n2 = [-(c[1] - b[1]), c[0] - b[0]];
      const l1 = Math.hypot(...n1) || 1, l2 = Math.hypot(...n2) || 1; n1 = n1.map((v) => v / l1); n2 = n2.map((v) => v / l2);
      let nx = n1[0] + n2[0], ny = n1[1] + n2[1]; const ln = Math.hypot(nx, ny) || 1; nx /= ln; ny /= ln;
      if (dentro(E, b[0] + nx * 0.3, b[1] + ny * 0.3) < 0) { nx = -nx; ny = -ny; }
      const cosHalf = Math.max(0.5, Math.hypot(n1[0] + n2[0], n1[1] + n2[1]) / 2);
      In.push([b[0] + nx * 0.35 / cosHalf, b[1] + ny * 0.35 / cosHalf]);
    }
    for (let i = 0; i < n; i++) {
      const a = E[i], b = E[(i + 1) % n];
      m.quad([a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], z], [a[0], a[1], z], MEIOFIO);
      const ai = In[i], bi = In[(i + 1) % n];
      m.quad([a[0], a[1], z], [b[0], b[1], z], [bi[0], bi[1], z], [ai[0], ai[1], z], MEIOFIO);
    }
    // grama
    const G = earcut(In);
    const gc = hash(cx, cy) < 0.5 ? GRAMA : GRAMA2;
    for (let k = 0; k < G.length; k += 3) { const a = In[G[k]], b = In[G[k + 1]], c = In[G[k + 2]]; m.tri([a[0], a[1], z], [b[0], b[1], z], [c[0], c[1], z], gc); }
    // paisagismo: arbustos baixos junto ao meio-fio
    const borda = ao_longo(In, Math.max(3.2, Math.min(5.5, r * 0.35)));
    for (const [x, y, nx, ny] of borda) {
      const px = x + nx * 1.3, py = y + ny * 1.3;
      if (dentro(In, px, py) < 0.8) continue;
      const h = hash(px, py);
      m.copa(px, py, z, 0.75 + h * 0.3, 0.9 + h * 0.4, h < 0.5 ? ARBUSTO : ARBUSTO2);
    }
    // anel de flores (canteiro circular concêntrico), se couber
    const rf = r * 0.58;
    if (r >= 9) {
      const nf = Math.max(10, Math.round(2 * Math.PI * rf / 1.5));
      for (let i = 0; i < nf; i++) {
        const a = i / nf * Math.PI * 2, px = cx + Math.cos(a) * rf, py = cy + Math.sin(a) * rf;
        if (dentro(In, px, py) < 2.6) continue;
        if (R.p && Math.hypot(px - cx, py - cy) < 0) continue;
        m.caixa(px, py, z, 0.55, 0.55, 0.28, i % 4 === 3 ? ARBUSTO2 : FLOR[(i + Math.floor(hash(cx, cy) * 6)) % FLOR.length], 0, a);
      }
    }
    // árvores internas: palmeiras em anel nas ilhas grandes sem peça central; com peça, arbustos
    if (!R.p && r >= 15) {
      const k = Math.max(3, Math.min(6, Math.round(r / 5))), rt = r * 0.42;
      for (let i = 0; i < k; i++) {
        const a = i / k * Math.PI * 2 + hash(cx, cy) * 3, px = cx + Math.cos(a) * rt, py = cy + Math.sin(a) * rt;
        if (dentro(In, px, py) < 3.5) continue;
        palmeira(m, px, py, z, 6.5 + hash(px, py) * 2);
      }
      m.copa(cx, cy, z, 1.4, 1.8, ARBUSTO);
    } else if (!R.p) {
      const k = r >= 10 ? 3 : 1;
      for (let i = 0; i < k; i++) {
        const a = i / k * Math.PI * 2 + 0.7, rr = k === 1 ? 0 : r * 0.3, px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
        if (dentro(In, px, py) < 1.2) continue;
        m.copa(px, py, z, 1.0 + hash(px, py) * 0.4, 1.4, ARBUSTO);
      }
    }
    // peça central
    if (R.p) {
      S.pecas++;
      if (R.p === 'fonte') chafariz(m, cx, cy, z, r);
      else if (R.p === 'mastros') mastros(m, cx, cy, z, r);
      else if (R.p === 'portal') portal(m, cx, cy, z, r);
      else if (R.p === 'obelisco') obelisco(m, cx, cy, z, r);
    }
    // luminárias baixas no meio-fio (acendem à noite), só nas rotatórias com peça central
    if (R.p) for (const [x, y, nx, ny] of ao_longo(E, 9)) m.caixa(x + nx * 0.17, y + ny * 0.17, z, 0.3, 0.18, 0.12, LUZ, 1, Math.atan2(ny, nx));
    S.rotatorias++;
  }

  // triangulação por orelhas (polígono simples)
  function earcut(V) {
    const n = V.length, idx = []; let area = 0;
    for (let i = 0; i < n; i++) { const a = V[i], b = V[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const ccw = area > 0;
    const ord = []; for (let i = 0; i < n; i++) ord.push(ccw ? i : n - 1 - i);
    const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const inTri = (p, a, b, c) => cross(a, b, p) >= -1e-9 && cross(b, c, p) >= -1e-9 && cross(c, a, p) >= -1e-9;
    let guard = 0;
    while (ord.length > 3 && guard++ < 5000) {
      let cortou = false;
      for (let i = 0; i < ord.length; i++) {
        const ia = ord[(i + ord.length - 1) % ord.length], ib = ord[i], ic = ord[(i + 1) % ord.length];
        const a = V[ia], b = V[ib], c = V[ic];
        if (cross(a, b, c) <= 1e-9) continue;
        let ok = true;
        for (const j of ord) { if (j === ia || j === ib || j === ic) continue; if (inTri(V[j], a, b, c)) { ok = false; break; } }
        if (!ok) continue;
        idx.push(ia, ib, ic); ord.splice(i, 1); cortou = true; break;
      }
      if (!cortou) break;
    }
    if (ord.length === 3) idx.push(ord[0], ord[1], ord[2]);
    return idx;
  }

  const VS = 'precision highp float;attribute vec3 a_p;attribute vec3 a_n;attribute vec3 a_c;attribute float a_e;' +
    'uniform mat4 u_m;varying vec3 v_c;varying float v_l;varying float v_e;' +
    'void main(){v_c=a_c;v_e=a_e;v_l=0.64+0.40*max(dot(a_n,normalize(vec3(-0.45,0.55,0.9))),0.0);' +
    'gl_Position=u_m*vec4(a_p.x,-a_p.y,a_p.z,1.0);}';
  const FS = 'precision mediump float;varying vec3 v_c;varying float v_l;varying float v_e;uniform float u_n;' +
    'void main(){vec3 d=v_c*v_l;vec3 c=mix(d,d*vec3(0.34,0.37,0.5),u_n);' +
    'if(v_e>0.5&&v_e<1.5)c=mix(c,vec3(1.0,0.88,0.58)*1.1,u_n);else if(v_e>0.3)c=mix(c,d*1.25,u_n*0.6);' +
    'else if(v_e>0.1)c=mix(c,min(v_c*1.15+0.05,vec3(1.0)),u_n*0.45);gl_FragColor=vec4(c,1.0);}';

  function camada(dados) {
    let gl, prog, vbo, origem, u; const L = {}; const partes = [];
    return {
      id: ID, type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        try {
          gl = g;
          const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
          prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
          if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog));
          ['a_p', 'a_n', 'a_c', 'a_e'].forEach((k) => { L[k] = gl.getAttribLocation(prog, k); });
          ['u_m', 'u_n'].forEach((k) => { L[k] = gl.getUniformLocation(prog, k); });
          const MC = window.maplibregl.MercatorCoordinate;
          origem = MC.fromLngLat(dados.o); u = origem.meterInMercatorCoordinateUnits();
          let tot = 0; const vs = [];
          for (const R of dados.r) {
            const mm = new Malha(); rotatoria(mm, R);
            partes.push({ x: R.c[0], y: R.c[1], v0: tot / 10, n: mm.v.length / 10 }); tot += mm.v.length; vs.push(mm.v);
          }
          const vd = new Float32Array(tot); let o = 0; for (const p of vs) { vd.set(p, o); o += p.length; }
          S.tris = tot / 30;
          vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, vd, gl.STATIC_DRAW);
        } catch (e) { S.erro = String(e); console.warn('rotatorias-3d', e); partes.length = 0; }
      },
      render(g, matrix) {
        if (!partes.length) return;
        const V = window.__VOO__, voo = !!(V && V.ativo); if (map.getZoom() < Z_DRAW && !voo) return;
        const Pm = new Float32Array(16);
        for (let r = 0; r < 4; r++) { Pm[r] = matrix[r] * u; Pm[4 + r] = matrix[4 + r] * u; Pm[8 + r] = matrix[8 + r] * u; Pm[12 + r] = matrix[r] * origem.x + matrix[4 + r] * origem.y + matrix[12 + r]; }
        const cc = window.maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()), cx = (cc.x - origem.x) / u, cy = -(cc.y - origem.y) / u;
        const nf = window.__FOZ_NIGHT__, fase = nf && typeof nf.phase === 'number' ? Math.max(0, Math.min(1, nf.phase)) : 0;
        if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) gl.bindVertexArray(null);
        gl.useProgram(prog); gl.uniformMatrix4fv(L.u_m, false, Pm); gl.uniform1f(L.u_n, fase);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        [['a_p', 3, 0], ['a_n', 3, 12], ['a_c', 3, 24], ['a_e', 1, 36]].forEach(([k, n, o]) => {
          if (L[k] < 0) return; gl.enableVertexAttribArray(L[k]); gl.vertexAttribPointer(L[k], n, gl.FLOAT, false, 40, o);
          if (gl.vertexAttribDivisor) gl.vertexAttribDivisor(L[k], 0); });
        let nd = 0;
        for (const b of partes) {
          if (!voo && Math.hypot(b.x - cx, b.y - cy) > LONGE) continue;
          gl.drawArrays(gl.TRIANGLES, b.v0, b.n); nd++;
        }
        S.desenhadas = nd;
        ['a_p', 'a_n', 'a_c', 'a_e'].forEach((k) => { if (L[k] >= 0) gl.disableVertexAttribArray(L[k]); });
      },
      onRemove() { if (gl) { gl.deleteBuffer(vbo); gl.deleteProgram(prog); } }
    };
  }

  async function carrega() {
    pedido = true;
    try {
      const r = await fetch(URL_D); if (!r.ok) throw new Error('rotatorias ' + r.status);
      const dados = JSON.parse(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text());
      map.addLayer(camada(dados), map.getLayer('veg-trees') ? 'veg-trees' : undefined);
      S.carregado = true;
    } catch (e) { pedido = false; S.erro = String(e); console.warn('rotatorias-3d', e); }
  }
  function olha() {
    if (pedido || !map) return;
    const V = window.__VOO__; if (V && V.ativo) { carrega(); return; }
    if (map.getZoom() >= Z_LOAD) carrega();
  }
  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && window.maplibregl)) { setTimeout(boot, 250); return; }
    if (map) return;
    map = s.map; map.on('moveend', olha); olha();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
